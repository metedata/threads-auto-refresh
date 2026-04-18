# Threads Auto-Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Manifest V3 Chrome extension that auto-refreshes `https://www.threads.com/activity` on a user-chosen cadence, skipping the refresh when the tab is currently visible, by simulating a click on `a[href="/activity"]` in the Threads side nav (soft refresh — no page flash).

**Architecture:** Three-file extension (background service worker + content script + popup), plus a small shared utility module. The service worker owns `chrome.alarms`; on each tick it queries matching tabs, checks which are visible, and messages the content script in the rest. The content script performs the DOM click. The popup writes settings to `chrome.storage.sync`. Fallback to full `chrome.tabs.reload()` if the DOM selector disappears.

**Tech Stack:** Plain HTML/CSS/JS (no build step). Manifest V3. Node's built-in test runner (`node --test`, zero deps) for the one shared utility module. Manual verification via Chrome's "Load unpacked" for everything else.

---

## File structure

All files sit at the repo root (conventional flat layout for a small MV3 extension loaded unpacked). No `src/` subdirectory.

- `manifest.json` — extension manifest, permissions, registration of background/content/popup
- `lib.js` — UMD-ish shared utility module. Used by background and popup via `importScripts` / `<script>`. Also consumable by Node tests via `require()`.
- `background.js` — MV3 service worker. Owns alarm lifecycle, tick handler, visibility check, messaging, fallback.
- `content.js` — runs on `threads.com/activity*`. Listens for `soft-refresh` message. Clicks `a[href="/activity"]`. Reports success / `selector-missing`.
- `popup.html` / `popup.css` / `popup.js` — settings UI.
- `test/lib.test.js` — Node unit tests for `lib.js`.
- `package.json` — minimal; only defines `"test": "node --test test/*.test.js"`. No runtime deps.

Icons are deferred (Chrome accepts extensions without icons and shows a default puzzle glyph; user can add later).

---

## Task 1: Bootable manifest skeleton

**Goal:** Produce the minimum viable extension that loads in Chrome without errors. Nothing functional yet — this just gives us a feedback loop.

**Files:**
- Create: `manifest.json`
- Create: `popup.html` (placeholder)

- [ ] **Step 1.1: Write `manifest.json`**

`manifest.json`:
```json
{
  "manifest_version": 3,
  "name": "Threads Auto-Refresh",
  "version": "0.1.0",
  "description": "Periodically soft-refreshes the Threads notifications tab in the background.",
  "permissions": ["alarms", "tabs", "storage"],
  "host_permissions": ["https://www.threads.com/activity*"],
  "action": { "default_popup": "popup.html", "default_title": "Threads Auto-Refresh" }
}
```

- [ ] **Step 1.2: Write placeholder `popup.html`**

`popup.html`:
```html
<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Threads Auto-Refresh</title></head>
  <body style="font-family: system-ui; padding: 12px; min-width: 220px;">
    <p>Placeholder — settings UI comes in Task 5.</p>
  </body>
</html>
```

- [ ] **Step 1.3: Load unpacked, verify no errors**

1. Open `chrome://extensions` in Chrome
2. Enable "Developer mode" (top right)
3. Click "Load unpacked"
4. Select `/Users/mete/Developer/threads-auto-refresh/`
5. Confirm the extension card appears with no red "Errors" button
6. Pin the extension and click its icon; the placeholder popup should appear

Expected: card titled "Threads Auto-Refresh", version 0.1.0, no errors.

- [ ] **Step 1.4: Commit**

```bash
git add manifest.json popup.html
git commit -m "feat: bootable manifest + placeholder popup"
```

---

## Task 2: Shared utility module with tests

**Goal:** Extract the pure logic (interval clamping, preset mapping, visibility predicate) into a single module with unit tests. Doing this up front avoids sprinkling the same rules across three entry points.

**Files:**
- Create: `lib.js`
- Create: `test/lib.test.js`
- Create: `package.json`

**Design:** `lib.js` uses a UMD-style wrapper so it works in three contexts: service worker (via `importScripts`), popup (via `<script src>`), and Node test runner (via `require`). Public API:

