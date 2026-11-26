// service/main.ts
import fs2 from "node:fs";
import http from "node:http";
import os2 from "node:os";
import path3 from "node:path";
// node_modules/@openchamber/sdk/dist/scrollbar-style.js
var GUEST_SCROLLING_ATTRIBUTE = "data-oc-scrolling";
var GUEST_SCROLLBAR_CSS = `
:root {
  /* Quiet at rest like the app's own thumbs; hover gives a clear grab target. */
  --oc-scrollbar-thumb: color-mix(in srgb, var(--oc-muted, currentColor) 18%, transparent);
  --oc-scrollbar-thumb-hover: color-mix(in srgb, var(--oc-muted, currentColor) 36%, transparent);
  scrollbar-gutter: stable;
}
* {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}
:hover, [${GUEST_SCROLLING_ATTRIBUTE}] {
  scrollbar-color: var(--oc-scrollbar-thumb) transparent;
}
/* Chromium's standard scrollbar properties otherwise override its pseudo-elements. */
@supports selector(::-webkit-scrollbar) {
  *, :hover, [${GUEST_SCROLLING_ATTRIBUTE}] { scrollbar-width: auto; scrollbar-color: auto; }
  ::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb {
    background: transparent;
    border-radius: 999px;
    min-width: 24px;
    min-height: 24px;
  }
  :hover::-webkit-scrollbar-thumb, [${GUEST_SCROLLING_ATTRIBUTE}]::-webkit-scrollbar-thumb { background: var(--oc-scrollbar-thumb); }
  ::-webkit-scrollbar-thumb:hover { background: var(--oc-scrollbar-thumb-hover); }
  ::-webkit-scrollbar-corner { background: transparent; }
  ::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
}
@media (forced-colors: active) {
  *, :hover, [${GUEST_SCROLLING_ATTRIBUTE}] { scrollbar-color: auto; }
  ::-webkit-scrollbar-thumb, ::-webkit-scrollbar-thumb:hover { background: CanvasText; }
}
`;
function installGuestScrollbarActivity(doc) {
  const root = doc.documentElement;
  if (root.hasAttribute("data-oc-scrollbar-activity"))
    return;
  root.setAttribute("data-oc-scrollbar-activity", "");
  const timers = new WeakMap;
  doc.addEventListener("scroll", (event) => {
    const target = event.target === doc ? root : event.target;
    if (!(target instanceof Element))
      return;
    if (!target.hasAttribute("data-oc-scrolling"))
      target.setAttribute("data-oc-scrolling", "");
    const pending = timers.get(target);
    if (pending !== undefined)
      clearTimeout(pending);
    timers.set(target, setTimeout(() => {
      timers.delete(target);
      target.removeAttribute("data-oc-scrolling");
    }, 1000));
  }, { capture: true, passive: true });
}
var GUEST_SCROLLBAR_SCRIPT = `(${installGuestScrollbarActivity.toString()})(document);`;
// node_modules/@openchamber/sdk/dist/manifest.js
var GUEST_PROVIDER_LOGO_BYTES_MAX = 1024 * 1024;
var TRACKER_URL_TOKENS = ["{id}", "{segment}", "{segments+}"];
var TRACKER_URL_TOKEN_SET = new Set(TRACKER_URL_TOKENS);
// node_modules/@openchamber/sdk/dist/session-events.js
var GUEST_SESSION_EVENT_TYPES = [
  "turn-finished",
  "turn-failed",
  "permission-asked",
  "question-asked",
  "turn-started",
  "session-created",
  "session-archived",
  "session-deleted"
];
var SESSION_EVENTS_PATH = "/session-events";
var SESSION_EVENTS_WIRE_VERSION = 1;
var SESSION_EVENTS_IDLE_MS = 10 * 60000;
var EVENT_TYPES = new Set(GUEST_SESSION_EVENT_TYPES);
var isGuestSessionEventType = (value) => EVENT_TYPES.has(value);
var readSessionEventRequest = (body) => {
  let wire;
  try {
    const parsed = JSON.parse(body);
    if (Object(parsed) !== parsed || parsed === null)
      return null;
    wire = parsed;
  } catch {
    return null;
  }
  const { v, requestId, event, content } = wire;
  if (v !== SESSION_EVENTS_WIRE_VERSION)
    return null;
  if (String(requestId) !== requestId || requestId.length === 0)
    return null;
  if (Object(event) !== event || event === undefined)
    return null;
  const { id, type, at, session, project, linked, permission, question } = event;
  if (String(id) !== id || id.length === 0)
    return null;
  if (String(type) !== type || !isGuestSessionEventType(type))
    return null;
  if (!Number.isFinite(at))
    return null;
  if (Object(session) !== session || session === undefined)
    return null;
  const sessionId = session.id;
  if (String(sessionId) !== sessionId || sessionId.length === 0)
    return null;
  const parentId = session.parentId;
  if (parentId !== null && (String(parentId) !== parentId || parentId.length === 0))
    return null;
  if (Object(project) !== project || project === undefined)
    return null;
  const directory = project.directory;
  if (directory !== null && (String(directory) !== directory || directory.length === 0))
    return null;
  if (!Array.isArray(linked))
    return null;
  const request = {
    v: SESSION_EVENTS_WIRE_VERSION,
    requestId,
    event: { id, type, at: Number(at), session: { id: sessionId, parentId }, project: { directory }, linked }
  };
  if (permission !== undefined) {
    if (Object(permission) !== permission)
      return null;
    const permissionRequestId = permission.requestId;
    if (String(permissionRequestId) !== permissionRequestId || permissionRequestId.length === 0)
      return null;
    request.event.permission = { requestId: permissionRequestId };
  }
  if (question !== undefined) {
    if (Object(question) !== question)
      return null;
    const { kind, id: questionId } = question;
    if (kind !== "form" && kind !== "page")
      return null;
    if (String(questionId) !== questionId || questionId.length === 0)
      return null;
    request.event.question = { kind, id: questionId };
  }
  if (content !== undefined) {
    if (Object(content) !== content || content.type !== type)
      return null;
    request.content = content;
  }
  return request;
};
// node_modules/@openchamber/sdk/dist/service-host.js
var SERVICE_HOST_PATH = "/service/call";
var OPENCHAMBER_HOST_CALLBACK_URL_ENV = "OPENCHAMBER_HOST_CALLBACK_URL";
var SERVICE_HOST_TIMEOUT_MS = 30000;
var SERVICE_SCHEDULE_IDLE_MS = 10 * 60000;
var MENTIONS_IDLE_MS = 10 * 60000;
class ServiceHostError extends Error {
  code;
  status;
  constructor(message, code, status) {
    super(message);
    this.name = "ServiceHostError";
    this.code = code;
    this.status = status;
  }
}
var createServiceHost = ({ env }) => {
  const call = async (method, input) => {
    const base = env[OPENCHAMBER_HOST_CALLBACK_URL_ENV];
    const token = env.OPENCHAMBER_SERVICE_TOKEN;
    if (!base || !token)
      throw new ServiceHostError("This service was not started by OpenChamber.", "HOST_UNAVAILABLE", 0);
    let response;
    try {
      response = await fetch(`${base.replace(/\/+$/, "")}${SERVICE_HOST_PATH}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ method, input }),
        signal: AbortSignal.timeout(SERVICE_HOST_TIMEOUT_MS)
      });
    } catch {
      throw new ServiceHostError("OpenChamber did not answer.", "HOST_UNAVAILABLE", 0);
    }
    const body = await response.json().catch(() => null);
    if (response.ok && body?.result !== undefined)
      return body.result;
    throw new ServiceHostError(body?.error?.message ?? `OpenChamber answered HTTP ${response.status}.`, body?.error?.code ?? "HOST_UNAVAILABLE", response.status);
  };
  return {
    sessions: {
      start: (input) => call("sessions.start", input),
      send: (sessionId, prompt) => call("sessions.send", { sessionId, prompt }),
      retry: (sessionId) => call("sessions.retry", { sessionId }),
      status: (sessionId) => call("sessions.status", { sessionId }),
      lastReply: (sessionId) => call("sessions.lastReply", { sessionId }),
      stop: (sessionId) => call("sessions.stop", { sessionId }),
      answerPermission: (sessionId, requestId, answer) => call("sessions.answerPermission", { sessionId, requestId, ...answer }),
      answerForm: (sessionId, formId, values, message) => call("sessions.answerForm", { sessionId, formId, values, ...message === undefined ? {} : { message } })
    },
    setInstructions: (directory, text) => call("instructions.set", { directory, text }),
    emit: (topic, data) => call("panels.emit", { topic, data }),
    readSettings: () => call("settings.read", {}).then(({ settings }) => settings),
    needsConfiguration: (message) => call("status.set", { needsConfiguration: message }),
    setMark: (target, mark) => call("marks.set", { target, mark })
  };
};
// node_modules/@openchamber/sdk/dist/file-editor.js
var patternExpressions = new Map;
// node_modules/@openchamber/sdk/dist/contract.js
var GUEST_FILE_STAT_KINDS = ["file", "directory", "other", "missing"];
var GUEST_GENERATE_LATE_KEEP_MS = 60 * 60000;
var HOST_REQUEST_ERROR_CODES = [
  "HOST_UNAVAILABLE",
  "HOST_TIMEOUT",
  "HOST_REJECTED",
  "DISCONNECTED",
  "DISABLED",
  "BAD_PATH",
  "NO_INTEGRATION",
  "NO_SERVICE",
  "SERVICE_FAILED",
  "REQUEST_FAILED",
  "RESPONSE_TOO_LARGE",
  "NO_SESSION",
  "SESSION_BUSY",
  "NOT_GRANTED",
  "NO_DIRECTORY",
  "NOT_FOUND",
  "FILE_TOO_LARGE",
  "DENIED",
  "NO_MODEL",
  "MODEL_FAILED",
  "UNSUPPORTED"
];
var SERVICE_STATUS_VALUES = ["stopped", "starting", "ready", "failed"];
var hostRequestErrorCodeSet = new Set(HOST_REQUEST_ERROR_CODES);
var serviceStatusSet = new Set(SERVICE_STATUS_VALUES);
var fileStatKindSet = new Set(GUEST_FILE_STAT_KINDS);
var HOST_PUSH_TYPES = new Set([
  "workspace",
  "shells",
  "ready",
  "directory",
  "session",
  "connection",
  "settings",
  "session-lifecycle",
  "item",
  "resolve",
  "action",
  "service-event",
  "status-control-event",
  "popover-closed",
  "file-open",
  "file-snapshot",
  "file-saved",
  "generate-late",
  "microphone-audio",
  "microphone-ended"
]);
// node_modules/@openchamber/sdk/dist/service-providers.js
var BROWSER_CONTROL_ACTIONS = [
  "browser.open",
  "browser.snapshot",
  "browser.click",
  "browser.type",
  "browser.select",
  "browser.scroll",
  "browser.back",
  "browser.forward",
  "browser.inspect",
  "browser.capture",
  "browser.resize",
  "browser.close"
];
var BROWSER_PROVIDER_IDLE_MS = 10 * 60000;
var CONTROL_ACTIONS = new Set(BROWSER_CONTROL_ACTIONS);
var SOURCE_CONTROL_PROVIDER_IDLE_MS = 10 * 60000;
var NOTIFICATIONS_PROVIDER_IDLE_MS = 10 * 60000;
var TRACKER_PROVIDER_IDLE_MS = 10 * 60000;
var QUOTA_PROVIDER_IDLE_MS = 10 * 60000;
// node_modules/@openchamber/sdk/dist/service-surface.js
var SURFACE_CONTROLLERS = ["none", "agent", "user"];
var CONTROLLERS = new Set(SURFACE_CONTROLLERS);
// shared/settings.ts
var DEFAULT_APPLICATION_ID = "1575533907430871200";
var DEFAULT_IMAGE_BASE_URL = "https://raw.githubusercontent.com/airtaxi/OpenChamber-Discord-RPC/main/assets";
var LANGUAGES = ["en", "ko"];
var VISIBILITIES = ["show", "mask", "hide"];
var VARIABLE_IDS = ["status", "project", "session", "tool", "file", "model", "tokens", "sessions", "branch"];
var UNMASKABLE_VARIABLES = ["status", "tokens", "sessions"];
var TIMER_MODES = ["app", "activity", "turn", "none"];
var TOOL_STYLES = ["category", "name"];
var TOKEN_COUNTS = ["all", "without-cache-reads", "output"];
var countTokens = (usage, mode) => {
  if (mode === "output")
    return usage.output + usage.reasoning;
  const processed = usage.input + usage.output + usage.reasoning + usage.cacheWrite;
  return mode === "all" ? processed + usage.cacheRead : processed;
};
var TEMPLATE_SLOTS = ["details", "state", "largeText", "smallText"];
var PRESETS = {
  minimal: {
    status: "show",
    project: "hide",
    session: "hide",
    tool: "hide",
    file: "hide",
    model: "hide",
    tokens: "hide",
    sessions: "hide",
    branch: "hide"
  },
  status: {
    status: "show",
    project: "mask",
    session: "hide",
    tool: "show",
    file: "mask",
    model: "hide",
    tokens: "hide",
    sessions: "show",
    branch: "hide"
  },
  showcase: {
    status: "show",
    project: "show",
    session: "hide",
    tool: "show",
    file: "show",
    model: "show",
    tokens: "show",
    sessions: "show",
    branch: "show"
  }
};
var DEFAULT_TEMPLATES = {
  en: {
    details: "{status}[ in {project}]",
    state: "[{tool}[ {file}]][ ({sessions})]",
    largeText: "OpenChamber[ | {model}]",
    smallText: "{status}[ | {tokens}]"
  },
  ko: {
    details: "[{project}에서 ]{status}",
    state: "[[{file} ]{tool}][ ({sessions})]",
    largeText: "OpenChamber[ | {model}]",
    smallText: "{status}[ | {tokens}]"
  }
};
var createDefaultSettings = () => ({
  version: 1,
  applicationId: "",
  language: "en",
  visibility: { ...PRESETS.status },
  toolStyle: "category",
  tokenCount: "all",
  templates: { details: null, state: null, largeText: null, smallText: null },
  buttons: [],
  timer: "activity",
  idleClearMinutes: 10,
  hiddenFolders: [],
  hiddenSessions: [],
  imageBaseUrl: "",
  paused: false
});
var pick = (value, allowed, fallback) => typeof value === "string" && allowed.includes(value) ? value : fallback;
var stringList = (value, max) => Array.isArray(value) ? value.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, max) : [];
var isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};
var normalizeSettings = (input) => {
  const defaults = createDefaultSettings();
  if (!input || typeof input !== "object")
    return defaults;
  const raw = input;
  const rawVisibility = raw.visibility && typeof raw.visibility === "object" ? raw.visibility : {};
  const visibility = { ...defaults.visibility };
  for (const variable of VARIABLE_IDS) {
    let value = pick(rawVisibility[variable], VISIBILITIES, defaults.visibility[variable]);
    if (value === "mask" && UNMASKABLE_VARIABLES.includes(variable))
      value = "show";
    visibility[variable] = value;
  }
  const rawTemplates = raw.templates && typeof raw.templates === "object" ? raw.templates : {};
  const templates = { ...defaults.templates };
  for (const slot of TEMPLATE_SLOTS) {
    const value = rawTemplates[slot];
    templates[slot] = typeof value === "string" && value.trim() ? value.slice(0, 256) : null;
  }
  const buttons = Array.isArray(raw.buttons) ? raw.buttons.map((button) => {
    const item = button ?? {};
    return {
      label: typeof item.label === "string" ? item.label.trim().slice(0, 32) : "",
      url: typeof item.url === "string" ? item.url.trim() : ""
    };
  }).filter((button) => button.label && isHttpsUrl(button.url)).slice(0, 2) : [];
  const applicationId = typeof raw.applicationId === "string" && /^\d{15,22}$/.test(raw.applicationId.trim()) ? raw.applicationId.trim() : "";
  const imageBaseUrl = typeof raw.imageBaseUrl === "string" && isHttpsUrl(raw.imageBaseUrl.trim()) ? raw.imageBaseUrl.trim().replace(/\/+$/, "") : "";
  const idle = typeof raw.idleClearMinutes === "number" && Number.isFinite(raw.idleClearMinutes) ? Math.min(Math.max(Math.round(raw.idleClearMinutes), 0), 1440) : defaults.idleClearMinutes;
  return {
    version: 1,
    applicationId,
    language: pick(raw.language, LANGUAGES, defaults.language),
    visibility,
    toolStyle: pick(raw.toolStyle, TOOL_STYLES, defaults.toolStyle),
    tokenCount: pick(raw.tokenCount, TOKEN_COUNTS, defaults.tokenCount),
    templates,
    buttons,
    timer: pick(raw.timer, TIMER_MODES, defaults.timer),
    idleClearMinutes: idle,
    hiddenFolders: stringList(raw.hiddenFolders, 64),
    hiddenSessions: stringList(raw.hiddenSessions, 500),
    imageBaseUrl,
    paused: raw.paused === true
  };
};
var effectiveApplicationId = (settings) => settings.applicationId || DEFAULT_APPLICATION_ID;
var effectiveImageBaseUrl = (settings) => settings.imageBaseUrl || DEFAULT_IMAGE_BASE_URL;
var effectiveTemplate = (settings, slot) => settings.templates[slot] ?? DEFAULT_TEMPLATES[settings.language][slot];
var normalizeFolder = (path) => path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
var isFolderHidden = (directory, hiddenFolders) => {
  if (!directory)
    return false;
  const target = normalizeFolder(directory);
  return hiddenFolders.some((folder) => {
    const hidden = normalizeFolder(folder);
    return hidden.length > 0 && (target === hidden || target.startsWith(`${hidden}/`));
  });
};

// service/discord-ipc.ts
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
var OP_HANDSHAKE = 0;
var OP_FRAME = 1;
var OP_CLOSE = 2;
var OP_PING = 3;
var OP_PONG = 4;
var CONNECT_TIMEOUT_MS = 3000;
var READY_TIMEOUT_MS = 1e4;
var unixPipeDirectories = () => {
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || "/tmp";
  return [
    base,
    path.join(base, "app", "com.discordapp.Discord"),
    path.join(base, "app", "com.discordapp.DiscordCanary"),
    path.join(base, "snap.discord"),
    path.join(base, "snap.discord-canary"),
    os.tmpdir()
  ];
};
var discordPipeCandidates = (preferred) => {
  const candidates = [];
  if (preferred)
    candidates.push(preferred);
  for (let index = 0;index < 10; index += 1) {
    if (process.platform === "win32") {
      candidates.push(`\\\\?\\pipe\\discord-ipc-${index}`);
    } else {
      for (const directory of unixPipeDirectories())
        candidates.push(path.join(directory, `discord-ipc-${index}`));
    }
  }
  return [...new Set(candidates)];
};
var encode = (opcode, payload) => {
  const json = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.alloc(8);
  header.writeInt32LE(opcode, 0);
  header.writeInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
};
var openSocket = (pipePath) => new Promise((resolve, reject) => {
  const socket = net.createConnection(pipePath);
  const timer = setTimeout(() => {
    socket.destroy();
    reject(new Error("timeout"));
  }, CONNECT_TIMEOUT_MS);
  socket.once("connect", () => {
    clearTimeout(timer);
    resolve(socket);
  });
  socket.once("error", (error) => {
    clearTimeout(timer);
    socket.destroy();
    reject(error);
  });
});

class DiscordIpcClient {
  onStatus;
  socket = null;
  buffer = Buffer.alloc(0);
  applicationId = null;
  preferredPipe;
  desiredActivity = null;
  status = { state: "not-found" };
  connecting = null;
  readyResolver = null;
  constructor(preferredPipe, onStatus) {
    this.onStatus = onStatus;
    this.preferredPipe = preferredPipe;
  }
  getStatus() {
    return this.status;
  }
  async setActivity(applicationId, activity) {
    this.desiredActivity = activity;
    if (this.applicationId !== applicationId) {
      this.applicationId = applicationId;
      this.disconnect(true);
    }
    if (!this.socket) {
      if (!activity)
        return;
      await this.connect();
    }
    this.sendActivity();
  }
  async shutdown() {
    this.desiredActivity = null;
    if (this.socket) {
      this.sendActivity();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    this.disconnect(false);
    this.updateStatus({ state: "not-found" });
  }
  async retry() {
    if (this.socket || !this.desiredActivity || !this.applicationId)
      return;
    await this.connect();
    this.sendActivity();
  }
  updateStatus(status) {
    this.status = status;
    this.onStatus(status);
  }
  connect() {
    if (this.connecting)
      return this.connecting;
    this.connecting = this.establish().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }
  async establish() {
    const applicationId = this.applicationId;
    if (!applicationId)
      return;
    this.updateStatus({ state: "connecting" });
    let socket = null;
    for (const candidate of discordPipeCandidates(this.preferredPipe)) {
      try {
        socket = await openSocket(candidate);
        break;
      } catch {
        socket = null;
      }
    }
    if (!socket) {
      this.updateStatus({ state: "not-found" });
      return;
    }
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    socket.on("data", (chunk) => this.receive(chunk));
    socket.on("close", () => this.handleClose(socket));
    socket.on("error", () => this.handleClose(socket));
    const ready = new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, message: "Discord did not answer the handshake." }), READY_TIMEOUT_MS);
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
      this.updateStatus({ state: "error", message: result.message ?? "Discord refused the connection." });
    }
  }
  receive(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const opcode = this.buffer.readInt32LE(0);
      const length = this.buffer.readInt32LE(4);
      if (this.buffer.length < 8 + length)
        return;
      const body = this.buffer.subarray(8, 8 + length).toString("utf8");
      this.buffer = this.buffer.subarray(8 + length);
      let payload = {};
      try {
        payload = JSON.parse(body);
      } catch {
        continue;
      }
      this.handleFrame(opcode, payload);
    }
  }
  handleFrame(opcode, payload) {
    if (opcode === OP_PING) {
      this.socket?.write(encode(OP_PONG, payload));
      return;
    }
    if (opcode === OP_CLOSE) {
      const message = typeof payload.message === "string" ? payload.message : "Discord closed the connection.";
      this.readyResolver?.(false, message);
      return;
    }
    if (opcode !== OP_FRAME)
      return;
    if (payload.cmd === "DISPATCH" && payload.evt === "READY") {
      const data = payload.data ?? {};
      this.updateStatus({ state: "connected", user: data.user?.global_name ?? data.user?.username ?? null });
      this.readyResolver?.(true);
      return;
    }
    if (payload.evt === "ERROR") {
      const data = payload.data ?? {};
      if (this.readyResolver)
        this.readyResolver(false, data.message);
    }
  }
  sendActivity() {
    if (!this.socket || this.status.state !== "connected")
      return;
    this.socket.write(encode(OP_FRAME, {
      cmd: "SET_ACTIVITY",
      args: { pid: process.pid, activity: this.desiredActivity ?? undefined },
      nonce: randomUUID()
    }));
  }
  handleClose(socket) {
    if (this.socket !== socket)
      return;
    this.socket = null;
    this.readyResolver?.(false, "Discord closed the connection.");
    if (this.status.state === "connected")
      this.updateStatus({ state: "not-found" });
  }
  disconnect(sendClose) {
    const socket = this.socket;
    this.socket = null;
    if (!socket)
      return;
    if (sendClose) {
      try {
        socket.write(encode(OP_CLOSE, {}));
      } catch {}
    }
    socket.destroy();
  }
}

// service/opencode-events.ts
var pendingToolNames = new Map;
var asRecord = (value) => value && typeof value === "object" ? value : {};
var asString = (value) => typeof value === "string" && value ? value : null;
var readUsage = (tokens) => {
  const record = asRecord(tokens);
  const cache = asRecord(record.cache);
  const parts = [record.input, record.output, record.reasoning, cache.read, cache.write];
  if (!parts.some((part) => typeof part === "number"))
    return null;
  const number = (value) => typeof value === "number" ? value : 0;
  return {
    input: number(record.input),
    output: number(record.output),
    reasoning: number(record.reasoning),
    cacheRead: number(cache.read),
    cacheWrite: number(cache.write)
  };
};
var toolFilePath = (input) => asString(input.path) ?? asString(input.filePath) ?? asString(input.file_path);
var applyOpencodeEvent = (tracker, raw) => {
  const event = asRecord(raw);
  const type = asString(event.type);
  const data = asRecord(event.data);
  const locationDirectory = asString(asRecord(event.location).directory);
  if (!type)
    return;
  const sessionId = asString(data.sessionID);
  if (sessionId && locationDirectory)
    tracker.updateInfo(sessionId, { directory: locationDirectory });
  switch (type) {
    case "session.created":
    case "session.updated": {
      const info = asRecord(data.info ?? data);
      const id = asString(info.id) ?? asString(info.sessionID);
      if (!id)
        return;
      tracker.updateInfo(id, {
        parentId: asString(info.parentID),
        directory: asString(info.directory) ?? locationDirectory,
        title: asString(info.title)
      });
      return;
    }
    case "session.deleted": {
      const id = asString(asRecord(data.info).id) ?? sessionId;
      if (id)
        tracker.remove(id);
      return;
    }
    case "session.step.started": {
      if (!sessionId)
        return;
      const modelId = asString(asRecord(data.model).id);
      if (modelId)
        tracker.setModel(sessionId, modelId);
      if (tracker.rootOf(sessionId).phase !== "waiting")
        tracker.setPhase(sessionId, "working");
      return;
    }
    case "session.usage.updated": {
      const usage = readUsage(data.tokens);
      if (sessionId && usage)
        tracker.setSessionTokens(sessionId, usage);
      return;
    }
    case "session.tool.input.started": {
      const callId = asString(data.id);
      const name = asString(data.name);
      if (!callId || !name || !sessionId)
        return;
      pendingToolNames.set(callId, name);
      if (pendingToolNames.size > 200)
        pendingToolNames.delete(pendingToolNames.keys().next().value);
      tracker.setTool(sessionId, name, null);
      return;
    }
    case "session.tool.called": {
      const callId = asString(data.id);
      const name = (callId ? pendingToolNames.get(callId) : undefined) ?? asString(data.name);
      if (callId)
        pendingToolNames.delete(callId);
      if (!sessionId || !name)
        return;
      tracker.setTool(sessionId, name, toolFilePath(asRecord(data.input)));
      return;
    }
    default:
      return;
  }
};

class OpencodeEventStream {
  baseUrl;
  token;
  onEvent;
  onState;
  stopped = false;
  controller = null;
  delayMs = 1000;
  constructor(baseUrl, token, onEvent, onState) {
    this.baseUrl = baseUrl;
    this.token = token;
    this.onEvent = onEvent;
    this.onState = onState;
  }
  start() {
    this.stopped = false;
    this.loop();
  }
  stop() {
    this.stopped = true;
    this.controller?.abort();
  }
  async seedActiveSessions(apply) {
    try {
      const response = await fetch(new URL("/api/session/active", this.baseUrl), {
        headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json" }
      });
      if (!response.ok)
        return;
      const body = await response.json();
      const list = Array.isArray(body) ? body : Object.values(asRecord(body));
      for (const item of list)
        apply(asRecord(item));
    } catch {}
  }
  async loop() {
    while (!this.stopped) {
      this.onState("connecting");
      try {
        await this.readOnce();
        this.delayMs = 1000;
      } catch (error) {
        this.onState("unavailable", error instanceof Error ? error.message : String(error));
        this.delayMs = Math.min(this.delayMs * 2, 30000);
      }
      if (this.stopped)
        return;
      await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    }
  }
  async readOnce() {
    this.controller = new AbortController;
    const response = await fetch(new URL("/api/event", this.baseUrl), {
      headers: { Authorization: `Bearer ${this.token}`, Accept: "text/event-stream" },
      signal: this.controller.signal
    });
    if (!response.ok || !response.body) {
      const detail = await response.text().catch(() => "");
      throw new Error(`status ${response.status} ${detail.slice(0, 500)}`);
    }
    this.onState("connected");
    const decoder = new TextDecoder;
    let pending = "";
    let data = [];
    for await (const chunk of response.body) {
      pending += decoder.decode(chunk, { stream: true });
      let newline = pending.indexOf(`
`);
      while (newline >= 0) {
        const line = pending.slice(0, newline).replace(/\r$/, "");
        pending = pending.slice(newline + 1);
        if (line === "") {
          if (data.length > 0) {
            try {
              this.onEvent(JSON.parse(data.join(`
`)));
            } catch {}
            data = [];
          }
        } else if (line.startsWith("data:")) {
          data.push(line.slice(5).trimStart());
        }
        newline = pending.indexOf(`
`);
      }
    }
  }
}

// service/presence.ts
import fs from "node:fs";
import path2 from "node:path";

// shared/template.ts
var renderTemplate = (template, values) => {
  let index = 0;
  const parse = (inGroup) => {
    let text = "";
    let complete = true;
    while (index < template.length) {
      const character = template[index];
      if (character === "\\" && index + 1 < template.length) {
        text += template[index + 1];
        index += 2;
        continue;
      }
      if (character === "[") {
        index += 1;
        const group = parse(true);
        if (group.complete)
          text += group.text;
        continue;
      }
      if (character === "]" && inGroup) {
        index += 1;
        return { text, complete };
      }
      if (character === "{") {
        const end = template.indexOf("}", index);
        if (end > index) {
          const name = template.slice(index + 1, end).trim();
          const value = values[name] ?? "";
          if (!value)
            complete = false;
          text += value;
          index = end + 1;
          continue;
        }
      }
      text += character;
      index += 1;
    }
    return { text, complete };
  };
  return parse(false).text.replace(/\s+/g, " ").trim();
};

// shared/text.ts
var CATEGORY_BY_TOOL = {
  edit: "editing",
  write: "editing",
  patch: "editing",
  multiedit: "editing",
  apply_patch: "editing",
  read: "reading",
  view: "reading",
  bash: "command",
  shell: "command",
  grep: "searching",
  glob: "searching",
  list: "searching",
  ls: "searching",
  codesearch: "searching",
  lsp: "searching",
  webfetch: "browsing",
  websearch: "browsing",
  task: "delegating",
  todowrite: "planning",
  todoread: "planning",
  question: "asking",
  skill: "skill"
};
var toolCategory = (tool) => CATEGORY_BY_TOOL[tool.toLowerCase()] ?? "other";
var FILE_CATEGORIES = ["editing", "reading"];
var PRESENCE_TEXT = {
  en: {
    phase: { working: "Working", waiting: "Waiting for input", idle: "Idle", failed: "Hit an error" },
    tool: {
      editing: "Editing",
      reading: "Reading",
      command: "Running a command",
      searching: "Searching",
      browsing: "Browsing the web",
      delegating: "Running a subagent",
      planning: "Planning",
      asking: "Asking a question",
      skill: "Loading a skill",
      other: "Using a tool"
    },
    masked: { project: "a project", session: "a session", file: "a file", model: "an AI model", branch: "a branch" },
    sessions: (count) => `${count} sessions`,
    tokens: (formatted) => `${formatted} tokens`
  },
  ko: {
    phase: { working: "작업 중", waiting: "응답 대기 중", idle: "쉬는 중", failed: "오류 발생" },
    tool: {
      editing: "편집 중",
      reading: "읽는 중",
      command: "명령 실행 중",
      searching: "검색 중",
      browsing: "웹 탐색 중",
      delegating: "서브에이전트 실행 중",
      planning: "계획 정리 중",
      asking: "질문하는 중",
      skill: "스킬 불러오는 중",
      other: "도구 사용 중"
    },
    masked: { project: "프로젝트", session: "세션", file: "파일", model: "AI 모델", branch: "브랜치" },
    sessions: (count) => `세션 ${count}개`,
    tokens: (formatted) => `${formatted} 토큰`
  }
};
var formatTokenCount = (value) => {
  if (value >= 1e6)
    return `${(value / 1e6).toFixed(value >= 1e7 ? 0 : 1)}M`;
  if (value >= 1000)
    return `${(value / 1000).toFixed(value >= 1e5 ? 0 : 1)}k`;
  return String(value);
};

// service/presence.ts
var PHASE_PRIORITY = { waiting: 3, working: 2, failed: 1, idle: 0 };
var BRANCH_CACHE_MS = 30000;
var branchCache = new Map;
var readBranch = (directory) => {
  const cached = branchCache.get(directory);
  if (cached && Date.now() - cached.readAt < BRANCH_CACHE_MS)
    return cached.branch;
  let branch = null;
  try {
    let gitDirectory = path2.join(directory, ".git");
    if (fs.statSync(gitDirectory).isFile()) {
      const pointer = fs.readFileSync(gitDirectory, "utf8").match(/^gitdir:\s*(.+)$/m)?.[1]?.trim();
      if (pointer)
        gitDirectory = path2.resolve(directory, pointer);
    }
    const head = fs.readFileSync(path2.join(gitDirectory, "HEAD"), "utf8").trim();
    branch = head.startsWith("ref: refs/heads/") ? head.slice("ref: refs/heads/".length) : null;
  } catch {
    branch = null;
  }
  branchCache.set(directory, { branch, readAt: Date.now() });
  return branch;
};
var folderName = (directory) => {
  if (!directory)
    return null;
  const parts = directory.replace(/\\/g, "/").replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || null;
};
var fileName = (filePath) => {
  if (!filePath)
    return null;
  const parts = filePath.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || null;
};
var fitDiscordText = (value) => {
  const text = value.trim();
  if (!text)
    return;
  const padded = text.length < 2 ? `${text} ` : text;
  return padded.length > 128 ? `${padded.slice(0, 127)}…` : padded;
};
var isVisible = (session, settings) => !session.parentId && !settings.hiddenSessions.includes(session.id) && !isFolderHidden(session.directory, settings.hiddenFolders);
var buildPresence = ({ settings, tracker, serviceStartedAt, activityStartedAt, now }) => {
  const text = PRESENCE_TEXT[settings.language];
  const visible = tracker.all().filter((session) => isVisible(session, settings));
  const running = visible.filter((session) => session.phase === "working" || session.phase === "waiting");
  const focus = [...visible].sort((a, b) => PHASE_PRIORITY[b.phase] - PHASE_PRIORITY[a.phase] || b.lastActivityAt - a.lastActivityAt)[0];
  const latest = [...visible].sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0];
  let phase = "idle";
  if (running.some((session) => session.phase === "waiting"))
    phase = "waiting";
  else if (running.length > 0)
    phase = "working";
  else if (latest?.phase === "failed")
    phase = "failed";
  const subject = running.length > 0 ? focus : latest;
  const lastActivityAt = Math.max(serviceStartedAt, ...visible.map((session) => session.lastActivityAt));
  const visibility = settings.visibility;
  const value = (variable, real, masked) => {
    if (!real)
      return "";
    if (visibility[variable] === "hide")
      return "";
    if (visibility[variable] === "mask")
      return masked ?? "";
    return real;
  };
  const category = subject?.tool ? toolCategory(subject.tool) : null;
  const toolLabel = subject?.tool && category ? settings.toolStyle === "name" ? subject.tool : text.tool[category] : null;
  const file = category && FILE_CATEGORIES.includes(category) ? fileName(subject?.filePath ?? null) : null;
  const tokens = subject ? tracker.totalTokens(subject.id, settings.tokenCount) : 0;
  const branch = subject?.directory && visibility.branch !== "hide" ? readBranch(subject.directory) : null;
  const values = {
    status: value("status", text.phase[phase], null),
    project: value("project", folderName(subject?.directory ?? null), text.masked.project),
    session: value("session", subject?.title ?? null, text.masked.session),
    tool: value("tool", running.length > 0 ? toolLabel : null, text.tool.other),
    file: value("file", running.length > 0 ? file : null, text.masked.file),
    model: value("model", subject?.model ?? null, text.masked.model),
    tokens: value("tokens", tokens > 0 ? text.tokens(formatTokenCount(tokens)) : null, null),
    sessions: value("sessions", running.length > 1 ? text.sessions(running.length) : null, null),
    branch: value("branch", branch, text.masked.branch)
  };
  const render = (slot) => renderTemplate(effectiveTemplate(settings, slot), values);
  const details = render("details");
  const state = render("state");
  const largeText = render("largeText");
  const smallText = render("smallText");
  let startedAt = null;
  if (settings.timer === "app")
    startedAt = serviceStartedAt;
  else if (settings.timer === "activity")
    startedAt = activityStartedAt;
  else if (settings.timer === "turn")
    startedAt = running.length > 0 ? focus?.turnStartedAt ?? null : null;
  const idleLimitMs = settings.idleClearMinutes * 60000;
  const cleared = settings.paused || phase === "idle" && idleLimitMs > 0 && now - lastActivityAt >= idleLimitMs;
  const snapshot = {
    details: details || null,
    state: state || null,
    largeText: largeText || null,
    smallText: smallText || null,
    phase,
    startedAt,
    buttons: settings.buttons,
    cleared
  };
  if (cleared)
    return { snapshot, activity: null, lastActivityAt };
  const imageBase = effectiveImageBaseUrl(settings);
  const activity = {
    type: 0,
    details: fitDiscordText(details),
    state: fitDiscordText(state),
    timestamps: startedAt ? { start: startedAt } : undefined,
    assets: {
      large_image: `${imageBase}/logo.png`,
      large_text: fitDiscordText(largeText),
      small_image: `${imageBase}/${phase}.png`,
      small_text: fitDiscordText(smallText)
    },
    buttons: settings.buttons.length > 0 ? settings.buttons : undefined
  };
  return { snapshot, activity, lastActivityAt };
};

// service/sessions.ts
class SessionTracker {
  onChange;
  sessions = new Map;
  constructor(onChange) {
    this.onChange = onChange;
  }
  get(id) {
    return this.sessions.get(id);
  }
  all() {
    return [...this.sessions.values()];
  }
  rootOf(id) {
    let session = this.ensure(id);
    const seen = new Set;
    while (session.parentId && !seen.has(session.id)) {
      seen.add(session.id);
      session = this.ensure(session.parentId);
    }
    return session;
  }
  ensure(id) {
    let session = this.sessions.get(id);
    if (!session) {
      session = {
        id,
        parentId: null,
        directory: null,
        title: null,
        phase: "idle",
        turnStartedAt: null,
        lastActivityAt: Date.now(),
        tool: null,
        filePath: null,
        model: null,
        reportedTokens: null
      };
      this.sessions.set(id, session);
    }
    return session;
  }
  updateInfo(id, info) {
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
    if (changed)
      this.onChange();
  }
  setPhase(id, phase, at = Date.now()) {
    const session = this.ensure(id);
    if (session.parentId) {
      if (phase === "working" || phase === "waiting")
        this.setPhase(this.rootOf(id).id, phase, at);
      return;
    }
    const wasRunning = session.phase === "working" || session.phase === "waiting";
    const running = phase === "working" || phase === "waiting";
    if (session.phase === phase && running === wasRunning) {
      session.lastActivityAt = Math.max(session.lastActivityAt, at);
      return;
    }
    if (running && !wasRunning)
      session.turnStartedAt = at;
    if (!running) {
      session.turnStartedAt = null;
      session.tool = null;
      session.filePath = null;
    }
    session.phase = phase;
    session.lastActivityAt = at;
    this.onChange();
  }
  setTool(id, tool, filePath) {
    const root = this.rootOf(id);
    if (root.tool === tool && root.filePath === filePath)
      return;
    root.tool = tool;
    root.filePath = filePath;
    root.lastActivityAt = Date.now();
    if (root.phase === "idle" || root.phase === "failed") {
      root.phase = "working";
      root.turnStartedAt = Date.now();
    }
    this.onChange();
  }
  setModel(id, model) {
    const session = this.ensure(id);
    if (session.model === model)
      return;
    session.model = model;
    this.onChange();
  }
  setSessionTokens(id, usage) {
    const session = this.ensure(id);
    if (session.reportedTokens && JSON.stringify(session.reportedTokens) === JSON.stringify(usage))
      return;
    session.reportedTokens = usage;
    this.onChange();
  }
  totalTokens(rootId, mode) {
    let total = 0;
    for (const session of [...this.sessions.values()]) {
      if (!session.reportedTokens)
        continue;
      if (session.id !== rootId && this.rootOf(session.id).id !== rootId)
        continue;
      total += countTokens(session.reportedTokens, mode);
    }
    return total;
  }
  remove(id) {
    if (this.sessions.delete(id))
      this.onChange();
  }
}

// service/status-view.ts
var STRINGS = {
  en: {
    discord: "Discord",
    connected: "Connected",
    connecting: "Connecting",
    notFound: "Not running",
    paused: "Paused",
    error: "Error",
    show: "Show on Discord",
    retry: "Retry",
    showing: "Showing",
    cleared: "Nothing is shown while you are away.",
    notFoundHint: "Open the Discord desktop app on this computer. It is checked again every 15 seconds."
  },
  ko: {
    discord: "Discord",
    connected: "연결됨",
    connecting: "연결 중",
    notFound: "실행 중이 아님",
    paused: "일시 정지됨",
    error: "오류",
    show: "Discord에 표시",
    retry: "다시 시도",
    showing: "표시 중",
    cleared: "자리를 비운 동안에는 아무것도 표시하지 않습니다.",
    notFoundHint: "이 컴퓨터에서 Discord 데스크톱 앱을 실행해 주세요. 15초마다 다시 확인합니다."
  }
};
var statusControlAction = (control) => {
  if (control.id === "show")
    return control.value === "off" ? "pause" : "resume";
  if (control.id === "retry")
    return "reconnect";
  return null;
};
var readStatusView = (state, korean) => {
  const text = korean ? STRINGS.ko : STRINGS.en;
  const { discord, presence } = state;
  const label = {
    connected: [text.connected, "success"],
    connecting: [text.connecting, "info"],
    "not-found": [text.notFound, "muted"],
    error: [text.error, "error"],
    paused: [text.paused, "muted"]
  };
  const [value, tone] = label[discord.state];
  const rows = [
    {
      kind: "line",
      id: "discord",
      label: text.discord,
      icon: "discord-line",
      dot: tone,
      value: discord.state === "connected" && discord.message ? `${value} (${discord.message})` : value,
      valueTone: tone === "success" ? "default" : tone,
      actions: [
        { kind: "switch", id: "show", label: text.show, checked: discord.state !== "paused" },
        ...discord.state === "not-found" || discord.state === "error" ? [{ kind: "button", id: "retry", label: text.retry, variant: "outline" }] : []
      ]
    }
  ];
  if (discord.state === "error" && discord.message) {
    rows.push({ kind: "note", id: "error", text: discord.message, tone: "error" });
  } else if (discord.state === "not-found") {
    rows.push({ kind: "note", id: "hint", text: text.notFoundHint, tone: "muted" });
  }
  if (discord.state !== "paused") {
    if (presence.cleared) {
      rows.push({ kind: "note", id: "cleared", text: text.cleared, tone: "muted" });
    } else {
      const lines = [presence.details, presence.state].filter(Boolean).join(" / ");
      if (lines) {
        rows.push({ kind: "line", id: "showing", label: text.showing, content: { kind: "text", text: lines } });
      }
    }
  }
  return { rows };
};

// service/main.ts
var env = process.env;
var token = env.OPENCHAMBER_SERVICE_TOKEN ?? "";
var port = Number(env.OPENCHAMBER_SERVICE_PORT);
var dataDirectory = env.OPENCHAMBER_SERVICE_DATA_DIR || path3.join(os2.homedir(), ".openchamber-discord-rpc");
var settingsPath = path3.join(dataDirectory, "settings.json");
var TICK_MS = 15000;
var RETRY_MS = 15000;
var host = (() => {
  try {
    return createServiceHost({ env });
  } catch {
    return null;
  }
})();
var loadSettings = () => {
  try {
    return normalizeSettings(JSON.parse(fs2.readFileSync(settingsPath, "utf8")));
  } catch {
    return normalizeSettings(null);
  }
};
var settings = loadSettings();
var saveSettings = () => {
  fs2.mkdirSync(dataDirectory, { recursive: true });
  const temporary = `${settingsPath}.tmp`;
  fs2.writeFileSync(temporary, JSON.stringify(settings, null, 2));
  fs2.renameSync(temporary, settingsPath);
};
var preferredPipe = (() => {
  try {
    const sockets = JSON.parse(env.OPENCHAMBER_SERVICE_SOCKETS ?? "{}");
    return sockets.discord ?? null;
  } catch {
    return null;
  }
})();
var serviceStartedAt = Date.now();
var activityStartedAt = null;
var opencodeState = env.OPENCHAMBER_OPENCODE_URL ? "connecting" : "unavailable";
var discordStatus = { state: "not-found" };
var lastResult = null;
var lastSentActivity = "";
var lastEmitted = "";
var debugLogPath = path3.join(dataDirectory, "events.log");
var debugEnabled = fs2.existsSync(path3.join(dataDirectory, "debug-events"));
var debugLines = 0;
var debugLog = (line) => {
  if (!debugEnabled || debugLines >= 1000)
    return;
  debugLines += 1;
  try {
    fs2.appendFileSync(debugLogPath, `${new Date().toISOString()} ${line.slice(0, 4000)}
`);
  } catch {}
};
var discord = new DiscordIpcClient(preferredPipe, (status) => {
  discordStatus = status;
  if (status.state === "connected")
    lastSentActivity = "";
  publish();
});
var tracker = new SessionTracker(() => schedule());
var discordConnectionState = () => {
  if (settings.paused)
    return { state: "paused", message: null };
  switch (discordStatus.state) {
    case "connected":
      return { state: "connected", message: discordStatus.user };
    case "error":
      return { state: "error", message: discordStatus.message };
    default:
      return { state: discordStatus.state, message: null };
  }
};
var currentState = () => {
  const result = lastResult ?? compute();
  return { settings, discord: discordConnectionState(), presence: result.snapshot, opencode: opencodeState };
};
var compute = () => {
  const now = Date.now();
  const draft = buildPresence({ settings, tracker, serviceStartedAt, activityStartedAt, now });
  if (draft.activity && activityStartedAt === null) {
    activityStartedAt = now;
    return buildPresence({ settings, tracker, serviceStartedAt, activityStartedAt, now });
  }
  if (!draft.activity)
    activityStartedAt = null;
  return draft;
};
var publish = () => {
  if (!host)
    return;
  const state = currentState();
  const serialized = JSON.stringify(state);
  if (serialized === lastEmitted)
    return;
  lastEmitted = serialized;
  host.emit("state", state).catch(() => {
    return;
  });
};
var pending = null;
var update = () => {
  lastResult = compute();
  const activity = lastResult.activity;
  const serialized = JSON.stringify(activity);
  if (serialized !== lastSentActivity) {
    lastSentActivity = serialized;
    debugLog(`[activity] ${serialized}`);
    discord.setActivity(effectiveApplicationId(settings), activity).catch(() => {
      return;
    });
  }
  publish();
};
var schedule = () => {
  if (pending)
    return;
  pending = setTimeout(() => {
    pending = null;
    update();
  }, 500);
};
setInterval(update, TICK_MS);
setInterval(() => {
  if (!settings.paused)
    discord.retry().catch(() => {
      return;
    });
}, RETRY_MS);
if (env.OPENCHAMBER_OPENCODE_URL && token) {
  const stream = new OpencodeEventStream(env.OPENCHAMBER_OPENCODE_URL, token, (event) => {
    debugLog(JSON.stringify(event));
    applyOpencodeEvent(tracker, event);
  }, (state, detail) => {
    debugLog(`[stream] ${state}${detail ? ` ${detail}` : ""}`);
    opencodeState = state;
    publish();
  });
  stream.seedActiveSessions((session) => {
    const id = typeof session.id === "string" ? session.id : null;
    if (!id)
      return;
    tracker.updateInfo(id, {
      parentId: typeof session.parentID === "string" ? session.parentID : null,
      directory: typeof session.directory === "string" ? session.directory : null,
      title: typeof session.title === "string" ? session.title : null
    });
    tracker.setPhase(id, "working");
  });
  stream.start();
}
var handleSessionEvent = (body) => {
  const request = readSessionEventRequest(body);
  if (!request)
    return;
  const { event } = request;
  const id = event.session.id;
  tracker.updateInfo(id, { parentId: event.session.parentId, directory: event.project.directory });
  switch (event.type) {
    case "turn-started":
      tracker.setPhase(id, "working", event.at);
      break;
    case "turn-finished":
      tracker.setPhase(id, "idle", event.at);
      break;
    case "turn-failed":
      tracker.setPhase(id, "failed", event.at);
      break;
    case "permission-asked":
    case "question-asked":
      tracker.setPhase(id, "waiting", event.at);
      break;
    case "session-archived":
    case "session-deleted":
      tracker.remove(id);
      break;
    default:
      break;
  }
};
var applySettings = (next) => {
  settings = next;
  saveSettings();
  if (settings.paused)
    lastSentActivity = "";
  update();
};
var toggleHiddenSession = (sessionId) => {
  const hidden = settings.hiddenSessions.includes(sessionId);
  applySettings(normalizeSettings({
    ...settings,
    hiddenSessions: hidden ? settings.hiddenSessions.filter((id) => id !== sessionId) : [...settings.hiddenSessions, sessionId]
  }));
  return !hidden;
};
var route = async (method, url, body) => {
  const pathname = url.pathname;
  if (pathname === "/health")
    return { status: 200, body: {} };
  if (pathname === SESSION_EVENTS_PATH && method === "POST") {
    handleSessionEvent(body);
    return { status: 200, body: { ok: true } };
  }
  if (pathname === "/state" && method === "GET")
    return { status: 200, body: currentState() };
  if (pathname === "/settings" && method === "PUT") {
    applySettings(normalizeSettings(JSON.parse(body || "{}")));
    return { status: 200, body: currentState() };
  }
  if (pathname === "/hidden-session" && method === "POST") {
    const { sessionId } = JSON.parse(body || "{}");
    if (typeof sessionId !== "string" || !sessionId)
      return { status: 400, body: { message: "sessionId is required" } };
    return { status: 200, body: { hidden: toggleHiddenSession(sessionId) } };
  }
  if (pathname === "/reconnect" && method === "POST") {
    lastSentActivity = "";
    await discord.shutdown();
    update();
    return { status: 200, body: currentState() };
  }
  if (pathname === "/status") {
    const korean = (url.searchParams.get("locale") ?? "").toLowerCase().startsWith("ko");
    if (method === "GET")
      return { status: 200, body: readStatusView(currentState(), korean) };
    if (method === "POST") {
      const control = JSON.parse(body || "{}");
      const action = statusControlAction(control);
      if (action === "pause")
        applySettings({ ...settings, paused: true });
      if (action === "resume")
        applySettings({ ...settings, paused: false });
      if (action === "reconnect") {
        lastSentActivity = "";
        await discord.shutdown();
        update();
      }
      return { status: 200, body: {} };
    }
  }
  return { status: 404, body: {} };
};
var server = http.createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) {
    response.writeHead(401).end();
    return;
  }
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  let body = "";
  request.on("data", (chunk) => {
    body += chunk;
  });
  request.on("end", () => {
    route(request.method ?? "GET", url, body).then((reply) => {
      response.writeHead(reply.status, { "Content-Type": "application/json" }).end(JSON.stringify(reply.body));
    }, (error) => {
      const message = error instanceof Error ? error.message : "Request failed";
      response.writeHead(500, { "Content-Type": "application/json" }).end(JSON.stringify({ message }));
    });
  });
});
server.listen(port, "127.0.0.1", () => update());
var shutdown = () => {
  discord.shutdown().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
