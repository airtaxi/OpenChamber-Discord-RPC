import type { TokenUsage } from '../shared/settings.ts';
import type { SessionTracker } from './sessions.ts';

type EventEnvelope = { type?: unknown; data?: unknown; location?: unknown };

/** Tool names announced before their input arrives, keyed by tool call id. */
const pendingToolNames = new Map<string, string>();

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const asString = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

const readUsage = (tokens: unknown): TokenUsage | null => {
  const record = asRecord(tokens);
  const cache = asRecord(record.cache);
  const parts = [record.input, record.output, record.reasoning, cache.read, cache.write];
  if (!parts.some((part) => typeof part === 'number')) return null;
  const number = (value: unknown) => (typeof value === 'number' ? value : 0);
  return {
    input: number(record.input),
    output: number(record.output),
    reasoning: number(record.reasoning),
    cacheRead: number(cache.read),
    cacheWrite: number(cache.write),
  };
};

const toolFilePath = (input: Record<string, unknown>): string | null =>
  asString(input.path) ?? asString(input.filePath) ?? asString(input.file_path);

/**
 * Applies one OpenCode 2.x event (`{ type, data, location }`) to the tracker.
 * Turn phases come from OpenChamber's session events; this stream adds the
 * tool, file, model and token details.
 */
export const applyOpencodeEvent = (tracker: SessionTracker, raw: unknown): void => {
  const event = asRecord(raw) as EventEnvelope;
  const type = asString(event.type);
  const data = asRecord(event.data);
  const locationDirectory = asString(asRecord(event.location).directory);
  if (!type) return;

  const sessionId = asString(data.sessionID);
  if (sessionId && locationDirectory) tracker.updateInfo(sessionId, { directory: locationDirectory });

  switch (type) {
    case 'session.created':
    case 'session.updated': {
      const info = asRecord(data.info ?? data);
      const id = asString(info.id) ?? asString(info.sessionID);
      if (!id) return;
      tracker.updateInfo(id, {
        parentId: asString(info.parentID),
        directory: asString(info.directory) ?? locationDirectory,
        title: asString(info.title),
      });
      return;
    }
    case 'session.deleted': {
      const id = asString(asRecord(data.info).id) ?? sessionId;
      if (id) tracker.remove(id);
      return;
    }
    case 'session.step.started': {
      if (!sessionId) return;
      const modelId = asString(asRecord(data.model).id);
      if (modelId) tracker.setModel(sessionId, modelId);
      if (tracker.rootOf(sessionId).phase !== 'waiting') tracker.setPhase(sessionId, 'working');
      return;
    }
    case 'session.usage.updated': {
      const usage = readUsage(data.tokens);
      if (sessionId && usage) tracker.setSessionTokens(sessionId, usage);
      return;
    }
    case 'session.tool.input.started': {
      const callId = asString(data.id);
      const name = asString(data.name);
      if (!callId || !name || !sessionId) return;
      pendingToolNames.set(callId, name);
      if (pendingToolNames.size > 200) pendingToolNames.delete(pendingToolNames.keys().next().value as string);
      tracker.setTool(sessionId, name, null);
      return;
    }
    case 'session.tool.called': {
      const callId = asString(data.id);
      const name = (callId ? pendingToolNames.get(callId) : undefined) ?? asString(data.name);
      if (callId) pendingToolNames.delete(callId);
      if (!sessionId || !name) return;
      tracker.setTool(sessionId, name, toolFilePath(asRecord(data.input)));
      return;
    }
    default:
      return;
  }
};

/**
 * Follows OpenCode's live event stream through the host's read-only proxy and
 * reconnects whenever the stream ends.
 */
export class OpencodeEventStream {
  private stopped = false;
  private controller: AbortController | null = null;
  private delayMs = 1000;

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly onEvent: (event: unknown) => void,
    private readonly onState: (state: 'connected' | 'connecting' | 'unavailable', detail?: string) => void,
  ) {}

  start(): void {
    this.stopped = false;
    void this.loop();
  }

  stop(): void {
    this.stopped = true;
    this.controller?.abort();
  }

  /** Reads the sessions running now, so a restart does not miss them. */
  async seedActiveSessions(apply: (session: Record<string, unknown>) => void): Promise<void> {
    try {
      const response = await fetch(new URL('/api/session/active', this.baseUrl), {
        headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' },
      });
      if (!response.ok) return;
      const body = (await response.json()) as unknown;
      const list = Array.isArray(body) ? body : Object.values(asRecord(body));
      for (const item of list) apply(asRecord(item));
    } catch {
      // The stream below still delivers live changes.
    }
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      this.onState('connecting');
      try {
        await this.readOnce();
        this.delayMs = 1000;
      } catch (error) {
        this.onState('unavailable', error instanceof Error ? error.message : String(error));
        this.delayMs = Math.min(this.delayMs * 2, 30000);
      }
      if (this.stopped) return;
      await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    }
  }

  private async readOnce(): Promise<void> {
    this.controller = new AbortController();
    const response = await fetch(new URL('/api/event', this.baseUrl), {
      headers: { Authorization: `Bearer ${this.token}`, Accept: 'text/event-stream' },
      signal: this.controller.signal,
    });
    if (!response.ok || !response.body) {
      const detail = await response.text().catch(() => '');
      throw new Error(`status ${response.status} ${detail.slice(0, 500)}`);
    }
    this.onState('connected');

    const decoder = new TextDecoder();
    let pending = '';
    let data: string[] = [];
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      pending += decoder.decode(chunk, { stream: true });
      let newline = pending.indexOf('\n');
      while (newline >= 0) {
        const line = pending.slice(0, newline).replace(/\r$/, '');
        pending = pending.slice(newline + 1);
        if (line === '') {
          if (data.length > 0) {
            try {
              this.onEvent(JSON.parse(data.join('\n')));
            } catch {
              // A malformed event is skipped.
            }
            data = [];
          }
        } else if (line.startsWith('data:')) {
          data.push(line.slice(5).trimStart());
        }
        newline = pending.indexOf('\n');
      }
    }
  }
}
