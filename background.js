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
