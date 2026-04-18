# Threads Auto-Refresh — Design

**Date:** 2026-04-17
**Status:** Approved, ready for implementation plan

## Problem

When the Threads notifications page (`https://www.threads.com/activity`) is left open for a while, new notifications don't auto-load. A "Refresh" affordance appears but requires a manual click. The user wants new notifications to arrive in the background while they work in other windows/tabs, without manually refreshing.

## Solution summary

A small Chrome extension (Manifest V3) that, on a user-configurable interval, simulates a click on the side-nav Activity link inside any open `threads.com/activity` tab — but only when the tab is not currently being viewed. Threads treats the click as a soft route re-enter, triggering a GraphQL refetch and re-rendering the notifications feed without a full page reload.

## Goals

- Auto-refresh notifications at a configurable cadence (30s / 1m / 5m / custom seconds, min 30s)
- Soft-refresh via in-page click, not a full page reload (no flash)
- Skip refresh when the tab is the user's currently-focused tab
- Degrade gracefully to `chrome.tabs.reload()` if the DOM selector ever breaks
- On/off toggle persisted across browser sessions

## Non-goals

- Generic auto-refresh for arbitrary URLs (out of scope; single-site focus)
- Notification sound/desktop alerts (out of scope)
- Unread-count badge on the extension icon (out of scope)
- Support for threads.net (can be added later; scope is threads.com/activity)

## Architecture

Three-component Manifest V3 extension:

### 1. Background service worker (`background.js`)

Owns the refresh loop. Responsibilities:

- On `chrome.runtime.onInstalled` and `chrome.runtime.onStartup`: read `{ enabled, intervalSeconds }` from `chrome.storage.sync` and (re)create a `chrome.alarms` alarm named `threads-refresh` with `periodInMinutes = intervalSeconds / 60`.
- On `chrome.storage.onChanged`: re-create or clear the alarm to match the new settings.
- On `chrome.alarms.onAlarm` tick for `threads-refresh`:
  1. `chrome.tabs.query({ url: 'https://www.threads.com/activity*' })` to find matching tabs
  2. For each tab, determine whether it's currently "being viewed":
     - `tab.active === true` AND the parent window's `focused === true` (`await chrome.windows.get(tab.windowId)`)
  3. For each tab that is NOT being viewed, `chrome.tabs.sendMessage(tabId, { type: 'soft-refresh' })`.
  4. If the content script responds with `{ ok: false, reason: 'selector-missing' }`, fall back to `chrome.tabs.reload(tabId)` and record the failure in `chrome.storage.local` for the popup to surface.

### 2. Content script (`content.js`)

Injected on `https://www.threads.com/activity*` (declared in `manifest.json` under `content_scripts`). Responsibilities:

- `chrome.runtime.onMessage` listener for `{ type: 'soft-refresh' }`.
- On message: `const el = document.querySelector('a[href="/activity"]')`.
  - If found: `el.click()`, respond `{ ok: true }`.
  - If not found: respond `{ ok: false, reason: 'selector-missing' }`.

### 3. Popup (`popup.html` + `popup.js` + `popup.css`)

Small UI shown when the user clicks the extension icon. Controls:

- **Enabled toggle** (checkbox or switch)
- **Interval** — radio group: `30s` / `1m` / `5m` / `Custom`, with a seconds input when Custom is selected. Values clamped to `>= 30` (Chrome MV3 alarms min).
- **Status line** — "Last refresh: HH:MM:SS" (from `chrome.storage.local`) and, if applicable, a warning: "Selector failed at HH:MM — falling back to full reload."

Writes to `chrome.storage.sync`:
```
{
  enabled: boolean,         // default: false
  intervalPreset: '30s' | '1m' | '5m' | 'custom',
  intervalSeconds: number,  // >= 30
}
```

Writes to `chrome.storage.local` (not synced; per-device status):
```
{
  lastRefreshAt: number | null,   // epoch ms
  lastFallbackAt: number | null,  // epoch ms, when selector missing
}
```

## Data flow

