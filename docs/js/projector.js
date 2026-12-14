/* Projector View: shows the screens and plays the local video and music. */
'use strict';
BA.mountProjector = function (root, api, opts) {
  let data = null, watcher = null, eventId = opts.eventId() || '', volumes = BA.store.get('ba-volumes') || { video: 1, music: 0.6 };
  let videoUrl = '', musicUrl = '', placeholder = null, placeholderLeft = 8000, placeholderRunning = false, unlocked = false, screen = '', qrFor = '', videoError = false, needClick = false;

  root.classList.add('ba-proj');
  root.innerHTML = `<div class="stage">${BA.art.backdrop()}
    <section class="s s-a" data-s="a">
      <div class="title"><h1>BRAIN ARENA</h1><h2>THE MYSTERY BOX</h2><p class="tagline">Think. Decode. Unlock.</p></div>
      <div class="join" data-el="joinCard">
        <div class="qr" data-el="qr"></div>
        <ol><li>One person per team scans the QR code</li><li>Enter your Team ID</li><li>Choose the Set ID on your table</li></ol>
        <p class="mcode">Mission code <b data-el="joinCode"></b></p>
      </div>
      <div class="statusline"><span data-el="roundA"></span><span data-el="countA"></span><span data-el="statusA"></span></div>
    </section>
    <section class="s s-b" data-s="b">
      <video data-el="video" playsinline preload="auto"></video>
      <div class="ph" data-el="ph"><p>MISSION BRIEFING</p><small>Placeholder. The briefing video will play here.</small><div class="bar"><i data-el="phBar"></i></div></div>
      <button class="btn gold playbtn" data-el="clickPlay" hidden>Click to play the briefing</button>
    </section>
    <section class="s s-c" data-s="c"><h1 class="huge">GET READY</h1><div class="timer" data-el="readyTime"></div><p>Waiting for the host to start the mission</p></section>
    <section class="s s-d" data-s="d">
      <p class="warn" data-el="warn"></p>
      <div class="timer" data-el="timer" role="timer"></div>
      <ul class="stones">
        <li><b>1</b><span>THE MISSING PATTERN</span></li><li><b>2</b><span>MOVE THE STICKS</span></li><li><b>3</b><span>THE SECRET IDENTITY</span></li>
      </ul>
      <p class="rules">Solve in any order. Each challenge gives one digit. Enter them in order 1, 2, 3.</p>
      <p class="solved" data-el="solved"></p>
    </section>
    <section class="s s-f" data-s="f"><h1 class="huge">TIME'S UP</h1><h2>MISSION ENDED</h2><p>Return all materials to your table and wait for your next zone.</p></section>
    <div class="proj-tools"><button data-el="sound">Enable sound</button><button data-el="full">Full screen</button></div>
    <div class="proj-note" data-el="note" hidden></div>
    <audio data-el="music" loop preload="auto"></audio>
  </div>`;

  const $ = n => root.querySelector(`[data-el="${n}"]`);
  const video = $('video'), music = $('music');
  const note = t => { $('note').textContent = t || ''; $('note').hidden = !t; };
  const round = () => data && data.round;

  async function loadMedia() {
    const v = await BA.media.load('video'), m = await BA.media.load('music');
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (musicUrl) URL.revokeObjectURL(musicUrl);
    videoUrl = v ? URL.createObjectURL(v) : ''; musicUrl = m ? URL.createObjectURL(m) : '';
    videoError = false;
    if (videoUrl) video.src = videoUrl; else video.removeAttribute('src');
    if (musicUrl) music.src = musicUrl; else music.removeAttribute('src');
    video.load(); music.load();
    report();
  }
  video.addEventListener('error', () => { if (videoUrl) { videoError = true; note('This video cannot be played. Use an MP4 (H.264 + AAC) file.'); report(); } });

  const unlock = () => {
    if (unlocked) return;
    unlocked = true; BA.sound.unlock();
    $('sound').textContent = 'Sound on';
    $('sound').classList.add('on');
    report();
  };

  const report = () => BA.bus.send({
    t: 'proj-status', eventId,
    video: videoError ? 'error' : videoUrl ? 'ready' : 'none', music: musicUrl ? 'ready' : 'none', sound: unlocked,
    playing: screen === 'b' && (videoUrl ? !video.paused : placeholderRunning)
  });

  const goReady = async () => {
    placeholderRunning = false; video.pause();
    const r = round();
    if (!r || r.started_at) return;
    r.phase = 'ready'; render();
    try { await api.call('ba_set_phase', { p_round: r.id, p_phase: 'ready' }); api.ping(eventId); } catch (e) { note(BA.errorText(e)); }
  };
  video.addEventListener('ended', goReady);
  // if the connection dropped as the briefing finished, tell the server again once it returns
  window.addEventListener('online', () => { if (screen === 'b' && videoUrl && video.ended) goReady(); });

  function play(fromStart) {
    needClick = false; $('clickPlay').hidden = true;
    if (videoUrl && !videoError) {
      if (fromStart) video.currentTime = 0;
      video.volume = volumes.video;
      video.play().catch(() => { needClick = true; $('clickPlay').hidden = false; });
    } else {
      if (fromStart) placeholderLeft = 8000;
      placeholderRunning = true;
    }
  }

  function command(cmd) {
    const r = round();
    if (cmd === 'play' || cmd === 'replay') {
      if (r && !r.started_at) { r.phase = 'briefing'; render(); }
      play(true);
    } else if (cmd === 'pause') { video.pause(); placeholderRunning = false; }
    else if (cmd === 'resume') play(false);
    else if (cmd === 'skip') goReady();
    report();
  }

  BA.bus.on(m => {
    if (!m) return;
    if (m.t === 'event' && m.id !== eventId) { eventId = m.id; data = null; watcher.refresh(); }
    if (m.t === 'cmd' && m.eventId === eventId) command(m.cmd);
    if (m.t === 'media') loadMedia();
    if (m.t === 'volume') { volumes = m.volumes; video.volume = volumes.video; music.volume = volumes.music; }
    if (m.t === 'hello') report();
  });

  function drawQr(code) {
    if (qrFor === code) return;
    qrFor = code;
    const q = window.qrcode(0, 'M');
    q.addData(opts.playerUrl(code)); q.make();
    $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 2 });
  }

  function show(name) {
    if (screen === name) return;
    screen = name;
    root.querySelectorAll('.s').forEach(s => { s.hidden = s.dataset.s !== name; });
    if (name !== 'b') { video.pause(); placeholderRunning = false; }
    else if (!needClick && (videoUrl ? video.paused : !placeholderRunning)) {
      // after a refresh in the middle of the briefing, a click is needed to play again
      if (!unlocked) { needClick = true; $('clickPlay').hidden = false; }
    }
  }

  function syncMusic(wanted) {
    music.volume = volumes.music;
    if (wanted && unlocked) {
      if (musicUrl) { BA.sound.stopPlaceholder(); if (music.paused) { music.currentTime = 0; music.play().catch(() => note('Click "Enable sound" to start the music.')); } }
      else BA.sound.startPlaceholder(volumes.music);
    } else {
      if (!music.paused) { music.pause(); }
      BA.sound.stopPlaceholder();
    }
  }

  function render() {
    const r = round(), phase = BA.phase(r);
    if (!data) { show('a'); $('joinCard').hidden = true; $('statusA').textContent = 'Waiting for the host'; return syncMusic(false); }
    const n = data.teams.length, total = data.event.expected_teams;
    if (phase === 'none' || phase === 'registration') {
      show('a');
      $('joinCard').hidden = !r;
      if (r) { drawQr(r.join_code); $('joinCode').textContent = r.join_code; }
      $('roundA').textContent = r ? `Round ${r.number} of ${data.event.total_rounds}` : data.event.name;
      $('countA').textContent = r ? `${n} of ${total} teams registered` : '';
      $('statusA').textContent = r ? 'Waiting for teams' : 'Registration opens soon';
    } else if (phase === 'briefing') show('b');
    else if (phase === 'ready') { show('c'); $('readyTime').textContent = BA.clock(r.duration_seconds * 1000); }
    else if (phase === 'running') {
      show('d');
      const left = BA.timeLeft(r), box = root.querySelector('.s-d');
      $('timer').textContent = BA.clock(left);
      box.classList.toggle('final', left <= 60000);
      box.classList.toggle('ten', left <= 10000);
      $('warn').textContent = left <= 60000 ? 'FINAL MINUTE' : '';
      $('solved').textContent = `${data.teams.filter(t => t.solved).length} of ${n} boxes unlocked`;
    } else show('f');
    syncMusic(phase === 'running');
  }

  $('sound').addEventListener('click', unlock);
  root.addEventListener('pointerdown', unlock);
  $('clickPlay').addEventListener('click', () => { unlock(); play(false); });
  $('full').addEventListener('click', () => {
    const el = root.querySelector('.stage');
    (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen()).catch(() => note('Full screen is not available here.'));
  });

  let last = performance.now(), beat = 0;
  const tick = setInterval(() => {
    const now = performance.now(), dt = now - last; last = now;
    if (placeholderRunning && screen === 'b') {
      placeholderLeft -= dt;
      if (placeholderLeft <= 0) goReady();
    }
    $('ph').hidden = !!(videoUrl && !videoError);
    video.hidden = !(videoUrl && !videoError);
    $('phBar').style.width = Math.min(100, 100 - placeholderLeft / 80) + '%';
    render();
    if ((beat += dt) > 1000) { beat = 0; report(); }
  }, 200);

  watcher = BA.watch(api, {
    fetch: () => eventId ? api.call('ba_host_state', { p_event: eventId }) : Promise.resolve(null),
    eventId: d => d.event.id,
    apply: d => {
      data = d;
      if (d && screen === 'b' && d.round && d.round.phase !== 'briefing' && !d.round.started_at) placeholderRunning = false;
      render();
    },
    online: () => { if ($('note').textContent.startsWith('Offline')) note(''); },
    error: e => note(e.code === 'NOT_HOST' ? 'Sign in on the Host Control Panel in this browser, then reload this window.' : 'Offline: reconnecting. The countdown keeps running.'),
    interval: () => 10000
  });
  loadMedia();

  return { destroy() { clearInterval(tick); watcher.stop(); } };
};
