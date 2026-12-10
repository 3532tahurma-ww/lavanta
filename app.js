'use strict';

const $ = (s) => document.querySelector(s);
const audio = $('#audio');
const AUDIO_CACHE = 'lavanta-audio';

const store = {
  get(k, d) {
    try { const v = JSON.parse(localStorage.getItem('lavanta.' + k)); return v ?? d; } catch { return d; }
  },
  set(k, v) { localStorage.setItem('lavanta.' + k, JSON.stringify(v)); },
};

const svg = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const ICON = {
  note: svg('M9 4v10.6A3.5 3.5 0 1 0 11 18V8h7V4z'),
  heart: svg('M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z'),
  more: svg('M12 6.5a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6zm0 7.3a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6zm0 7.3a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6z'),
  play: svg('M8 5.5v13l10.5-6.5z'),
  shuffle: svg('M16 4h4v4l-1.5-1.5-3.6 3.6-1.4-1.4 3.6-3.6zM4 6.6 5.4 5.2l13.1 13.1L20 16.8V20h-4l1.5-1.5L4.4 5.4zM9.5 13.1l1.4 1.4-5.5 5.5L4 18.6z'),
  plus: svg('M11 5h2v14h-2zM5 11h14v2H5z'),
  list: svg('M4 6h11v2H4zm0 5h11v2H4zm0 5h7v2H4zm13-3h2v3h3v2h-3v3h-2v-3h-3v-2h3z'),
  check: svg('M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z'),
  next: svg('M4 6h10v2H4zm0 5h10v2H4zm0 5h6v2H4zm12-5 5 3.5-5 3.5z'),
  remove: svg('M5 11h14v2H5z'),
  edit: svg('M4 17.2V20h2.8l8.3-8.3-2.8-2.8zm15.7-9.5-2.4-2.4a1 1 0 0 0-1.4 0l-1.6 1.6 2.8 2.8 1.6-1.6a1 1 0 0 0 0-1.4z'),
  trash: svg('M7 7h10l-.8 12.2a1.5 1.5 0 0 1-1.5 1.3H9.3a1.5 1.5 0 0 1-1.5-1.3zM9 4h6l1 1.5h3.5v1.8h-15V5.5H8z'),
  download: svg('M11 4h2v8.2l3-3 1.4 1.4L12 16l-5.4-5.4L8 9.2l3 3zM5 18h14v2H5z'),
  cloud: svg('M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 10a4 4 0 0 1-.5 8zm3.6-2.6 5-5-1.3-1.3-3.7 3.7-1.7-1.7-1.3 1.3z'),
};

const state = {
  songs: [],
  byId: new Map(),
  playlists: store.get('playlists', []),
  favorites: new Set(store.get('favorites', [])),
  view: store.get('view', { type: 'library' }),
  base: [],
  queue: [],
  qIndex: -1,
  shuffle: store.get('shuffle', false),
  repeat: store.get('repeat', 'off'),
  search: '',
  cached: new Set(),
  seeking: false,
};

