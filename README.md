# Threads Auto-Refresh

A small Chrome extension (Manifest V3) that keeps your Threads notifications tab up to date automatically.

When you leave `https://www.threads.com/activity` open in a background tab, new notifications don't load on their own — Threads shows a "Refresh" button you have to click. This extension clicks it for you, at a cadence you choose, but only when the tab isn't the one you're currently looking at.

## How it works

On each tick of a `chrome.alarms` timer, the extension finds open `threads.com/activity` tabs. For each one that isn't your currently-focused tab, it sends a message to an injected content script, which clicks the side-nav Activity link. Threads' SPA treats that as a route re-enter and refetches the feed via GraphQL — no full page reload, no flash.

## Install (development)

1. Clone this repo.
2. Open `chrome://extensions`.
3. Enable "Developer mode" (top right).
4. Click "Load unpacked" and select this folder.
5. Click the extension icon, set an interval, flip the toggle on.

## Settings

- **Enabled** — on/off.
- **Interval** — 30 seconds / 1 minute / 5 minutes / custom (min 30s; Chrome enforces this for MV3 alarms).

## Design

Full design spec: [`docs/superpowers/specs/2026-04-17-threads-auto-refresh-design.md`](docs/superpowers/specs/2026-04-17-threads-auto-refresh-design.md).
