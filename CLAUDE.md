# CLAUDE.md

Project-specific guidance for Claude Code working in this repo.

## Project

**Threads Auto-Refresh** — A Manifest V3 Chrome extension that keeps `https://www.threads.com/activity` in sync by periodically soft-refreshing open tabs (clicking the side-nav Activity link to trigger a GraphQL refetch) on a user-configured interval, but only when the tab is not currently being viewed.

See `docs/superpowers/specs/2026-04-17-threads-auto-refresh-design.md` for the full design.

## Research requirement: context7

**Always use context7 before writing or modifying Chrome extension code.** The Chrome extension APIs (especially Manifest V3 service workers, `chrome.alarms`, `chrome.tabs`, `chrome.storage`, `chrome.scripting`) evolve; training data is not authoritative.

- Before adding or modifying any `chrome.*` API call, query context7 for the current API signature, permissions, and MV3 caveats (minimum alarm periods, service worker lifecycle, message-passing patterns, host permission requirements).
- Library IDs to use:
  - `/websites/developer_chrome_extensions_reference_api` — API reference (first choice for specific `chrome.*` calls)
  - `/websites/developer_chrome_extensions` — general guides
  - `/websites/developer_chrome_extensions_reference_manifest` — manifest keys
- This applies even for APIs that feel obvious. Verify minimum periods, required permissions, and promise/callback support before writing code.

Apply the same rule to any other library or framework the project adopts later.

## Architecture at a glance

Three components (see spec for detail):

- `background.js` — MV3 service worker. Owns `chrome.alarms`. On each tick, queries open `threads.com/activity*` tabs, skips the one the user is actively viewing, and messages the content script to soft-refresh the rest.
- `content.js` — injected on `threads.com/activity*`. On message, clicks `a[href="/activity"]` to trigger Threads' SPA to refetch. Falls back to error response if selector is missing.
- `popup.html` / `popup.js` — settings UI (enable toggle, interval presets 30s / 1m / 5m / custom). Writes to `chrome.storage.sync`.

## Key constraints

- **Chrome MV3 alarms minimum period: 30 seconds.** Shorter intervals are silently clamped by Chrome. Clamp in popup and defensively in background.
- **Single-tab "visibility" check** uses `tab.active && (await chrome.windows.get(tab.windowId)).focused`. When Chrome itself isn't focused, no window is focused → refresh proceeds (desired).
- **Selector fragility** — `a[href="/activity"]` works today but Meta can change it. The soft-refresh path must gracefully fall back to `chrome.tabs.reload(tabId, { bypassCache: false })` and record a warning the popup displays.
- **No build step** — plain HTML/CSS/JS, loaded unpacked for dev. Keep it that way unless there's a strong reason to add tooling.

## Testing

Manual testing via Chrome's "Load unpacked" extension loader. See the verification plan in the design spec. No automated test suite for v1 (single-site, DOM-dependent behavior is hard to unit-test usefully).

## Commit style

Conventional-ish short subject lines; body explains why when it's not obvious from the diff. Small, focused commits. Spec and docs commits separate from code commits where practical.
