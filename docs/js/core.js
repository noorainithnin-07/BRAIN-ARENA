/* Shared helpers */
'use strict';
var BA = window.BA || (window.BA = {});

BA.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
BA.pad = (n, w = 2) => String(n).padStart(w, '0');
BA.clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return BA.pad(Math.floor(s / 60)) + ':' + BA.pad(s % 60); };
BA.elapsed = ms => ms == null ? '' : BA.pad(Math.floor(ms / 60000)) + ':' + BA.pad(Math.floor(ms / 1000) % 60) + '.' + BA.pad(Math.floor(ms % 1000), 3);
BA.uuid = () => {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return Array.from(b, x => BA.pad(x.toString(16))).join('');
};
/* One spelling per team, same rule as the database: "1", "01", "T1", "Team 1" are all "T01". */
BA.teamId = text => {
  const v = String(text || '').replace(/\s/g, '').toUpperCase();
  const m = /^(?:TEAM|T)?[-_.#]?([0-9]+)$/.exec(v);
  if (!m) return v;
  const n = m[1].replace(/^0+/, '');
  return n ? 'T' + n.padStart(2, '0') : '';
};
/* Browser storage, with an in-memory fallback when the browser blocks it. */
BA.store = {
  mem: {},
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return k in this.mem ? JSON.parse(this.mem[k]) : null; } },
  set(k, v) { this.mem[k] = JSON.stringify(v); try { localStorage.setItem(k, this.mem[k]); } catch (e) { /* memory only */ } },
  del(k) { delete this.mem[k]; try { localStorage.removeItem(k); } catch (e) { /* memory only */ } }
};

/* Server clock: the countdown is computed locally from server timestamps.
   The sample with the shortest round trip is the most accurate one. */
BA.time = {
  offset: 0, best: Infinity, at: 0,
  sample(serverNow, t0, t1) {
    if (!serverNow) return;
    const rtt = t1 - t0;
    if (rtt <= this.best || t1 - this.at > 60000) { this.offset = serverNow - (t0 + t1) / 2; this.best = rtt; this.at = t1; }
  },
  now() { return Date.now() + this.offset; }
};
BA.phase = round => {
  if (!round) return 'none';
  if (round.phase === 'running' && BA.time.now() >= round.ends_at) return 'ended';
  return round.phase;
};
BA.timeLeft = round => !round ? 0 : round.started_at ? Math.max(0, round.ends_at - BA.time.now()) : round.duration_seconds * 1000;

/* Messages between windows on the same computer (host <-> projector). */
BA.bus = (() => {
  const local = new Set();
  let ch = null;
  try { ch = new BroadcastChannel('ba-local'); ch.onmessage = e => local.forEach(f => f(e.data)); } catch (e) { /* unsupported */ }
  return {
    on(f) { local.add(f); },
    send(msg) { local.forEach(f => f(msg)); if (ch) ch.postMessage(msg); }
  };
})();

BA.messages = {
  NOT_HOST: 'This account is not authorised as host.',
  BAD_LOGIN: 'Wrong email or password.',
  NAME_REQUIRED: 'Please enter an event name.',
  LOCKED: 'Official rounds have started, so this setting can no longer be changed.',
  ROUND_OPEN: 'Finish the current round before changing challenge codes.',
  BAD_SET: 'Each set needs a unique name (A-Z, 0-9) and a 3-digit code.',
  NO_SETS: 'Add the challenge set codes in Settings first.',
  ROUNDS_DONE: 'All configured rounds are complete.',
  NO_TEAMS: 'No team has registered yet.',
  NOT_STARTED: 'This round has not started.',
  ALREADY_STARTED: 'The mission has started, so teams can no longer be removed.',
  BAD_TEAM: 'Team ID: use letters and numbers only (max 12).',
  BAD_SET_ID: 'That Challenge Set ID does not exist. Check the label on your table.',
  BAD_JOIN: 'This registration link is not valid. Scan the QR code on the screen again.',
  CLOSED: 'Registration for this round is closed. Please see the facilitator.',
  DUPLICATE_TEAM: 'This Team ID is already registered. Please see the facilitator.',
  TEAM_ALREADY_PLAYED: 'This Team ID has already played in this event. Please see the facilitator.',
  ROUND_FULL: 'This round is full. Please see the facilitator.',
  NETWORK: 'No connection. Check the internet and try again.'
};
BA.errorText = err => BA.messages[err && err.code] || ('Something went wrong. ' + ((err && err.message) || ''));
BA.error = (code, message) => Object.assign(new Error(message || code), { code });

BA.csv = (rows, header) => {
  const cell = v => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = "'" + s;   // block spreadsheet formulas
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + [header, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
};
BA.stamp = ms => {
  if (ms == null) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${BA.pad(d.getMonth() + 1)}-${BA.pad(d.getDate())} ${BA.pad(d.getHours())}:${BA.pad(d.getMinutes())}:${BA.pad(d.getSeconds())}.${BA.pad(d.getMilliseconds(), 3)}`;
};
BA.resultsCsv = rows => BA.csv(rows.map(r => [
  r.event_id, r.event_name, r.mode === 'test' ? 'TEST' : 'OFFICIAL', r.round, r.team, r.set,
  r.voided ? 'Voided' : r.solved ? 'Successful' : r.round_over ? 'Unsuccessful' : 'In progress',
  r.points, BA.stamp(r.started_at), BA.stamp(r.completed_at),
  r.elapsed_ms == null ? '' : (r.elapsed_ms / 1000).toFixed(3), BA.elapsed(r.elapsed_ms), r.attempts,
  r.ranking_seconds == null ? '' : Number(r.ranking_seconds).toFixed(3)
]), ['Event ID', 'Event Name', 'Data Type', 'Round', 'Team ID', 'Challenge Set ID', 'Completion Status', 'Points',
  'Official Start (local time)', 'Official Completion (local time)', 'Elapsed (seconds)', 'Elapsed (mm:ss.ms)', 'Attempts', 'Ranking Time (seconds)']);
