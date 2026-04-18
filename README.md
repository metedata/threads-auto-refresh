# Threads Auto-Refresh

<p align="center">
  <img src="icons/128.png" alt="Threads Auto-Refresh icon" width="128" height="128"/>
</p>

<p align="center">
  A small, unofficial Chrome extension that keeps your Threads notifications tab up to date in the background — without the page flash of a full reload.
</p>

---

## Why

If you leave `https://www.threads.com/activity` open in a background tab, new notifications don't load on their own — Threads shows a "Refresh" affordance that you have to click manually. This extension clicks it for you, at a cadence you choose, **but only when the tab isn't the one you're currently looking at**.

## How it works

On each tick of a `chrome.alarms` timer, the service worker:

1. Finds open tabs matching `threads.com/activity*`.
2. Skips any tab that's active in a focused window (so it never yanks the page out from under you).
3. For each remaining tab, sends a message to the injected content script.
4. The content script calls `.click()` on the side-nav Activity link (`a[href="/activity"]`), which Threads' SPA treats as a route re-enter — triggering a GraphQL refetch and rendering new notifications with no full-page reload.

If Threads ever changes the DOM and the selector goes missing, the extension falls back to `chrome.tabs.reload()` and the popup surfaces a warning so you know to update the selector.

```
Alarm tick → background queries /activity tabs
                       │
         filter out the one you're looking at
                       │
                   per remaining tab
                       │
         sendMessage → content.js clicks a[href="/activity"]
                       │
            Threads SPA refetches feed
                       │
              new notifications render
```

## Install

No Chrome Web Store listing — load it unpacked from source:

1. `git clone https://github.com/metedata/threads-auto-refresh.git`
2. Open `chrome://extensions`
3. Enable **Developer mode** (top right)
4. Click **Load unpacked** and select the cloned folder
5. Pin the extension and open the popup — toggle **Enabled**, pick an interval

## Settings

- **Enabled** — on/off.
- **Interval** — 30 seconds / 1 minute / 5 minutes / custom (minimum 30s; Chrome's MV3 alarms API enforces this floor).

The popup also shows the last-refresh timestamp and a warning banner if the fallback reload path fired (the selector probably needs updating).

## Project layout

```
manifest.json       Manifest V3 declaration
background.js       Service worker — alarm lifecycle + tick handler
content.js          Injected on /activity — clicks the refresh target
lib.js              Shared utilities (UMD: Node tests + extension contexts)
popup.html/css/js   Settings UI
icons/              16 / 48 / 128 PNGs rasterized from icon.svg
test/lib.test.js    Unit tests for the pure utility functions
docs/               Design spec and implementation plan
```

No build step. Plain HTML / CSS / JS.

## Development

```bash
# run unit tests (Node ≥ 18, zero dependencies)
npm test

# re-rasterize icons from icon.svg after editing
cd icons
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --disable-gpu \
  --screenshot=128.png --window-size=128,128 \
  --default-background-color=00000000 \
  "file://$(pwd)/icon.svg"
sips -z 48 48 128.png --out 48.png
# 16.png is rendered separately from icon-16.svg (simpler composition at small size)
```

After code changes: reload the extension at `chrome://extensions`. For content script changes, also reload the `/activity` tab.

## Known limitations

- **30-second floor.** Chrome MV3 alarms cannot fire faster than every 30 seconds.
- **Selector fragility.** Meta can rename/restructure the side-nav Activity link at any time. The extension handles this gracefully (full-reload fallback + popup warning) but you'll need to update the selector in `content.js` when it happens.
- **threads.net not supported.** Only `www.threads.com/activity*` is matched.
- **First-run install.** Content scripts only inject on tabs loaded *after* the extension was installed — reload any already-open `/activity` tab once after first install.

## Design docs

- [`docs/superpowers/specs/`](docs/superpowers/specs/) — design spec with architecture, data flow, edge cases, verification plan
- [`docs/superpowers/plans/`](docs/superpowers/plans/) — step-by-step implementation plan used to build v0.1.0

## Disclaimer

Not affiliated with, endorsed by, or connected to Meta Platforms, Inc. "Threads" is a trademark of Meta Platforms, Inc. This is an independent project built for personal use.

## License

MIT
