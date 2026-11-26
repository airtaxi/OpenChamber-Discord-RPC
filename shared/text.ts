import type { Language, PresencePhase } from './settings.ts';

export type ToolCategory =
  | 'editing' | 'reading' | 'command' | 'searching' | 'browsing'
  | 'delegating' | 'planning' | 'asking' | 'skill' | 'other';

const CATEGORY_BY_TOOL: Record<string, ToolCategory> = {
  edit: 'editing', write: 'editing', patch: 'editing', multiedit: 'editing', apply_patch: 'editing',
  read: 'reading', view: 'reading',
  bash: 'command', shell: 'command',
  grep: 'searching', glob: 'searching', list: 'searching', ls: 'searching', codesearch: 'searching', lsp: 'searching',
  webfetch: 'browsing', websearch: 'browsing',
  task: 'delegating',
  todowrite: 'planning', todoread: 'planning',
  question: 'asking',
  skill: 'skill',
};

export const toolCategory = (tool: string): ToolCategory => CATEGORY_BY_TOOL[tool.toLowerCase()] ?? 'other';

/** Categories whose file argument names the file being worked on. */
export const FILE_CATEGORIES: readonly ToolCategory[] = ['editing', 'reading'];

type PresenceText = {
  phase: Record<PresencePhase, string>;
  tool: Record<ToolCategory, string>;
  masked: { project: string; session: string; file: string; model: string; branch: string };
  sessions: (count: number) => string;
  tokens: (formatted: string) => string;
};

export const PRESENCE_TEXT: Record<Language, PresenceText> = {
  en: {
    phase: { working: 'Working', waiting: 'Waiting for input', idle: 'Idle', failed: 'Hit an error' },
    tool: {
      editing: 'Editing', reading: 'Reading', command: 'Running a command', searching: 'Searching',
      browsing: 'Browsing the web', delegating: 'Running a subagent', planning: 'Planning',
      asking: 'Asking a question', skill: 'Loading a skill', other: 'Using a tool',
    },
    masked: { project: 'a project', session: 'a session', file: 'a file', model: 'an AI model', branch: 'a branch' },
    sessions: (count) => `${count} sessions`,
    tokens: (formatted) => `${formatted} tokens`,
  },
  ko: {
    phase: { working: '작업 중', waiting: '응답 대기 중', idle: '쉬는 중', failed: '오류 발생' },
    tool: {
      editing: '편집 중', reading: '읽는 중', command: '명령 실행 중', searching: '검색 중',
      browsing: '웹 탐색 중', delegating: '서브에이전트 실행 중', planning: '계획 정리 중',
      asking: '질문하는 중', skill: '스킬 불러오는 중', other: '도구 사용 중',
    },
    masked: { project: '프로젝트', session: '세션', file: '파일', model: 'AI 모델', branch: '브랜치' },
    sessions: (count) => `세션 ${count}개`,
    tokens: (formatted) => `${formatted} 토큰`,
  },
};

export const formatTokenCount = (value: number): string => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)}k`;
  return String(value);
};
