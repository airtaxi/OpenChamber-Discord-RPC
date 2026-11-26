import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_CLOSE = 2;
const OP_PING = 3;
const OP_PONG = 4;

const CONNECT_TIMEOUT_MS = 3000;
const READY_TIMEOUT_MS = 10000;

export type DiscordActivity = {
  type?: number;
  details?: string;
  state?: string;
  timestamps?: { start?: number };
  assets?: { large_image?: string; large_text?: string; small_image?: string; small_text?: string };
  buttons?: Array<{ label: string; url: string }>;
};

export type DiscordStatus =
  | { state: 'connecting' }
  | { state: 'connected'; user: string | null }
  | { state: 'not-found' }
  | { state: 'error'; message: string };

const unixPipeDirectories = (): string[] => {
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || '/tmp';
  return [
    base,
    path.join(base, 'app', 'com.discordapp.Discord'),
    path.join(base, 'app', 'com.discordapp.DiscordCanary'),
    path.join(base, 'snap.discord'),
    path.join(base, 'snap.discord-canary'),
    os.tmpdir(),
  ];
};

/** Every IPC endpoint a running Discord client may listen on, most likely first. */
export const discordPipeCandidates = (preferred: string | null): string[] => {
  const candidates: string[] = [];
  if (preferred) candidates.push(preferred);
  for (let index = 0; index < 10; index += 1) {
    if (process.platform === 'win32') {
      candidates.push(`\\\\?\\pipe\\discord-ipc-${index}`);
    } else {
      for (const directory of unixPipeDirectories()) candidates.push(path.join(directory, `discord-ipc-${index}`));
    }
  }
  return [...new Set(candidates)];
};

const encode = (opcode: number, payload: unknown): Buffer => {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(8);
  header.writeInt32LE(opcode, 0);
  header.writeInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
};

const openSocket = (pipePath: string): Promise<net.Socket> =>
  new Promise((resolve, reject) => {
    const socket = net.createConnection(pipePath);
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('timeout'));
    }, CONNECT_TIMEOUT_MS);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('error', (error) => {
      clearTimeout(timer);
      socket.destroy();
      reject(error);
    });
  });

/**
 * A minimal Discord RPC client over the local IPC pipe. It only sends
 * SET_ACTIVITY, keeps the last activity, and re-applies it after reconnecting.
 */
export class DiscordIpcClient {
  private socket: net.Socket | null = null;
  private buffer = Buffer.alloc(0);
  private applicationId: string | null = null;
  private preferredPipe: string | null;
  private desiredActivity: DiscordActivity | null = null;
  private status: DiscordStatus = { state: 'not-found' };
  private connecting: Promise<void> | null = null;
  private readyResolver: ((ok: boolean, message?: string) => void) | null = null;

  constructor(
    preferredPipe: string | null,
    private readonly onStatus: (status: DiscordStatus) => void,
  ) {
    this.preferredPipe = preferredPipe;
  }

  getStatus(): DiscordStatus {
    return this.status;
  }

  /** Sets the activity to show, connecting first when needed. `null` clears it. */
  async setActivity(applicationId: string, activity: DiscordActivity | null): Promise<void> {
    this.desiredActivity = activity;
    if (this.applicationId !== applicationId) {
      this.applicationId = applicationId;
      this.disconnect(true);
    }
    if (!this.socket) {
      if (!activity) return;
      await this.connect();
    }
    this.sendActivity();
  }

  /** Clears the activity and closes the pipe. */
  async shutdown(): Promise<void> {
    this.desiredActivity = null;
    if (this.socket) {
      this.sendActivity();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    this.disconnect(false);
    this.updateStatus({ state: 'not-found' });
  }

  /** Tries to reach Discord again when an activity is waiting to be shown. */
  async retry(): Promise<void> {
    if (this.socket || !this.desiredActivity || !this.applicationId) return;
    await this.connect();
    this.sendActivity();
  }

  private updateStatus(status: DiscordStatus): void {
    this.status = status;
    this.onStatus(status);
  }

  private connect(): Promise<void> {
    if (this.connecting) return this.connecting;
    this.connecting = this.establish().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async establish(): Promise<void> {
    const applicationId = this.applicationId;
    if (!applicationId) return;
    this.updateStatus({ state: 'connecting' });

    let socket: net.Socket | null = null;
    for (const candidate of discordPipeCandidates(this.preferredPipe)) {
      try {
        socket = await openSocket(candidate);
        break;
      } catch {
        socket = null;
      }
    }
    if (!socket) {
      this.updateStatus({ state: 'not-found' });
      return;
    }

    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => this.receive(chunk));
    socket.on('close', () => this.handleClose(socket));
    socket.on('error', () => this.handleClose(socket));

    const ready = new Promise<{ ok: boolean; message?: string }>((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, message: 'Discord did not answer the handshake.' }), READY_TIMEOUT_MS);
      this.readyResolver = (ok, message) => {
        clearTimeout(timer);
        resolve({ ok, message });
      };
    });
    socket.write(encode(OP_HANDSHAKE, { v: 1, client_id: applicationId }));
    const result = await ready;
    this.readyResolver = null;
    if (!result.ok) {
      this.disconnect(false);
      this.updateStatus({ state: 'error', message: result.message ?? 'Discord refused the connection.' });
    }
  }

  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const opcode = this.buffer.readInt32LE(0);
      const length = this.buffer.readInt32LE(4);
      if (this.buffer.length < 8 + length) return;
      const body = this.buffer.subarray(8, 8 + length).toString('utf8');
      this.buffer = this.buffer.subarray(8 + length);
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(body) as Record<string, unknown>;
      } catch {
        continue;
      }
      this.handleFrame(opcode, payload);
    }
  }

  private handleFrame(opcode: number, payload: Record<string, unknown>): void {
    if (opcode === OP_PING) {
      this.socket?.write(encode(OP_PONG, payload));
      return;
    }
    if (opcode === OP_CLOSE) {
      const message = typeof payload.message === 'string' ? payload.message : 'Discord closed the connection.';
      this.readyResolver?.(false, message);
      return;
    }
    if (opcode !== OP_FRAME) return;
    if (payload.cmd === 'DISPATCH' && payload.evt === 'READY') {
      const data = (payload.data ?? {}) as { user?: { username?: string; global_name?: string } };
      this.updateStatus({ state: 'connected', user: data.user?.global_name ?? data.user?.username ?? null });
      this.readyResolver?.(true);
      return;
    }
    if (payload.evt === 'ERROR') {
      const data = (payload.data ?? {}) as { message?: string };
      if (this.readyResolver) this.readyResolver(false, data.message);
    }
  }

  private sendActivity(): void {
    if (!this.socket || this.status.state !== 'connected') return;
    this.socket.write(encode(OP_FRAME, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity: this.desiredActivity ?? undefined },
      nonce: randomUUID(),
    }));
  }

  private handleClose(socket: net.Socket): void {
    if (this.socket !== socket) return;
    this.socket = null;
    this.readyResolver?.(false, 'Discord closed the connection.');
    if (this.status.state === 'connected') this.updateStatus({ state: 'not-found' });
  }

  private disconnect(sendClose: boolean): void {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    if (sendClose) {
      try {
        socket.write(encode(OP_CLOSE, {}));
      } catch {
        // The pipe may already be gone.
      }
    }
    socket.destroy();
  }
}
