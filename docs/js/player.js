/* Player View (one phone per team). */
'use strict';
BA.mountPlayer = function (root, api, opts = {}) {
  const prefix = opts.storagePrefix || 'ba-team:';
  let join = (opts.join || '').toUpperCase();
  if (!join && !opts.ignoreLast) join = BA.store.get(prefix + 'last') || '';
  let session = join ? BA.store.get(prefix + join) : null;
  let state = null, info = null, pickedSet = '', busy = false, shown = '', watcher = null, confettiDone = false, offline = false;

  root.classList.add('ba-player');
  root.innerHTML = `${BA.art.backdrop()}
  <div class="p-wrap">
    <header class="p-head"><strong>BRAIN ARENA</strong><span>THE MYSTERY BOX</span></header>
    <div class="p-banner" data-el="banner" hidden></div>

    <section class="p-screen" data-s="scan">
      <h1>Scan to enter</h1><p>Scan the QR code on the big screen, or type the mission code shown under it.</p>
      <form data-el="codeForm"><label>Mission code<input data-el="joinCode" autocomplete="off" autocapitalize="characters" maxlength="6"></label>
      <button class="btn gold">Continue</button></form>
    </section>

    <section class="p-screen" data-s="join">
      <h1>Join the mission</h1><p data-el="joinTitle"></p>
      <form data-el="joinForm">
        <label>Team ID<input data-el="team" autocomplete="off" autocapitalize="characters" maxlength="12" placeholder="e.g. T07" required></label>
        <fieldset><legend>Challenge Set ID (see your table)</legend><div class="chips" data-el="chips"></div></fieldset>
        <button class="btn gold" data-el="joinBtn">Join Mission</button>
        <p class="p-msg" data-el="joinMsg" role="alert"></p>
      </form>
    </section>

    <section class="p-screen" data-s="wait">
      <div class="p-ids" data-el="idsWait"></div>
      <div class="chest-box">${BA.art.chest()}</div>
      <h1>The box is locked</h1><p class="waiting">Waiting for Mission Start</p>
    </section>

    <section class="p-screen" data-s="play">
      <div class="p-ids" data-el="idsPlay"></div>
      <div class="timer" data-el="timer" role="timer">20:00</div>
      <div class="chest-box small">${BA.art.chest()}</div>
      <form data-el="codeSubmit" novalidate>
        <label>Secret code<input class="code" data-el="code" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" placeholder="···"></label>
        <p class="hint">Digit order: Challenge 1, 2, 3</p>
        <button class="btn gold big" data-el="unlock">Unlock the Box</button>
        <p class="p-msg" data-el="codeMsg" role="alert"></p>
      </form>
    </section>

    <section class="p-screen" data-s="win">
      <div class="confetti" data-el="confetti"></div>
      <div class="chest-box open">${BA.art.chest()}</div>
      <h1 class="win-title">MISSION ACCOMPLISHED</h1>
      <p class="p-label">Official completion time</p><div class="timer" data-el="finalTime"></div>
      <p class="points">1 point</p><p>Your result has been recorded. <span data-el="idsWin"></span></p>
    </section>

    <section class="p-screen" data-s="lose">
      <div class="chest-box">${BA.art.chest()}</div>
      <h1>MISSION ENDED</h1><p data-el="loseWhy">Time expired.</p><p class="points" data-el="losePoints">0 points</p>
      <p>Return the materials and wait for your facilitator. <span data-el="idsLose"></span></p>
    </section>

    <section class="p-screen" data-s="void">
      <h1>Please see the facilitator</h1><p data-el="voidWhy"></p>
      <button class="btn" data-el="restart">Enter a new mission code</button>
    </section>
  </div>`;

  const $ = n => root.querySelector(`[data-el="${n}"]`);
  const show = name => {
    if (shown === name) return;
    shown = name;
    root.querySelectorAll('.p-screen').forEach(s => { s.hidden = s.dataset.s !== name; });
  };
  const banner = text => { $('banner').textContent = text || ''; $('banner').hidden = !text; };
  const save = () => { if (session) { BA.store.set(prefix + join, session); BA.store.set(prefix + 'last', join); } };

  const celebrate = () => {
    if (confettiDone) return;
    confettiDone = true;
    $('confetti').innerHTML = Array.from({ length: 45 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#f1d58a', '#2fbf85', '#fff', '#d9a441'][i % 4]};animation-delay:${(i % 12) / 8}s;animation-duration:${2.4 + (i % 5) / 3}s"></i>`).join('');
  };

  function render() {
    if (!state) return;
    if (state.gone) return show('void'), void ($('voidWhy').textContent = 'This phone is no longer registered for the mission.');
    const ids = `<b>Team ${BA.esc(state.team)}</b><span>Set ${BA.esc(state.set)}</span><span>Round ${state.round.number}</span>`;
    $('idsWait').innerHTML = ids; $('idsPlay').innerHTML = ids;
    $('idsWin').textContent = $('idsLose').textContent = `Team ${state.team}, Set ${state.set}, Round ${state.round.number}.`;
    const phase = BA.phase(state.round);
    if (state.round.voided) { show('void'); $('voidWhy').textContent = 'This round was cancelled. Wait for the new QR code.'; return; }
    if (state.solved) { $('finalTime').textContent = BA.elapsed(state.elapsed_ms); show('win'); celebrate(); return; }
    if (phase === 'ended') {
      if (busy) return;   // wait for the server's answer before declaring failure
      $('loseWhy').textContent = state.round.started_at && state.round.ended_at && state.round.ended_at < state.round.ends_at ? 'The mission was ended by the facilitator.' : 'Time expired.';
      // Without a connection the phone cannot know whether an earlier code was accepted, so it does not announce 0 points yet.
      const unconfirmed = offline || navigator.onLine === false;
      if (unconfirmed) $('loseWhy').textContent = 'Time is over. Reconnecting to confirm your result…';
      $('losePoints').hidden = unconfirmed;
      return show('lose');
    }
    if (phase !== 'running') return show('wait');
    show('play');
    const left = BA.timeLeft(state.round);
    $('timer').textContent = BA.clock(left);
    $('timer').classList.toggle('urgent', left <= 60000);
    const cool = Math.ceil(((state.next_allowed_at || 0) - BA.time.now()) / 1000);
    const locked = state.max_attempts > 0 && state.attempts >= state.max_attempts;
    $('unlock').disabled = busy || cool > 0 || locked;
    $('unlock').textContent = busy ? 'Checking…' : locked ? 'No attempts left' : cool > 0 ? `Wait ${cool}s` : 'Unlock the Box';
  }

  const wrong = text => {
    const input = $('code');
    input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake', 'error');
    $('codeMsg').textContent = text;
    BA.sound.error();
  };

  /* The facilitator removed or moved this team: clear the phone and offer the join form again. */
  async function forget() {
    watcher.stop();
    BA.store.del(prefix + join);
    session = null; state = null; confettiDone = false; pickedSet = '';
    $('team').value = ''; $('code').value = '';
    await loadJoin();
    $('joinMsg').textContent = 'This phone is no longer registered. You can join again.';
  }

  function startWatch() {
    if (watcher) watcher.stop();
    watcher = BA.watch(api, {
      fetch: () => api.call('ba_player_state', { p_token: session.token }),
      eventId: d => d.event_id,
      apply: d => {
        if (d.gone) return forget();
        state = d; if (opts.onState) opts.onState(d); render();
      },
      online: () => { offline = false; banner(''); },
      error: () => { offline = true; banner('Reconnecting… the official timer keeps running.'); },
      interval: d => d.gone || BA.phase(d.round) === 'ended' ? 20000 : BA.phase(d.round) === 'running' ? 15000 : 6000
    });
  }

  async function loadJoin() {
    if (!join) return show('scan');
    show('join');
    try {
      info = await api.call('ba_join_info', { p_join: join });
      $('joinTitle').textContent = `${info.event_name}, Round ${info.round}${info.mode === 'test' ? ' (TEST)' : ''}`;
      $('chips').innerHTML = info.sets.map(s => `<button type="button" class="chip" data-set="${BA.esc(s)}" aria-pressed="false">${BA.esc(s)}</button>`).join('');
      if (!info.open) $('joinMsg').textContent = BA.messages.CLOSED + ' (If your phone was changed, the facilitator can release your team.)';
      banner('');
    } catch (e) {
      $('joinMsg').textContent = BA.errorText(e);
      if (e.code === 'NETWORK') setTimeout(loadJoin, 4000);
    }
  }

  $('chips').addEventListener('click', e => {
    const b = e.target.closest('[data-set]');
    if (!b) return;
    pickedSet = b.dataset.set;
    $('chips').querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c === b)));
  });

  $('joinForm').addEventListener('submit', async e => {
    e.preventDefault();
    BA.sound.unlock();
    const team = BA.teamId($('team').value);
    $('team').value = team;
    if (!team) return void ($('joinMsg').textContent = 'Enter your Team ID.');
    if (!pickedSet) return void ($('joinMsg').textContent = 'Choose your Challenge Set ID.');
    session = session && session.token ? session : { token: BA.uuid() };
    save();   // keep the token before sending, so a retry is safe
    $('joinBtn').disabled = true; $('joinMsg').textContent = 'Joining…';
    try {
      const res = await api.call('ba_register', { p_join: join, p_team: team, p_set: pickedSet, p_token: session.token });
      session.registered = true; save();
      $('joinMsg').textContent = '';
      api.ping(res.event_id);
      startWatch();
    } catch (err) {
      // BAD_TOKEN: this phone already holds a team in this round (an earlier reply was lost), so show that team.
      if (err.code === 'BAD_TOKEN') { session.registered = true; save(); $('joinMsg').textContent = ''; startWatch(); }
      else $('joinMsg').textContent = BA.errorText(err);
    }
    $('joinBtn').disabled = false;
  });

  // show the standard spelling as soon as the Team ID box is left
  $('team').addEventListener('change', () => { $('team').value = BA.teamId($('team').value); });

  $('codeForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = $('joinCode').value.trim().toUpperCase();
    if (v.length !== 6) return;
    join = v; session = BA.store.get(prefix + join);
    if (session && session.registered) startWatch(); else loadJoin();
  });

  $('code').addEventListener('input', () => {
    $('code').value = $('code').value.replace(/\D/g, '').slice(0, 3);
    $('code').classList.remove('error');
    $('codeMsg').textContent = '';
  });

  $('codeSubmit').addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    BA.sound.unlock();
    const code = $('code').value;
    if (code.length !== 3) return wrong('Enter all three digits.');
    busy = true; render();
    $('codeMsg').textContent = 'Sending your code…';
    try {
      const res = await api.call('ba_submit', { p_token: session.token, p_code: code });
      if (res.status === 'correct') { state.solved = true; state.elapsed_ms = res.elapsed_ms; $('codeMsg').textContent = ''; }
      else if (res.status === 'wrong' || res.status === 'locked') {
        state.attempts = res.attempts ?? state.attempts; state.next_allowed_at = res.next_allowed_at;
        wrong(res.status === 'locked' ? 'Incorrect code. No attempts left.' : 'Incorrect code. The box stays locked.');
      } else if (res.status === 'cooldown') { state.next_allowed_at = res.next_allowed_at; $('codeMsg').textContent = 'Too fast. Wait a moment, then try again.'; }
      else $('codeMsg').textContent = res.status === 'closed' ? 'Time is over. This code was not accepted.' : 'The code was not accepted.';
      api.ping(state.event_id);
    } catch (err) {
      $('codeMsg').textContent = 'Not confirmed: ' + BA.errorText(err) + ' Tap Unlock again.';
    }
    busy = false; render();
    watcher.refresh();
  });

  $('restart').addEventListener('click', () => {
    if (watcher) watcher.stop();
    BA.store.del(prefix + 'last');
    join = ''; session = null; state = null; confettiDone = false;
    show('scan');
  });

  const tick = setInterval(render, 200);
  if (session && session.registered) { show('wait'); startWatch(); } else loadJoin();

  return { destroy() { clearInterval(tick); if (watcher) watcher.stop(); root.innerHTML = ''; } };
};
