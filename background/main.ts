import { connectHost, isGuestSessionItem } from '@openchamber/sdk';

const host = connectHost();
const korean = () => navigator.language.toLowerCase().startsWith('ko');

host.onAction(async (item) => {
  if (!isGuestSessionItem(item)) return;
  const response = await host.serviceRequest({
    method: 'POST',
    path: '/hidden-session',
    body: JSON.stringify({ sessionId: item.sessionId }),
  });
  if (response.status !== 200) throw new Error(korean() ? 'Discord 표시 설정을 바꾸지 못했습니다.' : 'Could not change the Discord setting.');
  const { hidden } = JSON.parse(response.body) as { hidden: boolean };
  const message = korean()
    ? hidden ? '이 세션을 Discord에서 숨겼습니다.' : '이 세션을 다시 Discord에 표시합니다.'
    : hidden ? 'This session is hidden from Discord.' : 'This session shows on Discord again.';
  await host.toast({ kind: 'success', message });
});
