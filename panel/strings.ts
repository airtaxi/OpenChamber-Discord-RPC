import type { PresencePhase, PresetId, TemplateSlot, TimerMode, TokenCount, ToolStyle, VariableId, Visibility } from '../shared/settings.ts';

export type PanelStrings = {
  tabs: { display: string; privacy: string; behavior: string; discord: string };
  connection: Record<'connected' | 'connecting' | 'not-found' | 'error' | 'paused', string>;
  connectedAs: (user: string) => string;
  opencodeUnavailable: string;
  showOnDiscord: string;
  previewCleared: string;
  previewPaused: string;
  elapsed: (time: string) => string;
  phase: Record<PresencePhase, string>;
  language: string;
  languageOptions: { en: string; ko: string };
  toolStyle: string;
  toolStyleOptions: Record<ToolStyle, string>;
  tokenCount: string;
  tokenCountOptions: Record<TokenCount, string>;
  templates: string;
  templateHelp: string;
  templateSlots: Record<TemplateSlot, string>;
  variablesLine: string;
  buttons: string;
  buttonsHelp: string;
  buttonLabel: (index: number) => string;
  buttonUrl: (index: number) => string;
  preset: string;
  presetOptions: Record<PresetId | 'custom', string>;
  variables: Record<VariableId, { label: string; hint: string }>;
  visibilityOptions: Record<Visibility, string>;
  hiddenFolders: string;
  hiddenFoldersHelp: string;
  hideThisProject: string;
  hiddenSessions: (count: number) => string;
  showHiddenSessions: string;
  timer: string;
  timerOptions: Record<TimerMode, string>;
  idleClear: string;
  idleOptions: { minutes: (value: number) => string; never: string; custom: string };
  customMinutes: string;
  applicationId: string;
  applicationIdHelp: string;
  imageBaseUrl: string;
  imageBaseUrlHelp: string;
  reconnect: string;
  saveFailed: string;
  serviceUnavailableTitle: string;
  serviceUnavailableBody: string;
  retry: string;
};