```
User toggles popup ──► chrome.storage.sync ──► storage.onChanged ──► service worker
                                                                          │
                                                                          ▼
                                                                chrome.alarms.create
                                                                          │
                                                                          ▼ (each tick)
                                   chrome.tabs.query({url: '…/activity*'})
                                                                          │
                                           ┌──────── for each tab ───────┘
                                           ▼
                      Is tab active AND its window focused?
                                           │
                           yes ──► skip    │
                                           │ no
                                           ▼
                      chrome.tabs.sendMessage(tabId, {type: 'soft-refresh'})
                                           │
                                           ▼
                 Content script: document.querySelector('a[href="/activity"]').click()
                                           │
                                           ▼
                 Threads SPA refetches feed via GraphQL → new notifications render
```

## Permissions (manifest.json)

```json
{
  "manifest_version": 3,
  "name": "Threads Auto-Refresh",
  "version": "0.1.0",
  "permissions": ["alarms", "tabs", "storage"],
  "host_permissions": ["https://www.threads.com/activity*"],
  "background": { "service_worker": "background.js" },
  "action": { "default_popup": "popup.html" },
  "content_scripts": [{
    "matches": ["https://www.threads.com/activity*"],
    "js": ["content.js"],
    "run_at": "document_idle"
  }],
  "icons": { "16": "icons/16.png", "48": "icons/48.png", "128": "icons/128.png" }
}
```

## Project layout

```
threads-auto-refresh/
  manifest.json
  background.js
  content.js
  popup.html
  popup.js
  popup.css
  icons/
    16.png
    48.png
    128.png
  docs/
    superpowers/
      specs/
        2026-04-17-threads-auto-refresh-design.md   (this file)
  CLAUDE.md
  README.md
  .gitignore
```

## Edge cases & behavior

| Case | Handling |
|---|---|
| Multiple `/activity` tabs open | Each non-visible tab is refreshed independently on the tick. |
| No `/activity` tab open | Alarm tick finds zero tabs, does nothing. |
| User toggles off | Service worker calls `chrome.alarms.clear('threads-refresh')`. |
| Browser restart | `onStartup` handler re-reads storage and re-creates the alarm. |
| Chrome minimized / not focused | No window has `focused: true` → refresh proceeds for all `/activity` tabs. |
| Custom interval < 30s | Clamped to 30s in popup before write; service worker re-clamps defensively. |
| `a[href="/activity"]` selector goes missing | Content script responds with `selector-missing`, background falls back to `chrome.tabs.reload()`, popup surfaces a warning. |
| Tab is loading / navigating during tick | `sendMessage` may error; swallow and retry next tick. |
| User is composing a reply in a background `/activity` tab | Best-effort: soft-refresh does re-render the feed, which may interrupt mid-compose. Acceptable trade-off for v1; revisit if it proves annoying. |

## Verification plan

1. **Manual smoke test** — load unpacked extension, open `/activity`, switch to another tab, observe new notifications appear in the background after the configured interval.
2. **Visibility gating** — open `/activity` in the foreground, wait past the interval, verify the page does NOT refresh.
3. **Toggle off** — disable in popup, verify no more refreshes occur.
4. **Interval change** — change from 1m to 30s, verify new cadence takes effect within one tick.
5. **Fallback** — temporarily modify content script to always return `selector-missing`, verify full `tabs.reload` fires and popup shows warning.
6. **Multi-tab** — open two `/activity` tabs, focus a different tab entirely, verify both refresh.

## Open questions (none blocking)

- Should we track and display the number of new notifications received since the user last viewed the tab? (Out of scope for v1.)
- Should the extension show a badge count on its icon? (Out of scope for v1.)

## Findings from DOM investigation

Investigation performed 2026-04-17 against `https://www.threads.com/activity` (logged in). Findings:

- The side-nav Activity icon is a plain anchor: `a[href="/activity"]` — exactly one on the page.
- Clicking it when URL is already `/activity` produces:
  - 2× POST to `https://www.threads.com/graphql/query` (feed refetch)
  - 1× POST to `https://www.threads.com/ajax/navigation/`
  - 1× POST to `https://www.threads.com/ajax/bz?…__crn=comet.threads.BarcelonaActivityFeedColumnRoute` (route telemetry)
  - Fresh avatar image loads as the list updates
- No full-page reload, no visible flash.
- The column-title anchor (`a[aria-label="Column title"][href^="/activity"]`) is a less stable alternative and not needed.
