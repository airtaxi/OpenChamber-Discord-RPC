import { connectHost } from '@openchamber/sdk';
import {
  applyHostReady, mountButton, mountEmpty, mountSelect, mountSwitch, mountTabs, mountTextField,
  type SelectHandle, type TextFieldHandle,
} from '@openchamber/sdk/ui';
import {
  DEFAULT_APPLICATION_ID, DEFAULT_IMAGE_BASE_URL, DEFAULT_TEMPLATES, IDLE_CLEAR_PRESETS, PRESETS, PRESET_IDS,
  TEMPLATE_SLOTS, TIMER_MODES, TOKEN_COUNTS, TOOL_STYLES, UNMASKABLE_VARIABLES, VARIABLE_IDS, VISIBILITIES,
  matchingPreset, normalizeSettings,
  type PresenceButton, type PresetId, type ServiceState, type Settings, type TimerMode, type TokenCount, type ToolStyle,
  type VariableId, type Visibility,
} from '../shared/settings.ts';
import { stringsFor, type PanelStrings } from './strings.ts';

const host = connectHost();
const root = document.querySelector<HTMLElement>('#root')!;

let strings: PanelStrings = stringsFor(undefined);
let directory: string | null = null;
let state: ServiceState | null = null;
let settings: Settings = normalizeSettings(null);
let saving = 0;
let mounted = false;

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, parent?: Element): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  parent?.appendChild(node);
  return node;
};

const readState = async (): Promise<ServiceState> => {
  const response = await host.serviceRequest({ method: 'GET', path: '/state' });
  if (response.status !== 200) throw new Error(String(response.status));
  return JSON.parse(response.body) as ServiceState;
};

let pendingSave: ReturnType<typeof setTimeout> | null = null;

const persist = async (): Promise<void> => {
  saving += 1;
  try {
    const response = await host.serviceRequest({ method: 'PUT', path: '/settings', body: JSON.stringify(settings) });
    if (response.status !== 200) throw new Error(String(response.status));
    receive(JSON.parse(response.body) as ServiceState);
  } catch {
    await host.toast({ kind: 'error', message: strings.saveFailed });
  } finally {
    saving -= 1;
  }
};

/** Stores a change locally and sends it to the service, at once or after typing stops. */
const save = (patch: Partial<Settings>, debounce = false): void => {
  settings = { ...settings, ...patch };
  if (pendingSave) clearTimeout(pendingSave);
  pendingSave = setTimeout(() => {
    pendingSave = null;
    void persist();
  }, debounce ? 500 : 0);
};

/* Preview */

type Preview = {
  update: (next: ServiceState) => void;
};

const formatElapsed = (milliseconds: number): string => {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
};

const mountPreview = (parent: HTMLElement): Preview => {
  const card = element('section', 'preview', parent);
  const art = element('div', 'preview-art', card);
  const logo = element('img', 'preview-logo', art);
  logo.src = '../assets/logo.png';
  logo.alt = '';
  const badge = element('img', 'preview-badge', art);
  badge.alt = '';

  const body = element('div', 'preview-body', card);
  const name = element('div', 'preview-name', body);
  name.textContent = 'OpenChamber';
  const details = element('div', 'preview-line', body);
  const stateLine = element('div', 'preview-line', body);
  const elapsed = element('div', 'preview-line preview-elapsed', body);
  const buttons = element('div', 'preview-buttons', body);
  const empty = element('p', 'preview-empty', parent);

  let startedAt: number | null = null;
  const tick = () => {
    elapsed.textContent = startedAt ? strings.elapsed(formatElapsed(Date.now() - startedAt)) : '';
    elapsed.hidden = !startedAt;
  };
  setInterval(tick, 1000);

  return {
    update(next) {
      const { presence, discord } = next;
      const hidden = presence.cleared;
      card.hidden = hidden;
      empty.hidden = !hidden;
      empty.textContent = discord.state === 'paused' ? strings.previewPaused : strings.previewCleared;
      if (hidden) return;

      badge.src = `../assets/${presence.phase}.png`;
      badge.title = presence.smallText ?? strings.phase[presence.phase];
      logo.title = presence.largeText ?? '';
      details.textContent = presence.details ?? '';
      details.hidden = !presence.details;
      stateLine.textContent = presence.state ?? '';
      stateLine.hidden = !presence.state;
      startedAt = presence.startedAt;
      tick();

      buttons.replaceChildren();
      for (const button of presence.buttons) {
        const item = element('span', 'preview-button', buttons);
        item.textContent = button.label;
      }
      buttons.hidden = presence.buttons.length === 0;
    },
  };
};

