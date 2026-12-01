# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

- Exact device command echoes can be hidden or shown. A single setting swaps the send and newline shortcuts.
- Added Web connection-tab context actions and shell-driven Tab completion from the inline editor and input bar.

- Added direct terminal editing, a collapsible command bar, configurable Enter shortcuts and serial line endings.
- Render ANSI-colored device output with command dividers and support in-place serial progress updates.

- Reorganized the repository around `apps/desktop`, `apps/web`, `shared`, and `generated` so desktop, web, and shared code now live behind explicit boundaries
- Simplified desktop development scripts so `npm run dev` launches Electron directly, and `dev:renderer` now states that no standalone `localhost:3000` renderer server is required because Electron loads `apps/desktop/renderer/index.html` directly

### Added
- Repository-wide JavaScript lint gate for `apps/`, `shared/`, and `tests/`, with mixed CommonJS and ESM parsing and non-zero exits on lint failures
- Reconnect button for disconnected tabs
- Support for auto-reconnect using USB VID/PID (Web) or port path (Electron)
- Default session names based on port information
- Horizontal scrolling for tab bar with mouse wheel support
- Hover tooltips for long tab names
- Live duration and current time updates in status bar
- 50ms buffer flush timeout for immediate terminal display of partial data
- Multiline send box that preserves pasted whitespace/newlines and supports Ctrl/Cmd + Enter send

### Fixed
- GitHub Actions `lint` job now runs the same command as local development without silently ignoring failures
- "Port already open" errors on reconnection by robustly releasing Web Serial locks
- IPC serialization issues for Node.js Buffer objects
- Missing terminal updates for data chunks without newlines
- GitHub Pages Web PWA deploys now use deployment-relative manifest, icon, shortcut, and service worker URLs so repository-scoped Pages paths keep install/offline behavior working
- Root-level `npm run web:test` now starts the same `https://localhost:5173` Vite server command that Playwright waits on, and the local/CI configs share the same HTTPS handling
- Input sending no longer strips formatting from large pasted payloads
- Electron now registers main-process IPC handlers once during app startup so macOS window reactivation does not duplicate handler setup

### Tests
- Added regression coverage for GitHub Pages Web PWA path handling in `tests/web-main.test.js` and `tests/web-pwa-paths.test.js`

## [0.7.1] - 2026-03-22

### Added
- Dedicated "Reconnect" button for disconnected tabs
- Automatic configuration reuse during reconnection
- Persistent USB VID/PID metadata for Web Serial auto-discovery
- Horizontal scrolling and ellipsis truncation for the tab bar
- 1-second global status bar refresh for Duration and Current Time
- 50ms terminal buffer flush for real-time responsiveness

### Fixed
- InvalidStateError (Port already open) during Web Serial reconnection
- JSON-serialized Buffer objects not displaying correctly over Electron IPC
- Stalled terminal output for data streams lacking newline characters
- Hardened Electron desktop renderer windows by moving IPC and save/export access into preload bridges with `contextIsolation: true`

## [0.7.0] - 2026-03-12

### Changed
- Added shared serial provider abstractions for Web and Electron renderer flows
- Normalized serial config defaults through a shared helper before tab creation and connection
- Refactored the connection dialog to share one UI shell across Web and Electron flows
- Extracted a shared renderer app shell so Electron and Web reuse the same tab and menu controller logic
- CI now runs required unit, Web E2E, and Electron E2E stages before build and deploy
- Tightened the release pipeline so GitHub Releases only publish from `v*` tags after the Web PWA deploy job completes
- Recorded the current v0.7.0 priority order in `ITERATION_PLAN.md`
- Expanded `ITERATION_PLAN.md` with a v0.8.x to v0.9.0 roadmap covering search/filter, command palette, session restore, triggers, workflows, transaction blocks, and pane layouts
- Replaced the Web CI suite with real dialog-driven connection coverage and removed bypass-oriented debug specs from `web/tests`
- Added a current-tab terminal search and direction filter foundation backed by structured terminal entries
- Added a shared command palette foundation with `Ctrl/Cmd+K` and reusable high-frequency actions
- Added a session restore MVP for Web that brings back disconnected tabs, active tab, and terminal filter state after reload
- Added current-tab search result navigation with match counts, next/previous controls, and active
  in-terminal highlight