- `clampInterval(seconds: number): number` — enforces MV3's 30-second floor. Rounds down to integer.
- `presetToSeconds(preset: '30s'|'1m'|'5m'|'custom', customSeconds?: number): number` — maps preset to seconds; for `'custom'` clamps `customSeconds`.
- `isTabVisible(tab: {active: boolean}, windowInfo: {focused: boolean}): boolean` — true iff tab is the active tab of a focused window.
- `DEFAULT_SETTINGS` — frozen default settings object for consistent initialization across popup and background.

- [ ] **Step 2.1: Initialize `package.json`**

`package.json`:
```json
{
  "name": "threads-auto-refresh",
  "version": "0.1.0",
  "private": true,
  "description": "Chrome extension that auto-refreshes the Threads notifications tab.",
  "scripts": {
    "test": "node --test test/*.test.js"
  }
}
```

- [ ] **Step 2.2: Write the failing tests**

`test/lib.test.js`:
```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib.js');

test('clampInterval enforces 30s floor', () => {
  assert.equal(lib.clampInterval(0), 30);
  assert.equal(lib.clampInterval(10), 30);
  assert.equal(lib.clampInterval(29), 30);
  assert.equal(lib.clampInterval(30), 30);
  assert.equal(lib.clampInterval(31), 31);
  assert.equal(lib.clampInterval(3600), 3600);
});

test('clampInterval floors fractional seconds', () => {
  assert.equal(lib.clampInterval(45.9), 45);
  assert.equal(lib.clampInterval(29.9), 30); // floored to 29 then clamped to 30
});

test('clampInterval treats non-numbers as the floor', () => {
  assert.equal(lib.clampInterval(NaN), 30);
  assert.equal(lib.clampInterval(undefined), 30);
  assert.equal(lib.clampInterval('hello'), 30);
});

test('presetToSeconds maps named presets', () => {
  assert.equal(lib.presetToSeconds('30s'), 30);
  assert.equal(lib.presetToSeconds('1m'), 60);
  assert.equal(lib.presetToSeconds('5m'), 300);
});

test('presetToSeconds custom uses clamped customSeconds', () => {
  assert.equal(lib.presetToSeconds('custom', 120), 120);
  assert.equal(lib.presetToSeconds('custom', 10), 30);
  assert.equal(lib.presetToSeconds('custom', undefined), 30);
});

test('presetToSeconds unknown preset falls back to 60', () => {
  assert.equal(lib.presetToSeconds('bogus'), 60);
});

test('isTabVisible requires both active tab and focused window', () => {
  assert.equal(lib.isTabVisible({ active: true },  { focused: true }),  true);
  assert.equal(lib.isTabVisible({ active: true },  { focused: false }), false);
  assert.equal(lib.isTabVisible({ active: false }, { focused: true }),  false);
  assert.equal(lib.isTabVisible({ active: false }, { focused: false }), false);
});

test('DEFAULT_SETTINGS shape', () => {
  assert.deepEqual(lib.DEFAULT_SETTINGS, {
    enabled: false,
    intervalPreset: '1m',
    intervalSeconds: 60,
  });
});
```

- [ ] **Step 2.3: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL with `Cannot find module '../lib.js'`.

- [ ] **Step 2.4: Write `lib.js`**

`lib.js`:
```javascript
(function (root) {
  'use strict';

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    intervalPreset: '1m',
    intervalSeconds: 60,
  });

  const MIN_INTERVAL_SECONDS = 30;

  function clampInterval(seconds) {
    const n = Math.floor(Number(seconds));
    if (!Number.isFinite(n)) return MIN_INTERVAL_SECONDS;
    return Math.max(MIN_INTERVAL_SECONDS, n);
  }

  function presetToSeconds(preset, customSeconds) {
    switch (preset) {
      case '30s': return 30;
      case '1m':  return 60;
      case '5m':  return 300;
      case 'custom': return clampInterval(customSeconds);
      default: return 60;
    }
  }

  function isTabVisible(tab, windowInfo) {
    return Boolean(tab && tab.active && windowInfo && windowInfo.focused);
  }

  const api = { DEFAULT_SETTINGS, MIN_INTERVAL_SECONDS, clampInterval, presetToSeconds, isTabVisible };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.ThreadsAutoRefreshLib = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

- [ ] **Step 2.5: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — 7 tests pass.

- [ ] **Step 2.6: Commit**

```bash
git add package.json lib.js test/lib.test.js
git commit -m "feat: shared utility module + unit tests"
```

---

## Task 3: Content script (soft-refresh click)

**Goal:** Script injected on `threads.com/activity*` that receives a message from the background and clicks the Activity side-nav link. This is the piece we verified during brainstorming works as a soft refresh.

**Files:**
- Create: `content.js`
- Modify: `manifest.json`

- [ ] **Step 3.1: Write `content.js`**

`content.js`:
```javascript
'use strict';