/* Connection line */

const mountConnection = (parent: HTMLElement) => {
  const row = element('div', 'connection', parent);
  const dot = element('span', 'connection-dot', row);
  const label = element('span', 'connection-label', row);
  const toggleRoot = element('div', 'connection-toggle', row);
  const retryRoot = element('div', '', row);
  const note = element('p', 'note', parent);

  const toggle = mountSwitch(toggleRoot, {
    label: strings.showOnDiscord,
    checked: !settings.paused,
    onChange: (checked) => {
      toggle.update({ checked });
      save({ paused: !checked });
    },
  });
  mountButton(retryRoot, {
    label: strings.reconnect,
    variant: 'outline',
    size: 'sm',
    onClick: () => {
      void host.serviceRequest({ method: 'POST', path: '/reconnect', body: '{}' }).then((response) => {
        if (response.status === 200) receive(JSON.parse(response.body) as ServiceState);
      });
    },
  });

  return {
    update(next: ServiceState) {
      const { discord } = next;
      dot.dataset.state = discord.state;
      label.textContent = discord.state === 'connected' && discord.message
        ? strings.connectedAs(discord.message)
        : strings.connection[discord.state];
      retryRoot.hidden = discord.state !== 'not-found' && discord.state !== 'error';
      toggle.update({ checked: !next.settings.paused });
      const notes: string[] = [];
      if (discord.state === 'error' && discord.message) notes.push(discord.message);
      if (next.opencode === 'unavailable') notes.push(strings.opencodeUnavailable);
      note.textContent = notes.join(' ');
      note.hidden = notes.length === 0;
    },
  };
};

/* Shared field helpers */

const group = (parent: HTMLElement, title: string | null, help?: string): HTMLElement => {
  const section = element('section', 'group', parent);
  if (title) {
    const heading = element('h2', 'group-title', section);
    heading.textContent = title;
  }
  if (help) {
    const text = element('p', 'group-help', section);
    text.textContent = help;
  }
  return section;
};

const selectField = <T extends string>(
  parent: HTMLElement,
  label: string,
  value: T,
  options: Array<{ id: T; label: string }>,
  onChange: (value: T) => void,
): SelectHandle => {
  const handle = mountSelect(element('div', 'field', parent), {
    label,
    value,
    options,
    onChange: (next) => {
      handle.update({ value: next });
      onChange(next as T);
    },
  });
  return handle;
};

/* Display tab */

const mountDisplayTab = (parent: HTMLElement) => {
  const general = group(parent, null);
  const templateFields = new Map<string, TextFieldHandle>();

  const refreshPlaceholders = () => {
    for (const slot of TEMPLATE_SLOTS) {
      templateFields.get(slot)?.update({ placeholder: DEFAULT_TEMPLATES[settings.language][slot] });
    }
  };

  selectField(general, strings.language, settings.language,
    [{ id: 'en', label: strings.languageOptions.en }, { id: 'ko', label: strings.languageOptions.ko }],
    (language) => {
      save({ language });
      refreshPlaceholders();
    });
  selectField<ToolStyle>(general, strings.toolStyle, settings.toolStyle,
    TOOL_STYLES.map((id) => ({ id, label: strings.toolStyleOptions[id] })),
    (toolStyle) => save({ toolStyle }));
  selectField<TokenCount>(general, strings.tokenCount, settings.tokenCount,
    TOKEN_COUNTS.map((id) => ({ id, label: strings.tokenCountOptions[id] })),
    (tokenCount) => save({ tokenCount }));

  const templates = group(parent, strings.templates, strings.templateHelp);
  const variables = element('p', 'group-help mono', templates);
  variables.textContent = strings.variablesLine;
  for (const slot of TEMPLATE_SLOTS) {
    const field = mountTextField(element('div', 'field', templates), {
      label: strings.templateSlots[slot],
      value: settings.templates[slot] ?? '',
      placeholder: DEFAULT_TEMPLATES[settings.language][slot],
      mono: true,
      onChange: (value) => {
        field.update({ value });
        save({ templates: { ...settings.templates, [slot]: value.trim() ? value : null } }, true);
      },
    });
    templateFields.set(slot, field);
  }

  const buttons = group(parent, strings.buttons, strings.buttonsHelp);
  const drafts: PresenceButton[] = [0, 1].map((index) => settings.buttons[index] ?? { label: '', url: '' });
  const commit = () => save({ buttons: drafts.filter((button) => button.label.trim() && button.url.trim()) }, true);
  drafts.forEach((draft, index) => {
    const row = element('div', 'field-pair', buttons);
    const labelField = mountTextField(element('div', 'field', row), {
      label: strings.buttonLabel(index + 1),
      value: draft.label,
      onChange: (value) => {
        labelField.update({ value });
        draft.label = value;
        commit();
      },
    });
    const urlField = mountTextField(element('div', 'field', row), {
      label: strings.buttonUrl(index + 1),
      value: draft.url,
      placeholder: 'https://',
      onChange: (value) => {
        urlField.update({ value });
        draft.url = value;
        commit();
      },
    });
  });
};

