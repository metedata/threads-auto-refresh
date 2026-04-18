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
    // Content script not ready (tab still loading, or just navigated). Try again next tick.
    return;
  }

  if (response && response.ok) {
    await chrome.storage.local.set({ lastRefreshAt: Date.now(), lastFallbackAt: null });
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
  handleTick().catch(() => {});
});