const ACTIVITY_NAV_SELECTOR = 'a[href="/activity"]';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'soft-refresh') return false;

  const el = document.querySelector(ACTIVITY_NAV_SELECTOR);
  if (!el) {
    sendResponse({ ok: false, reason: 'selector-missing' });
    return false;
  }

  try {
    el.click();
    sendResponse({ ok: true });
  } catch (err) {
    sendResponse({ ok: false, reason: 'click-threw', message: String(err) });
  }
  return false;
});
```

- [ ] **Step 3.2: Register the content script in `manifest.json`**

Add this block to `manifest.json` before the closing brace (sibling to `"action"`):

```json
  ,"content_scripts": [
    {
      "matches": ["https://www.threads.com/activity*"],
      "js": ["content.js"],
      "run_at": "document_idle"
    }
  ]
```

Final `manifest.json`:
```json
{
  "manifest_version": 3,
  "name": "Threads Auto-Refresh",
  "version": "0.1.0",
  "description": "Periodically soft-refreshes the Threads notifications tab in the background.",
  "permissions": ["alarms", "tabs", "storage"],
  "host_permissions": ["https://www.threads.com/activity*"],
  "action": { "default_popup": "popup.html", "default_title": "Threads Auto-Refresh" },
  "content_scripts": [
    {
      "matches": ["https://www.threads.com/activity*"],
      "js": ["content.js"],
      "run_at": "document_idle"
    }
  ]
}
```

- [ ] **Step 3.3: Manually verify the content script runs and clicks**

1. At `chrome://extensions`, click the extension's "Reload" button.
2. Navigate to `https://www.threads.com/activity` in a logged-in tab.
3. Open the `/activity` page's DevTools → Network tab, filter to `graphql`, so you can see refresh requests.
4. Open the extension's service worker console: on `chrome://extensions`, find this extension's card and click the blue "service worker" link. In that console, paste:
   ```javascript
   chrome.tabs.query({ url: 'https://www.threads.com/activity*' }, tabs =>
     chrome.tabs.sendMessage(tabs[0].id, { type: 'soft-refresh' }, resp => console.log('resp:', resp))
   );
   ```
5. Expected: service worker console logs `resp: {ok: true}` and the `/activity` tab's Network tab shows fresh POSTs to `/graphql/query` and `/ajax/navigation/`. The avatar list on the page re-renders. No full-page flash.

- [ ] **Step 3.4: Commit**

```bash
git add content.js manifest.json
git commit -m "feat: content script performs soft-refresh click"
```

---

## Task 4: Background service worker — settings, alarm lifecycle

**Goal:** Background reads settings on install/startup, creates or clears the alarm to match, and reacts to `chrome.storage.onChanged`. No tick handler yet — that's Task 5.

**Files:**
- Create: `background.js`
- Modify: `manifest.json`

**Design notes:**
- MV3 service workers suspend when idle; state must live in `chrome.storage`, not module scope.
- `chrome.alarms` persists across suspensions and browser restarts, so `onStartup` just needs to re-sync from storage (belt-and-suspenders).
- Single source of truth: `syncAlarm()` reads current settings and enforces the correct alarm state. Called from `onInstalled`, `onStartup`, and `onChanged`.
- Alarm name: `ALARM_NAME = 'threads-refresh'`.

- [ ] **Step 4.1: Write `background.js` (lifecycle only; tick is a no-op for now)**