/* ---------- helpers ---------- */

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmt(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtTotal(sec) {
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} dk`;
  return `${Math.floor(min / 60)} sa ${min % 60} dk`;
}

function hash(str) {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

function coverStyle(key) {
  const h = 250 + (hash(key) % 75);
  return `--c1:hsl(${h} 70% 84%);--c2:hsl(${h + 18} 42% 62%)`;
}

function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const songUrl = (song) => new URL(encodeURI(song.file), location.href).href;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function setRangeFill(input) {
  const p = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--p', p + '%');
}

/* ---------- data ---------- */

const savePlaylists = () => store.set('playlists', state.playlists);
const saveFavorites = () => store.set('favorites', [...state.favorites]);
const currentId = () => state.queue[state.qIndex];
const getPlaylist = (id) => state.playlists.find((p) => p.id === id);

function viewSongIds() {
  const v = state.view;
  if (v.type === 'favorites') return state.songs.filter((s) => state.favorites.has(s.id)).map((s) => s.id);
  if (v.type === 'playlist') {
    const pl = getPlaylist(v.id);
    return pl ? pl.songs.filter((id) => state.byId.has(id)) : [];
  }
  return state.songs.map((s) => s.id);
}

function filteredIds() {
  const q = state.search.trim().toLocaleLowerCase('tr');
  const ids = viewSongIds();
  if (!q) return ids;
  return ids.filter((id) => {
    const s = state.byId.get(id);
    return (s.title + ' ' + s.artist).toLocaleLowerCase('tr').includes(q);
  });
}

function setView(view) {
  if (view.type === 'playlist' && !getPlaylist(view.id)) view = { type: 'library' };
  state.view = view;
  store.set('view', view);
  document.body.classList.remove('drawer-open');
  render();
  $('.main').scrollTop = 0;
}

/* ---------- rendering ---------- */

function render() {
  renderNav();
  renderHero();
  renderList();
}

function renderNav() {
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', state.view.type === b.dataset.view);
  });
  const nav = $('#playlistNav');
  if (!state.playlists.length) {
    nav.innerHTML = '<div class="pl-empty">Henüz liste yok.<br>＋ ile ilk listeni oluştur ✨</div>';
    return;
  }
  nav.innerHTML = state.playlists.map((p) => `
    <button class="pl-item ${state.view.type === 'playlist' && state.view.id === p.id ? 'active' : ''}" data-id="${p.id}">
      <span class="mini-cover" style="${coverStyle(p.id)}">${ICON.note}</span>
      <span class="pl-name">${esc(p.name)}</span>
      <span class="pl-count">${p.songs.length}</span>
    </button>`).join('');
}

function renderHero() {
  const v = state.view;
  const ids = viewSongIds();
  const total = ids.reduce((sum, id) => sum + (state.byId.get(id)?.duration || 0), 0);
  let kicker = 'Kütüphane', title = 'Tüm Şarkılar', key = 'library', icon = ICON.note;
  if (v.type === 'favorites') { kicker = 'Koleksiyon'; title = 'Favoriler'; key = 'fav'; icon = ICON.heart; }
  if (v.type === 'playlist') { const pl = getPlaylist(v.id); kicker = 'Liste'; title = pl.name; key = pl.id; }

  const has = ids.length > 0;
  const allCached = has && ids.every((id) => state.cached.has(id));
  $('#hero').innerHTML = `
    <div class="big-cover" style="${coverStyle(key)}">${icon}</div>
    <div class="hero-info">
      <div class="hero-kicker">${kicker}</div>
      <h1>${esc(title)}</h1>
      <div class="hero-meta">${ids.length} şarkı${has ? ' · ' + fmtTotal(total) : ''}</div>
      <div class="hero-actions">
        ${has ? `<button class="btn" data-act="play">${ICON.play} Oynat</button>
        <button class="btn ghost" data-act="shuffle">${ICON.shuffle} Karıştır</button>
        <button class="icon-btn" data-act="download" title="${allCached ? 'Çevrimdışı hazır' : 'Çevrimdışı kaydet'}">${allCached ? ICON.cloud : ICON.download}</button>` : ''}
        ${v.type === 'playlist' ? `
        <button class="icon-btn" data-act="rename" title="Yeniden adlandır">${ICON.edit}</button>
        <button class="icon-btn" data-act="delete" title="Listeyi sil">${ICON.trash}</button>` : ''}
      </div>
    </div>`;
}

function renderList() {
  const ids = filteredIds();
  const list = $('#trackList');
  if (!ids.length) {
    const v = state.view.type;
    let msg = 'Burada henüz şarkı yok.';
    if (state.search) msg = 'Aramana uyan şarkı bulunamadı.';
    else if (v === 'favorites') msg = 'Kalp ikonuna dokunarak favori ekleyebilirsin.';
    else if (v === 'playlist') msg = 'Kütüphaneden şarkıların yanındaki ⋮ menüsüyle bu listeye şarkı ekle.';
    list.innerHTML = `<div class="empty"><div class="big">🌙</div>${msg}</div>`;
    return;
  }
  const cur = currentId();
  list.innerHTML = ids.map((id, i) => {
    const s = state.byId.get(id);
    const playing = id === cur;
    return `
    <div class="track ${playing ? 'playing' : ''}" data-id="${esc(id)}">
      <div class="t-num">${playing ? '<span class="eq"><i></i><i></i><i></i></span>' : i + 1}</div>
      <div class="mini-cover" style="${coverStyle(id)}">${ICON.note}</div>
      <div class="t-text">
        <div class="t-title">${esc(s.title)}</div>
        <div class="t-sub">${state.cached.has(id) ? ICON.cloud : ''}${esc(s.artist || 'Bilinmeyen sanatçı')}</div>
      </div>
      <button class="icon-btn heart ${state.favorites.has(id) ? 'on' : ''}" data-act="fav" aria-label="Favori">${ICON.heart}</button>
      <span class="t-dur">${s.duration ? fmt(s.duration) : ''}</span>
      <button class="icon-btn" data-act="more" aria-label="Seçenekler">${ICON.more}</button>
    </div>`;
  }).join('');
  list.classList.toggle('paused', audio.paused);
}

function renderNow() {
  const s = state.byId.get(currentId());
  $('#nowTitle').textContent = s ? s.title : 'Bir şarkı seç';
  $('#nowArtist').textContent = s ? (s.artist || 'Bilinmeyen sanatçı') : '🎧';
  const cover = $('#nowCover');
  cover.setAttribute('style', s ? coverStyle(s.id) : '');
  cover.innerHTML = ICON.note;
  $('#nowFav').classList.toggle('on', !!s && state.favorites.has(s.id));
  document.title = s ? `${s.title} · Lavanta` : 'Lavanta';
}

function renderModes() {
  $('#shuffleBtn').classList.toggle('on', state.shuffle);
  $('#repeatBtn').classList.toggle('on', state.repeat !== 'off');
  $('#repeatOne').classList.toggle('show', state.repeat === 'one');
}

/* ---------- playback ---------- */

function loadSong(autoplay = true) {
  const s = state.byId.get(currentId());
  if (!s) return;
  audio.src = encodeURI(s.file);
  if (autoplay) audio.play().catch(() => {});
  renderNow();
  renderList();
  updateMediaSession(s);
  saveSession();
}

function playFrom(ids, startId) {
  if (!ids.length) return;
  state.base = ids.slice();
  const start = startId ?? ids[0];
  if (state.shuffle) {
    state.queue = [start, ...shuffled(ids.filter((id) => id !== start))];
    state.qIndex = 0;
  } else {
    state.queue = ids.slice();
    state.qIndex = Math.max(0, ids.indexOf(start));
  }
  loadSong();
}

function togglePlay() {
  if (!audio.src) {
    playFrom(filteredIds());
    return;
  }
  audio.paused ? audio.play().catch(() => {}) : audio.pause();
}

function next(auto = false) {
  if (!state.queue.length) return;
  if (auto && state.repeat === 'one') {
    audio.currentTime = 0;
    audio.play().catch(() => {});
    return;
  }
  if (state.qIndex + 1 < state.queue.length) {
    state.qIndex++;
  } else if (state.repeat === 'all' || !auto) {
    if (state.shuffle) state.queue = shuffled(state.queue);
    state.qIndex = 0;
  } else {
    audio.pause();
    audio.currentTime = 0;
    return;
  }
  loadSong();
}

function prev() {
  if (!state.queue.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  state.qIndex = state.qIndex > 0 ? state.qIndex - 1 : state.queue.length - 1;
  loadSong();
}

function playNext(id) {
  if (!state.queue.length) {
    playFrom([id]);
    return;
  }
  const at = state.queue.indexOf(id);
  if (at === state.qIndex) return;
  if (at > -1) {
    state.queue.splice(at, 1);
    if (at < state.qIndex) state.qIndex--;
  }
  state.queue.splice(state.qIndex + 1, 0, id);
  saveSession();
  toast('Sıradaki olarak eklendi');
}

function toggleShuffle() {
  state.shuffle = !state.shuffle;
  store.set('shuffle', state.shuffle);
  const cur = currentId();
  if (cur && state.base.length) {
    if (state.shuffle) {
      state.queue = [cur, ...shuffled(state.queue.filter((id) => id !== cur))];
      state.qIndex = 0;
    } else {
      state.queue = state.base.filter((id) => state.byId.has(id));
      state.qIndex = Math.max(0, state.queue.indexOf(cur));
    }
    saveSession();
  }
  renderModes();
  toast(state.shuffle ? 'Karıştırma açık' : 'Karıştırma kapalı');
}

function cycleRepeat() {
  state.repeat = { off: 'all', all: 'one', one: 'off' }[state.repeat];
  store.set('repeat', state.repeat);
  renderModes();
  toast({ off: 'Tekrar kapalı', all: 'Listeyi tekrarla', one: 'Şarkıyı tekrarla' }[state.repeat]);
}

function toggleFav(id) {
  if (!id) return;
  if (state.favorites.has(id)) state.favorites.delete(id);
  else state.favorites.add(id);
  saveFavorites();
  renderNow();
  if (state.view.type === 'favorites') render();
  else renderList();
}

function saveSession() {
  store.set('session', {
    base: state.base,
    queue: state.queue,
    qIndex: state.qIndex,
    time: audio.currentTime || 0,
  });
}

function restoreSession() {
  const s = store.get('session', null);
  if (!s || !Array.isArray(s.queue)) return;
  const queue = s.queue.filter((id) => state.byId.has(id));
  const cur = s.queue[s.qIndex];
  if (!queue.length || !state.byId.has(cur)) return;
  state.base = (s.base || []).filter((id) => state.byId.has(id));
  state.queue = queue;
  state.qIndex = queue.indexOf(cur);
  loadSong(false);
  if (s.time > 0) audio.addEventListener('loadedmetadata', () => { audio.currentTime = s.time; }, { once: true });
}

function updateMediaSession(s) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.title,
    artist: s.artist || 'Lavanta',
    album: 'Lavanta',
    artwork: [{ src: new URL('icon.svg', location.href).href, sizes: '512x512', type: 'image/svg+xml' }],
  });
}

function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const handlers = {
    play: () => audio.play(),
    pause: () => audio.pause(),
    previoustrack: prev,
    nexttrack: () => next(),
    seekto: (e) => { audio.currentTime = e.seekTime; },
  };
  for (const [k, fn] of Object.entries(handlers)) {
    try { ms.setActionHandler(k, fn); } catch { /* unsupported action */ }
  }
}

/* ---------- playlists ---------- */

function askName(title, value = '') {
  const dlg = $('#nameDialog');
  const input = $('#dialogInput');
  $('#dialogTitle').textContent = title;
  input.value = value;
  dlg.returnValue = '';
  dlg.showModal();
  input.select();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      const name = input.value.trim();
      resolve(dlg.returnValue === 'ok' && name ? name : null);
    }, { once: true });
  });
}

async function createPlaylist(withSong) {
  const name = await askName('Yeni liste');
  if (!name) return null;
  const pl = { id: uid(), name, songs: withSong ? [withSong] : [] };
  state.playlists.push(pl);
  savePlaylists();
  if (withSong) {
    renderNav();
    toast(`“${name}” oluşturuldu ve şarkı eklendi`);
  } else {
    setView({ type: 'playlist', id: pl.id });
  }
  return pl;
}

function addToPlaylist(pl, id) {
  if (pl.songs.includes(id)) {
    toast('Bu şarkı zaten listede');
    return;
  }
  pl.songs.push(id);
  savePlaylists();
  render();
  toast(`“${pl.name}” listesine eklendi`);
}

function removeFromPlaylist(pl, id) {
  pl.songs = pl.songs.filter((x) => x !== id);
  savePlaylists();
  render();
}

async function renamePlaylist(pl) {
  const name = await askName('Listeyi yeniden adlandır', pl.name);
  if (!name) return;
  pl.name = name;
  savePlaylists();
  render();
}

function deletePlaylist(pl) {
  if (!confirm(`“${pl.name}” listesi silinsin mi?`)) return;
  state.playlists = state.playlists.filter((p) => p !== pl);
  savePlaylists();
  setView({ type: 'library' });
  toast('Liste silindi');
}

/* ---------- offline ---------- */

async function refreshCached() {
  if (!('caches' in window)) return;
  const cache = await caches.open(AUDIO_CACHE);
  const keys = new Set((await cache.keys()).map((r) => r.url));
  state.cached = new Set(state.songs.filter((s) => keys.has(songUrl(s))).map((s) => s.id));
  renderHero();
  renderList();
}

async function downloadSongs(ids) {
  if (!('caches' in window)) return toast('Tarayıcı çevrimdışı kaydı desteklemiyor');
  const todo = ids.filter((id) => !state.cached.has(id));
  if (!todo.length) return toast('Hepsi zaten çevrimdışı hazır ☁️');
  const cache = await caches.open(AUDIO_CACHE);
  let done = 0;
  for (const id of todo) {
    toast(`İndiriliyor ${done + 1}/${todo.length}…`);
    try {
      await cache.add(songUrl(state.byId.get(id)));
      done++;
    } catch { /* network error: skip */ }
  }
  await refreshCached();
  toast(done === todo.length ? 'Çevrimdışı dinlemeye hazır ☁️' : `${done}/${todo.length} şarkı indirildi`);
}

async function removeOffline(id) {
  const cache = await caches.open(AUDIO_CACHE);
  await cache.delete(songUrl(state.byId.get(id)));
  await refreshCached();
  toast('Çevrimdışı kopya silindi');
}

/* ---------- menu ---------- */

const menu = $('#menu');
let menuActions = [];

function openMenu(anchor, items) {
  menuActions = [];
  menu.innerHTML = items.map((it) => {
    if (it === '-') return '<hr>';
    if (it.label && !it.action) return `<div class="menu-label">${esc(it.label)}</div>`;
    menuActions.push(it.action);
    return `<button class="${it.danger ? 'danger' : ''}" data-i="${menuActions.length - 1}">${it.icon || ''}<span>${esc(it.label)}</span></button>`;
  }).join('');
  menu.hidden = false;
  const r = anchor.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  let left = r.right - m.width;
  let top = r.bottom + 4;
  if (top + m.height > innerHeight - 8) top = Math.max(8, r.top - m.height - 4);
  left = Math.min(Math.max(8, left), innerWidth - m.width - 8);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
}

function closeMenu() { menu.hidden = true; }

function trackMenu(anchor, id) {
  const items = [{ label: 'Sıradaki olarak çal', icon: ICON.next, action: () => playNext(id) }, '-', { label: 'Listeye ekle' }];
  for (const pl of state.playlists) {
    const has = pl.songs.includes(id);
    items.push({ label: pl.name, icon: has ? ICON.check : ICON.list, action: () => addToPlaylist(pl, id) });
  }
  items.push({ label: 'Yeni liste…', icon: ICON.plus, action: () => createPlaylist(id) });
  items.push('-');
  if (state.cached.has(id)) items.push({ label: 'Çevrimdışı kopyayı sil', icon: ICON.cloud, action: () => removeOffline(id) });
  else items.push({ label: 'Çevrimdışı kaydet', icon: ICON.download, action: () => downloadSongs([id]) });
  if (state.view.type === 'playlist') {
    const pl = getPlaylist(state.view.id);
    items.push({ label: 'Bu listeden çıkar', icon: ICON.remove, danger: true, action: () => removeFromPlaylist(pl, id) });
  }
  openMenu(anchor, items);
}

/* ---------- events ---------- */

function bindEvents() {
  document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => setView({ type: b.dataset.view })));

  $('#playlistNav').addEventListener('click', (e) => {
    const b = e.target.closest('.pl-item');
    if (b) setView({ type: 'playlist', id: b.dataset.id });
  });

  $('#newPlaylistBtn').addEventListener('click', () => createPlaylist());

  $('#hero').addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const ids = viewSongIds();
    const pl = getPlaylist(state.view.id);
    if (act === 'play') {
      if (state.shuffle) toggleShuffle();
      playFrom(ids);
    } else if (act === 'shuffle') {
      if (!state.shuffle) toggleShuffle();
      playFrom(ids, ids[Math.floor(Math.random() * ids.length)]);
    } else if (act === 'download') downloadSongs(ids);
    else if (act === 'rename') renamePlaylist(pl);
    else if (act === 'delete') deletePlaylist(pl);
  });

  $('#trackList').addEventListener('click', (e) => {
    const row = e.target.closest('.track');
    if (!row) return;
    const id = row.dataset.id;
    const btn = e.target.closest('[data-act]');
    if (btn?.dataset.act === 'fav') return toggleFav(id);
    if (btn?.dataset.act === 'more') {
      e.stopPropagation();
      return trackMenu(btn, id);
    }
    if (id === currentId() && audio.src) return togglePlay();
    playFrom(filteredIds(), id);
  });

  $('#searchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderList();
  });

  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    closeMenu();
    menuActions[b.dataset.i]?.();
  });
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) closeMenu(); });
  $('.main').addEventListener('scroll', closeMenu, { passive: true });
  addEventListener('resize', closeMenu);

  $('#dialogCancel').addEventListener('click', () => $('#nameDialog').close());

  $('#menuBtn').addEventListener('click', () => document.body.classList.add('drawer-open'));
  $('#scrim').addEventListener('click', () => document.body.classList.remove('drawer-open'));

  $('#playBtn').addEventListener('click', togglePlay);
  $('#nextBtn').addEventListener('click', () => next());
  $('#prevBtn').addEventListener('click', prev);
  $('#shuffleBtn').addEventListener('click', toggleShuffle);
  $('#repeatBtn').addEventListener('click', cycleRepeat);
  $('#nowFav').addEventListener('click', () => toggleFav(currentId()));

  const seek = $('#seekBar');
  seek.addEventListener('input', () => {
    state.seeking = true;
    setRangeFill(seek);
    $('#curTime').textContent = fmt((seek.value / 1000) * (audio.duration || 0));
  });
  seek.addEventListener('change', () => {
    if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration;
    state.seeking = false;
  });

  const vol = $('#volumeBar');
  vol.value = store.get('volume', 0.8);
  audio.volume = vol.value;
  setRangeFill(vol);
  vol.addEventListener('input', () => {
    audio.volume = vol.value;
    audio.muted = false;
    setRangeFill(vol);
    store.set('volume', +vol.value);
  });
  $('#muteBtn').addEventListener('click', () => {
    audio.muted = !audio.muted;
    $('#muteBtn').style.opacity = audio.muted ? 0.4 : 1;
  });

  let lastSave = 0;
  audio.addEventListener('timeupdate', () => {
    if (!state.seeking && audio.duration) {
      seek.value = (audio.currentTime / audio.duration) * 1000;
      setRangeFill(seek);
      $('#curTime').textContent = fmt(audio.currentTime);
    }
    if (Date.now() - lastSave > 5000) {
      lastSave = Date.now();
      saveSession();
    }
  });
  audio.addEventListener('loadedmetadata', () => { $('#durTime').textContent = fmt(audio.duration); });
  audio.addEventListener('play', () => {
    document.body.classList.add('is-playing');
    $('#trackList').classList.remove('paused');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  });
  audio.addEventListener('pause', () => {
    document.body.classList.remove('is-playing');
    $('#trackList').classList.add('paused');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    saveSession();
  });
  audio.addEventListener('ended', () => next(true));
  audio.addEventListener('error', () => {
    if (!audio.getAttribute('src')) return;
    toast(navigator.onLine ? 'Şarkı yüklenemedi' : 'Çevrimdışısın, bu şarkı kayıtlı değil');
  });

  addEventListener('pagehide', saveSession);

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, dialog')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.code === 'ArrowRight' && e.shiftKey) next();
    else if (e.code === 'ArrowLeft' && e.shiftKey) prev();
    else if (e.key === 'Escape') { closeMenu(); document.body.classList.remove('drawer-open'); }
  });
}

/* ---------- init ---------- */

async function init() {
  bindEvents();
  setupMediaSession();
  renderModes();
  try {
    const res = await fetch('songs.json', { cache: 'no-cache' });
    state.songs = await res.json();
  } catch {
    toast('Şarkı listesi yüklenemedi');
  }
  state.byId = new Map(state.songs.map((s) => [s.id, s]));
  if (state.view.type === 'playlist' && !getPlaylist(state.view.id)) state.view = { type: 'library' };
  render();
  restoreSession();
  renderNow();
  refreshCached();
}

init();

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
