// Syncs ticks, stars and notes. Newest change wins, item by item.
(() => {
  const META = 'dsa-sync-meta', KEYNAME = 'dsa-sync-key', TYPES = ['done', 'star', 'note', 'day', 'rev'];
  let meta = null, busy = false;
  try { meta = JSON.parse(localStorage.getItem(META)); } catch (e) {}
  const first = !meta;          // ticks made before sync existed count as old
  meta = meta || {};
  S.day = S.day && typeof S.day === 'object' && !Array.isArray(S.day) ? S.day : {};
  S.rev = S.rev && typeof S.rev === 'object' && !Array.isArray(S.rev) ? S.rev : {};
  const repair = () => {
    for (const v of Object.values(S.done || {})) {
      if (typeof v === 'string') {
        const fd = v.split('|')[2];
        if (fd) S.day[fd] = 1
      }
    }
  };
  repair();

  const button = document.createElement('button');
  const status = document.createElement('span');
  document.querySelector('.tools').append(button, status);
  button.textContent = 'Sync key';
  button.onclick = () => {
    const k = prompt('Enter your secret sync key', localStorage.getItem(KEYNAME) || '');
    if (k !== null) { localStorage.setItem(KEYNAME, k.trim()); sync(); }
  };

  // Note what changed on this device since the last check
  function scan(stamp = Date.now()) {
    let changed = false;
    TYPES.forEach(type => {
      const ids = new Set(Object.keys(S[type] || {}));
      Object.keys(meta).forEach(f => { if (f.startsWith(type + ':')) ids.add(f.slice(type.length + 1)); });
      ids.forEach(id => {
        const f = type + ':' + id, v = S[type][id] ?? null;
        if ((meta[f]?.v ?? null) !== v) { meta[f] = { v, t: stamp }; changed = true; }
      });
    });
    if (changed) localStorage.setItem(META, JSON.stringify(meta));
    return changed;
  }

  // Bring in newer changes from the server
  function apply(remote) {
    let changed = false;
    for (const [f, item] of Object.entries(remote)) {
      if (meta[f] && meta[f].t >= item.t) continue;
      const i = f.indexOf(':'), type = f.slice(0, i), id = f.slice(i + 1);
      if ((S[type][id] ?? null) !== item.v) changed = true;
      if (item.v === null) delete S[type][id]; else S[type][id] = item.v;
      if (type === 'done' && typeof item.v === 'string') {
        const fd = item.v.split('|')[2];
        if (fd) S.day[fd] = 1
      }
      meta[f] = item;
    }
    repair();
    localStorage.setItem(META, JSON.stringify(meta));
    if (changed) { save(); render(); }
  }

  async function sync() {
    const key = localStorage.getItem(KEYNAME);
    if (!key) { status.textContent = 'Sync off'; return; }
    if (busy || document.activeElement?.tagName === 'TEXTAREA') return;
    busy = true;
    scan();
    try {
      const r = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sync-key': key },
        body: JSON.stringify({ items: meta })
      });
      if (r.status === 401) status.textContent = 'Wrong key';
      else if (!r.ok) status.textContent = 'Server error ' + r.status;
      else {
        const { items } = await r.json();
        scan();                 // keep ticks made while waiting
        apply(items);
        status.textContent = 'Synced';
      }
    } catch (e) { status.textContent = 'Offline, will retry'; }
    busy = false;
  }

  scan(first ? 1 : Date.now());
  localStorage.setItem(META, JSON.stringify(meta));
  setInterval(() => { if (scan()) sync(); }, 3000);
  setInterval(() => { if (!document.hidden) sync(); }, 60000);
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', sync);
  sync();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
})();