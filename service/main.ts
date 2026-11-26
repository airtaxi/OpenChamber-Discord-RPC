import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServiceHost, readSessionEventRequest, SESSION_EVENTS_PATH } from '@openchamber/sdk';
import {
  effectiveApplicationId, normalizeSettings,
  type DiscordConnectionState, type ServiceState, type Settings,
} from '../shared/settings.ts';
import { DiscordIpcClient, type DiscordStatus } from './discord-ipc.ts';
import { OpencodeEventStream, applyOpencodeEvent } from './opencode-events.ts';
import { buildPresence, type PresenceResult } from './presence.ts';
import { SessionTracker } from './sessions.ts';
import { readStatusView, statusControlAction } from './status-view.ts';

const env = process.env;
const token = env.OPENCHAMBER_SERVICE_TOKEN ?? '';
const port = Number(env.OPENCHAMBER_SERVICE_PORT);
const dataDirectory = env.OPENCHAMBER_SERVICE_DATA_DIR || path.join(os.homedir(), '.openchamber-discord-rpc');
const settingsPath = path.join(dataDirectory, 'settings.json');
const TICK_MS = 15000;
const RETRY_MS = 15000;

const host = (() => {
  try {
    return createServiceHost({ env });
  } catch {
    return null;
  }
})();

const loadSettings = (): Settings => {
  try {
    return normalizeSettings(JSON.parse(fs.readFileSync(settingsPath, 'utf8')));
  } catch {
    return normalizeSettings(null);
  }
};

let settings = loadSettings();

