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
