export const DEFAULT_APPLICATION_ID = '1575533907430871200';
export const DEFAULT_IMAGE_BASE_URL = 'https://raw.githubusercontent.com/airtaxi/OpenChamber-Discord-RPC/main/assets';

export const LANGUAGES = ['en', 'ko'] as const;
export type Language = (typeof LANGUAGES)[number];

export const VISIBILITIES = ['show', 'mask', 'hide'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const VARIABLE_IDS = ['status', 'project', 'session', 'tool', 'file', 'model', 'tokens', 'sessions', 'branch'] as const;
export type VariableId = (typeof VARIABLE_IDS)[number];

/** Variables whose values are counts or states, so they can only be shown or hidden. */
export const UNMASKABLE_VARIABLES: readonly VariableId[] = ['status', 'tokens', 'sessions'];

export const PRESET_IDS = ['minimal', 'status', 'showcase'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const TIMER_MODES = ['app', 'activity', 'turn', 'none'] as const;
export type TimerMode = (typeof TIMER_MODES)[number];

export const TOOL_STYLES = ['category', 'name'] as const;
export type ToolStyle = (typeof TOOL_STYLES)[number];

export const TOKEN_COUNTS = ['all', 'without-cache-reads', 'output'] as const;
export type TokenCount = (typeof TOKEN_COUNTS)[number];

/** A session's cumulative token usage as OpenCode reports it. */
export type TokenUsage = { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number };

/**
 * Totals token usage for display: `all` counts everything, including cached
 * context read again on every step; `without-cache-reads` leaves those out;
 * `output` counts only generated and reasoning tokens.
 */
export const countTokens = (usage: TokenUsage, mode: TokenCount): number => {
  if (mode === 'output') return usage.output + usage.reasoning;
  const processed = usage.input + usage.output + usage.reasoning + usage.cacheWrite;
  return mode === 'all' ? processed + usage.cacheRead : processed;
};

export const TEMPLATE_SLOTS = ['details', 'state', 'largeText', 'smallText'] as const;
export type TemplateSlot = (typeof TEMPLATE_SLOTS)[number];

export const IDLE_CLEAR_PRESETS = [5, 10, 30, 0] as const;

export type PresenceButton = { label: string; url: string };

export type Settings = {
  version: 1;
  applicationId: string;
  language: Language;
  visibility: Record<VariableId, Visibility>;
  toolStyle: ToolStyle;
  tokenCount: TokenCount;
  templates: Record<TemplateSlot, string | null>;
  buttons: PresenceButton[];
  timer: TimerMode;
  idleClearMinutes: number;
  hiddenFolders: string[];
  hiddenSessions: string[];
  imageBaseUrl: string;
  paused: boolean;
};

export const PRESETS: Record<PresetId, Record<VariableId, Visibility>> = {
  minimal: {
    status: 'show', project: 'hide', session: 'hide', tool: 'hide', file: 'hide',
    model: 'hide', tokens: 'hide', sessions: 'hide', branch: 'hide',
  },
  status: {
    status: 'show', project: 'mask', session: 'hide', tool: 'show', file: 'mask',
    model: 'hide', tokens: 'hide', sessions: 'show', branch: 'hide',
  },
  showcase: {
    status: 'show', project: 'show', session: 'hide', tool: 'show', file: 'show',
    model: 'show', tokens: 'show', sessions: 'show', branch: 'show',
  },
};

export const DEFAULT_TEMPLATES: Record<Language, Record<TemplateSlot, string>> = {
  en: {
    details: '{status}[ in {project}]',
    state: '[{tool}[ {file}]][ ({sessions})]',
    largeText: 'OpenChamber[ | {model}]',
    smallText: '{status}[ | {tokens}]',
  },
  ko: {
    details: '[{project}에서 ]{status}',
    state: '[[{file} ]{tool}][ ({sessions})]',
    largeText: 'OpenChamber[ | {model}]',
    smallText: '{status}[ | {tokens}]',
  },
};

export const createDefaultSettings = (): Settings => ({
  version: 1,
  applicationId: '',
  language: 'en',
  visibility: { ...PRESETS.status },
  toolStyle: 'category',
  tokenCount: 'all',
  templates: { details: null, state: null, largeText: null, smallText: null },
  buttons: [],
  timer: 'activity',
  idleClearMinutes: 10,
  hiddenFolders: [],
  hiddenSessions: [],
  imageBaseUrl: '',
  paused: false,
});

export const matchingPreset = (visibility: Record<VariableId, Visibility>): PresetId | null => {
  for (const id of PRESET_IDS) {
    if (VARIABLE_IDS.every((variable) => PRESETS[id][variable] === visibility[variable])) return id;
  }
  return null;
};

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

const stringList = (value: unknown, max: number): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, max)
    : [];

const isHttpsUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Normalizes untrusted JSON into complete settings, keeping only valid values. */
export const normalizeSettings = (input: unknown): Settings => {
  const defaults = createDefaultSettings();
  if (!input || typeof input !== 'object') return defaults;
  const raw = input as Record<string, unknown>;

  const rawVisibility = (raw.visibility && typeof raw.visibility === 'object' ? raw.visibility : {}) as Record<string, unknown>;
  const visibility = { ...defaults.visibility };
  for (const variable of VARIABLE_IDS) {
    let value = pick(rawVisibility[variable], VISIBILITIES, defaults.visibility[variable]);
    if (value === 'mask' && UNMASKABLE_VARIABLES.includes(variable)) value = 'show';
    visibility[variable] = value;
  }

  const rawTemplates = (raw.templates && typeof raw.templates === 'object' ? raw.templates : {}) as Record<string, unknown>;
  const templates = { ...defaults.templates };
  for (const slot of TEMPLATE_SLOTS) {
    const value = rawTemplates[slot];
    templates[slot] = typeof value === 'string' && value.trim() ? value.slice(0, 256) : null;
  }

  const buttons = Array.isArray(raw.buttons)
    ? raw.buttons
        .map((button) => {
          const item = (button ?? {}) as Record<string, unknown>;
          return {
            label: typeof item.label === 'string' ? item.label.trim().slice(0, 32) : '',
            url: typeof item.url === 'string' ? item.url.trim() : '',
          };
        })
        .filter((button) => button.label && isHttpsUrl(button.url))
        .slice(0, 2)
    : [];

  const applicationId = typeof raw.applicationId === 'string' && /^\d{15,22}$/.test(raw.applicationId.trim())
    ? raw.applicationId.trim()
    : '';
  const imageBaseUrl = typeof raw.imageBaseUrl === 'string' && isHttpsUrl(raw.imageBaseUrl.trim())
    ? raw.imageBaseUrl.trim().replace(/\/+$/, '')
    : '';
  const idle = typeof raw.idleClearMinutes === 'number' && Number.isFinite(raw.idleClearMinutes)
    ? Math.min(Math.max(Math.round(raw.idleClearMinutes), 0), 1440)
    : defaults.idleClearMinutes;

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
    paused: raw.paused === true,
  };
};

