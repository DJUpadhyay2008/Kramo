import assert from "node:assert/strict";
import test from "node:test";
import {
  REPROMPT_MS,
  isDismissedRecently,
  isInterruptedRoute,
  isIosSafari,
  isStandaloneMode,
  recordDismissal,
  recordInstalled,
} from "../src/pwaInstallUtils.js";

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("standalone mode detection", () => {
  assert.equal(
    isStandaloneMode({ matchMedia: () => ({ matches: true }), navigator: {} }),
    true
  );
  assert.equal(
    isStandaloneMode({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } }),
    true
  );
  assert.equal(
    isStandaloneMode({ matchMedia: () => ({ matches: false }), navigator: {} }),
    false
  );
});

test("iOS Safari detection excludes Chrome/Firefox on iOS", () => {
  assert.equal(
    isIosSafari({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    }),
    true
  );
  assert.equal(
    isIosSafari({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1",
    }),
    false
  );
});

test("dismissal persistence & 7-day reprompt policy + installed state", () => {
  const storage = makeStorage();
  const t0 = 1_700_000_000_000;
  assert.equal(isDismissedRecently(storage, t0), false);

  recordDismissal(storage, t0);
  assert.equal(isDismissedRecently(storage, t0 + 1000), true);
  assert.equal(isDismissedRecently(storage, t0 + REPROMPT_MS + 1), false);

  recordInstalled(storage);
  assert.equal(isDismissedRecently(storage, t0 + REPROMPT_MS + 999999), true);
});

test("interrupted routes suppress prompt during booking & auth", () => {
  assert.equal(isInterruptedRoute("/login"), true);
  assert.equal(isInterruptedRoute("/register"), true);
  assert.equal(isInterruptedRoute("/barber/login"), true);
  assert.equal(isInterruptedRoute("/shops/alkapuri-blade"), true);
  assert.equal(isInterruptedRoute("/shops"), false);
  assert.equal(isInterruptedRoute("/dashboard"), false);
  assert.equal(isInterruptedRoute("/ticket/KR-1002"), false);
});