const saveSettings = (): void => {
  fs.mkdirSync(dataDirectory, { recursive: true });
  const temporary = `${settingsPath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2));
  fs.renameSync(temporary, settingsPath);
};

const preferredPipe = (() => {
  try {
    const sockets = JSON.parse(env.OPENCHAMBER_SERVICE_SOCKETS ?? '{}') as Record<string, string>;
    return sockets.discord ?? null;
  } catch {
    return null;
  }
})();

const serviceStartedAt = Date.now();
let activityStartedAt: number | null = null;
let opencodeState: ServiceState['opencode'] = env.OPENCHAMBER_OPENCODE_URL ? 'connecting' : 'unavailable';
let discordStatus: DiscordStatus = { state: 'not-found' };
let lastResult: PresenceResult | null = null;
let lastSentActivity = '';
let lastEmitted = '';

/** When `debug-events` exists in the data folder, raw stream events are appended to `events.log`. */
const debugLogPath = path.join(dataDirectory, 'events.log');
const debugEnabled = fs.existsSync(path.join(dataDirectory, 'debug-events'));
let debugLines = 0;
const debugLog = (line: string): void => {
  if (!debugEnabled || debugLines >= 1000) return;
  debugLines += 1;
  try {
    fs.appendFileSync(debugLogPath, `${new Date().toISOString()} ${line.slice(0, 4000)}\n`);
  } catch {
    // Logging never blocks presence updates.
  }
};

const discord = new DiscordIpcClient(preferredPipe, (status) => {
  discordStatus = status;
  if (status.state === 'connected') lastSentActivity = '';
  publish();
});

const tracker = new SessionTracker(() => schedule());

const discordConnectionState = (): { state: DiscordConnectionState; message: string | null } => {
  if (settings.paused) return { state: 'paused', message: null };
  switch (discordStatus.state) {
    case 'connected': return { state: 'connected', message: discordStatus.user };
    case 'error': return { state: 'error', message: discordStatus.message };
    default: return { state: discordStatus.state, message: null };
  }
};

const currentState = (): ServiceState => {
  const result = lastResult ?? compute();
  return { settings, discord: discordConnectionState(), presence: result.snapshot, opencode: opencodeState };
};

const compute = (): PresenceResult => {
  const now = Date.now();
  const draft = buildPresence({ settings, tracker, serviceStartedAt, activityStartedAt, now });
  if (draft.activity && activityStartedAt === null) {
    activityStartedAt = now;
    return buildPresence({ settings, tracker, serviceStartedAt, activityStartedAt, now });
  }
  if (!draft.activity) activityStartedAt = null;
  return draft;
};

const publish = (): void => {
  if (!host) return;
  const state = currentState();
  const serialized = JSON.stringify(state);
  if (serialized === lastEmitted) return;
  lastEmitted = serialized;
  void host.emit('state', state as never).catch(() => undefined);
};

let pending: ReturnType<typeof setTimeout> | null = null;

const update = (): void => {
  lastResult = compute();
  const activity = lastResult.activity;
  const serialized = JSON.stringify(activity);
  if (serialized !== lastSentActivity) {
    lastSentActivity = serialized;
    debugLog(`[activity] ${serialized}`);
    void discord.setActivity(effectiveApplicationId(settings), activity).catch(() => undefined);
  }
  publish();
};

/** Coalesces bursts of events into one Discord update; Discord rate-limits activity changes. */
const schedule = (): void => {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    update();
  }, 500);
};

setInterval(update, TICK_MS);
setInterval(() => {
  if (!settings.paused) void discord.retry().catch(() => undefined);
}, RETRY_MS);

if (env.OPENCHAMBER_OPENCODE_URL && token) {
  const stream = new OpencodeEventStream(
    env.OPENCHAMBER_OPENCODE_URL,
    token,
    (event) => {
      debugLog(JSON.stringify(event));
      applyOpencodeEvent(tracker, event);
    },
    (state, detail) => {
      debugLog(`[stream] ${state}${detail ? ` ${detail}` : ''}`);
      opencodeState = state;
      publish();
    },
  );
  void stream.seedActiveSessions((session) => {
    const id = typeof session.id === 'string' ? session.id : null;
    if (!id) return;
    tracker.updateInfo(id, {
      parentId: typeof session.parentID === 'string' ? session.parentID : null,
      directory: typeof session.directory === 'string' ? session.directory : null,
      title: typeof session.title === 'string' ? session.title : null,
    });
    tracker.setPhase(id, 'working');
  });
  stream.start();
}

const handleSessionEvent = (body: string): void => {
  const request = readSessionEventRequest(body);
  if (!request) return;
  const { event } = request;
  const id = event.session.id;
  tracker.updateInfo(id, { parentId: event.session.parentId, directory: event.project.directory });
  switch (event.type) {
    case 'turn-started': tracker.setPhase(id, 'working', event.at); break;
    case 'turn-finished': tracker.setPhase(id, 'idle', event.at); break;
    case 'turn-failed': tracker.setPhase(id, 'failed', event.at); break;
    case 'permission-asked':
    case 'question-asked': tracker.setPhase(id, 'waiting', event.at); break;
    case 'session-archived':
    case 'session-deleted': tracker.remove(id); break;
    default: break;
  }
};

const applySettings = (next: Settings): void => {
  settings = next;
  saveSettings();
  if (settings.paused) lastSentActivity = '';
  update();
};

const toggleHiddenSession = (sessionId: string): boolean => {
  const hidden = settings.hiddenSessions.includes(sessionId);
  applySettings(normalizeSettings({
    ...settings,
    hiddenSessions: hidden
      ? settings.hiddenSessions.filter((id) => id !== sessionId)
      : [...settings.hiddenSessions, sessionId],
  }));
  return !hidden;
};

type Reply = { status: number; body: unknown };

const route = async (method: string, url: URL, body: string): Promise<Reply> => {
  const pathname = url.pathname;
  if (pathname === '/health') return { status: 200, body: {} };

  if (pathname === SESSION_EVENTS_PATH && method === 'POST') {
    handleSessionEvent(body);
    return { status: 200, body: { ok: true } };
  }

  if (pathname === '/state' && method === 'GET') return { status: 200, body: currentState() };

  if (pathname === '/settings' && method === 'PUT') {
    applySettings(normalizeSettings(JSON.parse(body || '{}')));
    return { status: 200, body: currentState() };
  }

  if (pathname === '/hidden-session' && method === 'POST') {
    const { sessionId } = JSON.parse(body || '{}') as { sessionId?: unknown };
    if (typeof sessionId !== 'string' || !sessionId) return { status: 400, body: { message: 'sessionId is required' } };
    return { status: 200, body: { hidden: toggleHiddenSession(sessionId) } };
  }

  if (pathname === '/reconnect' && method === 'POST') {
    lastSentActivity = '';
    await discord.shutdown();
    update();
    return { status: 200, body: currentState() };
  }

  if (pathname === '/status') {
    const korean = (url.searchParams.get('locale') ?? '').toLowerCase().startsWith('ko');
    if (method === 'GET') return { status: 200, body: readStatusView(currentState(), korean) };
    if (method === 'POST') {
      const control = JSON.parse(body || '{}') as { id?: string; value?: string };
      const action = statusControlAction(control);
      if (action === 'pause') applySettings({ ...settings, paused: true });
      if (action === 'resume') applySettings({ ...settings, paused: false });
      if (action === 'reconnect') {
        lastSentActivity = '';
        await discord.shutdown();
        update();
      }
      return { status: 200, body: {} };
    }
  }

  return { status: 404, body: {} };
};

const server = http.createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) {
    response.writeHead(401).end();
    return;
  }
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  let body = '';
  request.on('data', (chunk) => {
    body += chunk;
  });
  request.on('end', () => {
    route(request.method ?? 'GET', url, body).then(
      (reply) => {
        response.writeHead(reply.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(reply.body));
      },
      (error: unknown) => {
        const message = error instanceof Error ? error.message : 'Request failed';
        response.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message }));
      },
    );
  });
});

server.listen(port, '127.0.0.1', () => update());

const shutdown = (): void => {
  void discord.shutdown().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
