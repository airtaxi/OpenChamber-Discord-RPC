import type { SessionTracker } from './sessions.ts';

type EventEnvelope = { type?: unknown; properties?: unknown; payload?: unknown };

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const asString = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

const sumTokens = (tokens: unknown): number | null => {
  const record = asRecord(tokens);
  const cache = asRecord(record.cache);
  const parts = [record.input, record.output, record.reasoning, cache.read, cache.write];
  if (!parts.some((part) => typeof part === 'number')) return null;
  return parts.reduce<number>((sum, part) => sum + (typeof part === 'number' ? part : 0), 0);
};

const toolFilePath = (input: Record<string, unknown>): string | null =>
  asString(input.filePath) ?? asString(input.file_path) ?? asString(input.path);

/** Applies one OpenCode bus event to the tracker. */
export const applyOpencodeEvent = (tracker: SessionTracker, raw: unknown): void => {
  const outer = asRecord(raw) as EventEnvelope;
  const event = (outer.payload && typeof outer.payload === 'object' ? outer.payload : outer) as EventEnvelope;
  const type = asString(event.type);
  const properties = asRecord(event.properties);
  if (!type) return;

  switch (type) {
    case 'session.created':
    case 'session.updated': {
      const info = asRecord(properties.info);
      const id = asString(info.id);
      if (!id) return;
      tracker.updateInfo(id, {
        parentId: asString(info.parentID),
        directory: asString(info.directory),
        title: asString(info.title),
      });
      return;
    }
    case 'session.deleted': {
      const id = asString(asRecord(properties.info).id);
      if (id) tracker.remove(id);
      return;
    }
    case 'session.status': {
      const id = asString(properties.sessionID);
      const status = asString(asRecord(properties.status).type);
      if (!id || !status) return;
      const session = tracker.ensure(id);
      if (status === 'busy' || status === 'retry') {
        if (session.phase !== 'waiting') tracker.setPhase(id, 'working');
      } else if (status === 'idle' && session.phase !== 'failed') {
        tracker.setPhase(id, 'idle');
      }
      return;
    }
    case 'session.idle': {
      const id = asString(properties.sessionID);
      if (id && tracker.ensure(id).phase !== 'failed') tracker.setPhase(id, 'idle');
      return;
    }
    case 'session.error': {
      const id = asString(properties.sessionID);
      if (id) tracker.setPhase(id, 'failed');
      return;
    }
    case 'permission.asked':
    case 'permission.updated':
    case 'question.asked': {
      const id = asString(properties.sessionID);
      if (id) tracker.setPhase(id, 'waiting');
      return;
    }
    case 'permission.replied':
    case 'question.replied':
    case 'question.rejected': {
      const id = asString(properties.sessionID);
      if (id && tracker.rootOf(id).phase === 'waiting') tracker.setPhase(tracker.rootOf(id).id, 'working');
      return;
    }
    case 'message.updated': {
      const info = asRecord(properties.info);
      if (info.role !== 'assistant') return;
      const sessionId = asString(info.sessionID);
      const messageId = asString(info.id);
      if (!sessionId || !messageId) return;
      tracker.setMessageUsage(sessionId, messageId, asString(info.modelID), sumTokens(info.tokens));
      return;
    }
    case 'message.part.updated': {
      const part = asRecord(properties.part);
      if (part.type !== 'tool') return;
      const sessionId = asString(part.sessionID);
      const tool = asString(part.tool);
      const state = asRecord(part.state);
      const status = asString(state.status);
      if (!sessionId || !tool || (status !== 'running' && status !== 'pending')) return;
      tracker.setTool(sessionId, tool, toolFilePath(asRecord(state.input)));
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
    private readonly onState: (state: 'connected' | 'connecting' | 'unavailable') => void,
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
      } catch {
        this.onState('unavailable');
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
    if (!response.ok || !response.body) throw new Error(`status ${response.status}`);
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