`background.js`:
```javascript
'use strict';

importScripts('lib.js');
const { DEFAULT_SETTINGS, clampInterval } = self.ThreadsAutoRefreshLib;

const ALARM_NAME = 'threads-refresh';

async function getSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  return { ...DEFAULT_SETTINGS, ...stored };
}

async function syncAlarm() {
  const { enabled, intervalSeconds } = await getSettings();
  const safeSeconds = clampInterval(intervalSeconds);

  if (!enabled) {
    await chrome.alarms.clear(ALARM_NAME);
    return;
  }

  const periodInMinutes = safeSeconds / 60;
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (existing && existing.periodInMinutes === periodInMinutes) return;

  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes, delayInMinutes: periodInMinutes });
}

chrome.runtime.onInstalled.addListener(() => { syncAlarm(); });
chrome.runtime.onStartup.addListener(() => { syncAlarm(); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  const keys = Object.keys(changes);
  if (keys.some(k => k in DEFAULT_SETTINGS)) syncAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  // Tick handler added in Task 5.
});
```

- [ ] **Step 4.2: Register the service worker in `manifest.json`**

Add `"background"` to `manifest.json` as a sibling of `"action"`:

```json
  "background": { "service_worker": "background.js" },
```

Final `manifest.json`:
```json
{
  "manifest_version": 3,
  "name": "Threads Auto-Refresh",
  "version": "0.1.0",
  "description": "Periodically soft-refreshes the Threads notifications tab in the background.",
  "permissions": ["alarms", "tabs", "storage"],
  "host_permissions": ["https://www.threads.com/activity*"],
  "action": { "default_popup": "popup.html", "default_title": "Threads Auto-Refresh" },
  "background": { "service_worker": "background.js" },
  "content_scripts": [
    {
      "matches": ["https://www.threads.com/activity*"],
      "js": ["content.js"],
      "run_at": "document_idle"
    }
  ]
}
```

- [ ] **Step 4.3: Manually verify alarm lifecycle**

1. Reload the extension at `chrome://extensions`.
2. Click the "service worker" link on the extension card to open its DevTools.
3. In that console, run:
   ```javascript
   chrome.alarms.getAll().then(console.log);
   ```
   Expected: `[]` (enabled defaults to false, so no alarm).
4. Enable it manually:
   ```javascript
   chrome.storage.sync.set({ enabled: true, intervalPreset: '30s', intervalSeconds: 30 });
   ```
5. Wait ~1 second, then:
   ```javascript
   chrome.alarms.getAll().then(console.log);
   ```
   Expected: one alarm `{name: 'threads-refresh', periodInMinutes: 0.5, ...}`.
6. Disable:
   ```javascript
   chrome.storage.sync.set({ enabled: false });
   chrome.alarms.getAll().then(console.log);
   ```
   Expected: `[]`.

- [ ] **Step 4.4: Commit**

```bash
git add background.js manifest.json
git commit -m "feat: background service worker owns alarm lifecycle"
```

---

## Task 5: Background tick handler + visibility gating + fallback

**Goal:** On each alarm tick, find matching tabs, skip the one the user is viewing, message the rest, and fall back to full reload if the content script reports `selector-missing`. Record `lastRefreshAt` and `lastFallbackAt` in `chrome.storage.local` for the popup.

**Files:**
- Modify: `background.js`

**Design notes:**
- Visibility check uses `isTabVisible(tab, windowInfo)` from `lib.js`.
- `chrome.tabs.sendMessage` can throw `Could not establish connection. Receiving end does not exist.` if the content script hasn't loaded yet or the tab is mid-navigation. Wrap in try/catch and move on.
- Use `chrome.runtime.lastError` check when calling callback-style APIs; prefer promise form throughout for clarity.
- `lastRefreshAt` updates on any successful refresh (soft or fallback). `lastFallbackAt` updates only when fallback fires.

- [ ] **Step 5.1: Replace the empty tick handler with the full implementation**

Open `background.js`. Replace the existing `chrome.alarms.onAlarm.addListener` block at the bottom with this:

```javascript
const { isTabVisible } = self.ThreadsAutoRefreshLib;
const MATCH_URL = 'https://www.threads.com/activity*';

async function refreshOneTab(tab) {
  let response;
  try {
    response = await chrome.tabs.sendMessage(tab.id, { type: 'soft-refresh' });
  } catch {
    // Content script not ready (tab still loading, or just navigated). Try again next tick.
    return;
  }

  if (response && response.ok) {
    await chrome.storage.local.set({ lastRefreshAt: Date.now() });
    return;
  }

  // Fallback: full reload.
  try {
    await chrome.tabs.reload(tab.id, { bypassCache: false });
    const now = Date.now();
    await chrome.storage.local.set({ lastRefreshAt: now, lastFallbackAt: now });
  } catch {
    // Tab closed between query and reload; ignore.
  }
}

async function handleTick() {
  const tabs = await chrome.tabs.query({ url: MATCH_URL });
  if (tabs.length === 0) return;

  const results = await Promise.all(tabs.map(async (tab) => {
    const win = await chrome.windows.get(tab.windowId).catch(() => null);
    const visible = win ? isTabVisible(tab, win) : false;
    return { tab, visible };
  }));

  await Promise.all(results.filter(r => !r.visible).map(r => refreshOneTab(r.tab)));
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  handleTick();
});
```

