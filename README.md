# Discord Rich Presence for OpenChamber

**English** | [한국어](README.ko.md)

Displays what your OpenChamber agents are doing on your Discord profile: whether an agent is working, waiting for input, or idle, along with optional details such as the project, file, model, and token count.

By default, identifying details like project and file names are hidden or replaced with generic words until you choose to show them.

| Display | Privacy |
|---|---|
| <img src="docs/screenshots/en/display.png" alt="Display settings" width="320"> | <img src="docs/screenshots/en/privacy.png" alt="Privacy settings" width="320"> |
| **Behavior** | **Discord** |
| <img src="docs/screenshots/en/behavior.png" alt="Behavior settings" width="320"> | <img src="docs/screenshots/en/discord.png" alt="Discord settings" width="320"> |

## Requirements

- OpenChamber 2.8.0 or later, running as the desktop app or on a local web server.
- The Discord desktop app running on the same computer as OpenChamber. Discord in a browser does not expose a local connection, and a remote OpenChamber server cannot reach Discord on your computer.

## Install

In OpenChamber, open **Settings → Extensions**, add this repository's URL, and approve the permissions it requests:

| Request | Why |
|---|---|
| Service, kept running | Maintains the connection to Discord. |
| Socket `discord` | Connects to the local Discord IPC pipe. |
| OpenCode access (read-only) | Reads tool calls, models, and token counts from the live event stream. |
| Session events | Detects when turns start, finish, fail, or wait for input. |

## Where it shows up

- **Work Status → Discord**: Shows the connection state, the text currently displayed on Discord, and a switch to pause updates.
- **Rail panel**: Provides a live preview of the Discord card and all extension settings.
- **Session menu → Hide or show on Discord**: Hides an individual session from Discord; hidden sessions are also excluded from the session count.

## Settings

| Setting | Options |
|---|---|
| Preset | Minimal, Agent status (default), Showcase, Custom |
| Per value | Show, Generic word, or Hide for each of `{status}`, `{project}`, `{session}`, `{tool}`, `{file}`, `{model}`, `{tokens}`, `{sessions}`, `{branch}` |
| Language on Discord | English (default), Korean |
| Tool activity | Grouped (`Editing`, `Running a command`) or tool names (`edit`, `bash`) |
| Token count | All tokens including cache reads (default), without cache reads, or output and reasoning only |
| Text | Templates for the two status lines and both image tooltips |
| Buttons | Up to two `https` links (shown to other users on your profile) |
| Timer | Since OpenChamber started, since the card appeared, current turn only, or none |
| Clear when idle | After 5, 10, or 30 minutes, never, or a custom number of minutes |
| Hidden folders | Sessions in these folders and their subfolders never appear on Discord |
| Application ID | The Discord application whose name appears on the card (defaults to OpenChamber) |
| Image folder URL | An `https` folder where `logo.png`, `working.png`, `waiting.png`, `idle.png`, and `failed.png` are loaded from |

### Templates

`{name}` inserts a value. Text inside `[ ]` is omitted when any value inside it is empty or hidden, and brackets can be nested:

```
{status}[ in {project}]          → Working in my-app     |  Working
[{tool}[ {file}]][ ({sessions})] → Editing App.tsx (2 sessions)
```

When several sessions run at once, the status reflects all of them (waiting first, then working), and the remaining values come from the session with the most recent activity.

## Development

```sh
bun install
bun run build                      # bundles panel, background, and service
bun run check                      # validates the package
bun run icons path/to/logo.svg     # renders assets/*.png
```

Built `.js` files are committed to the repository because installing an extension does not run a build step.

## License

[MIT](LICENSE)