export const STRINGS: Record<'en' | 'ko', PanelStrings> = {
  en: {
    tabs: { display: 'Display', privacy: 'Privacy', behavior: 'Behavior', discord: 'Discord' },
    connection: {
      connected: 'Connected to Discord',
      connecting: 'Connecting to Discord',
      'not-found': 'Discord is not running on this computer',
      error: 'Discord refused the connection',
      paused: 'Paused',
    },
    connectedAs: (user) => `Connected to Discord as ${user}`,
    opencodeUnavailable: 'Tool, file, model and token details are unavailable until OpenCode access is approved.',
    showOnDiscord: 'Show on Discord',
    previewCleared: 'Nothing is shown right now. The card returns when an agent starts working.',
    previewPaused: 'Paused. Discord shows nothing until you turn this back on.',
    elapsed: (time) => `${time} elapsed`,
    phase: { working: 'Working', waiting: 'Waiting for input', idle: 'Idle', failed: 'Error' },
    language: 'Language on Discord',
    languageOptions: { en: 'English', ko: 'Korean' },
    toolStyle: 'Tool activity',
    toolStyleOptions: { category: 'Grouped (Editing, Running a command)', name: 'Tool names (edit, bash)' },
    tokenCount: 'Token count',
    tokenCountOptions: {
      all: 'All tokens, including cache reads',
      'without-cache-reads': 'Without cache reads',
      output: 'Output and reasoning only',
    },
    templates: 'Text',
    templateHelp: 'Leave a field empty to use the default shown in it. Text inside [ ] disappears when a value in it is hidden.',
    templateSlots: {
      details: 'First line',
      state: 'Second line',
      largeText: 'Logo tooltip',
      smallText: 'Status icon tooltip',
    },
    variablesLine: 'Values: {status} {project} {session} {tool} {file} {model} {tokens} {sessions} {branch}',
    buttons: 'Buttons',
    buttonsHelp: 'Up to two links. Other people see them on your profile; you do not.',
    buttonLabel: (index) => `Button ${index} label`,
    buttonUrl: (index) => `Button ${index} link (https)`,
    preset: 'Preset',
    presetOptions: { minimal: 'Minimal', status: 'Agent status', showcase: 'Showcase', custom: 'Custom' },
    variables: {
      status: { label: 'Status', hint: 'Working, Waiting for input, Idle' },
      project: { label: 'Project', hint: 'The folder name' },
      session: { label: 'Session title', hint: 'The chat title' },
      tool: { label: 'Tool activity', hint: 'Editing, Running a command' },
      file: { label: 'File', hint: 'The file name, never its path' },
      model: { label: 'Model', hint: 'The model answering' },
      tokens: { label: 'Tokens', hint: 'Tokens spent in the session' },
      sessions: { label: 'Session count', hint: 'Shown when more than one runs' },
      branch: { label: 'Branch', hint: 'The Git branch' },
    },
    visibilityOptions: { show: 'Show', mask: 'Generic word', hide: 'Hide' },
    hiddenFolders: 'Hidden folders',
    hiddenFoldersHelp: 'One path per line. Sessions in these folders and their subfolders never appear on Discord.',
    hideThisProject: 'Add this project',
    hiddenSessions: (count) => count === 1 ? '1 session is hidden from its session menu.' : `${count} sessions are hidden from their session menus.`,
    showHiddenSessions: 'Show them again',
    timer: 'Timer',
    timerOptions: {
      app: 'Since OpenChamber started',
      activity: 'Since the card appeared',
      turn: 'Current turn only',
      none: 'No timer',
    },
    idleClear: 'Clear the card after idling for',
    idleOptions: { minutes: (value) => `${value} minutes`, never: 'Never', custom: 'Custom' },
    customMinutes: 'Minutes',
    applicationId: 'Application ID',
    applicationIdHelp: 'The name Discord shows comes from this application. Leave it empty to appear as OpenChamber.',
    imageBaseUrl: 'Image folder URL',
    imageBaseUrlHelp: 'An https folder holding logo.png, working.png, waiting.png, idle.png and failed.png. Leave it empty for the built-in images.',
    reconnect: 'Reconnect',
    saveFailed: 'Settings could not be saved',
    serviceUnavailableTitle: 'The presence service is not running',
    serviceUnavailableBody: 'Approve the extension in Settings → Extensions, then try again.',
    retry: 'Try again',
  },
  ko: {
    tabs: { display: '표시', privacy: '공개 범위', behavior: '동작', discord: 'Discord' },
    connection: {
      connected: 'Discord에 연결됨',
      connecting: 'Discord에 연결하는 중',
      'not-found': '이 컴퓨터에서 Discord가 실행 중이 아닙니다',
      error: 'Discord가 연결을 거부했습니다',
      paused: '일시 정지됨',
    },
    connectedAs: (user) => `${user} 계정으로 Discord에 연결됨`,
    opencodeUnavailable: 'OpenCode 읽기 권한을 승인하기 전까지는 도구, 파일, 모델, 토큰 정보를 표시할 수 없습니다.',
    showOnDiscord: 'Discord에 표시',
    previewCleared: '지금은 아무것도 표시하지 않습니다. 에이전트가 작업을 시작하면 다시 표시됩니다.',
    previewPaused: '일시 정지되었습니다. 다시 켜기 전까지 Discord에는 아무것도 표시하지 않습니다.',
    elapsed: (time) => `${time} 경과`,
    phase: { working: '작업 중', waiting: '응답 대기 중', idle: '쉬는 중', failed: '오류' },
    language: 'Discord 표시 언어',
    languageOptions: { en: '영어', ko: '한국어' },
    toolStyle: '도구 활동 표시 방식',
    toolStyleOptions: { category: '범주로 묶기 (편집 중, 명령 실행 중)', name: '도구 이름 그대로 (edit, bash)' },
    tokenCount: '토큰 집계 방식',
    tokenCountOptions: {
      all: '캐시 읽기를 포함한 전체 토큰',
      'without-cache-reads': '캐시 읽기 제외',
      output: '출력과 추론 토큰만',
    },
    templates: '문구',
    templateHelp: '비워 두면 입력란에 보이는 기본 문구를 사용합니다. [ ] 안의 문구는 그 안의 값이 숨겨지면 함께 사라집니다.',
    templateSlots: {
      details: '첫째 줄',
      state: '둘째 줄',
      largeText: '로고 툴팁',
      smallText: '상태 아이콘 툴팁',
    },
    variablesLine: '사용할 수 있는 값: {status} {project} {session} {tool} {file} {model} {tokens} {sessions} {branch}',
    buttons: '버튼',
    buttonsHelp: '링크를 최대 두 개까지 넣을 수 있습니다. 다른 사람에게만 보이고 본인에게는 보이지 않습니다.',
    buttonLabel: (index) => `버튼 ${index} 이름`,
    buttonUrl: (index) => `버튼 ${index} 링크 (https)`,
    preset: '프리셋',
    presetOptions: { minimal: '최소', status: '에이전트 상태', showcase: '쇼케이스', custom: '사용자 지정' },
    variables: {
      status: { label: '상태', hint: '작업 중, 응답 대기 중, 쉬는 중' },
      project: { label: '프로젝트', hint: '폴더 이름' },
      session: { label: '세션 제목', hint: '채팅 제목' },
      tool: { label: '도구 활동', hint: '편집 중, 명령 실행 중' },
      file: { label: '파일', hint: '파일 이름만 표시하고 경로는 표시하지 않음' },
      model: { label: '모델', hint: '응답 중인 모델' },
      tokens: { label: '토큰', hint: '세션에서 사용한 토큰' },
      sessions: { label: '세션 수', hint: '두 개 이상 실행 중일 때 표시' },
      branch: { label: '브랜치', hint: 'Git 브랜치' },
    },
    visibilityOptions: { show: '공개', mask: '일반 단어로 가림', hide: '숨김' },
    hiddenFolders: '숨길 폴더',
    hiddenFoldersHelp: '한 줄에 경로 하나씩 입력합니다. 이 폴더와 하위 폴더의 세션은 Discord에 표시하지 않습니다.',
    hideThisProject: '현재 프로젝트 추가',
    hiddenSessions: (count) => `세션 메뉴에서 숨긴 세션이 ${count}개 있습니다.`,
    showHiddenSessions: '다시 표시',
    timer: '타이머',
    timerOptions: {
      app: 'OpenChamber 실행 시점부터',
      activity: '카드가 표시된 시점부터',
      turn: '현재 턴만',
      none: '표시 안 함',
    },
    idleClear: '유휴 상태가 지속되면 카드 지우기',
    idleOptions: { minutes: (value) => `${value}분 후`, never: '지우지 않음', custom: '직접 입력' },
    customMinutes: '분',
    applicationId: 'Application ID',
    applicationIdHelp: 'Discord에 표시되는 이름은 이 애플리케이션의 이름입니다. 비워 두면 OpenChamber로 표시됩니다.',
    imageBaseUrl: '이미지 폴더 URL',
    imageBaseUrlHelp: 'logo.png, working.png, waiting.png, idle.png, failed.png가 들어 있는 https 폴더입니다. 비워 두면 기본 이미지를 사용합니다.',
    reconnect: '다시 연결',
    saveFailed: '설정을 저장하지 못했습니다',
    serviceUnavailableTitle: 'Presence 서비스가 실행되고 있지 않습니다',
    serviceUnavailableBody: '설정 → 확장에서 이 확장을 승인한 뒤 다시 시도해 주세요.',
    retry: '다시 시도',
  },
};

export const stringsFor = (locale: string | undefined): PanelStrings =>
  (locale ?? '').toLowerCase().startsWith('ko') ? STRINGS.ko : STRINGS.en;
