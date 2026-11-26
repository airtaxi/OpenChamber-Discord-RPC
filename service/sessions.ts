import { countTokens, type PresencePhase, type TokenCount, type TokenUsage } from '../shared/settings.ts';

export type TrackedSession = {
  id: string;
  parentId: string | null;
  directory: string | null;
  title: string | null;
  phase: PresencePhase;
  turnStartedAt: number | null;
  lastActivityAt: number;
  tool: string | null;
  filePath: string | null;
  model: string | null;
  reportedTokens: TokenUsage | null;
};

/** Live state of every session the service has heard about. */
export class SessionTracker {
  private readonly sessions = new Map<string, TrackedSession>();

  constructor(private readonly onChange: () => void) {}

  get(id: string): TrackedSession | undefined {
    return this.sessions.get(id);
  }

  all(): TrackedSession[] {
    return [...this.sessions.values()];
  }

  /** The top-level session a subagent's activity belongs to. */
  rootOf(id: string): TrackedSession {
    let session = this.ensure(id);
    const seen = new Set<string>();
    while (session.parentId && !seen.has(session.id)) {
      seen.add(session.id);
      session = this.ensure(session.parentId);
    }
    return session;
  }

  ensure(id: string): TrackedSession {
    let session = this.sessions.get(id);
    if (!session) {
      session = {
        id, parentId: null, directory: null, title: null, phase: 'idle', turnStartedAt: null,
        lastActivityAt: Date.now(), tool: null, filePath: null, model: null,
        reportedTokens: null,
      };
      this.sessions.set(id, session);
    }
    return session;
  }

  updateInfo(id: string, info: { parentId?: string | null; directory?: string | null; title?: string | null }): void {
    const session = this.ensure(id);
    let changed = false;
    if (info.parentId !== undefined && info.parentId !== session.parentId) {
      session.parentId = info.parentId;
      changed = true;
    }
    if (info.directory && info.directory !== session.directory) {
      session.directory = info.directory;
      changed = true;
    }
    if (info.title && info.title !== session.title) {
      session.title = info.title;
      changed = true;
    }
    if (changed) this.onChange();
  }

  setPhase(id: string, phase: PresencePhase, at = Date.now()): void {
    const session = this.ensure(id);
    if (session.parentId) {
      if (phase === 'working' || phase === 'waiting') this.setPhase(this.rootOf(id).id, phase, at);
      return;
    }
    const wasRunning = session.phase === 'working' || session.phase === 'waiting';
    const running = phase === 'working' || phase === 'waiting';
    if (session.phase === phase && running === wasRunning) {
      session.lastActivityAt = Math.max(session.lastActivityAt, at);
      return;
    }
    if (running && !wasRunning) session.turnStartedAt = at;
    if (!running) {
      session.turnStartedAt = null;
      session.tool = null;
      session.filePath = null;
    }
    session.phase = phase;
    session.lastActivityAt = at;
    this.onChange();
  }

  /** Records a running tool call. Subagent calls count toward their root session. */
  setTool(id: string, tool: string, filePath: string | null): void {
    const root = this.rootOf(id);
    if (root.tool === tool && root.filePath === filePath) return;
    root.tool = tool;
    root.filePath = filePath;
    root.lastActivityAt = Date.now();
    if (root.phase === 'idle' || root.phase === 'failed') {
      root.phase = 'working';
      root.turnStartedAt = Date.now();
    }
    this.onChange();
  }

  setModel(id: string, model: string): void {
    const session = this.ensure(id);
    if (session.model === model) return;
    session.model = model;
    this.onChange();
  }

  /** Records a session's cumulative token usage as OpenCode reports it. */
  setSessionTokens(id: string, usage: TokenUsage): void {
    const session = this.ensure(id);
    if (session.reportedTokens && JSON.stringify(session.reportedTokens) === JSON.stringify(usage)) return;
    session.reportedTokens = usage;
    this.onChange();
  }

  /** Tokens spent by a session and every subagent under it, counted the given way. */
  totalTokens(rootId: string, mode: TokenCount): number {
    let total = 0;
    for (const session of [...this.sessions.values()]) {
      if (!session.reportedTokens) continue;
      if (session.id !== rootId && this.rootOf(session.id).id !== rootId) continue;
      total += countTokens(session.reportedTokens, mode);
    }
    return total;
  }

  remove(id: string): void {
    if (this.sessions.delete(id)) this.onChange();
  }
}