Full `background.js` after this task:
```javascript
'use strict';

importScripts('lib.js');
const { DEFAULT_SETTINGS, clampInterval, isTabVisible } = self.ThreadsAutoRefreshLib;

const ALARM_NAME = 'threads-refresh';
const MATCH_URL = 'https://www.threads.com/activity*';

async function getSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  return { ...DEFAULT_SETTINGS, ...stored };
}

async function syncAlarm() {
  const { enabled, intervalSeconds } = await getSettings();
  const safeSeconds = clampInterval(intervalSeconds);

  if (!enabled) {
    await chrome.alarms.clear(ALARM_NAME);
    return;
  }

  const periodInMinutes = safeSeconds / 60;
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (existing && existing.periodInMinutes === periodInMinutes) return;

  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes, delayInMinutes: periodInMinutes });
}

async function refreshOneTab(tab) {
  let response;
  try {
    response = await chrome.tabs.sendMessage(tab.id, { type: 'soft-refresh' });
  } catch {
    return;
  }

  if (response && response.ok) {
    await chrome.storage.local.set({ lastRefreshAt: Date.now() });
    return;
  }

  try {
    await chrome.tabs.reload(tab.id, { bypassCache: false });
    const now = Date.now();
    await chrome.storage.local.set({ lastRefreshAt: now, lastFallbackAt: now });
  } catch {}
}

async function handleTick() {
  const tabs = await chrome.tabs.query({ url: MATCH_URL });
  if (tabs.length === 0) return;

  const results = await Promise.all(tabs.map(async (tab) => {
    const win = await chrome.windows.get(tab.windowId).catch(() => null);
    const visible = win ? isTabVisible(tab, win) : false;
    return { tab, visible };
  }));

  await Promise.all(results.filter(r => !r.visible).map(r => refreshOneTab(r.tab)));
}

chrome.runtime.onInstalled.addListener(() => { syncAlarm(); });
chrome.runtime.onStartup.addListener(() => { syncAlarm(); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  const keys = Object.keys(changes);
  if (keys.some(k => k in DEFAULT_SETTINGS)) syncAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  handleTick();
});
```

- [ ] **Step 5.2: Manually verify visibility gating in the background case**

1. Reload the extension.
2. Open service worker DevTools console. Set enabled + 30s:
   ```javascript
   chrome.storage.sync.set({ enabled: true, intervalPreset: '30s', intervalSeconds: 30 });
   ```
3. Open `https://www.threads.com/activity` in a new tab, then switch away to another tab (not activity).
4. Wait for the tick (≤30s). Watch the Network tab on the activity tab (open DevTools on it before switching away). Expected: POSTs to `/graphql/query` and `/ajax/navigation/`.
5. Verify `chrome.storage.local.get('lastRefreshAt').then(console.log)` shows a recent timestamp.

- [ ] **Step 5.3: Manually verify visibility gating in the focused case**

1. Focus the `/activity` tab. Wait past the interval.
2. Watch Network: no `/graphql/query` POSTs should fire on the tick.
3. `chrome.storage.local.get('lastRefreshAt')` timestamp should NOT advance.

- [ ] **Step 5.4: Manually verify fallback path**

1. Temporarily break the selector: in the service worker console, set it by modifying `content.js` to look for `'a[href="/nonexistent"]'` and reload the extension.
2. Reload the activity tab. Switch away. Wait for a tick.
3. Expected: the activity tab performs a full reload (visible page flash). `chrome.storage.local.get(['lastRefreshAt','lastFallbackAt']).then(console.log)` shows both timestamps matching.
4. Revert `content.js` to the original selector and reload.

