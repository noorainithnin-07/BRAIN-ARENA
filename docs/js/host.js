/* Host Control Panel. */
'use strict';
BA.mountHost = function (root, api, opts) {
  let events = [], eventId = BA.store.get('ba-host-event') || '', data = null, watcher = null, proj = null, projAt = 0, briefPaused = false, settingsFor = '', online = true;
  const volumes = BA.store.get('ba-volumes') || { video: 1, music: 0.6 };
  root.classList.add('ba-host');

  const $ = n => root.querySelector(`[data-el="${n}"]`);

  /* ---------- sign in ---------- */
  async function boot() {
    let ok = false;
    try { ok = await api.isHost(); } catch (e) {
      if (e.code === 'NETWORK') {   // keep the saved sign-in and wait for the connection
        root.innerHTML = '<div class="login"><h1>Reconnecting…</h1><p>Waiting for the internet. The official timer keeps running.</p></div>';
        return void setTimeout(boot, 3000);
      }
    }
    if (ok) return panel();
    root.innerHTML = `<form class="login" data-el="login"><h1>Host sign in</h1>
      <label>Email<input type="email" data-el="email" required autocomplete="username"></label>
      <label>Password<input type="password" data-el="pw" required autocomplete="current-password"></label>
      <button class="btn gold">Sign in</button><p class="err" data-el="loginMsg" role="alert"></p></form>`;
    $('login').addEventListener('submit', async e => {
      e.preventDefault();
      $('loginMsg').textContent = 'Signing in…';
      try {
        await api.signIn($('email').value.trim(), $('pw').value);
        if (!(await api.isHost())) { await api.signOut(); throw BA.error('NOT_HOST'); }
        panel();
      } catch (err) { $('loginMsg').textContent = BA.errorText(err); }
    });
  }

  /* ---------- dialogs ---------- */
  function dialog(html, onReady) {
    const d = $('dialog');
    d.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`;
    d.hidden = false;
    onReady && onReady(d);
  }
  const closeDialog = () => { $('dialog').hidden = true; $('dialog').innerHTML = ''; };
  const confirmBox = (title, text, yes, danger) => new Promise(resolve => {
    dialog(`<h2>${BA.esc(title)}</h2><p>${BA.esc(text)}</p><div class="row end"><button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'gold'}" data-yes>${BA.esc(yes)}</button></div>`, d => {
      d.querySelector('[data-no]').onclick = () => { closeDialog(); resolve(false); };
      d.querySelector('[data-yes]').onclick = () => { closeDialog(); resolve(true); };
    });
  });
  const toast = (text, bad) => {
    const t = $('toast');
    t.textContent = text; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
    clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, 5000);
  };

  /* ---------- panel ---------- */
  async function panel() {
    root.innerHTML = `
    <header class="h-head">
      <div><strong class="brand">BRAIN ARENA</strong><h1 data-el="evName">Host Control Panel</h1></div>
      <div class="row">
        <select data-el="evSelect" aria-label="Event"></select>
        <button class="btn" data-act="newEvent">Create Event</button>
        <span class="pill" data-el="modePill"></span><span class="pill" data-el="connPill"></span><span class="pill" data-el="projPill"></span>
      </div>
    </header>
    <div class="empty" data-el="empty" hidden><h2>No event yet</h2><p>Create a Test Mode event first and practise with it. Create the Competition Mode event when your codes are final.</p><button class="btn gold" data-act="newEvent">Create Event</button></div>
    <main data-el="main" hidden>
      <div class="stats">
        <div class="clockcard"><span data-el="status"></span><div class="timer" data-el="timer"></div><span data-el="roundNo"></span></div>
        <dl data-el="stats"></dl>
      </div>
      <div class="controls" data-el="controls"></div>
      <div class="tablewrap"><table><thead><tr><th>Team ID</th><th>Set</th><th>Round</th><th>Registration</th><th>Attempts</th><th>Completion</th><th>Official time</th><th>Points</th><th></th></tr></thead><tbody data-el="rows"></tbody></table></div>

      <details class="panel" data-el="mediaPanel"><summary>Multimedia setup <span data-el="mediaSummary"></span></summary>
        <p class="muted">Files stay on this computer. Nothing is uploaded. Choose them once, then open the Projector View and click “Enable sound” there.</p>
        <div class="media">
          <div><h3>Briefing video (MP4)</h3><input type="file" accept="video/mp4,video/*" data-media="video" aria-label="Choose briefing video"><p data-el="videoInfo"></p><video data-el="videoPrev" controls preload="metadata" hidden></video>
            <label>Volume<input type="range" min="0" max="1" step="0.05" data-vol="video"></label><button class="btn" data-act="removeVideo">Remove video</button></div>
          <div><h3>Background music (MP3)</h3><input type="file" accept="audio/mpeg,audio/*" data-media="music" aria-label="Choose background music"><p data-el="musicInfo"></p><audio data-el="musicPrev" controls preload="metadata" hidden></audio>
            <label>Volume<input type="range" min="0" max="1" step="0.05" data-vol="music"></label><button class="btn" data-act="removeMusic">Remove music</button></div>
        </div>
      </details>

      <details class="panel" data-el="settingsPanel"><summary>Configure Event and challenge codes</summary>
        <form data-el="settings">
          <div class="grid">
            <label>Event name<input name="name" maxlength="80" required></label>
            <label>Number of rounds<input name="total_rounds" type="number" min="1" max="50" required></label>
            <label>Teams per round<input name="expected_teams" type="number" min="1" max="100" required></label>
            <label>Gameplay minutes<input name="minutes" type="number" min="0.5" max="120" step="0.5" required></label>
            <label>Wait after a wrong code (s)<input name="cooldown_seconds" type="number" min="0" max="600" required></label>
            <label>Longer wait after this many tries<input name="penalty_after" type="number" min="0" max="1000" required></label>
            <label>Longer wait (s)<input name="penalty_cooldown_seconds" type="number" min="0" max="600" required></label>
            <label>Maximum attempts (0 = no limit)<input name="max_attempts" type="number" min="0" max="1000" required></label>
            <label>Ranking time for unsuccessful teams (s, optional)<input name="unsuccessful_time_seconds" type="number" min="0" max="86400" placeholder="Not decided"></label>
          </div>
          <h3>Challenge sets and secret codes</h3>
          <p class="muted">One set per line: name, then 3-digit code. Example: <code>A 047</code></p>
          <textarea name="sets" rows="6" spellcheck="false"></textarea>
          <p class="muted" data-el="lockNote"></p>
          <button class="btn gold">Save settings</button>
        </form>
      </details>

      <details class="panel"><summary>Results and export</summary>
        <p class="muted">Results are saved for every round. Test events and Competition events export separately.</p>
        <div class="row"><button class="btn" data-act="exportRound">Export CSV (this round)</button><button class="btn" data-act="exportAll">Export CSV (all rounds)</button></div>
        <div data-el="csvOut"></div>
      </details>
      <div class="row end"><button class="btn danger" data-act="reset" data-el="resetBtn">Reset test data</button><button class="btn" data-act="signOut" data-el="signOut">Sign out</button></div>
    </main>
    <div class="dialog" data-el="dialog" hidden></div>
    <div class="toast" data-el="toast" hidden role="status"></div>`;
    $('signOut').hidden = api.mode === 'demo';
    root.querySelectorAll('[data-vol]').forEach(i => { i.value = volumes[i.dataset.vol]; });
    await loadEvents();
    watcher = BA.watch(api, {
      fetch: () => eventId ? api.call('ba_host_state', { p_event: eventId }) : Promise.resolve(null),
      eventId: d => d.event.id,
      apply: d => { data = d; online = true; render(); },
      error: e => { online = false; if (e.code === 'NO_EVENT') { eventId = ''; data = null; loadEvents(); } render(); },
      interval: d => d && d.round && BA.phase(d.round) !== 'ended' ? 5000 : 15000
    });
    showMedia('video'); showMedia('music');
    BA.bus.send({ t: 'hello' });
  }

  async function loadEvents() {
    events = await api.call('ba_list_events');
    if (!events.some(e => e.id === eventId)) eventId = events.length ? events[events.length - 1].id : '';
    selectEvent(eventId);
  }
  function selectEvent(id) {
    eventId = id; BA.store.set('ba-host-event', id);
    BA.bus.send({ t: 'event', id });
    $('evSelect').innerHTML = events.map(e => `<option value="${e.id}" ${e.id === id ? 'selected' : ''}>${BA.esc(e.name)} [${e.mode === 'test' ? 'TEST' : 'COMPETITION'}]</option>`).join('');
    $('empty').hidden = !!id; $('main').hidden = !id;
    $('csvOut').innerHTML = '';
    settingsFor = '';
    watcher && watcher.refresh();
  }

  function render() {
    if (!$('timer')) return;
    $('connPill').textContent = online ? (api.mode === 'demo' ? 'Demo data (this browser)' : api.live() ? 'Live connection' : 'Connected, checking') : 'Offline, retrying';
    $('connPill').className = 'pill ' + (online ? 'ok' : 'bad');
    const alive = proj && Date.now() - projAt < 3500;
    $('projPill').textContent = !alive ? 'Projector not open' : proj.sound ? 'Projector ready' : 'Projector: enable sound';
    $('projPill').className = 'pill ' + (alive && proj.sound ? 'ok' : 'warn');
    if (!data || data.event.id !== eventId) return;
    const { event: ev, round: r, teams } = data, phase = BA.phase(r);
    $('evName').textContent = ev.name;
    $('modePill').textContent = ev.mode === 'test' ? 'TEST MODE' : 'COMPETITION MODE';
    $('modePill').className = 'pill ' + (ev.mode === 'test' ? 'warn' : 'gold');
    const solved = teams.filter(t => t.solved).length, over = phase === 'ended';
    const statusText = { none: 'No round open', registration: 'Registration open', briefing: 'Briefing', ready: 'Get ready', running: 'Mission in progress', ended: 'Mission ended' }[phase];
    $('status').textContent = statusText;
    $('timer').textContent = BA.clock(r ? (over ? 0 : BA.timeLeft(r)) : ev.duration_seconds * 1000);
    $('roundNo').textContent = `Round ${r ? r.number : 0} of ${ev.total_rounds}`;
    const stat = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    setHtml('stats', stat('Expected teams', ev.expected_teams) + stat('Registered', teams.length) + stat('In progress', phase === 'running' ? teams.length - solved : 0) + stat('Successful', solved) + stat('Unsuccessful', over ? teams.length - solved : 0));

    const btn = (act, label, cls = '') => `<button class="btn ${cls}" data-act="${act}">${label}</button>`;
    let c = '';
    if (phase === 'none' || phase === 'ended') {
      if (data.rounds_done < ev.total_rounds) c += btn('open', r ? 'Next Round' : 'Open Registration', 'gold');
      else c += '<span class="muted">All rounds are complete. Export the results below.</span>';
    } else {
      c += btn('qr', 'Display Registration QR');
      if (phase !== 'running') {
        c += btn('play', phase === 'ready' ? 'Replay Briefing' : 'Play Briefing');
        if (phase === 'briefing') c += btn(briefPaused ? 'resume' : 'pause', briefPaused ? 'Resume Briefing' : 'Pause Briefing');
        if (phase !== 'ready') c += btn('skip', 'Skip Briefing');
        c += btn('start', 'Start Mission', 'gold');
      } else c += btn('end', 'End Round', 'danger');
    }
    c += btn('projector', 'Open Projector View');
    if (r) c += btn('void', 'Cancel round', 'quiet');
    setHtml('controls', c);

    setHtml('rows', teams.length ? teams.map(t => {
      const done = t.solved ? '<span class="tag ok">Successful</span>' : over ? '<span class="tag bad">Unsuccessful</span>' : phase === 'running' ? '<span class="tag">In progress</span>' : '<span class="tag">Waiting</span>';
      const acts = (r && !r.started_at ? `<button class="link" data-act="remove" data-id="${t.id}">Remove</button>` : '') + (!over && !t.solved ? `<button class="link" data-act="release" data-id="${t.id}">New phone</button>` : '');
      return `<tr><td><b>${BA.esc(t.team)}</b></td><td>${BA.esc(t.set)}</td><td>${r.number}</td><td>${t.device ? 'Registered' : 'Waiting for new phone'}</td><td>${t.attempts}</td><td>${done}</td><td class="num">${t.solved ? BA.elapsed(t.elapsed_ms) : '–'}</td><td>${t.solved ? 1 : over ? 0 : '–'}</td><td>${acts}</td></tr>`;
    }).join('') : `<tr><td colspan="9" class="muted">Teams appear here when they register.</td></tr>`);
    $('resetBtn').hidden = ev.mode !== 'test';
    fillSettings(ev);
  }
  const cache = {};
  function setHtml(n, html) { const el = $(n); if (el._html !== html) { el.innerHTML = html; el._html = html; } }

  async function fillSettings(ev) {
    const sig = JSON.stringify([ev.id, ev.name, ev.locked, ev.total_rounds, ev.duration_seconds]);
    if (settingsFor === sig) return;
    settingsFor = sig;
    const f = $('settings').elements;
    ['name', 'total_rounds', 'expected_teams', 'cooldown_seconds', 'penalty_after', 'penalty_cooldown_seconds', 'max_attempts'].forEach(k => { f[k].value = ev[k]; });
    f.minutes.value = ev.duration_seconds / 60;
    f.unsuccessful_time_seconds.value = ev.unsuccessful_time_seconds ?? '';
    ['minutes', 'cooldown_seconds', 'penalty_after', 'penalty_cooldown_seconds', 'max_attempts', 'sets'].forEach(k => { f[k].disabled = ev.locked; });
    $('lockNote').textContent = ev.locked ? 'Codes, duration and attempt rules are locked because official rounds have started.' : ev.mode === 'test' ? 'The pre-filled codes are DEMONSTRATION codes for practice only.' : 'Enter the official codes before opening registration.';
    try {
      const sets = await api.call('ba_get_sets', { p_event: ev.id });
      f.sets.value = sets.map(s => `${s.label} ${s.code}`).join('\n');
    } catch (e) { settingsFor = ''; }
  }

  async function act(name, el) {
    const r = data && data.round;
    const cmd = c => BA.bus.send({ t: 'cmd', eventId, cmd: c });
    const change = async (fn, args) => { await api.call(fn, args); api.ping(eventId); watcher.refresh(); };
    switch (name) {
      case 'newEvent': return newEvent();
      case 'projector': return opts.openProjector(eventId);
      case 'signOut': await api.signOut(); watcher.stop(); return boot();
      case 'open': return change('ba_open_registration', { p_event: eventId });
      case 'qr': {
        const q = window.qrcode(0, 'M'), url = opts.playerUrl(r.join_code);
        q.addData(url); q.make();
        return dialog(`<h2>Registration QR, Round ${r.number}</h2><div class="qr">${q.createSvgTag({ scalable: true, margin: 2 })}</div><p>Mission code <b>${r.join_code}</b></p><p class="muted break">${BA.esc(url)}</p><div class="row end"><button class="btn gold" data-close>Close</button></div>`, d => { d.querySelector('[data-close]').onclick = closeDialog; });
      }
      case 'play': briefPaused = false; cmd('play'); return change('ba_set_phase', { p_round: r.id, p_phase: 'briefing' });
      case 'pause': briefPaused = true; cmd('pause'); return render();
      case 'resume': briefPaused = false; cmd('resume'); return render();
      case 'skip': cmd('skip'); return change('ba_set_phase', { p_round: r.id, p_phase: 'ready' });
      case 'start': {
        const n = data.teams.length, want = data.event.expected_teams;
        const warnings = [n < want ? `Only ${n} of ${want} teams have registered.` : `All ${n} teams are registered.`];
        if (!(proj && Date.now() - projAt < 3500 && proj.sound)) warnings.push('The projector window is not ready, so music may not play.');
        warnings.push('The official timer starts now and cannot be restarted.');
        if (await confirmBox('Start Mission?', warnings.join(' '), 'Start Mission')) return change('ba_start_mission', { p_round: r.id });
        return;
      }
      case 'end': if (await confirmBox('End this round early?', 'Teams that have not unlocked the box will get 0 points.', 'End Round', true)) return change('ba_end_round', { p_round: r.id }); return;
      case 'void': if (await confirmBox(`Cancel Round ${r.number}?`, 'Use this only for a false start or technical failure. Its results are kept but marked Voided and give no points. The round number can then be played again.', 'Cancel round', true)) return change('ba_void_round', { p_round: r.id }); return;
      case 'remove': if (await confirmBox('Remove this registration?', 'The team can register again with the QR code.', 'Remove', true)) return change('ba_remove_registration', { p_reg: el.dataset.id }); return;
      case 'release': if (await confirmBox('Move team to a new phone?', 'The old phone stops working. On the new phone, scan the QR code and enter the same Team ID and Set ID.', 'Allow new phone')) return change('ba_release_device', { p_reg: el.dataset.id }); return;
      case 'reset': if (await confirmBox('Reset test data?', 'All rounds of this TEST event are archived and marked Voided. Nothing is deleted. Competition events are not touched.', 'Reset test data', true)) return change('ba_reset_test_event', { p_event: eventId }); return;
      case 'exportRound': return r ? exportCsv(r.number) : toast('No round yet.', true);
      case 'exportAll': return exportCsv(null);
      case 'removeVideo': await BA.media.remove('video'); BA.bus.send({ t: 'media' }); return showMedia('video');
      case 'removeMusic': await BA.media.remove('music'); BA.bus.send({ t: 'media' }); return showMedia('music');
    }
  }

  async function exportCsv(number) {
    const rows = await api.call('ba_export', { p_event: eventId, p_round_number: number });
    if (!rows.length) return toast('No results to export yet.', true);
    const ev = data.event, slug = ev.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
    const name = `brain-arena_${ev.mode === 'test' ? 'TEST' : 'OFFICIAL'}_${slug}_${number == null ? 'all-rounds' : 'round-' + number}_${BA.stamp(Date.now()).slice(0, 10)}.csv`;
    const text = BA.resultsCsv(rows);
    if (opts.showCsv) {
      $('csvOut').innerHTML = `<p>${BA.esc(name)} (demo preview: copy and paste into Excel or Google Sheets)</p><textarea readonly rows="7"></textarea><button class="btn" data-copy>Copy</button>`;
      const area = $('csvOut').querySelector('textarea');
      area.value = text.slice(1);
      $('csvOut').querySelector('[data-copy]').onclick = () => navigator.clipboard.writeText(area.value).then(() => toast('Copied.'), () => area.select());
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Downloaded ' + name);
  }

  function newEvent() {
    dialog(`<h2>Create Event</h2><form><label>Event name<input name="name" maxlength="80" required value="MINDSPARK CHALLENGE 2027"></label>
      <label>Mode<select name="mode"><option value="test">Test Mode (practice)</option><option value="competition">Competition Mode (official results)</option></select></label>
      <p class="muted">The mode cannot be changed later. Test and official results are always kept apart.</p>
      <div class="row end"><button class="btn" type="button" data-no>Cancel</button><button class="btn gold">Create</button></div></form>`, d => {
      d.querySelector('[data-no]').onclick = closeDialog;
      d.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target.elements;
        try {
          const id = await api.call('ba_save_event', { p_id: null, p_cfg: { name: f.name.value, mode: f.mode.value } });
          closeDialog(); eventId = id; await loadEvents();
        } catch (err) { toast(BA.errorText(err), true); }
      };
    });
  }

  async function showMedia(kind) {
    const file = await BA.media.load(kind);
    const info = $(kind + 'Info'), el = $(kind + 'Prev');
    if (!info) return;
    if (el.src) URL.revokeObjectURL(el.src);
    if (!file) {
      el.removeAttribute('src'); el.hidden = true;
      info.textContent = 'No file chosen. A placeholder is used.';
    } else {
      info.textContent = `Checking ${file.name}…`;
      el.hidden = false;
      el.onloadedmetadata = () => { info.textContent = `Ready: ${file.name} (${BA.clock(el.duration * 1000)}, ${(file.size / 1048576).toFixed(1)} MB)`; };
      el.onerror = () => { info.textContent = `Cannot play ${file.name}. Choose another file.`; };
      el.src = URL.createObjectURL(file);
    }
    const [v, m] = [await BA.media.load('video'), await BA.media.load('music')];
    $('mediaSummary').textContent = `(video: ${v ? 'chosen' : 'none'}, music: ${m ? 'chosen' : 'none'})`;
  }

  root.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    el.disabled = true;
    try { await act(el.dataset.act, el); } catch (err) { toast(BA.errorText(err), true); }
    el.disabled = false;
  });
  root.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.el === 'evSelect') return selectEvent(t.value);
    if (t.dataset.media && t.files[0]) {
      const kept = await BA.media.save(t.dataset.media, t.files[0]);
      if (!kept) toast('This browser cannot keep the file. Keep this window open and do not refresh.', true);
      BA.bus.send({ t: 'media' });
      showMedia(t.dataset.media);
    }
  });
  root.addEventListener('input', e => {
    const k = e.target.dataset.vol;
    if (!k) return;
    volumes[k] = Number(e.target.value);
    BA.store.set('ba-volumes', volumes);
    BA.bus.send({ t: 'volume', volumes });
  });
  root.addEventListener('submit', async e => {
    if (e.target.dataset.el !== 'settings') return;
    e.preventDefault();
    const f = e.target.elements, ev = data.event, num = k => Number(f[k].value);
    const cfg = { name: f.name.value, total_rounds: num('total_rounds'), expected_teams: num('expected_teams'), duration_seconds: Math.round(num('minutes') * 60), cooldown_seconds: num('cooldown_seconds'), penalty_after: num('penalty_after'), penalty_cooldown_seconds: num('penalty_cooldown_seconds'), max_attempts: num('max_attempts'), unsuccessful_time_seconds: f.unsuccessful_time_seconds.value === '' ? null : num('unsuccessful_time_seconds') };
    const sets = f.sets.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [label, code] = l.split(/[\s,:=]+/); return { label: (label || '').toUpperCase(), code: code || '' }; });
    try {
      await api.call('ba_save_event', { p_id: eventId, p_cfg: cfg });
      let note = 'Settings saved.', bad = false;
      const saved = !ev.locked && sets.length ? await api.call('ba_get_sets', { p_event: eventId }) : [];
      const key = list => list.map(s => `${s.label} ${s.code}`).sort().join();
      if (!ev.locked && sets.length && key(sets) !== key(saved)) {
        try { await api.call('ba_save_sets', { p_event: eventId, p_sets: sets }); }
        catch (err) { bad = true; note = 'Settings saved, but codes were not: ' + BA.errorText(err); }
      }
      if (data.round && BA.phase(data.round) !== 'ended' && data.round.duration_seconds !== cfg.duration_seconds) note += ' The new gameplay time applies from the next round, not the one now open.';
      events = await api.call('ba_list_events');
      toast(note, bad);
      settingsFor = ''; selectEvent(eventId); api.ping(eventId);
    } catch (err) { toast(BA.errorText(err), true); }
  });

  BA.bus.on(m => { if (m && m.t === 'proj-status') { proj = m; projAt = Date.now(); } });
  setInterval(render, 250);
  boot();
  return { select: selectEvent };
};
