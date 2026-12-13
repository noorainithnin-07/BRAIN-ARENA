/* System check: simulates 30 team phones against the live backend, on a Test event only. */
'use strict';
BA.systemCheck = async function (host, makePlayer, log) {
  const NAME = 'zz SYSTEM CHECK', PHONES = 30;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let failed = 0;
  const check = (label, ok, detail = '') => { if (!ok) failed++; log(`${ok ? 'LULUS' : 'GAGAL'}  ${label}${detail ? ' (' + detail + ')' : ''}`); };
  const timed = async fn => { const t = Date.now(); const out = await fn(); return [out, Date.now() - t]; };
  const codeOf = async fn => { try { await fn(); return 'OK'; } catch (e) { return e.code || e.message; } };

  let ev = (await host.call('ba_list_events')).find(e => e.name === NAME && e.mode === 'test');
  const id = ev ? ev.id : await host.call('ba_save_event', { p_id: null, p_cfg: { name: NAME, mode: 'test' } });
  await host.call('ba_reset_test_event', { p_event: id });
  await host.call('ba_save_event', { p_id: id, p_cfg: { name: NAME, expected_teams: PHONES, total_rounds: 1, duration_seconds: 90, cooldown_seconds: 0, penalty_after: 0, max_attempts: 0 } });
  await host.call('ba_open_registration', { p_event: id });
  let state = await host.call('ba_host_state', { p_event: id });
  const code = state.round.join_code, rid = state.round.id;

  const phones = Array.from({ length: PHONES }, (_, i) => ({ api: makePlayer(i), token: BA.uuid(), team: 'CHK' + (i + 1), pings: 0 }));
  if (host.mode === 'supabase') {
    const p = phones[0].api;
    check('Telefon tidak boleh guna fungsi hos', await codeOf(() => p.call('ba_get_sets', { p_event: id })) === 'NOT_HOST');
  }
  const [, regMs] = await timed(() => Promise.all(phones.map(p => p.api.call('ba_register', { p_join: code, p_team: p.team, p_set: 'A', p_token: p.token }))));
  state = await host.call('ba_host_state', { p_event: id });
  check(`${PHONES} telefon daftar serentak`, state.teams.length === PHONES, regMs + ' ms');
  check('Pasukan pendua ditolak', await codeOf(() => phones[1].api.call('ba_register', { p_join: code, p_team: phones[0].team, p_set: 'A', p_token: BA.uuid() })) === 'DUPLICATE_TEAM');

  phones.forEach(p => { p.off = p.api.subscribe(id, () => { p.pings++; }); });
  for (let i = 0; i < 40 && !phones.every(p => p.api.live()); i++) await sleep(250);
  const connected = phones.filter(p => p.api.live()).length;
  check('Sambungan masa nyata (Realtime)', connected === PHONES, `${connected}/${PHONES} disambung`);
  await sleep(500);
  phones.forEach(p => { p.pings = 0; });
  const sent = Date.now();
  host.ping(id);
  for (let i = 0; i < 50 && !phones.every(p => p.pings > 0); i++) await sleep(100);
  const got = phones.filter(p => p.pings > 0).length;
  check('Isyarat hos sampai ke telefon', got === PHONES, `${got}/${PHONES}, ${Date.now() - sent} ms`);

  await host.call('ba_start_mission', { p_round: rid });
  const views = await Promise.all(phones.map(p => p.api.call('ba_player_state', { p_token: p.token })));
  check('Semua telefon terima masa tamat yang sama', new Set(views.map(v => v.round.ends_at)).size === 1);
  const wrong = await phones[29].api.call('ba_submit', { p_token: phones[29].token, p_code: '999' });
  check('Kod salah ditolak', wrong.status === 'wrong');
  const taps = await Promise.all(Array.from({ length: 10 }, () => phones[0].api.call('ba_submit', { p_token: phones[0].token, p_code: '123' })));
  check('10 ketikan serentak hanya satu keputusan', taps.every(t => t.status === 'correct') && new Set(taps.map(t => t.elapsed_ms)).size === 1);
  const [subs, subMs] = await timed(() => Promise.all(phones.slice(1, 29).map(p => p.api.call('ba_submit', { p_token: p.token, p_code: '123' }))));
  check('28 jawapan betul serentak direkod', subs.every(s => s.status === 'correct'), subMs + ' ms');
  await host.call('ba_end_round', { p_round: rid });
  const late = await phones[29].api.call('ba_submit', { p_token: phones[29].token, p_code: '123' });
  check('Jawapan selepas tamat ditolak', late.status === 'closed');
  const rows = await host.call('ba_export', { p_event: id, p_round_number: null });
  const live = rows.filter(r => !r.voided);
  check('Data CSV lengkap', live.length === PHONES && live.reduce((n, r) => n + r.points, 0) === 29, `${live.length} rekod`);
  phones.forEach(p => p.off());
  await host.call('ba_reset_test_event', { p_event: id });
  log(failed ? `SELESAI: ${failed} semakan GAGAL` : 'SELESAI: semua semakan LULUS');
  return failed;
};