- [ ] **Step 5.5: Commit**

```bash
git add background.js
git commit -m "feat: tick handler with visibility gating and reload fallback"
```

---

## Task 6: Popup UI

**Goal:** Give the user a settings surface. Enable toggle + interval radio group (30s / 1m / 5m / custom with seconds input) + last-refresh status + fallback warning.

**Files:**
- Create: `popup.css`
- Create: `popup.js`
- Modify: `popup.html` (replace placeholder)

- [ ] **Step 6.1: Write `popup.html`**

Replace `popup.html`:
```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Threads Auto-Refresh</title>
    <link rel="stylesheet" href="popup.css">
  </head>
  <body>
    <h1>Threads Auto-Refresh</h1>

    <label class="toggle">
      <input type="checkbox" id="enabled">
      <span>Enabled</span>
    </label>

    <fieldset id="interval-group">
      <legend>Interval</legend>
      <label><input type="radio" name="preset" value="30s"> 30 seconds</label>
      <label><input type="radio" name="preset" value="1m"> 1 minute</label>
      <label><input type="radio" name="preset" value="5m"> 5 minutes</label>
      <label class="custom">
        <input type="radio" name="preset" value="custom">
        Custom:
        <input type="number" id="custom-seconds" min="30" step="1" disabled>
        <span>sec</span>
      </label>
    </fieldset>

    <p class="status">
      <span id="last-refresh">Last refresh: never</span>
    </p>
    <p class="warning" id="fallback-warning" hidden></p>

    <script src="lib.js"></script>
    <script src="popup.js"></script>
  </body>
</html>
```

- [ ] **Step 6.2: Write `popup.css`**

`popup.css`:
```css
body {
  font-family: -apple-system, system-ui, sans-serif;
  margin: 0;
  padding: 14px 16px;
  min-width: 260px;
  color: #1a1a1a;
}
h1 { font-size: 14px; font-weight: 600; margin: 0 0 12px; }
.toggle { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
fieldset { border: 1px solid #e0e0e0; border-radius: 6px; padding: 8px 12px; margin: 0 0 12px; }
legend { padding: 0 6px; font-size: 12px; color: #555; }
fieldset label { display: flex; align-items: center; gap: 6px; padding: 3px 0; font-size: 13px; }
.custom input[type="number"] { width: 60px; font-size: 13px; }
.status { font-size: 12px; color: #666; margin: 4px 0; }
.warning { font-size: 12px; color: #b00; margin: 4px 0; }
```

- [ ] **Step 6.3: Write `popup.js`**

`popup.js`:
```javascript
'use strict';

const { DEFAULT_SETTINGS, clampInterval, presetToSeconds } = window.ThreadsAutoRefreshLib;

const $enabled = document.getElementById('enabled');
const $presets = document.querySelectorAll('input[name="preset"]');
const $custom  = document.getElementById('custom-seconds');
const $last    = document.getElementById('last-refresh');
const $warn    = document.getElementById('fallback-warning');

function formatTime(ms) {
  if (!ms) return 'never';
  const d = new Date(ms);
  return d.toLocaleTimeString();
}

async function load() {
  const sync  = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  const local = await chrome.storage.local.get(['lastRefreshAt', 'lastFallbackAt']);
  const s = { ...DEFAULT_SETTINGS, ...sync };

  $enabled.checked = s.enabled;
  for (const r of $presets) r.checked = (r.value === s.intervalPreset);
  $custom.value = s.intervalSeconds;
  $custom.disabled = (s.intervalPreset !== 'custom');

  $last.textContent = `Last refresh: ${formatTime(local.lastRefreshAt)}`;

  if (local.lastFallbackAt) {
    $warn.hidden = false;
    $warn.textContent = `Soft-refresh selector failed at ${formatTime(local.lastFallbackAt)} — falling back to full reload. Meta may have changed the DOM.`;
  } else {
    $warn.hidden = true;
  }
}

async function save() {
  const preset = Array.from($presets).find(r => r.checked)?.value || DEFAULT_SETTINGS.intervalPreset;
  $custom.disabled = (preset !== 'custom');

  const customSeconds = clampInterval(Number($custom.value));
  if (preset === 'custom') $custom.value = customSeconds;

  const intervalSeconds = presetToSeconds(preset, customSeconds);

  await chrome.storage.sync.set({
    enabled: $enabled.checked,
    intervalPreset: preset,
    intervalSeconds,
  });
}

$enabled.addEventListener('change', save);
for (const r of $presets) r.addEventListener('change', save);
$custom.addEventListener('change', save);

load();
```