- Added per-tab read-only trigger rules with highlight badges for matching terminal entries
- Added a per-tab workflow runner MVP for `send -> wait for match -> timeout` automation flows
- Added a per-tab transaction panel MVP that groups terminal traffic into request/response and passive blocks
- Added jump-back navigation from a transaction block to the matching terminal entry
- Added per-transaction star, copy, and export actions in the Blocks panel
- Added per-transaction rename plus `All / Failed / Starred` filtering in the Blocks panel
- Added failure summaries and visible-block export in the Blocks panel
- Added an explicit header theme selector with `System`, `Dark`, and `Light` modes
- Added built-in theme presets and a richer theme panel, including a warm `Claude Canvas` preset
- Refreshed the About dialog to reflect the current product surface, theme, tab count, and active capabilities
- Added version and commit ID metadata to the shared About dialog on both Web and Electron
- Upgraded `electron-builder` to `26.8.1` to pick up the current proxy-agent dependency chain

### Fixed
- Web SerialService now returns a null config before connection to avoid state access errors
- Fixed typo in virtual serial script error message (removed space before "process")
- Synced README_zh web command list with the English documentation
- Cloudflare Pages deploy now skips cleanly when CI secrets are not configured instead of failing the whole workflow
- Stabilized the CI Web E2E startup/teardown flow with an explicit `web:test:ci` script and `wait-on`
- Replaced the custom `web:test:ci` background Vite process management with Playwright `webServer`
  lifecycle management to prevent the GitHub `Web E2E` job from hanging after tests finish
- Switched the Playwright CI web server command to `exec npx vite` and added a 10-minute Web E2E
  job timeout so GitHub Actions no longer waits indefinitely on wrapper processes
- Aligned the Playwright CI web server health-check URL with Vite's HTTPS `localhost` endpoint so
  the self-signed certificate check no longer times out before tests start
- Added `ignoreHTTPSErrors: true` to the Playwright CI `webServer` config so GitHub Actions accepts
  the local self-signed Vite certificate during server readiness checks
- Fixed terminal rendering so transmitted text and binary serial payloads both appear correctly in the shared main-window terminal
- Fixed terminal filtering to operate on stored entries instead of brittle DOM text scraping
- Fixed Electron terminal exports to use an injected native save handler instead of forcing browser-style downloads
- Fixed shared About build metadata loading by routing Web through Vite build constants and Electron through IPC
- Fixed Electron About build metadata so packaged apps read version and commit ID from generated build metadata instead of runtime `git`
- Removed the unused Electron BrowserView tab path from `window-manager` so desktop code matches the active shared renderer architecture
- Replaced the Cloudflare Pages deploy GitHub Action wrapper with a direct `wrangler` CLI call so
  the `Deploy Web PWA` job no longer fails during third-party action download
- Fixed the CI Web E2E runner to stop the full Vite process group instead of hanging on shell exit
- Bumped the `tar` override to `7.5.10` to clear the remaining Dependabot tar advisories
- Removed the vulnerable `@tootallnate/once@2` chain by upgrading the packaging toolchain
- Pinned `cacache -> glob` to `10.5.0` to clear the remaining high-severity glob advisory
- Configured the CI workflow with an `electron-builder-binaries` mirror so macOS packaging can fetch DMG tooling reliably
- Pinned the macOS build runner to `macos-15-intel` so DMG packaging uses the supported x64 toolchain on GitHub Actions
- Added an explicit macOS CI prefetch for the `dmg-builder` bundle and wired `CUSTOM_DMGBUILD_PATH` to bypass the broken mirror download path
- Limited the macOS CI packaging path to `x64 DMG` so GitHub Actions no longer blocks on the unstable arm64 DMG detach step

### Tests
- Added logging lifecycle coverage for SerialService
- Added unit coverage for shared serial abstractions
- Added instrumented Jest coverage for shared/Web frontend modules and new unit tests for
  `AppShell`, `TabComponent`, `TerminalComponent`, and `terminalEntries`
- Added unit coverage for `TabManager` state transitions and `ConnectionDialog` port selection /
  connect flows
