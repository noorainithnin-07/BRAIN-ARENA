// Game-rule tests for the DEMO backend only (plain JavaScript, no database).
// These do NOT test supabase/setup.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { webcrypto, randomBytes } from 'node:crypto';

function load() {
  const mem = new Map();
  const ctx = { console, setTimeout, clearTimeout, crypto: webcrypto,
    localStorage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } };
  ctx.window = ctx;
  let fake = null;
  ctx.Date = class extends Date { static now() { return fake ?? Date.now(); } };
  vm.createContext(ctx);
  for (const f of ['core.js', 'backend-demo.js']) vm.runInContext(readFileSync(new URL('../docs/js/' + f, import.meta.url), 'utf8'), ctx);
  fake = 1_800_000_000_000;
  return { BA: ctx.BA, api: ctx.BA.demoBackend(), advance: ms => { fake += ms; } };
}
const token = () => randomBytes(24).toString('hex');
const code = c => e => e.code === c;

async function setup(mode = 'test', cfg = {}) {
  const env = load(), { api } = env;
  const id = await api.call('ba_save_event', { p_id: null, p_cfg: { name: 'E', mode } });
  await api.call('ba_save_event', { p_id: id, p_cfg: { name: 'E', ...cfg } });
  if (mode === 'competition') await api.call('ba_save_sets', { p_event: id, p_sets: [{ label: 'A', code: '007' }, { label: 'B', code: '462' }] });
  const open = async () => { await api.call('ba_open_registration', { p_event: id }); return (await api.call('ba_host_state', { p_event: id })).round; };
  const join = async (r, team, set = 'A') => { const tk = token(); await api.call('ba_register', { p_join: r.join_code, p_team: team, p_set: set, p_token: tk }); return tk; };
  const submit = (tk, c) => api.call('ba_submit', { p_token: tk, p_code: c });
  const start = r => api.call('ba_start_mission', { p_round: r.id });
  return { ...env, id, open, join, submit, start };
}

test('registration, duplicates, validation, safe retry, round full', async () => {
  const s = await setup('test', { expected_teams: 2 }), r = await s.open();
  const tk = await s.join(r, ' t01 ', 'set a');
  await s.api.call('ba_register', { p_join: r.join_code, p_team: 'T01', p_set: 'A', p_token: tk });
  await assert.rejects(s.join(r, 'T01'), code('DUPLICATE_TEAM'));
  await assert.rejects(s.join(r, 'bad team!'), code('BAD_TEAM'));
  await assert.rejects(s.join(r, 'T02', 'Z'), code('BAD_SET_ID'));
  await s.join(r, 'T02', 'B');
  await assert.rejects(s.join(r, 'T03'), code('ROUND_FULL'));
});

test('not before start, wrong code, leading zero, one point, time fixed', async () => {
  const s = await setup('test', { cooldown_seconds: 0, penalty_after: 0 }), r = await s.open();
  const tk = await s.join(r, 'T01', 'B');
  assert.equal((await s.submit(tk, '047')).status, 'not_started');
  await s.start(r);
  s.advance(5000);
  assert.equal((await s.submit(tk, '47')).status, 'invalid');
  assert.equal((await s.submit(tk, '123')).status, 'wrong');
  const ok = await s.submit(tk, '047');
  assert.equal(ok.status, 'correct'); assert.equal(ok.elapsed_ms, 5000);
  s.advance(1000);
  assert.equal((await s.submit(tk, '047')).elapsed_ms, 5000);
  const st = await s.api.call('ba_player_state', { p_token: tk });
  assert.equal(st.points, 1); assert.equal(st.attempts, 2);
  assert.equal(JSON.stringify(st).includes('047'), false);
});

test('cooldown, longer cooldown, attempt limit, no late teams', async () => {
  const s = await setup('test', { cooldown_seconds: 5, penalty_after: 2, penalty_cooldown_seconds: 30, max_attempts: 3 }), r = await s.open();
  const tk = await s.join(r, 'T01'); await s.start(r);
  assert.equal((await s.submit(tk, '000')).status, 'wrong');
  assert.equal((await s.submit(tk, '123')).status, 'cooldown');
  s.advance(5001);
  const second = await s.submit(tk, '001');
  assert.equal(second.next_allowed_at - second.server_now, 30000);
  s.advance(30001);
  assert.equal((await s.submit(tk, '002')).status, 'locked');
  s.advance(30001);
  assert.equal((await s.submit(tk, '123')).status, 'locked');
  await assert.rejects(s.join(r, 'T02'), code('CLOSED'));
});