export const effectiveApplicationId = (settings: Settings): string => settings.applicationId || DEFAULT_APPLICATION_ID;
export const effectiveImageBaseUrl = (settings: Settings): string => settings.imageBaseUrl || DEFAULT_IMAGE_BASE_URL;
export const effectiveTemplate = (settings: Settings, slot: TemplateSlot): string =>
  settings.templates[slot] ?? DEFAULT_TEMPLATES[settings.language][slot];

const normalizeFolder = (path: string): string => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** True when the directory equals a hidden folder or sits inside one. */
export const isFolderHidden = (directory: string | null, hiddenFolders: string[]): boolean => {
  if (!directory) return false;
  const target = normalizeFolder(directory);
  return hiddenFolders.some((folder) => {
    const hidden = normalizeFolder(folder);
    return hidden.length > 0 && (target === hidden || target.startsWith(`${hidden}/`));
  });
};

/** What the panel and the status section read from the service. */
export type PresencePhase = 'working' | 'waiting' | 'idle' | 'failed';

export type PresenceSnapshot = {
  details: string | null;
  state: string | null;
  largeText: string | null;
  smallText: string | null;
  phase: PresencePhase;
  startedAt: number | null;
  buttons: PresenceButton[];
  cleared: boolean;
};

export type DiscordConnectionState = 'connecting' | 'connected' | 'not-found' | 'error' | 'paused';

export type ServiceState = {
  settings: Settings;
  discord: { state: DiscordConnectionState; message: string | null };
  presence: PresenceSnapshot;
  opencode: 'connected' | 'connecting' | 'unavailable';
};