- Added unit coverage for `WebSerialProvider`, `EventManager`, and `LogManager`
- Added unit coverage for shared core helpers plus deeper `TabComponent` and `AppShell` behaviors
- Added unit and Web E2E coverage for trigger rule matching, persistence, and UI highlighting
- Added unit and Web E2E coverage for workflow normalization, runner state transitions, and UI execution
- Added unit and Web E2E coverage for transaction grouping, block panel rendering, and jump navigation
- Added unit and Web E2E coverage for transaction star, copy, and export actions
- Added unit coverage for transaction rename and failed/starred filtering in the Blocks panel
- Added unit coverage for transaction failure summaries and visible-block export

---

## [0.6.0] - 2026-02-01

### Added
- **Patterm Web (PWA)**: Browser-based serial terminal using Web Serial API
  - Progressive Web App with offline support
  - Installable as desktop app from browser
  - Service worker for offline functionality
  - Responsive UI matching desktop version
  - Browser support: Chrome 89+, Edge 89+, Opera 75+
- **Code Refactoring**: Shared modules to reduce duplication
  - `src/shared/css/base.css`: 500 lines of shared styles
  - `src/shared/js/constants.js`, `formatters.js`, `theme.js`, `utils.js`
  - Desktop CSS reduced by 78%, web CSS by 52%
- **E2E Testing**: Playwright test suite with virtual serial integration
- **GitHub Automation**: Dependabot and Opencode workflow configuration
- **Conditional Debug Logging**: Debug utility with localStorage/URL toggle
- **Rate Decay**: Status bar rates reset to 0 B/s after 2 seconds of inactivity

### Changed
- **Node.js Requirement**: Minimum version now 20.x (serialport 13.0.0 drops Node 16/18)
- **Status Bar**: Full width, no padding gaps, transparent background, real-time updates
- **electron**: Updated to 40.0.0 (latest stable)

### Fixed
- Security vulnerabilities: tar (7.5.3→7.5.7), lodash (4.17.21→4.17.23)
- Status bar positioning cut-off at viewport edge
- Duplicate `.main-content` CSS definition removed
- Real-time rate updates now trigger immediately on data transfer
- Serial port opening with proper async handling
- Web Serial API error handling and debugging improvements

### New NPM Scripts
```bash
npm run web:dev      # Start Vite dev server (HTTPS, localhost:5173)
npm run web:build    # Build web version for production
npm run web:preview  # Preview production build
npm run web:serve    # Serve with HTTPS
npm run web:test     # Run Playwright E2E tests
```

---

## [0.5.0] - 2026-01-18

### Added
- **Tab Right-Click Context Menu**:
  - Close Tab, Disconnect/Reconnect, Clear Screen
  - Save Output to file, Start/Stop Logging
  - Copy All Text, Rename Tab, Show Connection Settings
- **Terminal Right-Click Context Menu**:
  - Clear Screen, Save Output, Copy All Text
- **Status Bar Improvements**:
  - Full serial port configuration in compact format (e.g., '115200 8N1')
  - Connection Duration display (shows time since connection established)
  - Connection Created time display
  - Current real-time clock
- **IPC Handlers**: New context menu actions and tab operations

### Changed
- Removed duplicate RX/TX rate text sections, keeping icon-only badges for cleaner UI
- Status bar now displays all key metrics in a compact, organized layout

### Developer
- Updated AGENTS.md to require running lint and tests before committing

---

## [0.4.0] - 2026-01-18

### Added
- **Timestamp Display**: Millisecond-precision timestamps on all serial data lines
- **Enhanced Newline Handling**: Proper support for CRLF (\\r\\n) and CR (\\r) line endings
- **RX/TX Byte Counters**: Real-time byte counters for received and transmitted data
- **Status Bar**: Comprehensive status bar with:
  - Port name and connection status
  - RX/TX byte totals
  - Data rate indicators (B/s) with animated badges
  - Connection duration
  - Created time and current time
- **Windows Virtual Serial Support**:
  - `scripts/setup-com0com.bat` - Automated com0com configuration
  - `scripts/virtual-serial-win.py` - PySerial-based virtual serial bridge
- **In-App Debug Logging**: Enhanced debug logging for renderer diagnostics

### Changed
- Optimized terminal rendering to handle partial data chunks correctly
- Robust reconnect logic with preserved connection configuration

### Fixed
- Serial data now displays as text instead of numeric arrays
- Connection dialog port dropdown now works correctly (removed default value interference)
- Restored missing `updateConnectionStatus` function in tab renderer
- Removed reference to deleted `tabDuration` element to prevent crash loop
- Raw serial data support enabled with proper buffer handling
- Input placeholder visibility restored

