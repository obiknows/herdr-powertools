// node --test providers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDashboardUsage, parseStatuslineQuota, parseAgyUsageJson, recordWeekTrail } from './providers.mjs';

const now = Date.now();
const resets = now + 3 * 86_400_000;

test('Cursor DashboardService: included % and optional auto window', () => {
  const lim = parseDashboardUsage({
    billingCycleEnd: Math.floor(resets / 1000),
    planUsage: { totalPercentUsed: 42.5, autoPercentUsed: 10, apiPercentUsed: 5, limit: 100, used: 42.5 },
  }, now, 'pro');
  assert.equal(lim.plan, 'pro');
  assert.equal(lim.week.pct, 42.5);
  assert.equal(lim.week.resets, Math.floor(resets / 1000) * 1000);
  assert.equal(lim.fiveHour.pct, 10);
  assert.equal(lim.api.pct, 5);
});

test('Cursor DashboardService: derive % from used/limit when totalPercentUsed missing', () => {
  const lim = parseDashboardUsage({
    billingCycleEnd: String(Math.floor(resets / 1000)),
    planUsage: { used: 25, limit: 100 },
  }, now, null);
  assert.equal(lim.week.pct, 25);
  assert.equal(lim.fiveHour, null);
});

test('Cursor DashboardService: fail closed without planUsage', () => {
  assert.equal(parseDashboardUsage({}, now, 'pro'), null);
  assert.equal(parseDashboardUsage({ planUsage: {} }, now, 'pro'), null);
});

test('Antigravity statusline cache: gemini weekly fraction', () => {
  const lim = parseStatuslineQuota({
    plan: 'pro',
    quota: {
      'gemini-weekly': { remaining_fraction: 0.35, reset_time: new Date(resets).toISOString() },
      '3p-weekly': { remaining_fraction: 0.9, reset_time: new Date(resets).toISOString() },
    },
  }, now);
  assert.equal(lim.plan, 'pro');
  assert.equal(lim.source, 'gemini');
  assert.ok(Math.abs(lim.week.pct - 65) < 0.01);
  assert.equal(lim.week.resets, resets);
});

test('Antigravity statusline: no quota → null', () => {
  assert.equal(parseStatuslineQuota({}, now), null);
  assert.equal(parseStatuslineQuota({ quota: {} }, now), null);
});

test('agy /usage JSON: most-used weekly pool + ignore epoch 5h reset', () => {
  const text = JSON.stringify({
    command: {
      name: 'usage',
      data: {
        groups: [
          { name: 'Gemini Models', buckets: [
            { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 1, reset_time: '2026-12-08T08:19:24Z' },
            { id: 'gemini-5h', window: '5h', remaining_fraction: 0.4, reset_time: '2026-12-01T13:19:24Z' },
          ]},
          { name: 'Claude and GPT models', buckets: [
            { id: '3p-weekly', window: 'weekly', remaining_fraction: 0.84, reset_time: '2026-12-02T21:29:29Z' },
            { id: '3p-5h', window: '5h', remaining_fraction: 1, reset_time: '1970-01-01T00:00:00Z' },
          ]},
        ],
      },
    },
  });
  const doc = parseAgyUsageJson(text);
  const lim = parseStatuslineQuota(doc, now);
  assert.ok(Math.abs(lim.week.pct - 16) < 0.1);
  assert.equal(lim.source, 'other');
  assert.ok(lim.fiveHour);
  assert.ok(Math.abs(lim.fiveHour.pct - 60) < 0.1);
  assert.ok(lim.fiveHour.resets > 1e12);
});

test('week trail records a sample when pct moves', () => {
  const map = {};
  const lim = { week: { pct: 10, resets, samples: [], trail: [], restarts: [] } };
  assert.equal(recordWeekTrail(map, lim, now), true);
  assert.equal(recordWeekTrail(map, lim, now + 1000), false); // same minute / same pct
  lim.week.pct = 12;
  assert.equal(recordWeekTrail(map, lim, now + 120_000), true);
  assert.deepEqual(lim.week.trail.map((x) => x[1]), [10, 12]);
});
