<img align="right" src="ui/logo.png" alt="" width="76">

# Steam HourForge X 4.0 — Desktop Edition

[![Download for Windows](https://img.shields.io/badge/Windows_x64-Download-154d77?style=for-the-badge&logo=windows)](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest)
![Downloads](https://img.shields.io/github/downloads/ykasapoglu06-bit/Steam-HourForge-X/total)

Open **Studio** in the top bar to group accounts, set weekly schedules, filter games and export reports. Use **Protection** to transfer settings and history. For optional remote control, verify both the TLS fingerprint and pairing code on a trusted local network.

[Roadmap](docs/ROADMAP.md) · [Changes](docs/CHANGELOG.md) · [Preview](docs/HourForge.gif)

![Studio · Weekly schedule](docs/schedule-en.png)

Run Setup.exe on Windows x64 or use the portable build. Exit from the tray before upgrading. Health contains Ultra Eco, game mode, shortcuts, alerts and resource monitoring. Insights includes Steam Wrapped. Daily backups in data/automatic-backups exclude sessions.

**Set Steam playtime goals, track eligible card drops and manage multiple accounts on your PC.**

English · [Türkçe](README.tr.md) · [Steam HourForge X website and demo](https://ykasapoglu06-bit.github.io/Steam-HourForge-X/en/)

[![Build and test](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/actions/workflows/ci.yml/badge.svg)](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/ykasapoglu06-bit/Steam-HourForge-X)](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest)
[![MIT license](https://img.shields.io/badge/license-MIT-58d5ff)](LICENSE)
[![Interface EN / TR / DE](https://img.shields.io/badge/interface-English%20%2F%20T%C3%BCrk%C3%A7e%20%2F%20Deutsch-007bff)](README.tr.md)

**[Download for Windows](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest)** · [Windows setup](#get-started-on-windows) · [Local data](#local-data-and-privacy) · [Report a bug](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/issues/new?template=bug_report.yml)

![Steam HourForge X desktop dashboard with sample accounts](docs/desktop-4-en.png)

Already played Portal 2 for 2 h 30 min? Set a 4 h goal. Once Steam reports the remaining 90 minutes, HourForge removes it from the queue.

**Try it offline.** Extract the [current source ZIP](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/archive/refs/heads/main.zip) and open `docs/demo.html` in a browser. Move the time slider to try the example without installing anything or signing in. The Windows package includes Node.js.

## What you can do

| Feature | Behavior |
| --- | --- |
| Playtime priorities | Keep starred games in each group while other games rotate through available slots. |
| Cards first | Run one eligible card game at a time; return to the hours queue when no drops remain. |
| Multiple accounts | Use separate sign-ins, saved sessions, libraries and settings for up to 20 local account entries. |
| Password or QR sign-in | Sign in with your Steam account name and password, or use a QR code. Handle Steam verification when requested. |
| Library and discovery | Load your library, look up public profiles and add a missing title by App ID or Steam store link. |
| Queue visibility | See the active group, the next group and the full execution order. Expand game lists when you need them. |
| Achievement editor | Read progress and select missing achievements for an explicitly confirmed Windows SAM operation. |
| Profile shortcuts | Show Steam avatars, SteamID64, Steam2 ID and vanity paths; open Steam and five account-service sites. |
| Local preferences | Remember account labels, priorities, rotation periods and language selection. |

## Windows startup and memory use

**Accounts → Start with Windows** adds a shortcut to the current user's Startup folder. The tray menu has the same control. New installations default to off. Before moving the program, turn the setting off and enable it again in the new location. If you disabled the entry in Windows Startup apps, enable it there too.

At Windows sign-in the dashboard opens and enabled accounts with valid saved logins reconnect. Disconnected accounts stay offline and paused accounts stay paused. A settings backup contains no Steam sessions. On a new PC, select **Sign in** on each restored account card.

Minimizing the window or sending it to the tray requests lower memory usage. The hidden dashboard checks for notifications every 15 seconds when alerts are enabled and stops polling when alerts are off. Restoring the window refreshes the dashboard immediately.

## Library and game queue

**Large libraries.** Browse 60 games per page in library and profile results, or 40 groups per queue page. Select a range to jump directly to a page. Search covers all pages. Select a queue result to open the first matching group.

**Why 32 games?** [ArchiSteamFarm source code](https://github.com/JustArchiNET/ArchiSteamFarm/blob/6706b43dd2315a80d2bd03169a75400803c8443f/ArchiSteamFarm/Steam/Integration/ArchiHandler.cs#L53-L56) attributes this number to the Steam network. ASF is an independent project. We could not confirm this number in public Valve documentation. The **About** panel links to the technical source and Steam rules.

[4,969-group sample](docs/desktop-large-queue.png) · [Performance measurements](docs/RELEASE_CHECKS.md)

**Steam account risk.** [Section 4 of the Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/?l=english#4) prohibits automation that fakes playtime. Valve may restrict or terminate accounts. The group cap provides no protection against enforcement.

- Use **My list** in Library to bookmark up to 5,000 games per account. It stores AppIDs locally in this browser profile, separately from priority stars, game reporting and settings backups.
- Search the queue by game title or AppID to jump to its first group. The occupancy bar shows starred, regular and empty slots. Filter waiting titles in Library.
- HourForge limits each group to 32 games. When all 32 slots are starred, no other games fit. An explicit numeric `games` list accepts up to 5,000 IDs. The existing `ALL` option has no such list limit.
- [Appearance preview](docs/desktop-themes.png) · [Queue preview](docs/desktop-queue.png)

- Open the always-on-top **Mini panel** to switch accounts, pause the queue or check the nearest goal. Closing the window sends the app to the system tray. Use **Quit app** or **Exit** in the tray to stop it.
- Choose system, dark, light, OLED, forest, violet, high contrast or custom colors. Change density and motion independently. The interface supports English, Turkish, German and reduced motion.
- Drag library covers or use the arrows to change the order within pinned and regular games. Card priority is separate. Covers load from Steam. Large libraries render 60 games at a time.
- Choose a one-click work profile or save your current mode, duration, balanced rotation, order and pins. Each account has one custom slot. Saving again replaces that slot.
- **Insights & goals** shows total hours, played titles, most played games and achievement progress for checked titles. Enter a total and a daily budget or pick a date to calculate the required minutes. Estimates start today. Pauses, group rotation and delayed Steam updates can affect the finish date.
- The bell shows goal completions, disconnections and finished card queues from the 100 most recent account events. Desktop alerts are optional.
- When a Steam game runs, the matching account pauses. The app uses Steam session events and the Windows Steam client’s active account and running App ID. It resumes after both signals clear and respects manual pauses. Detection covers Steam sessions only.

[Library insights](docs/desktop-insights.png) · [Mini panel](docs/desktop-mini.png) · Screenshots use sample accounts.

The Windows x64 build requires the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), included on most Windows 10 and 11 systems. The embedded dashboard runs on loopback. External links open in the default browser when selected.

## Startup warnings

If an older HourForge panel is still running, choose **Quit app** there. For another program using port 17321, Windows may provide the name and process ID (PID). If you recognize it, save your work, close it and select **Retry**. If unsure, select **Cancel**. HourForge leaves other applications running.

## Get started on Windows

For Windows x64, choose the **win-x64.zip** asset. It includes Node.js and the compiled app.

1. Download the Windows x64 ZIP and its SHA-256 checksum from [Releases](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest).
2. Extract the entire archive to a writable folder. Keep the `.runtime` directory with the app.
3. Open **Start.exe**. The launcher is unsigned. The first run needs no package downloads.
4. In the desktop window, add an account if needed and sign in.
5. In **Library**, star your priority games. Choose **Hours first** or **Cards first** on the activity page.

**Source ZIP** — Open `Start.bat`. Use Node.js 22.22.2+ (22.x), 24.15+ (24.x) or 26+ with npm. If missing, the launcher offers to download a SHA-256 checked Node.js 26.15.1 build from nodejs.org into the app folder on Windows x64. It needs internet access and the .NET Framework C# compiler.

**Updating** — Check the running and installed versions under About. Quit from the dashboard before reopening Start. Closing the window keeps the app running in the tray. A separate folder starts with separate accounts.

### Try balanced rotation

Turn on **Settings → Balanced rotation** per account. Pinned games keep their slots. With 35 eligible games and no pins, groups start at games 1, 33 and 30. Existing accounts keep the old schedule until you opt in. Library cards show why a game is waiting. The Steam change in minutes compares consecutive valid readings up to 15 minutes apart. Missing or stale readings show a waiting message.

### Start from a Git checkout

```sh
git clone https://github.com/ykasapoglu06-bit/Steam-HourForge-X.git
cd Steam-HourForge-X
npm ci
npm test
npm run build
npm start
```

`npm start` runs the local web server. For Windows Desktop Edition, open `Start.exe` after building. The first build downloads the WebView2 SDK from NuGet and verifies its SHA-256.

A personal `.env` or `config.json` is not needed for the first launch. Use `config.example.json` as a reference for manual configuration.

## Keep only selected games running

In **Library**, star the games you want, then choose **Selected only** on the activity page. One star keeps a single game running; several stars keep only that set running, up to 32 games. There is no group rotation or card priority in this mode. An empty selection reports no game. Switch to Hours first or Cards first to return to those queues.

## Close the entire app

**Quit app** closes all local sessions and keeps accounts, saved logins and preferences. Wait until any achievement operation completes. Open **Start.exe** to return.

## Sign-in and saved accounts

Use the actual **Steam account name**, which can differ from the public profile name. Accounts without Steam Guard can sign in with their password alone. If Steam requests an email code, authenticator code or approval, complete that step in the dashboard or Steam app. QR sign-in is an alternative.

Passwords entered in the dashboard are used for that attempt and are not saved to configuration or browser storage. A refresh token is saved locally for reconnecting. Credentials entered manually in a configuration file remain your responsibility.

| Action | What happens |
| --- | --- |
| Pause / Resume | Change farming for that account. The latest choice is kept across an achievement operation. |
| Disconnect | Stop that account's activity and keep its saved sign-in. |
| Sign out | Disconnect and clear its saved sign-in and configured credentials. Sign in again with password or QR. |
| Remove from app | Confirm removal of its local entry, preferences and saved sign-in. Your Steam account and library are unaffected. |

You can remove the last entry and add a new one later. Conflicting account actions are disabled during native achievement processing. Duplicate active identities are checked before a new resolved Steam login proceeds.

## Playtime and card queues

**Hours first** builds groups of up to 32 games. Priority games occupy a slot in every group; other titles rotate through the remaining slots. A partial final group wraps to earlier games to keep 32 distinct games active whenever the library has at least 32. Smaller libraries use all available games. If you pin all 32 slots, other games have no room. Set the group duration from **5 to 240 minutes** in account settings.

**Cards first** runs one game with remaining eligible drops, temporarily putting the hours priorities on hold. Badge pages are checked every five minutes. The dashboard shows the current eligible game, remaining rights and the next game. Once rights run out, the hours queue resumes with your priorities. A badge-counter decrease is an observation; drop eligibility and timing are decided by Steam.

The reported state means the app sent a playing state to Steam. It does not independently verify credited hours. Refresh the library to update recorded playtime. Adding an App ID checks the Steam title; it does not grant ownership or guarantee playtime credit.

## Resume, health and settings backups

**Library → Hour goals** shows progress and time remaining for games with a target. **Goals reached** lists only games whose Steam playtime has reached the target.

Manual pause and active group progress are saved locally. The group clock stops during pause, disconnection and card farming. Graceful shutdown saves the current state; abnormal exit can lose up to 30 seconds since the last checkpoint. Offline time does not count toward rotation. Label-only changes preserve the group.

Open **Accounts → Health & history** for status and recent events. **Export settings** downloads a portable JSON backup. Choose a backup to review the affected entries before confirming restore. Disconnect those entries first. Restore updates matching names and adds new entries disconnected; other entries remain. Backups exclude passwords, login names, session tokens, cookies and history. Session credentials need to be entered again on another computer. Runtime group checkpoints stay local and are not included in the portable settings backup. Backup JSON is not encrypted and contains account labels and local entry identifiers; keep it private.

Use **Set hour goal** on an owned game to set its target total Steam playtime. When a library refresh reports that total, the game stops participating in all farming queues and remains visible. Clear the goal to resume it. Existing playtime counts toward the total; this is not a target for additional hours. Steam updates can lag. No goals are added automatically.

## Achievement operations on Windows

1. Keep the Steam desktop client online with the **same account** selected in the dashboard. Stop games running in other sessions.
2. Check progress or open the achievement selection for an owned game. Native access can work even when public community stats are unreadable.
3. Review the actual missing achievements and select the ones you want to change.
4. Confirm the account, game and selection. The preview token is single-use and expires after two minutes.
5. Review the result, verified by a separate native read. If submission times out or its outcome is unknown, recheck before retrying.

Farming disconnects temporarily for the native handoff, then reconnects using the saved session. Your latest pause/resume choice is preserved. Checking progress or opening a preview does not write achievements. Completion attempts are logged in `data/achievement-actions.jsonl`.

Server-controlled or protected achievements may reject changes. Steam controls account rules, credited hours and drops; results and account safety are not guaranteed. The app does not modify game files, numeric player statistics or leaderboards.

## Profile links

Account cards show the signed-in persona and available identity details. **Steam profile** appears first, followed by **VacList, CSRep, CSStats, CSWatch and SteamIDCheck**. Each link opens the selected public SteamID on that service. The app does not perform a combined ban/status scan or send saved login credentials to those services. See [icon sources](docs/LOGO_SOURCES.md).

## Platforms and requirements

| Platform | Dashboard, hours and cards | Native achievement editor |
| --- | --- | --- |
| Windows | Supported; Node.js 22.22.2+ / 24.15+ / 26+ | Requires desktop Steam and the .NET Framework C# compiler. |
| Linux | Supported; Node.js 22.22.2+ / 24.15+ / 26+ | Windows only; public progress reading may be available. |
| Docker / Linux | Compose example included; no live Docker validation recorded. | Not available. |

`docker compose up --build` publishes the dashboard on host loopback. The example persists `data/`; persist `config.json` separately if you need account entries and preferences across container recreation. Keep the dashboard private to your machine.

## Local data and privacy

**Accounts → Saved session → Protect session** opts a single account into Windows DPAPI protection for its current and future refresh tokens. After confirmation, the app verifies the protected record before replacing the old one. The same Windows user profile is required to open it. **Remove protection** explicitly restores plaintext storage. Settings backups exclude tokens. Passwords in hand-edited files, Steam caches and older backups are separate.

| Location | Contents |
| --- | --- |
| `config.json` | Account entries and settings; may contain credentials if configured manually. |
| `data/tokens/` | Saved Steam refresh tokens. |
| `data/runtime/` | Local group progress and recent events. |
| `data/steam/` | Per-account Steam client cache. |
| `data/achievement-actions.jsonl` | Achievement completion attempts. |
| `data/steam-hourforge-x.log` | Desktop launcher output. |

The app has no analytics. Steam connections, artwork requests and external profile links still use the network. The local status endpoint omits passwords, shared secrets, cookies and refresh tokens, but contains account details and may contain a live QR challenge. Do not expose it publicly or share unredacted logs/screenshots. Read [SECURITY.md](SECURITY.md).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `npm` or Node.js not found | Use the Windows x64 ZIP and `Start.exe`. For a source build, open `Start.bat` and approve a local runtime or install Node.js with npm. |
| Native build fails | Check the Windows .NET Framework compiler requirement and the build output. |
| Sign-in asks for a code | Use the verification method Steam requests; a public profile name is not your login name. |
| Library or progress unavailable | Check profile privacy, account ownership and the Steam connection; retry the library scan. |
| No cards remaining | Hours rotation resumes; the app cannot create additional drop eligibility. |
| Achievement result rejected or unknown | Check the selected desktop account and game ownership; recheck progress before retrying. |
| Old version still appears | Restart the application's background process, then reload the dashboard. |

## Development and contributions

The backend uses TypeScript and the interface uses plain JavaScript/CSS. Windows and Linux builds run in [GitHub Actions](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/actions/workflows/ci.yml). See [release checks](docs/RELEASE_CHECKS.md) for test scope and limitations.

Bug reports and feature requests are welcome in **English or Turkish**. Include the app version, operating system and reproduction steps. Never attach passwords, tokens, cookies, active QR codes or your private configuration. See [CONTRIBUTING.md](CONTRIBUTING.md) and [recent changes](docs/CHANGELOG.md).

Create a clean source package with:

```sh
npm run package:source -- /absolute/path/to/a/new-output-directory
```

It includes a SHA-256 source manifest and excludes local configuration, sessions, logs, dependencies and the optional private runtime. See [third-party notices](THIRD_PARTY_NOTICES.md) for the included components and their licenses. The helper executables are built from C# source.

## Project owner and license

**Joseph-06** · [GitHub](https://github.com/ykasapoglu06-bit) · [Steam: yuu55uuf](https://steamcommunity.com/id/yuu55uuf/)

Original contributions by Joseph-06 are covered by the [MIT license](LICENSE). Keep the [third-party notices](THIRD_PARTY_NOTICES.md) with distributed copies. Steam, game artwork and service marks belong to their respective owners. Steam HourForge X is independent of Valve and Steam.

If this project helps you, a GitHub star makes it easier to find again. Reproducible bug reports and documentation improvements are welcome.