### Testing
- Expanded Jest coverage across shared UI shell, web bootstrap, dialog, tab, service, and Electron window helper modules
- `npm run test:coverage` now passes the repository-wide 50% global threshold locally

### Added
- Cross-tab global search overlay with `All` / `RX` / `TX` / `Error` scopes
- Jump from a global search result directly into the target tab and matching terminal entry

---

## [0.3.0] - 2025-01-17

### Added
- **Testing Framework**: Jest test framework with 39 test cases
  - Unit tests for SerialService and SerialServiceManager
  - Coverage thresholds configured (50%)
  - Test scripts: `npm test`, `npm run test:watch`, `npm run test:coverage`
- **Multi-Architecture Builds**:
  - macOS: x64 + ARM64 (Apple Silicon) DMG
  - Linux: x64 + ARM64 AppImage and deb packages
  - Windows: x64 NSIS installer + Portable executable
- **CI/CD Improvements**:
  - Automatic release creation on tag push (v*)
  - Cross-platform build artifacts uploaded to releases
  - Contents write permission for releases
  - Artifact filtering to only upload release packages
- **Documentation**:
  - GitHub badges in README (release, license, issues, stars)
  - Tech stack badges with versions
  - Platform badges with architecture info
  - CI/CD status badge
  - Synchronized README_zh.md with all updates
- **Security**: npm overrides to fix tar vulnerability (GHSA-8qq5-rm4j-mr97)

### Changed
- Electron Builder configuration for multi-architecture builds
- Package.json version synchronized with release tags
- Improved README layout with centered header and navigation

### Fixed
- License badge now uses static badge (GitHub API had issues)
- Windows ARM64 build removed (native module compilation issue)
- .claude/settings.local.json now tracked in git

---

## [Unreleased] - Previous versions

### Added
- Debug Console window for real-time application logging
- Color-coded log levels (info, warn, error, debug) in debug console
- Selectable and copyable log entries in debug console
- Debug Console menu item with Ctrl/Cmd+Shift+D shortcut
- Detailed debug logging for connection and tab creation processes
- Per-tab serial connection management with independent serial instances
- Connection dialog modal for creating new connections with all configuration options
- Custom tab naming support with automatic fallback to port path
- Connection status indicators (● connected, ○ disconnected) in tab titles
- Automatic serial port disconnection when closing tabs
- Per-tab terminal and input field for independent communication
- Connection dialog with port refresh functionality
- SerialServiceManager for managing multiple serial connections simultaneously
- Improved tab layout with dynamic bounds calculation to prevent window occlusion

### Changed
- Upgraded Electron from 28.1.0 to 40.0.0
- Removed serial port configuration from main toolbar
- Updated "New Tab" to "New Connection" with dialog workflow
- Tab switching now activates corresponding BrowserView with proper bounds
- All serial operations now require tabId parameter
- Menu item renamed from "New Window" to "New Connection"
- Improved window resizing to recalculate layout metrics dynamically

### Fixed
- Increased input bar padding from 10px to 15px 20px for better spacing
- Increased connection dialog height from 450px to 550px to fit all content
- Fixed tab creation to only happen after successful connection
- Fixed tab ID consistency between window manager and serial service manager
- Fixed tab:created event to use correct tabId property
- Removed deprecated remote module from connection dialog
- Replaced alert() with selectable in-page error messages

---

## [1.0.0] - 2024-01-16

### Added
- Initial release of Patterm serial terminal application
- Multi-window tab system for managing multiple serial connections
- Complete UART configuration support (baud rate, data bits, stop bits, parity, flow control)
- Real-time serial I/O with minimal latency
- File logging with manual/continuous modes
- Cross-platform support (Windows, macOS, Linux)
- Keyboard shortcuts (Ctrl/Cmd+N for new tab, Ctrl/Cmd+W to close window)
- About dialog with application information
- Comprehensive documentation in English and Chinese
- GitHub Actions CI/CD pipeline for automated builds and testing

### Technical Implementation
- Electron-based desktop application
- SerialPort.js for serial communication
- BrowserView for tab content management
- IPC communication pattern for main-renderer processes
- Custom event emitter pattern for serial services
- Responsive UI with modern CSS styling
