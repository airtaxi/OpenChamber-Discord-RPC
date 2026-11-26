import type { ServiceState } from '../shared/settings.ts';

type Tone = 'default' | 'muted' | 'accent' | 'success' | 'warning' | 'error' | 'info';

const STRINGS = {
  en: {
    discord: 'Discord',
    connected: 'Connected',
    connecting: 'Connecting',
    notFound: 'Not running',
    paused: 'Paused',
    error: 'Error',
    show: 'Show on Discord',
    retry: 'Retry',
    showing: 'Showing',
    cleared: 'Nothing is shown while you are away.',
    notFoundHint: 'Open the Discord desktop app on this computer. It is checked again every 15 seconds.',
  },
  ko: {
    discord: 'Discord',
    connected: '연결됨',
    connecting: '연결 중',
    notFound: '실행 중이 아님',
    paused: '일시 정지됨',
    error: '오류',
    show: 'Discord에 표시',
    retry: '다시 시도',
    showing: '표시 중',
    cleared: '자리를 비운 동안에는 아무것도 표시하지 않습니다.',
    notFoundHint: '이 컴퓨터에서 Discord 데스크톱 앱을 실행해 주세요. 15초마다 다시 확인합니다.',
  },
};

export const statusControlAction = (control: { id?: string; value?: string }): 'pause' | 'resume' | 'reconnect' | null => {
  if (control.id === 'show') return control.value === 'off' ? 'pause' : 'resume';
  if (control.id === 'retry') return 'reconnect';
  return null;
};

/** The Work Status section, drawn by the app from these rows. */
export const readStatusView = (state: ServiceState, korean: boolean) => {
  const text = korean ? STRINGS.ko : STRINGS.en;
  const { discord, presence } = state;

  const label: Record<typeof discord.state, [string, Tone]> = {
    connected: [text.connected, 'success'],
    connecting: [text.connecting, 'info'],
    'not-found': [text.notFound, 'muted'],
    error: [text.error, 'error'],
    paused: [text.paused, 'muted'],
  };
  const [value, tone] = label[discord.state];

  const rows: unknown[] = [
    {
      kind: 'line',
      id: 'discord',
      label: text.discord,
      icon: 'discord-line',
      dot: tone,
      value: discord.state === 'connected' && discord.message ? `${value} (${discord.message})` : value,
      valueTone: tone === 'success' ? 'default' : tone,
      actions: [
        { kind: 'switch', id: 'show', label: text.show, checked: discord.state !== 'paused' },
        ...(discord.state === 'not-found' || discord.state === 'error'
          ? [{ kind: 'button', id: 'retry', label: text.retry, variant: 'outline' }]
          : []),
      ],
    },
  ];

  if (discord.state === 'error' && discord.message) {
    rows.push({ kind: 'note', id: 'error', text: discord.message, tone: 'error' });
  } else if (discord.state === 'not-found') {
    rows.push({ kind: 'note', id: 'hint', text: text.notFoundHint, tone: 'muted' });
  }

  if (discord.state !== 'paused') {
    if (presence.cleared) {
      rows.push({ kind: 'note', id: 'cleared', text: text.cleared, tone: 'muted' });
    } else {
      const lines = [presence.details, presence.state].filter(Boolean).join(' / ');
      if (lines) {
        rows.push({ kind: 'line', id: 'showing', label: text.showing, content: { kind: 'text', text: lines } });
      }
    }
  }

  return { rows };
};
