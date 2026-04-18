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
