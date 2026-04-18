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
