# OpenChamber용 Discord Rich Presence

[English](README.md) | **한국어**

OpenChamber 에이전트가 지금 무엇을 하고 있는지 Discord 프로필에 표시합니다. 에이전트가 작업 중인지, 응답을 기다리는 중인지, 쉬는 중인지 보여 주며, 원하면 프로젝트, 파일, 모델, 토큰 수까지 함께 표시할 수 있습니다.

기본 설정에서는 프로젝트나 파일 이름처럼 식별 가능한 세부 정보를 숨기거나 일반 단어로 가려 두며, 사용자가 직접 공개하도록 바꿀 수 있습니다.

| 표시 | 공개 범위 |
|---|---|
| <img src="docs/screenshots/ko/display.png" alt="표시 설정" width="320"> | <img src="docs/screenshots/ko/privacy.png" alt="공개 범위 설정" width="320"> |
| **동작** | **Discord** |
| <img src="docs/screenshots/ko/behavior.png" alt="동작 설정" width="320"> | <img src="docs/screenshots/ko/discord.png" alt="Discord 설정" width="320"> |

## 요구 사항

- 데스크톱 앱 또는 로컬 웹 서버에서 실행 중인 OpenChamber 2.8.0 이상
- OpenChamber와 같은 컴퓨터에서 실행 중인 Discord 데스크톱 앱. 웹 브라우저의 Discord에는 로컬 연결이 없으며, 원격 OpenChamber 서버에서는 사용자 컴퓨터의 Discord에 연결할 수 없습니다.

## 설치

OpenChamber에서 **설정 → 확장**을 열고 이 저장소의 URL을 추가한 뒤, 요청하는 권한을 승인합니다.

| 요청 권한 | 용도 |
|---|---|
| 서비스 상시 실행 | Discord와의 연결을 유지합니다. |
| `discord` 소켓 | 로컬 Discord IPC 파이프에 연결합니다. |
| OpenCode 접근 (읽기 전용) | 실시간 이벤트 스트림에서 도구 호출, 모델, 토큰 수를 읽습니다. |
| 세션 이벤트 | 턴이 시작되거나 끝나고, 실패하거나, 응답을 기다리는 시점을 감지합니다. |

## 표시 위치

- **작업 상태 → Discord**: 연결 상태, 현재 Discord에 표시 중인 문구, 표시를 일시 정지하는 스위치를 보여 줍니다.
- **레일 패널**: Discord 카드 미리 보기와 모든 확장 설정을 제공합니다.
- **세션 메뉴 → Hide or show on Discord**: 특정 세션만 Discord에서 숨깁니다. 숨긴 세션은 세션 수 집계에서도 제외됩니다.

## 설정

| 설정 | 옵션 |
|---|---|
| 프리셋 | 최소, 에이전트 상태 (기본값), 쇼케이스, 사용자 지정 |
| 값별 공개 범위 | `{status}`, `{project}`, `{session}`, `{tool}`, `{file}`, `{model}`, `{tokens}`, `{sessions}`, `{branch}` 각각에 대해 공개, 일반 단어로 가림, 숨김 선택 |
| Discord 표시 언어 | 영어 (기본값), 한국어 |
| 도구 활동 표시 방식 | 범주로 묶기 (`편집 중`, `명령 실행 중`) 또는 도구 이름 그대로 (`edit`, `bash`) |
| 토큰 집계 방식 | 캐시 읽기를 포함한 전체 토큰 (기본값), 캐시 읽기 제외, 출력과 추론 토큰만 |
| 문구 | 두 줄의 상태 문구와 두 이미지 툴팁에 사용할 템플릿 |
| 버튼 | `https` 링크 최대 2개 (프로필에서 다른 사람에게만 표시됨) |
| 타이머 | OpenChamber 실행 시점부터, 카드가 표시된 시점부터, 현재 턴만, 표시 안 함 |
| 유휴 상태가 지속되면 카드 지우기 | 5분 후, 10분 후, 30분 후, 지우지 않음, 직접 입력(분) |
| 숨길 폴더 | 이 폴더와 하위 폴더의 세션은 Discord에 표시하지 않음 |
| Application ID | 카드에 이름을 표시할 Discord 애플리케이션 (비워 두면 OpenChamber로 표시됨) |
| 이미지 폴더 URL | `logo.png`, `working.png`, `waiting.png`, `idle.png`, `failed.png`를 불러올 `https` 폴더 |

### 템플릿

`{name}`은 해당 값을 삽입합니다. `[ ]` 안의 문구는 그 안의 값이 비어 있거나 숨겨지면 함께 사라지며, 대괄호는 중첩해서 사용할 수 있습니다.

```
[{project}에서 ]{status}          → my-app에서 작업 중     |  작업 중
[[{file} ]{tool}][ ({sessions})] → App.tsx 편집 중 (세션 2개)
```

여러 세션이 동시에 실행 중일 때 상태는 전체 세션을 반영하며(응답 대기 중 우선, 그다음 작업 중), 나머지 값은 가장 최근에 활동이 있었던 세션에서 가져옵니다.

## 개발

```sh
bun install
bun run build                      # panel, background, service 번들 생성
bun run check                      # 패키지 유효성 검사
bun run icons path/to/logo.svg     # assets/*.png 렌더링
```

확장을 설치할 때는 빌드 과정이 실행되지 않으므로, 빌드된 `.js` 파일도 저장소에 함께 커밋되어 있습니다.

## 라이선스

[MIT](LICENSE)
