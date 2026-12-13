/* DEMO backend: same functions and replies as supabase/setup.sql, kept in this browser only.
   For practice and design review. NOT for competition use. */
'use strict';
BA.demoBackend = function (opts = {}) {
  const KEY = opts.key || 'ba-demo-db';
  let memory = null;
  const load = () => BA.store.get(KEY) || memory || { events: [], rounds: [], regs: [] };
  const save = db => { memory = db; BA.store.set(KEY, db); };
  const now = () => Date.now();
  const fail = code => { throw BA.error(code); };
  const phaseOf = r => (r.voided || r.ended_at) ? 'ended' : (r.started_at && now() >= r.ends_at) ? 'ended' : r.phase;
  const roundJson = r => ({ id: r.id, number: r.number, phase: phaseOf(r), voided: r.voided, duration_seconds: r.duration_seconds, started_at: r.started_at, ends_at: r.ends_at, ended_at: r.ended_at });
  const officialStarted = (db, e) => e.mode === 'competition' && db.rounds.some(r => r.event_id === e.id && !r.voided && r.started_at);
  const hasOpen = (db, id) => db.rounds.some(r => r.event_id === id && !r.voided && phaseOf(r) !== 'ended');
  const event = (db, id) => db.events.find(e => e.id === id) || fail('NO_EVENT');
  const round = (db, id) => db.rounds.find(r => r.id === id) || fail('NO_ROUND');
  const publicEvent = (db, e) => { const { sets, ...rest } = e; return { ...rest, locked: officialStarted(db, e) }; };
  const liveRounds = (db, id) => db.rounds.filter(r => r.event_id === id && !r.voided);
  const joinCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
  const CODE = /^[0-9]{3}$/, TEAM = /^[A-Z0-9-]{1,12}$/, LABEL = /^[A-Z0-9-]{1,8}$/;
  const LIMITS = { total_rounds: [1, 50], expected_teams: [1, 100], duration_seconds: [10, 7200], cooldown_seconds: [0, 600], penalty_after: [0, 1000], penalty_cooldown_seconds: [0, 600], max_attempts: [0, 1000] };

  const fns = {
    ba_is_host: () => true,
    ba_list_events: db => db.events.map(e => publicEvent(db, e)),
    ba_save_event(db, { p_id, p_cfg }) {
      const name = String(p_cfg.name || '').trim().slice(0, 80);
      if (!name) fail('NAME_REQUIRED');
      let e;
      if (!p_id) {
        e = { id: BA.uuid().slice(0, 32), name, mode: p_cfg.mode || 'test', total_rounds: 5, expected_teams: 10, duration_seconds: 1200, cooldown_seconds: 5, penalty_after: 5, penalty_cooldown_seconds: 30, max_attempts: 0, unsuccessful_time_seconds: null, sets: {} };
        if (e.mode === 'test') e.sets = { A: '123', B: '047', C: '905', D: '318', E: '562' };
        db.events.push(e);
      } else e = event(db, p_id);
      if (officialStarted(db, e) && ['duration_seconds', 'cooldown_seconds', 'penalty_after', 'penalty_cooldown_seconds', 'max_attempts'].some(k => p_cfg[k] != null && p_cfg[k] !== e[k])) fail('LOCKED');
      for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
        if (p_cfg[k] == null) continue;
        if (!Number.isInteger(p_cfg[k]) || p_cfg[k] < lo || p_cfg[k] > hi) fail('OUT_OF_RANGE');
        e[k] = p_cfg[k];
      }
      e.name = name;
      if ('unsuccessful_time_seconds' in p_cfg) e.unsuccessful_time_seconds = p_cfg.unsuccessful_time_seconds;
      return e.id;
    },
    ba_get_sets: (db, { p_event }) => Object.entries(event(db, p_event).sets).sort().map(([label, code]) => ({ label, code })),
    ba_save_sets(db, { p_event, p_sets }) {
      const e = event(db, p_event);
      if (officialStarted(db, e)) fail('LOCKED');
      if (hasOpen(db, p_event)) fail('ROUND_OPEN');
      if (!p_sets.length || p_sets.some(s => !LABEL.test(s.label) || !CODE.test(s.code)) || new Set(p_sets.map(s => s.label)).size !== p_sets.length) fail('BAD_SET');
      e.sets = Object.fromEntries(p_sets.map(s => [s.label, s.code]));
    },
    ba_host_state(db, { p_event }) {
      const e = event(db, p_event);
      const r = liveRounds(db, p_event).sort((a, b) => b.number - a.number)[0];
      return {
        server_now: now(), event: publicEvent(db, e),
        round: r ? { ...roundJson(r), join_code: r.join_code } : null,
        rounds_done: liveRounds(db, p_event).filter(q => phaseOf(q) === 'ended').length,
        teams: r ? db.regs.filter(g => g.round_id === r.id).map(g => ({ id: g.id, team: g.team, set: g.set, attempts: g.attempts, device: !!g.token, solved: !!g.result, elapsed_ms: g.result ? g.result.elapsed_ms : null, points: g.result ? 1 : 0 })) : []
      };
    },
    ba_open_registration(db, { p_event }) {
      const e = event(db, p_event);
      const open = liveRounds(db, p_event).find(q => phaseOf(q) !== 'ended');
      if (open) return open.id;
      if (!Object.keys(e.sets).length) fail('NO_SETS');
      const n = Math.max(0, ...liveRounds(db, p_event).map(r => r.number)) + 1;
      if (n > e.total_rounds) fail('ROUNDS_DONE');
      const r = { id: BA.uuid().slice(0, 32), event_id: p_event, number: n, join_code: joinCode(), phase: 'registration', voided: false, duration_seconds: e.duration_seconds, started_at: null, ends_at: null, ended_at: null };
      db.rounds.push(r);
      return r.id;
    },
    ba_set_phase(db, { p_round, p_phase }) {
      if (!['registration', 'briefing', 'ready'].includes(p_phase)) fail('BAD_PHASE');
      const r = round(db, p_round);
      if (!r.started_at && !r.voided) r.phase = p_phase;
    },
    ba_start_mission(db, { p_round }) {
      const r = round(db, p_round);
      if (r.voided) fail('NO_ROUND');
      if (r.started_at) return;
      if (!db.regs.some(g => g.round_id === r.id)) fail('NO_TEAMS');
      r.phase = 'running'; r.started_at = now(); r.ends_at = r.started_at + r.duration_seconds * 1000;
    },
    ba_end_round(db, { p_round }) {
      const r = round(db, p_round);
      if (r.voided) fail('NO_ROUND');
      if (!r.started_at) fail('NOT_STARTED');
      if (!r.ended_at) { r.phase = 'ended'; r.ended_at = Math.min(now(), r.ends_at); }
    },
    ba_void_round(db, { p_round }) { const r = round(db, p_round); r.voided = true; r.ended_at = r.ended_at || now(); },
    ba_remove_registration(db, { p_reg }) {
      const g = db.regs.find(x => x.id === p_reg);
      if (!g) return;
      const r = round(db, g.round_id);
      if (r.started_at || r.voided) fail('ALREADY_STARTED');
      db.regs = db.regs.filter(x => x !== g);
    },
    ba_release_device(db, { p_reg }) { const g = db.regs.find(x => x.id === p_reg); if (g) g.token = null; },
    ba_reset_test_event(db, { p_event }) {
      if (event(db, p_event).mode !== 'test') fail('NOT_TEST');
      db.rounds.filter(r => r.event_id === p_event).forEach(r => { r.voided = true; r.ended_at = r.ended_at || now(); });
    },
    ba_export(db, { p_event, p_round_number = null }) {
      const e = event(db, p_event);
      const out = [];
      db.rounds.filter(r => r.event_id === p_event && (p_round_number == null || r.number === p_round_number))
        .sort((a, b) => a.number - b.number)
        .forEach(r => db.regs.filter(g => g.round_id === r.id).sort((a, b) => a.team.localeCompare(b.team)).forEach(g => {
          const x = g.result, over = phaseOf(r) === 'ended';
          out.push({ event_id: e.id, event_name: e.name, mode: e.mode, round: r.number, voided: r.voided, team: g.team, set: g.set, solved: !!x, round_over: over, points: !r.voided && x ? 1 : 0, started_at: r.started_at, completed_at: x ? x.completed_at : null, elapsed_ms: x ? x.elapsed_ms : null, attempts: g.attempts, ranking_seconds: r.voided ? null : x ? x.elapsed_ms / 1000 : over ? e.unsuccessful_time_seconds : null });
        }));
      return out;
    },
    ba_join_info(db, { p_join }) {
      const r = db.rounds.find(x => x.join_code === String(p_join).trim().toUpperCase()) || fail('BAD_JOIN');
      const e = event(db, r.event_id);
      return { event_id: e.id, event_name: e.name, mode: e.mode, round: r.number, open: ['registration', 'briefing', 'ready'].includes(phaseOf(r)), sets: Object.keys(e.sets).sort() };
    },
    ba_register(db, { p_join, p_team, p_set, p_token }) {
      const team = String(p_team || '').replace(/\s/g, '').toUpperCase();
      const set = String(p_set || '').trim().replace(/^set\s+/i, '').toUpperCase();
      if (!TEAM.test(team)) fail('BAD_TEAM');
      if (String(p_token || '').length < 32) fail('BAD_TOKEN');
      const r = db.rounds.find(x => x.join_code === String(p_join).trim().toUpperCase()) || fail('BAD_JOIN');
      const e = event(db, r.event_id);
      const ok = { ok: true, event_id: e.id };
      const inRound = db.regs.filter(g => g.round_id === r.id);
      if (inRound.some(g => g.token === p_token && g.team === team)) return ok;
      const same = inRound.find(g => g.team === team);
      if (same) {
        if (!same.token && same.set === set) { same.token = p_token; return ok; }
        fail('DUPLICATE_TEAM');
      }
      if (!['registration', 'briefing', 'ready'].includes(phaseOf(r))) fail('CLOSED');
      if (!(set in e.sets)) fail('BAD_SET_ID');
      const live = new Set(liveRounds(db, e.id).map(x => x.id));
      if (e.mode === 'competition' && db.regs.some(g => live.has(g.round_id) && g.team === team)) fail('TEAM_ALREADY_PLAYED');
      if (inRound.length >= e.expected_teams) fail('ROUND_FULL');
      if (db.regs.some(g => g.token === p_token)) fail('BAD_TOKEN');
      db.regs.push({ id: BA.uuid().slice(0, 32), round_id: r.id, team, set, token: p_token, attempts: 0, next_allowed_at: null, result: null });
      return ok;
    },
    ba_player_state(db, { p_token }) {
      const g = db.regs.find(x => x.token === p_token);
      if (!g) return { gone: true, server_now: now() };
      const r = round(db, g.round_id), e = event(db, r.event_id);
      return { server_now: now(), event_id: e.id, event_name: e.name, mode: e.mode, join_code: r.join_code, round: roundJson(r), team: g.team, set: g.set, attempts: g.attempts, max_attempts: e.max_attempts, next_allowed_at: g.next_allowed_at, solved: !!g.result && !r.voided, elapsed_ms: g.result && !r.voided ? g.result.elapsed_ms : null, points: g.result && !r.voided ? 1 : 0 };
    },
    ba_submit(db, { p_token, p_code }) {
      const g = db.regs.find(x => x.token === p_token);
      if (!g) return { status: 'gone' };
      const r = round(db, g.round_id), e = event(db, r.event_id), t = now();
      if (r.voided) return { status: 'closed' };
      if (g.result) return { status: 'correct', elapsed_ms: g.result.elapsed_ms, points: 1 };
      if (r.voided || r.ended_at || (r.started_at && t >= r.ends_at)) return { status: 'closed' };
      if (!r.started_at) return { status: 'not_started' };
      if (!CODE.test(p_code || '')) return { status: 'invalid' };
      if (e.max_attempts > 0 && g.attempts >= e.max_attempts) return { status: 'locked' };
      if (g.next_allowed_at && t < g.next_allowed_at) return { status: 'cooldown', next_allowed_at: g.next_allowed_at, server_now: t };
      g.attempts++;
      if (e.sets[g.set] === p_code) {
        g.next_allowed_at = null;
        g.result = { completed_at: t, elapsed_ms: t - r.started_at };
        return { status: 'correct', elapsed_ms: g.result.elapsed_ms, points: 1 };
      }
      const wait = e.penalty_after > 0 && g.attempts >= e.penalty_after ? Math.max(e.cooldown_seconds, e.penalty_cooldown_seconds) : e.cooldown_seconds;
      g.next_allowed_at = t + wait * 1000;
      return { status: e.max_attempts > 0 && g.attempts >= e.max_attempts ? 'locked' : 'wrong', attempts: g.attempts, next_allowed_at: g.next_allowed_at, server_now: t };
    }
  };

  const listeners = new Set();
  BA.bus.on(m => { if (m && m.t === 'demo-changed') listeners.forEach(f => f()); });

  return {
    mode: 'demo',
    async call(name, args = {}) {
      const db = load();
      const t0 = Date.now();
      const out = fns[name](db, args);   // throws leave the stored data untouched
      save(db);
      const copy = out === undefined ? null : JSON.parse(JSON.stringify(out));
      BA.time.sample(copy && copy.server_now, t0, Date.now());
      return copy;
    },
    async signIn() {}, async signOut() {}, async isHost() { return true; },
    subscribe(eventId, cb) { listeners.add(cb); return () => listeners.delete(cb); },
    ping() { setTimeout(() => BA.bus.send({ t: 'demo-changed' }), 0); },
    live() { return true; }
  };
};
