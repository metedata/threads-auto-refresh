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