/* Privacy tab */

const mountPrivacyTab = (parent: HTMLElement) => {
  const visibility = group(parent, null);
  const presetOptions = [...PRESET_IDS, 'custom' as const].map((id) => ({ id, label: strings.presetOptions[id] }));
  const rows = new Map<VariableId, SelectHandle>();

  const preset = selectField<PresetId | 'custom'>(visibility, strings.preset, matchingPreset(settings.visibility) ?? 'custom', presetOptions,
    (id) => {
      if (id === 'custom') return;
      save({ visibility: { ...PRESETS[id] } });
      for (const variable of VARIABLE_IDS) rows.get(variable)?.update({ value: PRESETS[id][variable] });
    });

  const table = element('div', 'visibility', visibility);
  for (const variable of VARIABLE_IDS) {
    const row = element('div', 'visibility-row', table);
    const text = element('div', 'visibility-text', row);
    const label = element('div', 'visibility-label', text);
    label.textContent = strings.variables[variable].label;
    const hint = element('div', 'visibility-hint', text);
    hint.textContent = `{${variable}} ${strings.variables[variable].hint}`;
    const allowed = VISIBILITIES.filter((value) => value !== 'mask' || !UNMASKABLE_VARIABLES.includes(variable));
    const handle = mountSelect(element('div', 'visibility-select', row), {
      value: settings.visibility[variable],
      options: allowed.map((id) => ({ id, label: strings.visibilityOptions[id] })),
      onChange: (next) => {
        handle.update({ value: next });
        const nextVisibility = { ...settings.visibility, [variable]: next as Visibility };
        save({ visibility: nextVisibility });
        preset.update({ value: matchingPreset(nextVisibility) ?? 'custom' });
      },
    });
    rows.set(variable, handle);
  }

  const folders = group(parent, strings.hiddenFolders, strings.hiddenFoldersHelp);
  const folderField = mountTextField(element('div', 'field', folders), {
    value: settings.hiddenFolders.join('\n'),
    multiline: true,
    rows: 4,
    mono: true,
    onChange: (value) => {
      folderField.update({ value });
      save({ hiddenFolders: value.split('\n').map((line) => line.trim()).filter(Boolean) }, true);
    },
  });
  const addRoot = element('div', 'actions', folders);
  const addButton = mountButton(addRoot, {
    label: strings.hideThisProject,
    variant: 'outline',
    size: 'sm',
    disabled: !directory,
    onClick: () => {
      if (!directory || settings.hiddenFolders.includes(directory)) return;
      const hiddenFolders = [...settings.hiddenFolders, directory];
      folderField.update({ value: hiddenFolders.join('\n') });
      save({ hiddenFolders });
    },
  });

  const sessions = element('div', 'hidden-sessions', folders);
  const sessionsText = element('span', 'group-help', sessions);
  const sessionsButtonRoot = element('div', '', sessions);
  mountButton(sessionsButtonRoot, {
    label: strings.showHiddenSessions,
    variant: 'ghost',
    size: 'sm',
    onClick: () => save({ hiddenSessions: [] }),
  });

  return {
    update(next: ServiceState) {
      const count = next.settings.hiddenSessions.length;
      sessions.hidden = count === 0;
      sessionsText.textContent = strings.hiddenSessions(count);
      addButton.update({ disabled: !directory });
    },
  };
};

/* Behavior tab */