test('deadline, restart ignored, failed team has no time, ranking time configurable', async () => {
  const s = await setup('test', { unsuccessful_time_seconds: 1500 }), r = await s.open();
  const tk = await s.join(r, 'T01'); await s.start(r);
  s.advance(60000); await s.start(r);
  const cur = (await s.api.call('ba_host_state', { p_event: s.id })).round;
  assert.equal(cur.ends_at - cur.started_at, 1200000);
  s.advance(1200000);
  assert.equal((await s.submit(tk, '123')).status, 'closed');
  const [row] = await s.api.call('ba_export', { p_event: s.id });
  assert.equal(row.elapsed_ms, null); assert.equal(row.points, 0); assert.equal(row.ranking_seconds, 1500);
});

test('remove, new phone, end early, cancel round', async () => {
  const s = await setup(), r = await s.open();
  await s.join(r, 'OOPS');
  let h = await s.api.call('ba_host_state', { p_event: s.id });
  await s.api.call('ba_remove_registration', { p_reg: h.teams[0].id });
  const old = await s.join(r, 'T01'); await s.start(r);
  h = await s.api.call('ba_host_state', { p_event: s.id });
  await assert.rejects(s.api.call('ba_remove_registration', { p_reg: h.teams[0].id }), code('ALREADY_STARTED'));
  await s.api.call('ba_release_device', { p_reg: h.teams[0].id });
  const fresh = await s.join(r, 'T01');
  assert.equal((await s.api.call('ba_player_state', { p_token: old })).gone, true);
  await s.api.call('ba_end_round', { p_round: r.id });
  assert.equal((await s.submit(fresh, '123')).status, 'closed');
  await s.api.call('ba_void_round', { p_round: r.id });
  const redo = await s.open();
  assert.equal(redo.number, 1);
  await assert.rejects(s.join(r, 'T09'), code('CLOSED'));
  const rows = await s.api.call('ba_export', { p_event: s.id });
  assert.equal(rows.length, 1); assert.equal(rows[0].voided, true);
});

test('5 rounds, 50 teams, locks, test data kept apart', async () => {
  const s = await setup('competition', { cooldown_seconds: 0 });
  for (let n = 1; n <= 5; n++) {
    const r = await s.open();
    assert.equal(r.number, n);
    const tokens = [];
    for (let i = 1; i <= 10; i++) tokens.push(await s.join(r, `R${n}-T${i}`, i % 2 ? 'A' : 'B'));
    if (n === 2) await assert.rejects(s.join(r, 'R1-T1'), e => ['ROUND_FULL', 'TEAM_ALREADY_PLAYED'].includes(e.code));
    await s.start(r);
    for (const [i, tk] of tokens.entries()) assert.equal((await s.submit(tk, i % 2 ? '462' : '007')).status, 'correct');
    await s.api.call('ba_end_round', { p_round: r.id });
  }
  await assert.rejects(s.open(), code('ROUNDS_DONE'));
  await assert.rejects(s.api.call('ba_save_sets', { p_event: s.id, p_sets: [{ label: 'A', code: '999' }] }), code('LOCKED'));
  await assert.rejects(s.api.call('ba_reset_test_event', { p_event: s.id }), code('NOT_TEST'));
  const rows = await s.api.call('ba_export', { p_event: s.id });
  assert.equal(rows.length, 50);
  assert.equal(rows.reduce((n, x) => n + x.points, 0), 50);
});

test('competition event needs official codes first', async () => {
  const { api } = load();
  const id = await api.call('ba_save_event', { p_id: null, p_cfg: { name: 'No codes', mode: 'competition' } });
  await assert.rejects(api.call('ba_open_registration', { p_event: id }), code('NO_SETS'));
});

test('CSV is Excel friendly and blocks formulas', () => {
  const { BA } = load();
  const text = BA.resultsCsv([{ event_id: 'e', event_name: '=HACK(), "x"', mode: 'test', round: 1, team: 'T01', set: 'A', solved: false, round_over: true, points: 0, started_at: 0, completed_at: null, elapsed_ms: null, attempts: 2, ranking_seconds: null }]);
  assert.ok(text.startsWith('﻿Event ID,'));
  assert.match(text, /"'=HACK\(\), ""x""",TEST,1,T01,A,Unsuccessful,0,/);
  assert.equal(BA.elapsed(754321), '12:34.321');
});