- [ ] **Step 6.4: Manually verify popup behavior**

1. Reload the extension.
2. Click the extension icon → popup opens.
3. Toggle "Enabled" on; pick "1 minute". In the service worker console:
   ```javascript
   chrome.alarms.getAll().then(console.log);
   ```
   Expected: one alarm with `periodInMinutes: 1`.
4. Switch to "Custom" and enter `15`. On blur/change the field should clamp to `30`.
5. Switch back to "30 seconds". Alarm period should update to `0.5`.
6. Toggle "Enabled" off. `chrome.alarms.getAll()` returns `[]`.
7. With it enabled, let a tick fire on a non-focused `/activity` tab. Reopen popup; "Last refresh" shows a recent time.

- [ ] **Step 6.5: Commit**

```bash
git add popup.html popup.css popup.js
git commit -m "feat: popup UI for toggle, interval presets, and status"
```

---

## Task 7: End-to-end verification against the spec

**Goal:** Run the six-step verification plan from the spec and confirm each step passes. Fix any regressions. Then tag a `v0.1.0` release (locally — no push).

**Files:** None modified unless bugs found.

- [ ] **Step 7.1: Smoke test**

Set interval to `30s`, enable. Open `/activity`, switch to another tab. Wait 60 seconds. Switch back. New notifications appear at the top without you having refreshed.
Expected: PASS.

- [ ] **Step 7.2: Visibility gating (foreground)**

With interval still `30s` and enabled, keep `/activity` focused. Open DevTools on it, Network tab filtered to `graphql`. Wait 60 seconds.
Expected: no GraphQL POSTs triggered by the extension during that window.

- [ ] **Step 7.3: Toggle off**

Disable via popup. In service worker console:
```javascript
chrome.alarms.getAll().then(console.log);
```
Expected: `[]`. No further refreshes on the background tab.

- [ ] **Step 7.4: Interval change takes effect**

Enable at `5m`. Change to `30s`. In service worker console, verify `chrome.alarms.getAll()` shows `periodInMinutes: 0.5`. Wait ≤30s, observe a soft-refresh on a backgrounded tab.

- [ ] **Step 7.5: Fallback — selector missing**

Temporarily edit `content.js` to use `a[href="/deliberately-broken"]` as the selector. Reload the extension. On a backgrounded `/activity` tab, wait for the next tick.
Expected: full-page reload (flash visible if you briefly peek at the tab). Reopen popup — fallback warning appears with a timestamp.
Revert `content.js` and reload.

- [ ] **Step 7.6: Multi-tab**

Open two `/activity` tabs. Focus a totally different tab (not either of them). Wait for a tick.
Expected: both tabs soft-refresh.

- [ ] **Step 7.7: Run unit tests one more time**

Run: `npm test`
Expected: all tests pass.

- [ ] **Step 7.8: Tag and commit**

```bash
git tag v0.1.0
git log --oneline
```

If any verification step failed, create a follow-up task to fix the regression before tagging.

---

## Notes for the engineer

- **Chrome caches extension code aggressively.** After any file change, go to `chrome://extensions` and click the extension's Reload icon. For content script changes specifically, also reload the `/activity` tab.
- **Service worker sleeps.** If you open its DevTools and see "Service worker is not running," click the "service worker" link to wake it. Alarms still fire while it sleeps — Chrome wakes the worker to deliver the `onAlarm` event.
- **`chrome.tabs.query({url: ...})` requires host permissions** — we have `https://www.threads.com/activity*` in `host_permissions`, so no separate `tabs` permission grant is needed just for this query. We keep `tabs` for clarity.
- **Testing in isolation:** the pure logic in `lib.js` is Node-testable via `npm test`. The rest is DOM/browser-API-heavy and relies on manual verification — this is a deliberate trade-off to avoid building a jsdom+`sinon-chrome`-shaped test rig for a single-site extension.
- **Follow the CLAUDE.md rule:** before modifying any `chrome.*` API call during this plan, query context7 to verify current signatures and MV3 caveats.
