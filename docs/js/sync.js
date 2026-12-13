/* Choose backend, and keep a view's data fresh (realtime ping + slow safety check). */
'use strict';
BA.createApi = function () {
  const cfg = window.BA_CONFIG || {};
  if (cfg.SUPABASE_URL && cfg.SUPABASE_PUBLISHABLE_KEY && window.supabase) return BA.supabaseBackend(cfg);
  return BA.demoBackend();
};

/* opts: fetch() -> data, eventId(data), apply(data), error(err), interval(data) ms */
BA.watch = function (api, opts) {
  let timer = null, busy = false, again = false, off = null, offId = null, data = null, stopped = false;
  const schedule = ms => { clearTimeout(timer); if (!stopped) timer = setTimeout(refresh, ms); };
  async function refresh() {
    if (stopped) return;
    if (busy) { again = true; return; }
    busy = true;
    let wait = 4000;
    try {
      data = await opts.fetch();
      const id = data && opts.eventId(data);
      if (id !== offId) { if (off) off(); offId = id; off = id ? api.subscribe(id, () => schedule(150)) : null; }
      opts.apply(data);
      opts.online && opts.online(true);
      wait = opts.interval ? opts.interval(data) : 10000;
      if (!api.live()) wait = Math.min(wait, 4000);
    } catch (e) {
      opts.error && opts.error(e);
    }
    busy = false;
    if (again) { again = false; schedule(150); } else schedule(wait);
  }
  const wake = () => schedule(0);
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  schedule(0);
  return { refresh: wake, stop() { stopped = true; clearTimeout(timer); if (off) off(); } };
};
