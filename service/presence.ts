import fs from 'node:fs';
import path from 'node:path';
import {
  effectiveImageBaseUrl, effectiveTemplate, isFolderHidden,
  type PresencePhase, type PresenceSnapshot, type Settings, type TemplateSlot, type VariableId,
} from '../shared/settings.ts';
import { renderTemplate } from '../shared/template.ts';
import { FILE_CATEGORIES, PRESENCE_TEXT, formatTokenCount, toolCategory } from '../shared/text.ts';
import type { DiscordActivity } from './discord-ipc.ts';
import type { SessionTracker, TrackedSession } from './sessions.ts';

const PHASE_PRIORITY: Record<PresencePhase, number> = { waiting: 3, working: 2, failed: 1, idle: 0 };
const BRANCH_CACHE_MS = 30000;

const branchCache = new Map<string, { branch: string | null; readAt: number }>();

const readBranch = (directory: string): string | null => {
  const cached = branchCache.get(directory);
  if (cached && Date.now() - cached.readAt < BRANCH_CACHE_MS) return cached.branch;
  let branch: string | null = null;
  try {
    let gitDirectory = path.join(directory, '.git');
    if (fs.statSync(gitDirectory).isFile()) {
      const pointer = fs.readFileSync(gitDirectory, 'utf8').match(/^gitdir:\s*(.+)$/m)?.[1]?.trim();
      if (pointer) gitDirectory = path.resolve(directory, pointer);
    }
    const head = fs.readFileSync(path.join(gitDirectory, 'HEAD'), 'utf8').trim();
    branch = head.startsWith('ref: refs/heads/') ? head.slice('ref: refs/heads/'.length) : null;
  } catch {
    branch = null;
  }
  branchCache.set(directory, { branch, readAt: Date.now() });
  return branch;
};

const folderName = (directory: string | null): string | null => {
  if (!directory) return null;
  const parts = directory.replace(/\\/g, '/').replace(/\/+$/, '').split('/');
  return parts[parts.length - 1] || null;
};

const fileName = (filePath: string | null): string | null => {
  if (!filePath) return null;
  const parts = filePath.replace(/\\/g, '/').split('/');
  return parts[parts.length - 1] || null;
};

const fitDiscordText = (value: string): string | undefined => {
  const text = value.trim();
  if (!text) return undefined;
  const padded = text.length < 2 ? `${text} ` : text;
  return padded.length > 128 ? `${padded.slice(0, 127)}…` : padded;
};

export type PresenceInput = {
  settings: Settings;
  tracker: SessionTracker;
  serviceStartedAt: number;
  activityStartedAt: number | null;
  now: number;
};

export type PresenceResult = {
  snapshot: PresenceSnapshot;
  activity: DiscordActivity | null;
  lastActivityAt: number;
};

const isVisible = (session: TrackedSession, settings: Settings): boolean =>
  !session.parentId
  && !settings.hiddenSessions.includes(session.id)
  && !isFolderHidden(session.directory, settings.hiddenFolders);

/** Builds what Discord should show from the tracked sessions and the settings. */
export const buildPresence = ({ settings, tracker, serviceStartedAt, activityStartedAt, now }: PresenceInput): PresenceResult => {
  const text = PRESENCE_TEXT[settings.language];
  const visible = tracker.all().filter((session) => isVisible(session, settings));
  const running = visible.filter((session) => session.phase === 'working' || session.phase === 'waiting');

  const focus = [...visible].sort((a, b) =>
    PHASE_PRIORITY[b.phase] - PHASE_PRIORITY[a.phase] || b.lastActivityAt - a.lastActivityAt)[0];
  const latest = [...visible].sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0];

  let phase: PresencePhase = 'idle';
  if (running.some((session) => session.phase === 'waiting')) phase = 'waiting';
  else if (running.length > 0) phase = 'working';
  else if (latest?.phase === 'failed') phase = 'failed';

  const subject = running.length > 0 ? focus : latest;
  const lastActivityAt = Math.max(serviceStartedAt, ...visible.map((session) => session.lastActivityAt));

  const visibility = settings.visibility;
  const value = (variable: VariableId, real: string | null, masked: string | null): string => {
    if (!real) return '';
    if (visibility[variable] === 'hide') return '';
    if (visibility[variable] === 'mask') return masked ?? '';
    return real;
  };

  const category = subject?.tool ? toolCategory(subject.tool) : null;
  const toolLabel = subject?.tool && category
    ? settings.toolStyle === 'name' ? subject.tool : text.tool[category]
    : null;
  const file = category && FILE_CATEGORIES.includes(category) ? fileName(subject?.filePath ?? null) : null;
  const tokens = subject ? tracker.totalTokens(subject.id, settings.tokenCount) : 0;
  const branch = subject?.directory && visibility.branch !== 'hide' ? readBranch(subject.directory) : null;

  const values: Record<VariableId, string> = {
    status: value('status', text.phase[phase], null),
    project: value('project', folderName(subject?.directory ?? null), text.masked.project),
    session: value('session', subject?.title ?? null, text.masked.session),
    tool: value('tool', running.length > 0 ? toolLabel : null, text.tool.other),
    file: value('file', running.length > 0 ? file : null, text.masked.file),
    model: value('model', subject?.model ?? null, text.masked.model),
    tokens: value('tokens', tokens > 0 ? text.tokens(formatTokenCount(tokens)) : null, null),
    sessions: value('sessions', running.length > 1 ? text.sessions(running.length) : null, null),
    branch: value('branch', branch, text.masked.branch),
  };

  const render = (slot: TemplateSlot): string => renderTemplate(effectiveTemplate(settings, slot), values);
  const details = render('details');
  const state = render('state');
  const largeText = render('largeText');
  const smallText = render('smallText');

  let startedAt: number | null = null;
  if (settings.timer === 'app') startedAt = serviceStartedAt;
  else if (settings.timer === 'activity') startedAt = activityStartedAt;
  else if (settings.timer === 'turn') startedAt = running.length > 0 ? focus?.turnStartedAt ?? null : null;

  const idleLimitMs = settings.idleClearMinutes * 60000;
  const cleared = settings.paused
    || (phase === 'idle' && idleLimitMs > 0 && now - lastActivityAt >= idleLimitMs);

  const snapshot: PresenceSnapshot = {
    details: details || null,
    state: state || null,
    largeText: largeText || null,
    smallText: smallText || null,
    phase,
    startedAt,
    buttons: settings.buttons,
    cleared,
  };

  if (cleared) return { snapshot, activity: null, lastActivityAt };

  const imageBase = effectiveImageBaseUrl(settings);
  const activity: DiscordActivity = {
    type: 0,
    details: fitDiscordText(details),
    state: fitDiscordText(state),
    timestamps: startedAt ? { start: startedAt } : undefined,
    assets: {
      large_image: `${imageBase}/logo.png`,
      large_text: fitDiscordText(largeText),
      small_image: `${imageBase}/${phase}.png`,
      small_text: fitDiscordText(smallText),
    },
    buttons: settings.buttons.length > 0 ? settings.buttons : undefined,
  };
  return { snapshot, activity, lastActivityAt };
};