const mountBehaviorTab = (parent: HTMLElement) => {
  const behavior = group(parent, null);
  selectField<TimerMode>(behavior, strings.timer, settings.timer,
    TIMER_MODES.map((id) => ({ id, label: strings.timerOptions[id] })),
    (timer) => save({ timer }));

  const presetValues: readonly number[] = IDLE_CLEAR_PRESETS;
  const idleValue = presetValues.includes(settings.idleClearMinutes) ? String(settings.idleClearMinutes) : 'custom';
  const idleOptions = [
    ...IDLE_CLEAR_PRESETS.map((minutes) => ({
      id: String(minutes),
      label: minutes === 0 ? strings.idleOptions.never : strings.idleOptions.minutes(minutes),
    })),
    { id: 'custom', label: strings.idleOptions.custom },
  ];

  const customRoot = element('div', 'field');
  selectField(behavior, strings.idleClear, idleValue, idleOptions, (value) => {
    customRoot.hidden = value !== 'custom';
    if (value !== 'custom') save({ idleClearMinutes: Number(value) });
  });
  behavior.appendChild(customRoot);
  customRoot.hidden = idleValue !== 'custom';
  const customField = mountTextField(customRoot, {
    label: strings.customMinutes,
    value: String(settings.idleClearMinutes),
    onChange: (value) => {
      customField.update({ value });
      const minutes = Number.parseInt(value, 10);
      if (Number.isFinite(minutes) && minutes >= 0) save({ idleClearMinutes: minutes }, true);
    },
  });
};

/* Discord tab */

const mountDiscordTab = (parent: HTMLElement) => {
  const application = group(parent, strings.applicationId, strings.applicationIdHelp);
  const idField = mountTextField(element('div', 'field', application), {
    value: settings.applicationId,
    placeholder: DEFAULT_APPLICATION_ID,
    mono: true,
    onChange: (value) => {
      idField.update({ value });
      const trimmed = value.trim();
      idField.update({ error: trimmed && !/^\d{15,22}$/.test(trimmed) ? ' ' : undefined });
      if (!trimmed || /^\d{15,22}$/.test(trimmed)) save({ applicationId: trimmed }, true);
    },
  });

  const images = group(parent, strings.imageBaseUrl, strings.imageBaseUrlHelp);
  const imageField = mountTextField(element('div', 'field', images), {
    value: settings.imageBaseUrl,
    placeholder: DEFAULT_IMAGE_BASE_URL,
    mono: true,
    onChange: (value) => {
      imageField.update({ value });
      const trimmed = value.trim();
      if (!trimmed || trimmed.startsWith('https://')) save({ imageBaseUrl: trimmed }, true);
    },
  });
};

/* Screen */

let preview: Preview | null = null;
let connection: ReturnType<typeof mountConnection> | null = null;
let privacy: ReturnType<typeof mountPrivacyTab> | null = null;

function receive(next: ServiceState): void {
  state = next;
  if (saving === 0 && !pendingSave) settings = next.settings;
  preview?.update(next);
  connection?.update(next);
  privacy?.update(next);
}

const mountScreen = () => {
  root.replaceChildren();
  const top = element('div', 'top', root);
  preview = mountPreview(top);
  connection = mountConnection(top);

  const tabsRoot = element('div', 'tabs', root);
  const pages = {
    display: element('div', 'page', root),
    privacy: element('div', 'page', root),
    behavior: element('div', 'page', root),
    discord: element('div', 'page', root),
  };
  type PageId = keyof typeof pages;
  let active: PageId = 'display';
  const show = () => {
    for (const [id, page] of Object.entries(pages)) page.hidden = id !== active;
  };
  const tabs = mountTabs(tabsRoot, {
    items: (Object.keys(pages) as PageId[]).map((id) => ({ id, label: strings.tabs[id] })),
    activeId: active,
    onChange: (id) => {
      active = id as PageId;
      tabs.update({ activeId: active });
      show();
    },
  });
  mountDisplayTab(pages.display);
  privacy = mountPrivacyTab(pages.privacy);
  mountBehaviorTab(pages.behavior);
  mountDiscordTab(pages.discord);
  show();
  if (state) receive(state);
};

const mountUnavailable = () => {
  root.replaceChildren();
  mountEmpty(element('div', 'unavailable', root), {
    title: strings.serviceUnavailableTitle,
    body: strings.serviceUnavailableBody,
    action: { label: strings.retry, onClick: () => void start() },
  });
};

async function start(): Promise<void> {
  try {
    state = await readState();
    settings = state.settings;
    mountScreen();
  } catch {
    mountUnavailable();
  }
}

host.onServiceEvent(({ topic, data }) => {
  if (topic === 'state' && data && typeof data === 'object') receive(data as unknown as ServiceState);
});

host.onDirectory((next) => {
  directory = next;
  if (state) privacy?.update(state);
});

host.onReady((context) => {
  applyHostReady(context, document.documentElement);
  directory = context.directory;
  if (mounted) return;
  mounted = true;
  strings = stringsFor(context.locale);
  void start();
});
