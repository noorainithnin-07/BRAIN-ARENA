/* Real backend: Supabase database functions + Realtime "something changed" pings. */
'use strict';
BA.supabaseBackend = function (cfg, options) {
  const client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, options);
  const channels = new Map();
  let subscribed = false;

  const channelFor = eventId => {
    let entry = channels.get(eventId);
    if (entry) return entry;
    entry = { listeners: new Set() };
    entry.ch = client.channel('ba:' + eventId)
      .on('broadcast', { event: 'changed' }, () => entry.listeners.forEach(f => f()))
      .subscribe(status => {
        subscribed = status === 'SUBSCRIBED';
        if (subscribed) entry.listeners.forEach(f => f());   // catch up after reconnecting
      });
    channels.set(eventId, entry);
    return entry;
  };

  return {
    mode: 'supabase',
    async call(name, args = {}) {
      const t0 = Date.now();
      let res;
      try {
        res = await client.rpc(name, args).abortSignal(AbortSignal.timeout(10000));
      } catch (e) { throw BA.error('NETWORK', e.message); }
      const { data, error, status } = res;
      if (error) {
        const m = /BA:([A-Z_]+)/.exec(error.message || '');
        if (m) throw BA.error(m[1]);
        if (!status || /fetch|abort|network|timeout/i.test(error.message || '')) throw BA.error('NETWORK', error.message);
        if (status === 401 || status === 403 || error.code === '42501') throw BA.error('NOT_HOST', error.message);
        throw BA.error('SERVER', error.message);
      }
      BA.time.sample(data && data.server_now, t0, Date.now());
      return data;
    },
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw BA.error(error.status === 400 ? 'BAD_LOGIN' : 'NETWORK', error.message);
    },
    async signOut() { await client.auth.signOut(); },
    async isHost() {
      const { data } = await client.auth.getSession();
      if (!data.session) return false;
      return this.call('ba_is_host');
    },
    subscribe(eventId, cb) {
      const entry = channelFor(eventId);
      entry.listeners.add(cb);
      return () => entry.listeners.delete(cb);
    },
    ping(eventId) {
      const { ch } = channelFor(eventId);
      Promise.resolve(ch.send({ type: 'broadcast', event: 'changed', payload: {} })).catch(() => {});
      BA.bus.send({ t: 'demo-changed' });
    },
    live() { return subscribed; }
  };
};
