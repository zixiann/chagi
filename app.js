'use strict';
const APP_VERSION = '33'; // keep the same number as VERSION in sw.js

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
const FMT = new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' });
const money = n => FMT.format(n || 0);
const round2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;
const toPrice = s => { const v = round2(parseFloat(String(s).replace(/[^0-9.]/g, ''))); return v > 0 ? v : 0; };
const pad = n => String(n).padStart(2, '0');
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const DAY = 864e5;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/* Dates are plain YYYY-MM-DD text, counted in whole days so time zones never shift them. */
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoOf(new Date());
const parts = s => s.split('-').map(Number);
const dn = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / DAY; };
const fromDn = n => new Date(n * DAY).toISOString().slice(0, 10);
const addDays = (s, n) => fromDn(dn(s) + n);
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const mkDate = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(Math.min(d, daysIn(y, m)))}`; // 31st -> last day of a short month
const curMonth = () => today().slice(0, 7);
const shiftMonth = (mk, n) => { const [y, m] = parts(mk), t = y * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };
const monthLabel = mk => { const [y, m] = parts(mk); return `${MONTH[m - 1]} ${y}`; };
const wdOf = s => new Date(dn(s) * DAY).getUTCDay();
const shortDate = s => { const [y, m, d] = parts(s); return `${WD[wdOf(s)]} ${d} ${MON[m - 1]}${y !== new Date().getFullYear() ? ' ' + y : ''}`; };
const longDate = s => { const [y, m, d] = parts(s); return `${d} ${MONTH[m - 1]} ${y}`; };
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && fromDn(dn(s)) === s;
const inDays = n => n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 0 ? `In ${n} days` : n === -1 ? 'Yesterday' : `${-n} days ago`;
function span(a, b) { // years, months, days between two dates
  let [y1, m1, d1] = parts(a), [y2, m2] = parts(b), months = (y2 - y1) * 12 + m2 - m1;
  const at = k => { const t = y1 * 12 + m1 - 1 + k; return mkDate(Math.floor(t / 12), t % 12 + 1, d1); };
  if (at(months) > b) months--;
  return { y: Math.floor(months / 12), m: months % 12, d: dn(b) - dn(at(months)) };
}

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const DEMO = !!window.DEMO_SEED; // only set in the preview page, never in the real app
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400); }
const HEART = 'M12 21C10.5 21 2 15.4 2 9.2 2 5.8 4.4 3.5 7.3 3.5c2 0 3.7 1 4.7 2.8 1-1.8 2.7-2.8 4.7-2.8C19.6 3.5 22 5.8 22 9.2 22 15.4 13.5 21 12 21z';
const heart = on => `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}" aria-hidden="true"><path d="${HEART}"/></svg>`;
const hearts = n => n ? `<span class="hearts" role="img" aria-label="${n} out of 5">${[0, 1, 2, 3, 4].map(i => { const f = Math.max(0, Math.min(1, n - i)); return f === 0 || f === 1 ? heart(!!f) : `<span class="hp">${heart(false)}<span style="width:${Math.round(f * 100)}%">${heart(true)}</span></span>`; }).join('')}</span>` : '';

/* ---------- storage: this phone only ---------- */
const Store = {
  db: null, mem: null,
  async init() {
    if (DEMO) { this.mem = { kv: new Map(), photos: new Map() }; return; }
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('chagi', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    } catch (e) { this.mem = { kv: new Map(), photos: new Map() }; }
  },
  get(k, s = 'kv') { if (this.mem) return Promise.resolve(this.mem[s].get(k));
    return new Promise((res, rej) => { const q = this.db.transaction(s).objectStore(s).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  /* writes everything in one go, so a save either fully happens or not at all */
  write(puts, dels = [], s = 'kv') {
    if (this.mem) { puts.forEach(([k, v]) => this.mem[s].set(k, structuredClone(v))); dels.forEach(k => this.mem[s].delete(k)); return Promise.resolve(); }
    return new Promise((res, rej) => { const tx = this.db.transaction(s, 'readwrite'), o = tx.objectStore(s); puts.forEach(([k, v]) => o.put(v, k)); dels.forEach(k => o.delete(k));
      tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error || new Error('Storage is full')); });
  },
  keys(s = 'photos') { if (this.mem) return Promise.resolve([...this.mem[s].keys()]);
    return new Promise((res, rej) => { const q = this.db.transaction(s).objectStore(s).getAllKeys(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
};
const KEYS = { dates: [], days: [], wish: [], checks: [], ideas: [], extra: [], cycles: [], plans: [], about: [], pins: [], meets: [], sched: [], jar: [], fav: {}, settings: {} };
const blank = () => structuredClone(KEYS);
let S = blank();
let persistAsked = false;
async function save(...keys) {
  if (!keys.length) keys = Object.keys(KEYS);
  try { await Store.write(keys.map(k => [k, S[k]])); }
  catch (e) { toast('Couldn’t save: ' + (e.message || e.name)); try { for (const k of keys) { const v = await Store.get(k); S[k] = v === undefined ? blank()[k] : v; } sortDates(); } catch (x) {} throw e; }
  if (!persistAsked && navigator.storage && navigator.storage.persist) { persistAsked = true; navigator.storage.persist().catch(() => {}); }
}

/* ---------- photos ---------- */
const loadImg = file => new Promise((res, rej) => { const url = URL.createObjectURL(file), i = new Image(); i.onload = () => { res(i); setTimeout(() => URL.revokeObjectURL(url), 0); }; i.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That photo couldn’t be read.')); }; i.src = url; });
function drawTo(img, max, square) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, c = document.createElement('canvas'), g = c.getContext('2d');
  if (square) { const s = Math.min(w, h), o = Math.min(max, s); c.width = c.height = o; g.fillStyle = '#fff'; g.fillRect(0, 0, o, o); g.drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, o, o); }
  else { const k = Math.min(1, max / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); }
  return c;
}
const jpeg = (c, q) => new Promise((res, rej) => c.toBlob(b => b ? b.arrayBuffer().then(res, rej) : rej(new Error('That photo couldn’t be read.')), 'image/jpeg', q));
/* Redrawing the photo shrinks it and drops hidden details such as GPS location. */
async function makePhoto(file, whole) { const img = await loadImg(file); return { full: await jpeg(drawTo(img, 1600), .82), thumb: await jpeg(whole ? drawTo(img, 640) : drawTo(img, 420, true), .78), ar: Math.round((img.naturalWidth || 1) / (img.naturalHeight || 1) * 1000) / 1000 }; } // whole: keep the picture's own shape
const thumbs = new Map();
const blobUrl = buf => URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
async function thumbUrl(id) { if (thumbs.has(id)) return thumbs.get(id); const p = await Store.get(id, 'photos'); if (!p) return ''; if (!thumbs.has(id)) thumbs.set(id, blobUrl(p.thumb)); return thumbs.get(id); }
function hydrate(root = document) { $$('img[data-ph]', root).forEach(async i => { const id = i.dataset.ph; i.removeAttribute('data-ph'); const u = await thumbUrl(id); if (u) i.src = u; }); }
const ph = (id, alt = '') => `<img data-ph="${esc(id)}" alt="${esc(alt)}">`;
async function dropPhotos(ids) { if (!ids.length) return; await Store.write([], ids, 'photos'); ids.forEach(id => { if (thumbs.has(id)) { URL.revokeObjectURL(thumbs.get(id)); thumbs.delete(id); } }); }
let picking = false; // the photo picker can briefly hide the app
function pickFiles(accept, multiple) { picking = true; return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.multiple = !!multiple; i.style.display = 'none'; i.onchange = () => { picking = false; res([...i.files]); i.remove(); }; i.oncancel = () => { picking = false; res([]); i.remove(); }; document.body.appendChild(i); i.click(); }); }
async function pickPhotos() {
  const files = await pickFiles('image/*', true), out = []; if (!files.length) return out; toast(files.length > 1 ? 'Adding photos…' : 'Adding photo…'); let bad = 0;
  for (const f of files) { try { const p = await makePhoto(f), id = uid(); thumbs.set(id, blobUrl(p.thumb)); out.push({ id, data: p }); } catch (e) { bad++; } }
  if (bad) toast(`${pl(bad, 'photo')} couldn’t be read`); return out;
}

/* ---------- sheets and questions ---------- */
const head = t => `<div class="ph"><h2>${t}</h2><button class="x" data-act="close" aria-label="Close">✕</button></div>`;
function openSheet(html, cls = '') {
  const ov = document.createElement('div'); ov.className = 'ov ' + cls; ov.innerHTML = `<div class="panel" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  $('#sheets').appendChild(ov); requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add('show')));
  ov.addEventListener('click', e => { if (e.target === ov) tryClose(ov); }); ov.addEventListener('input', () => { ov._dirty = true; }); hydrate(ov); return ov;
}
function closeSheet(ov) { ov = ov || $$('#sheets .ov').filter(o => !o._closing).pop(); if (!ov || ov._closing) return; ov._closing = true; ov.classList.remove('show'); if (ov._done) ov._done(false); setTimeout(() => ov.remove(), 230); }
const closeAll = () => $$('#sheets .ov').forEach(o => closeSheet(o));
async function tryClose(ov) { ov = ov || $$('#sheets .ov').filter(o => !o._closing).pop(); if (ov && ov._stay) return; if (ov && ov._dirty && ov.classList.contains('form') && !await ask('Discard your changes?', 'What you typed here won’t be saved.', 'Discard', true)) return; closeSheet(ov); }
function ask(title, msg, ok = 'OK', danger = false, cancel = 'Cancel', extra = '') { // extra: html shown under the message; such a sheet only closes by its button
  return new Promise(res => { const ov = openSheet(`<h2 style="font-size:20px;margin:6px 0 6px">${esc(title)}</h2><div class="sub" style="white-space:pre-line">${esc(msg)}</div>${extra}<button class="btn ${danger ? 'danger' : ''}" data-y style="margin-top:18px">${esc(ok)}</button>${cancel ? `<button class="btn ghost" data-n style="margin-top:10px">${esc(cancel)}</button>` : ''}`, 'ask');
    ov._stay = !!extra; ov._done = v => { ov._done = null; res(v); }; $('[data-y]', ov).onclick = () => { if (ov._done) ov._done(true); closeSheet(ov); }; if (cancel) $('[data-n]', ov).onclick = () => closeSheet(ov); });
}
function askText(title, msg, o = {}) {
  return new Promise(res => { const ov = openSheet(`<h2 style="font-size:20px;margin:6px 0 6px">${esc(title)}</h2><div class="sub" style="margin-bottom:12px">${esc(msg)}</div><input class="in" id="ask-in" type="${o.type || 'text'}" value="${esc(o.value)}" ${o.num ? 'inputmode="numeric"' : ''} autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="${esc(title)}"><button class="btn" data-y>${esc(o.ok || 'OK')}</button><button class="btn ghost" data-n style="margin-top:10px">Cancel</button>`, 'ask');
    const inp = $('#ask-in', ov); setTimeout(() => inp.focus(), 280); const go = () => { if (ov._done) ov._done(inp.value); closeSheet(ov); };
    ov._done = v => { ov._done = null; res(v === false ? null : v); }; $('[data-y]', ov).onclick = go; $('[data-n]', ov).onclick = () => closeSheet(ov); inp.onkeydown = e => { if (e.key === 'Enter') go(); }; });
}
const val = id => { const e = $$('#' + id).pop(); return e ? e.value.trim() : ''; };
const setErr = m => { const e = $$('.err').pop(); if (e) { e.textContent = m; e.scrollIntoView({ block: 'nearest' }); } };
const after = fn => setTimeout(fn, 250);

/* ---------- emojis you can change (Settings, Calendar emojis) ---------- */
const EMOS = { days: ['🌷', 'Days together'], mon: ['🌙', 'Monthsary'], ann: ['💗', 'Anniversary'], cyc: ['🚑', 'Period'], meet: ['👋', 'Meet-ups'], church: ['⛪', 'Church'], exam: ['📝', 'Exam'], interview: ['💼', 'Interview'], class: ['📚', 'Class'], away: ['🧳', 'Away'], work: ['🏢', 'Work'], health: ['🩺', 'Appointment'], surprise: ['🎁', 'Surprise'], event: ['🎉', 'Event'], other: ['📌', 'Other'] };
const emo = k => (k === 'cyc' ? S.settings.cycEmoji : (S.settings.emo || {})[k]) || (EMOS[k] ? EMOS[k][0] : (ownTypes().find(x => x.id === k) || { emoji: '📌' }).emoji);

/* On the calendar each kind of event is either its emoji or a small coloured dot */
const DOTC = { church: '#6C91C7', class: '#A98BCB', exam: '#E59A4C', interview: '#56A793', work: '#B08D57', health: '#D77A8E', surprise: '#D9739A', event: '#D9B53F', away: '#8B9BB4', other: '#98A0AB' }, DOTX = ['#C77FB5', '#7FB069', '#5FB3C4', '#C98A6B'];
const canDot = k => !['days', 'mon', 'ann', 'cyc', 'meet'].includes(k), isDot = k => (S.settings.dots || {})[k] ?? ['class', 'exam', 'interview', 'church'].includes(k);
const dotCol = k => DOTC[k] || DOTX[Math.max(0, (S.settings.types || []).findIndex(x => x.id === k)) % DOTX.length];
const markHtml = k => isDot(k) ? `<i class="dt" style="background:${dotCol(k)}"></i>` : `<i class="em">${esc(emo(k))}</i>`;

/* ---------- milestones ---------- */
/* Names from Settings. "Him" and "Her" stand in until you change them, and read as normal words (her cycle, she wants). */
const nameMe = () => S.settings.me || 'Him', partner = () => S.settings.partner || 'Her';
const PRON = { her: ['Her', 'She', 'her'], him: ['His', 'He', 'him'] }, pron = n => PRON[n.trim().toLowerCase()];
const pos = n => pron(n) ? pron(n)[0] : n + '’s', subj = n => pron(n) ? pron(n)[1] : n, obj = n => pron(n) ? pron(n)[2] : n;
function events() { // the ones made from your first day, then your own
  const f = S.settings.first, L = [];
  if (f) { L.push({ id: '_ann', name: 'Anniversary', emoji: emo('ann'), date: f, rep: 'year', kind: 'ann', auto: true }); if (S.settings.monthsary !== false) L.push({ id: '_mon', name: 'Monthsary', emoji: emo('mon'), date: f, rep: 'month', kind: 'mon', auto: true }); }
  return L.concat(S.days);
}
function nextOf(ev, from = today()) { // {date, left, nth}; left < 0 means it already happened (count up)
  const [y, m, d] = parts(ev.date), [ty, tm] = parts(from);
  if (ev.rep === 'none' || ev.date > from) return { date: ev.date, left: dn(ev.date) - dn(from), nth: 0 };
  let date, nth;
  if (ev.rep === 'year') { date = mkDate(ty, m, d); if (date < from) date = mkDate(ty + 1, m, d); nth = parts(date)[0] - y; }
  else { let k = (ty - y) * 12 + tm - m; const at = k => { const t = y * 12 + m - 1 + k; return mkDate(Math.floor(t / 12), t % 12 + 1, d); };
    if (at(k) < from) k++; if (ev.kind === 'mon' && k % 12 === 0 && k > 0) k++; // the 12th month is the anniversary, so skip to the 13th
    date = at(k); nth = k; }
  return { date, left: dn(date) - dn(from), nth };
}
function evTitle(ev, n) {
  if (ev.kind === 'ann') return n.nth ? `${ord(n.nth)} anniversary` : 'Our first day';
  if (ev.kind === 'mon') return n.nth ? `${ord(n.nth)} monthsary` : 'Our first day';
  return ev.name;
}
function evSub(ev, n) { const w = shortDate(n.date); if (n.left < 0) return `Since ${longDate(ev.date)}`; if (ev.kind === 'bday' && n.nth > 0) return `${w} · Turning ${n.nth}`; if (!ev.auto && ev.rep === 'year' && n.nth > 0) return `${w} · ${pl(n.nth, 'year')}`; return w; }
const upcoming = () => events().map(ev => ({ ev, n: nextOf(ev) })).sort((a, b) => (a.n.left < 0) - (b.n.left < 0) || a.n.left - b.n.left);
const cd = l => l === 0 ? '<span class="cd now"><b>Today</b></span>' : l === 1 ? '<span class="cd now"><b>Tomorrow</b></span>' : `<span class="cd"><b>${Math.abs(l).toLocaleString()}</b><small>${l < 0 ? (l === -1 ? 'Day since' : 'Days since') : 'Days to go'}</small></span>`;
const evRow = ({ ev, n }) => `<button class="tx" data-act="${ev.auto ? 'evauto' : 'evedit'}" data-id="${esc(ev.id)}"><span class="ic">${esc(ev.emoji)}</span><span class="m"><div class="t1">${esc(evTitle(ev, n))}</div><div class="t2">${esc(evSub(ev, n))}</div></span>${cd(n.left)}</button>`;
function eventsOn(iso) { return events().filter(ev => { if (iso < ev.date) return false; if (ev.rep === 'none') return iso === ev.date; const n = nextOf(ev, iso); return n.left === 0 && (n.nth > 0 || ev.kind !== 'mon'); }); }

/* ---------- lookups ---------- */
const byId = (L, id) => L.find(x => x.id === id);
const sortDates = () => S.dates.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created || 0) - (a.created || 0));
const monthDates = mk => S.dates.filter(d => d.date.startsWith(mk));
const monthPhotos = mk => [...monthDates(mk).slice().reverse().flatMap(d => d.photos.map(id => ({ id, d }))), ...S.meets.filter(m => m.date.startsWith(mk)).sort((a, b) => a.date < b.date ? -1 : 1).flatMap(d => (d.photos || []).map(id => ({ id, d }))), ...S.extra.filter(x => x.mk === mk).map(x => ({ id: x.id }))];
const favOf = mk => { const id = S.fav[mk]; return id && monthPhotos(mk).some(p => p.id === id) ? id : ''; };
const avg = L => { const r = L.filter(d => d.rating); return r.length ? Math.round(r.reduce((s, d) => s + d.rating, 0) / r.length * 10) / 10 : 0; };
const isPlan = d => d.date > today();
const toReview = () => S.dates.filter(d => d.planned && !d.rating && d.date < today() && !d.reviewed);
const every = () => S.settings.every || 14;
const lastCheck = () => S.checks.filter(c => c.counts).map(c => c.date).sort().pop() || '';
const nextCheck = () => S.settings.nextCheck || (lastCheck() ? addDays(lastCheck(), every()) : '');
const openAgreed = () => S.checks.flatMap(c => c.agreed.map((a, i) => ({ c, a, i })).filter(x => !x.a.done));
const ideaState = i => { const d = i.dateId && byId(S.dates, i.dateId); return i.done || (d && !isPlan(d)) ? 'done' : d ? 'plan' : 'open'; };
const wState = w => w.status !== 'open' ? w.status : w.readyAt > Date.now() ? 'wait' : 'open';

/* ---------- screens ---------- */
let UI = { tab: 'home', ht: 'ov', mk: curMonth(), list: '', wk: 'all', wh: '', cat: '' };
const V = { home: vHome, cal: vCal, photos: vPhotos, lists: vLists, days: vDays };
function render() { $('#view').innerHTML = (DEMO ? '<div class="pill" style="text-align:center;margin-bottom:6px">Preview with made-up entries. Nothing here is saved.</div>' : '') + V[UI.tab](); $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === (UI.tab === 'days' ? 'home' : UI.tab))); hydrate($('#view')); }
const go = (tab, o) => { Object.assign(UI, { tab }, o); render(); scrollTo(0, 0); };

function checkCard() {
  const l = lastCheck(), n = nextCheck(), left = n ? dn(n) - dn(today()) : null, op = openAgreed().length;
  return `<div class="card"><div class="card-h"><h3>Check-ins</h3><button class="link" data-act="golist" data-v="checks">View all</button></div>
   <div class="sumrow" style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div><div class="sub">Last one</div><div style="font-weight:700;font-size:17px">${l ? (l === today() ? 'Today' : inDays(dn(l) - dn(today()))) : 'Not yet'}</div>${l ? `<div class="sub" style="font-size:13px">${shortDate(l)}</div>` : ''}</div>
   <div><div class="sub">Next one</div><div style="font-weight:700;font-size:17px;${left !== null && left < 0 ? 'color:var(--exp)' : ''}">${n ? (left < 0 ? `${pl(-left, 'day')} overdue` : inDays(left)) : 'Not set'}</div>${n ? `<div class="sub" style="font-size:13px">${shortDate(n)}</div>` : ''}</div></div>
   ${op ? `<div class="sub" style="margin-top:8px">${pl(op, 'thing')} you agreed on still open</div>` : ''}
   <div class="row-e" style="margin-top:12px"><button class="btn ghost sm" data-act="cadd">＋ New check-in</button><button class="btn ghost sm" data-act="cset">${n ? 'Change next' : 'Set next'}</button></div></div>`;
}
function cyCard() { const C = cycle(); if (S.settings.cycHome === false) return ''; if (!C.last) return `<div class="card"><div class="card-h"><h3>${esc(pos(partner()) + ' cycle')}</h3></div><div class="sub">Log the first day and get an estimate of the next one.</div><button class="btn ghost sm" style="margin-top:10px" data-act="cyadd">＋ Log a period</button></div>`; return `<div class="card"><div class="card-h"><h3>${esc(pos(partner()) + ' cycle')}</h3><button class="link" data-act="golist" data-v="cycle">Open</button></div><div style="font-weight:700;font-size:20px">${C.use.length ? '' : '~ '}${shortDate(C.next)}</div><div class="sub">${C.left < 0 ? `Next period is ${cycWhen(C)}` : `Next period expected ${cycWhen(C)}`}</div></div>`; }
/* ---------- milestones: important dates you choose to keep on Home ---------- */
const isAnn = ev => !ev.auto && ev.rep === 'year' && /anniversary/i.test(ev.name);
const sinceText = d => { const [y, m, x] = parts(d); return `${x} ${MON[m - 1]} ${y}`; };
const spanText = (a, b) => { const o = span(a, b); return [o.y && pl(o.y, 'yr'), o.m && pl(o.m, 'mth'), o.d && pl(o.d, 'day')].filter(Boolean).join(', ') || 'Day one'; };
const mainEv = () => S.days.find(d => d.id === S.settings.main && d.home) || null; // the one shown in the two big squares; otherwise your first day
const upWord = (ev, n) => { const w = (ev.word || '').trim() || 'Days since'; return n === 1 ? w.replace(/^Days\b/, 'Day') : w; };
const nextName = (ev, n) => ev.kind === 'bday' ? `Turning ${n.nth}` : ev.rep === 'month' ? `${ord(n.nth)} month` : `${ord(n.nth)} ${isAnn(ev) || ev.auto || ev.home ? 'anniversary' : 'year'}`;
function milestoneDuo(ev) { // the two big squares, for a milestone of your own
  const t = today(), n = dn(t) - dn(ev.date), x = nextOf(ev), act = `data-act="evedit" data-id="${ev.id}"`, next = x.left >= 0 && (n < 0 || x.nth > 0);
  const right = (title, left, date) => `<button ${act} class="dr"><em>${esc(ev.emoji)}</em><small>${esc(title)}</small><b>${left || 'Today'}</b><span>${left ? `${left === 1 ? 'Day' : 'Days'} to go` : 'Happy day!'}</span><i>${shortDate(date)}</i></button>`;
  const left = n >= 0 && ev.kind !== 'bday' ? `<button ${act} class="dl"><em>${esc(emo('days'))}</em><small>Since ${sinceText(ev.date)}</small><b>${n.toLocaleString()}</b><span>${esc(upWord(ev, n))}</span><i>${spanText(ev.date, t)}</i></button>` : '';
  return `<div class="duo">${left}${next ? right(n < 0 ? ev.name : nextName(ev, x), x.left, x.date) : ''}</div>`;
}
function milestoneRow(ev) { // a slimmer card for each of the others
  const t = today(), n = dn(t) - dn(ev.date), x = nextOf(ev), up = n >= 0 && ev.kind !== 'bday', next = x.left >= 0 && (n < 0 || x.nth > 0), name = ev.auto ? 'Our first day' : ev.name;
  const box = (b, l) => `<span><b>${b}</b><i>${esc(l)}</i></span>`;
  return `<button class="mile" data-act="${ev.auto ? 'evauto' : 'evedit'}" data-id="${esc(ev.id)}"><span class="mh"><em>${esc(ev.auto ? emo('days') : ev.emoji)}</em><span><strong>${esc(name)}</strong><small>${n < 0 ? longDate(ev.date) : ev.kind === 'bday' ? shortDate(x.date) : `Since ${longDate(ev.date)}`}</small></span></span><span class="mb">${up ? box(n.toLocaleString(), ev.auto ? `${n === 1 ? 'Day' : 'Days'} together` : upWord(ev, n)) : ''}${next ? (x.left ? box(x.left.toLocaleString(), n < 0 ? `${x.left === 1 ? 'Day' : 'Days'} to go` : ev.kind === 'bday' ? `${x.left === 1 ? 'Day' : 'Days'} to ${x.nth}` : `${x.left === 1 ? 'Day' : 'Days'} to ${nextName(ev, x)}`) : box('Today', n < 0 || !x.nth ? 'The day is here' : nextName(ev, x))) : ''}</span></button>`;
}
function milestones() {
  const m = mainEv(), first = events().find(e => e.id === '_ann'), L = S.days.filter(d => d.home && d !== m).sort((a, b) => a.date < b.date ? -1 : 1); if (m && first && S.settings.firstHome !== false) L.unshift(first);
  return `${L.map(milestoneRow).join('')}<button class="link madd" data-act="mileadd">＋ Add a milestone</button>`;
}
const onHome = ev => ev.home || (ev.id === '_ann' && mainEv() && S.settings.firstHome !== false); // already shown above, so not repeated under Coming up
/* quick starts: [emoji, name, what the days count as, remind about a gift] */
const MILES = [['💒', 'Wedding anniversary', 'Days married', true], ['💍', 'Engagement anniversary', 'Days engaged', false], ['👋', 'The day we met', 'Days since we met', false], ['🏠', 'Moved in together', 'Days living together', false], ['✈️', 'Our first trip', 'Days since our first trip', false], ['🐶', 'Got our pet', 'Days as a family', false]];
function vHome() {
  const s = S.settings, t = today(), f = s.first, L = upcoming(), rev = toReview(), plan = S.dates.filter(d => isPlan(d) || (d.date === t && d.planned && !d.reviewed && !d.rating)).sort((a, b) => a.date < b.date ? -1 : 1), M = monthDates(curMonth()).filter(d => !isPlan(d));
  const names = `${nameMe()} & ${partner()}`;
  let hero, top1 = '';
  if (!f) hero = `<div class="card"><h3>When was your first day?</h3><div class="sub" style="margin-top:4px">Add it and 자기 counts your days together, monthsaries and anniversaries.</div><button class="btn" data-act="setup" style="margin-top:14px">Set it up</button></div>`;
  else {
    const n = dn(t) - dn(f), nx = L.filter(x => x.ev.auto && x.n.left >= 0)[0];
    const sh = d => { const [y, m, x] = parts(d); return `${x} ${MON[m - 1]} ${y}`; }, o = span(f, t), brief = [o.y && pl(o.y, 'yr'), o.m && pl(o.m, 'mth'), o.d && pl(o.d, 'day')].filter(Boolean).join(', ') || 'Day one'; top1 = nx && n >= 0 ? nx.ev.id : '';
    hero = mainEv() ? '' : `<div class="duo"><button data-act="setup" class="dl"><em>${esc(emo('days'))}</em><small>${n < 0 ? 'From' : 'Since'} ${sh(f)}</small><b>${Math.abs(n).toLocaleString()}</b><span>${n < 0 ? 'Days until our first day' : `${n === 1 ? 'Day' : 'Days'} together`}</span><i>${n < 0 ? 'Soon!' : brief}</i></button>${top1 ? `<button data-act="setup" class="dr"><em>${esc(nx.ev.emoji)}</em><small>${evTitle(nx.ev, nx.n)}</small><b>${nx.n.left || 'Today'}</b><span>${nx.n.left ? `${nx.n.left === 1 ? 'Day' : 'Days'} to go` : `Happy ${nx.ev.kind === 'ann' ? 'anniversary' : 'monthsary'}!`}</span><i>${shortDate(nx.n.date)}</i></button>` : ''}</div>`;
  }
  const mEv = mainEv(); if (mEv) { hero = milestoneDuo(mEv); top1 = mEv.id; } if (f || S.days.some(d => d.home)) hero += milestones();
  const pics = M.flatMap(d => d.photos.map(id => ({ id, d }))).slice(0, 8);
  const old = !s.lastBackup || Date.now() - s.lastBackup > 30 * DAY, big = S.dates.length + S.checks.length + S.wish.length >= 3;
  const has = p => p.dateId && byId(S.dates, p.dateId), plans = S.plans.filter(p => !has(p) || has(p).date >= t).sort((a, b) => ((has(a) || {}).date || '9') < ((has(b) || {}).date || '9') ? -1 : 1), ideas = S.ideas.filter(i => ideaState(i) === 'open'), wish = S.wish.filter(w => w.status === 'open' || w.status === 'bought'), nc = nextCheck(), cl = nc ? dn(nc) - dn(t) : null;
  const tab = (k, ic, name, sub, dot) => `<button class="htab ${UI.ht === k ? 'on' : ''}" data-act="hometab" data-v="${k}" aria-pressed="${UI.ht === k}"><span class="hic">${ic}</span><b>${name}</b><small>${esc(sub)}</small>${dot ? '<i class="hdot"></i>' : ''}</button>`;
  const more = (n, k, v) => n > k ? `<div class="sub" style="padding:8px 0 2px">And ${n - k} more</div>` : '';
  const overview = () => `${hero}
  ${memoryCard()}
  ${giftCards()}
  ${tagCard()}
  ${rev.slice(0, 2).map(d => `<div class="banner"><div class="bt"><b>How was ${esc(d.title)}?</b>${shortDate(d.date)}${d.place ? ` · ${esc(d.place)}` : ''}<div class="acts"><button data-act="dedit" data-id="${d.id}">Rate it</button><button class="g" data-act="drev" data-id="${d.id}">Not now</button></div></div></div>`).join('')}
  ${!DEMO && old && big && Date.now() - (s.snooze || 0) > 7 * DAY ? `<div class="banner"><div class="bt"><b>${s.lastBackup ? 'It’s been a month since your last backup' : 'You haven’t backed up yet'}</b>Your phone holds the only copy.<div class="acts"><button data-act="backup">Back up now</button><button class="g" data-act="snooze">Later</button></div></div></div>` : ''}
  <div class="card"><div class="card-h"><h3>Coming up</h3><button class="link" data-act="tab" data-tab="days">${L.length ? 'View all' : 'Open'}</button></div>
   ${[...plan.map(d => ({ left: dn(d.date) - dn(t), h: `<button class="tx" data-act="dopen" data-id="${d.id}"><span class="ic">💗</span><span class="m"><div class="t1">${esc(d.title)}</div><div class="t2">${esc(['Date', shortDate(d.date), d.place].filter(Boolean).join(' · '))}</div></span>${cd(dn(d.date) - dn(t))}</button>` })), ...S.meets.filter(m => m.date >= t).map(m => ({ left: dn(m.date) - dn(t), h: meetRow(m) })), ...S.sched.filter(k => weekly(k) ? isOn(k, t) : endOf(k) >= t).map(k => ({ left: weekly(k) ? 0 : Math.max(0, dn(k.start) - dn(t)), h: keyRow(k) })), ...L.filter(x => x.n.left >= 0 && x.ev.id !== top1 && !onHome(x.ev)).map(x => ({ left: x.n.left, h: evRow(x) }))].sort((a, b) => a.left - b.left).slice(0, 6).map(x => x.h).join('') || (plan.length ? '' : '<div class="sub">Birthdays, trips, anything you’re counting down to.</div>')}
   <button class="btn ghost sm" style="margin-top:8px" data-act="evadd">＋ Add an important date</button></div>`;
  const dates = () => `<div class="card"><div class="card-h"><h3>This month</h3><button class="link" data-act="gomonth" data-v="${curMonth()}">Calendar</button></div>
   <div style="font-weight:700;font-size:17px">Met on ${pl(metDays(curMonth()).size, 'day')}</div><div class="sub">${[M.length ? `${pl(M.length, 'date')}${avg(M) ? `, rated ${avg(M)} on average` : ''}` : 'No dates yet', lastMet() ? `Last met ${inDays(dn(lastMet()) - dn(t)).toLowerCase()}` : ''].filter(Boolean).join(' · ')}</div>${(p => p.sum ? `<div class="sub">Spent ${costText(p.sum)} on dates · ${costText(p.each)} per person</div>` : '')(spendOf(M.flatMap(d => itemsOf(d).map(o => o.x))))}
   ${pics.length ? `<div class="strip">${pics.map(p => `<button data-act="dopen" data-id="${p.d.id}" aria-label="${esc(p.d.title)}">${ph(p.id, p.d.title)}</button>`).join('')}</div>` : ''}</div>
  <div class="card"><div class="card-h"><h3>Planner</h3><button class="link" data-act="golist" data-v="plans">View all</button></div>
   ${plans.slice(0, 3).map(p => `<button class="tx" data-act="popen" data-id="${p.id}"><span class="ic">🖨️</span><span class="m"><div class="t1">${esc(p.title)}</div><div class="t2">${esc([has(p) ? shortDate(has(p).date) : 'Draft', dayCost(p.steps).sum ? costText(dayCost(p.steps).sum) : ''].filter(Boolean).join(' · '))}</div></span></button>`).join('') || '<div class="sub">Pick a mood and a budget, and get three dates to choose from.</div>'}${more(plans.length, 3)}
   <div class="row-e" style="margin-top:10px"><button class="btn sm" data-act="psug">Suggest a date</button><button class="btn ghost sm" data-act="padd">Build my own</button></div></div>
  <div class="card"><div class="card-h"><h3>Ideas</h3><button class="link" data-act="golist" data-v="ideas">View all</button></div>
   ${ideas.slice(0, 3).map(iRow).join('') || '<div class="sub">Save places and things you want to do together.</div>'}${more(ideas.length, 3)}
   <div class="row-e" style="margin-top:10px"><button class="btn ghost sm" data-act="iadd">＋ Add an idea</button>${ideas.length > 1 ? '<button class="btn ghost sm" data-act="irand">Pick one for us</button>' : ''}</div></div>`;
  const care = () => `${cyCard()}
  ${checkCard()}
  <div class="card"><div class="card-h"><h3>Wishlist</h3><button class="link" data-act="golist" data-v="wish">View all</button></div>
   ${wish.slice(0, 3).map(wRow).join('') || '<div class="sub">When your partner mentions something they’d love, put it here before you forget.</div>'}${more(wish.length, 3)}
   <button class="btn ghost sm" style="margin-top:10px" data-act="wadd">＋ Add to wishlist</button></div>`;
  return `<div class="top"><div><h1>${esc(names)}</h1><div class="sub">${shortDate(t)}</div></div><div style="display:flex;gap:8px"><button class="iconbtn" data-act="search" aria-label="Search">🔍</button><button class="iconbtn" data-act="settings" aria-label="Settings">⚙️</button></div></div>
  ${Store.mem && !DEMO ? '<div class="banner" style="background:var(--exp-bg);border-color:#F1CDC9"><div class="bt"><b>This browser isn’t letting 자기 save</b>Anything you add will be lost. Turn off Private Browsing, or open it from the home-screen icon.</div></div>' : ''}
  ${isIOS && !standalone() && !DEMO ? '<div class="banner"><div class="bt"><b>Add 자기 to your home screen first</b>In Safari, tap Share, then Add to Home Screen. Open it from there before you add anything, because Safari and the home-screen app keep separate data.</div></div>' : ''}
  ${recapCards()}
  <div class="htabs">${tab('ov', '💌', 'Overview', (d => d ? pl(Math.abs(dn(t) - dn(d)), 'day') : 'Start here')(mEv && mEv.kind !== 'bday' ? mEv.date : f), UI.ht !== 'ov' && rev.length + untagged().length > 0)}${tab('dates', '💛', 'Dates', `${M.length} this month`)}${tab('care', '❤️‍🩹', 'TLC', cl === null ? 'No check-in yet' : `Check-in · ${cl < 0 ? 'Due' : cl === 0 ? 'Today' : cl + 'd'}`, UI.ht !== 'care' && cl !== null && cl <= 0)}</div>
  ${{ ov: overview, dates, care }[UI.ht]()}`;
}
function vDays() {
  const L = upcoming(), up = L.filter(x => x.n.left >= 0), past = L.filter(x => x.n.left < 0);
  return `<button class="link" data-act="tab" data-tab="home" style="padding:8px 4px 8px 0">‹ Home</button><h1 style="margin-top:0">Important dates</h1><div class="sub">Counting down to what’s next, and up from what’s been</div>
  <button class="btn" data-act="evadd">＋ Add an important date</button>
  ${up.length ? `<div class="dh">Counting down</div><div class="card list">${up.map(evRow).join('')}</div>` : ''}
  ${past.length ? `<div class="dh">Counting up</div><div class="card list">${past.map(evRow).join('')}</div>` : ''}
  ${L.length ? '' : '<div class="empty">Nothing here yet.</div>'}`;
}
function dateRow(d) {
  const plan = isPlan(d);
  return `<button class="tx" data-act="dopen" data-id="${d.id}"><span class="ic">${d.photos[0] ? ph(d.photos[0]) : plan ? '🗓️' : '💗'}</span><span class="m"><div class="t1">${esc(d.title)}</div><div class="t2">${esc([shortDate(d.date), d.place].filter(Boolean).join(' · '))}</div></span><span class="r">${plan ? `<span class="pill">${inDays(dn(d.date) - dn(today()))}</span>` : d.rating ? hearts(d.rating) : ''}</span></button>`;
}
function calKey(mk, L, cy) { // explains only the marks that are showing this month
  const K = new Map(), [y, m] = parts(mk), put = (k, h, l) => K.set(k, `<span>${h}${esc(l)}</span>`), days = Array.from({ length: daysIn(y, m) }, (_, i) => `${mk}-${pad(i + 1)}`);
  days.forEach(d => eventsOn(d).forEach(e => put(e.id, `<i class="em">${esc(e.emoji)}</i>`, e.kind === 'mon' ? 'Monthsary' : e.kind === 'ann' ? 'Anniversary' : e.name)));
  if (days.some(d => { const D = L.filter(x => x.date === d); return D.length && !isPlan(D[0]) && !D.some(x => x.photos.length); })) put('h', `<i class="kh">${heart(true)}</i>`, 'We had a date'); if (L.some(isPlan)) put('p', '<i class="kp"></i>', 'Date planned');
  const free = x => !L.some(d => d.date === x.date), MM = S.meets.filter(x => x.date.startsWith(mk)); if (MM.some(x => free(x) && x.date <= today())) put('m', '<i class="kp km"></i>', 'Met up'); if (MM.some(x => free(x) && x.date > today())) put('mp', '<i class="kp kmp"></i>', 'Meet-up planned'); new Set(MM.map(x => x.kind).filter(Boolean)).forEach(k => put(k, markHtml(k), mkName(k))); days.forEach(d => keysOn(d).forEach(k => put(k.type, !weekly(k) && k.end > k.start ? `<i class="tbk">${esc(emo(k.type))}</i>` : markHtml(k.type), k.type === 'other' ? 'Other event' : secret(k) ? 'Private' : typeName(k.type))));
  for (const [k, l] of [['log', 'Period started'], ['est', 'Period expected']]) if (days.some(d => cy[d] === k)) put(k, `<i class="em ${k}">${esc(cycEmo())}</i>`, l);
  return K.size ? `<div class="key">${[...K.values()].join('')}<button class="link" data-act="emos">Change these</button></div>` : '';
}
function vCal() {
  const mk = UI.mk, [y, m] = parts(mk), ws = S.settings.week || 0, L = monthDates(mk), done = L.filter(d => !isPlan(d)), t = today(), lead = (wdOf(mk + '-01') - ws + 7) % 7, cy = cycMarks(), MT = S.meets.filter(x => x.date.startsWith(mk)).sort((a, b) => a.date < b.date ? 1 : -1), KS = S.sched.filter(k => weekly(k) ? Array.from({ length: daysIn(y, m) }, (_, i) => `${mk}-${pad(i + 1)}`).some(d => isOn(k, d)) : k.start.slice(0, 7) <= mk && endOf(k).slice(0, 7) >= mk).sort((a, b) => weekly(a) - weekly(b) || (a.start < b.start ? -1 : 1)), met = metDays(mk).size;
  const bars = []; KS.filter(k => !weekly(k) && k.end > k.start).forEach(k => { if (!bars.length || bars[bars.length - 1].end < k.start) bars.push(k); }); // trips and other stretches of days; ones that overlap an earlier bar go in the row instead
  const cells = Array.from({ length: daysIn(y, m) }, (_, i) => {
    const iso = `${mk}-${pad(i + 1)}`, D = L.filter(d => d.date === iso), ev = eventsOn(iso), p = [...D].sort((a, b) => (b.cov || 0) - (a.cov || 0)).flatMap(d => d.photos)[0], plan = D.length && iso > t, mt = MT.filter(x => x.date === iso), ks = keysOn(iso);
    const label = [longDate(iso), D.length && pl(D.length, 'date'), ...mt.map(x => x.title), ...ks.map(k => secret(k) ? 'private' : `${whoText(k.who)}: ${k.title}`), ...ev.map(e => evTitle(e, nextOf(e, iso))), cy[iso] && (cy[iso] === 'log' ? 'period started' : 'period expected')].filter(Boolean).join(', ');
    const bar = bars.find(k => isOn(k, iso)), M = [], add = (h, w) => M.push({ h, w }), kinds = [...new Set([...ks.filter(k => k !== bar).map(k => k.type), ...mt.map(x => x.kind).filter(Boolean)])];
    ev.forEach(e => add(`<i class="em">${esc(e.emoji)}</i>`, 2)); if (D.length && !plan && !p) add(`<i class="hm">${heart(true)}</i>`, 2); if (cy[iso]) add(`<i class="em ${cy[iso]}">${esc(cycEmo())}</i>`, 2);
    kinds.filter(k => !isDot(k)).forEach(k => add(markHtml(k), 2)); kinds.filter(isDot).forEach(k => add(markHtml(k), 1));
    let room = 6, n = 0; while (n < M.length && room - M[n].w >= (n < M.length - 1 ? 1 : 0)) { room -= M[n].w; n++; } const more = M.length - n; // whatever doesn't fit becomes a +number
    const first = bar && (bar.start === iso || i === 0 || wdOf(iso) === ws), last = bar && (bar.end === iso || i === daysIn(y, m) - 1 || wdOf(addDays(iso, 1)) === ws);
    return `<button class="day ${D.length ? (plan ? 'plan' : 'has') : mt.length ? (iso > t ? 'metp' : 'met') : ''} ${p ? 'pic' : ''} ${iso === t ? 'today' : ''}" data-act="day" data-d="${iso}" aria-label="${esc(label)}">${p ? ph(p) : ''}<span class="dn">${i + 1}</span>${bar ? `<span class="tb ${first ? 's' : ''} ${last ? 'e' : ''}">${first ? esc(emo(bar.type)) : ''}</span>` : ''}${M.length ? `<span class="mr">${M.slice(0, n).map(x => x.h).join('')}${more ? `<small>+${more}</small>` : ''}</span>` : ''}</button>`;
  }).join('');
  return `<h1>Calendar</h1><div class="mnav"><button data-act="mon" data-n="-1" aria-label="Previous month">‹</button><button class="mid" data-act="monnow">${monthLabel(mk)}</button><button data-act="mon" data-n="1" aria-label="Next month">›</button></div>
  <div class="card" style="padding:12px 10px"><div class="cal ${bars.length ? 'tall' : ''}">${Array.from({ length: 7 }, (_, i) => `<div class="wd">${WD[(i + ws) % 7]}</div>`).join('')}${lead ? `<div style="grid-column:span ${lead}"></div>` : ''}${cells}</div>${calKey(mk, L, cy)}</div>
  <div class="row2 r3"><div class="stat tint"><div class="l">Days we met</div><div class="v">${met}</div><div class="s">${metRate(mk) ? `${metRate(mk)} a week` : 'Dates included'}</div></div><div class="stat tint"><div class="l">Dates</div><div class="v">${done.length}</div><div class="s">${L.length - done.length ? `${L.length - done.length} planned` : 'This month'}</div></div><div class="stat tint"><div class="l">Rating</div><div class="v">${avg(done) || '–'}</div><div class="s">Average</div></div></div>
  ${done.length ? `<button class="btn ghost sm" style="margin-top:12px" data-act="recap" data-v="${mk}">See ${MONTH[m - 1]}’s recap</button>` : ''}
  ${KS.length ? `<div class="dh">Events</div><div class="card list">${[...KS].sort((a, b) => weekly(a) - weekly(b) || (a.start + (a.time || '') < b.start + (b.time || '') ? 1 : -1)).map(k => keyRow(k)).join('')}</div>` : ''}${L.length ? `<div class="dh">Dates</div><div class="card list">${L.map(dateRow).join('')}</div>` : ''}${MT.length ? `<div class="dh">Other meet-ups</div><div class="card list">${MT.map(meetRow).join('')}</div>` : ''}${L.length || MT.length || KS.length ? '' : `<div class="empty">Nothing in ${MONTH[m - 1]} yet.<br>Tap a day to add something.</div>`}`;
}
/* The little teacup shown for months without any photos */
const TEACUP = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#FBF1E2"/><g transform="translate(50 25) rotate(0) scale(0.3) translate(-50 -52)"><path d="M50 80C20 61 15 42 24 31C33 20 46 25 50 36C54 25 67 20 76 31C85 42 80 61 50 80Z" fill="#EFABB9"/></g><g transform="translate(66 18) rotate(14) scale(0.17) translate(-50 -52)"><path d="M50 80C20 61 15 42 24 31C33 20 46 25 50 36C54 25 67 20 76 31C85 42 80 61 50 80Z" fill="#F6CBD3"/></g><g transform="translate(36 16) rotate(-14) scale(0.14) translate(-50 -52)"><path d="M50 80C20 61 15 42 24 31C33 20 46 25 50 36C54 25 67 20 76 31C85 42 80 61 50 80Z" fill="#F6CBD3"/></g><ellipse cx="50" cy="83" rx="33" ry="5.5" fill="#EFABB9"/><path d="M74 51q13-1 12 9t-17 9" fill="none" stroke="#fff" stroke-width="5"/><path d="M23 44h54q0 38-27 38t-27-38z" fill="#fff"/><ellipse cx="50" cy="44" rx="27" ry="5.5" fill="#F8E3E7"/><ellipse cx="50" cy="44.6" rx="23" ry="3.8" fill="#D9BFA6"/><circle cx="41" cy="60" r="2.4" fill="#5B6679"/><circle cx="59" cy="60" r="2.4" fill="#5B6679"/><path d="M46.5 64Q50 68 53.5 64" fill="none" stroke="#5B6679" stroke-width="2" stroke-linecap="round"/><ellipse cx="34.5" cy="65" rx="3.6" ry="2.1" fill="#F2B7C3"/><ellipse cx="65.5" cy="65" rx="3.6" ry="2.1" fill="#F2B7C3"/></svg>`;
function vPhotos() {
  const now = curMonth(), firsts = [S.settings.first && S.settings.first <= today() ? S.settings.first.slice(0, 7) : '', ...S.dates.map(d => d.date.slice(0, 7)), ...S.meets.filter(m => (m.photos || []).length).map(m => m.date.slice(0, 7)), ...S.extra.map(x => x.mk)].filter(x => x && x <= now).sort(), from = firsts[0] || now, years = {};
  for (let mk = from; mk <= now; mk = shiftMonth(mk, 1)) (years[mk.slice(0, 4)] = years[mk.slice(0, 4)] || []).push(mk);
  return `<h1>Photo wall</h1><div class="sub">Your favourite photo from each month.${Object.values(years).flat().some(m => !monthPhotos(m).length) ? ' Tap a teacup to add one.' : ''}</div>
  ${Object.keys(years).sort().reverse().map(y => `<h2 class="yr">${y}</h2><div class="wall">${years[y].map(mk => { const id = favOf(mk), n = monthPhotos(mk).length, name = MONTH[+mk.slice(5) - 1];
    return id ? `<button class="pol" data-act="mview" data-mk="${mk}" aria-label="${name} ${y}"><span class="pw">${ph(id, `${name} ${y}`)}</span><span class="cap">${name}</span></button>`
      : `<button class="pol none ${n ? 'pick' : 'cup'}" data-act="mpick" data-mk="${mk}" aria-label="${n ? `Choose a photo for ${name} ${y}, from ${n}` : `Add a photo for ${name} ${y}`}"><span class="pw">${n ? `Choose<br>from ${n}` : TEACUP}</span><span class="cap">${name}</span></button>`; }).join('')}</div>`).join('')}`;
}
function vLists() {
  const v = { wish: () => '<h1 style="margin-top:0">Wishlist</h1>' + vWish(), ideas: () => '<h1 style="margin-top:0">Date ideas</h1>' + vIdeas(), checks: () => '<h1 style="margin-top:0">Check-ins</h1>' + vChecks(), plans: vPlans, about: vAbout, cycle: vCycle, pins: vPins, recaps: vRecaps, places: vPlaces, jar: vJar }[UI.list];
  return v ? '<button class="link" data-act="golist" data-v="" style="padding:8px 4px 8px 0">‹ Us</button>' + v() : vUs();
}

/* ---------- important dates ---------- */
let EF = null;
const EMO = ['🎂', '💗', '✈️', '🎓', '🏠', '🐶', '🎉', '💍', '🎄', '🌸'];
function viewAuto(id) { // the ones counted from your first day
  const ev = events().find(e => e.id === id); if (!ev) return; const n = nextOf(ev);
  openSheet(head(esc(evTitle(ev, n))) + `<div class="sub">${longDate(n.date)} · ${inDays(n.left)}</div><div class="card"><div class="sub">Counted from your first day</div><div class="t1" style="margin-top:2px">${longDate(ev.date)}</div></div>${ev.kind === 'ann' ? `<label class="tog"><input type="checkbox" id="au-gift" ${giftOn(ev) ? 'checked' : ''}> Remind me to find a gift</label>${mainEv() ? `<label class="tog"><input type="checkbox" id="au-home" ${S.settings.firstHome !== false ? 'checked' : ''}> Show on Home</label>` : ''}` : ''}${calBtn('day', id)}<button class="btn ghost" style="margin-top:10px" data-act="setup2">Change our first day</button>`);
}
function openEvent(id, mile) {
  const ev = id ? byId(S.days, id) : mile ? { name: '', emoji: '💗', date: '', rep: 'year', kind: '', home: true } : { name: '', emoji: '🎂', date: '', rep: 'year', kind: 'bday' }; if (!ev) return; EF = { id, rep: ev.rep, kind: ev.kind || '' };
  openSheet(head(id ? 'Edit important date' : mile ? 'Add a milestone' : 'Add an important date') + `${mile ? `<div class="f">What is it?</div><div class="chips">${MILES.map((m, i) => `<button class="chip" data-act="milepick" data-i="${i}">${m[0]} ${esc(m[1])}</button>`).join('')}<button class="chip" data-act="milepick" data-i="-1">✏️ Something else</button></div><div id="e-nw" hidden><label class="f" for="e-name" id="e-nl">Name</label>` : '<label class="f" for="e-name">What is it?</label>'}<div class="row-e"><input class="in emoji" id="e-emoji" value="${esc(ev.emoji)}" aria-label="Emoji"><input class="in" id="e-name" value="${esc(ev.name)}" placeholder="e.g. ${mile ? 'First concert together' : `${esc(pos(partner()))} birthday`}" autocomplete="off"></div>
   <div class="chips" id="e-emos" style="margin-top:10px">${EMO.map(e => `<button class="chip" style="padding:9px 11px" data-act="evemo" data-v="${e}">${e}</button>`).join('')}</div>${mile ? '</div>' : ''}
   <label class="f" for="e-date">Date</label><input class="in" type="date" id="e-date" value="${ev.date}"><p class="hint" id="e-hint"></p>
   <div class="f">Repeats</div><div class="seg" id="e-rep">${[['year', 'Every year'], ['month', 'Every month'], ['none', 'One time']].map(([k, l]) => `<button class="${ev.rep === k ? 'on' : ''}" data-act="evrep" data-v="${k}">${l}</button>`).join('')}</div>
   <label class="tog" id="e-bd"><input type="checkbox" id="e-bday" ${ev.kind === 'bday' ? 'checked' : ''}> It’s a birthday (shows the age)</label><label class="tog" id="e-gw"><input type="checkbox" id="e-gift"> Remind me to find a gift</label>
   <label class="tog"><input type="checkbox" id="e-home" ${ev.home ? 'checked' : ''}> Show on Home</label><div id="e-hw"><div id="e-ww"><label class="f" for="e-word">What to call the days</label><input class="in" id="e-word" maxlength="28" value="${esc(ev.word)}" placeholder="e.g. Days married" autocomplete="off"></div><label class="tog"><input type="checkbox" id="e-main" ${id && mainEv() && mainEv().id === id ? 'checked' : ''}> Use it for the two big squares</label><p class="hint">Your first day then moves to a smaller card below.</p></div>
   <div class="err"></div><button class="btn" data-act="evsave">Save</button>${id && nextOf(ev).left >= 0 ? calBtn('day', id) : ''}${id ? `<button class="btn danger" data-act="evdel" data-id="${id}">Delete</button>` : ''}`, 'form'); EF.gift = ev.gift; evHint();
}
function evHint() { const h = $('#e-hint'); if (!h) return; $('#e-bd').hidden = $('#e-gw').hidden = EF.rep !== 'year'; $('#e-hw').hidden = !$('#e-home').checked; $('#e-ww').hidden = EF.rep === 'year' && $('#e-bday').checked; $('#e-gift').checked = EF.gift ?? giftGuess(val('e-name'), $('#e-bday').checked ? 'bday' : ''); h.textContent = EF.rep === 'none' ? 'Counts down to a day ahead, or up from a day in the past.' : 'Use the original date, with its year, so 자기 can count how many.'; }
async function saveEvent() {
  const name = val('e-name'), date = val('e-date'); if (!name) return setErr($('#e-nw') && $('#e-nw').hidden ? 'Pick what it is.' : 'Give it a name.'); if (!validDate(date)) return setErr('Pick a date.');
  const data = { name, emoji: oneEmoji(val('e-emoji')) || '💗', date, rep: EF.rep, kind: EF.rep === 'year' && $('#e-bday').checked ? 'bday' : '', gift: EF.gift, home: $('#e-home').checked, word: val('e-word') }, key = EF.id || uid();
  if (EF.id) Object.assign(byId(S.days, key), data); else S.days.push({ id: key, ...data }); if (data.home && $('#e-main').checked) S.settings.main = key; else if (S.settings.main === key) S.settings.main = ''; await save('days', 'settings'); closeAll(); render(); toast('Saved');
}

/* ---------- dates we've been on ---------- */
let DF = null;
const stopsName = L => L.slice(0, 2).map(x => x.title).join(' + ') + (L.length > 2 ? ` + ${L.length - 2} more` : '');
const dayRating = L => { const R = L.filter(x => x.rating); return R.length ? Math.round(R.reduce((a, x) => a + x.rating, 0) / R.length * 10) / 10 : 0; };
const andList = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1];
/* Phrases for the day's summary. Add your own lines to any list. {a} is the stop, {n} its rating. */
const SAY = {
  great: ['A day to remember.', 'One for the scrapbook.', 'Can we do this one again?', 'Pretty much perfect.', 'Ten out of ten company, too.', 'We’ll be talking about this one for a while.', 'This is what weekends are for.', 'Main character energy, both of us.'],
  good: ['A good day out.', 'Another one for the books.', 'Easy, happy, no notes. Well, a few notes.', 'Time well spent.', 'We’d do this again.', 'Good plans, better company.', 'Went home smiling.', 'A solid day together.'],
  mixed: ['A bit of a mixed day.', 'Some hits, some misses.', 'Not every stop landed, but we did.', 'Up and down, still together.', 'We’ve had better, we’ve had worse.', 'A few lessons learnt.'],
  low: ['Not our best day.', 'We’ll laugh about this one later.', 'The company was the best part.', 'Let’s never speak of it. Or always.', 'Next one’s on us to fix.', 'At least we were in it together.'],
  same: ['Every stop we rated got {n} out of 5.', 'It was {n} out of 5 all the way through.', 'No favourites today: {n} out of 5 across the board.', 'Perfectly balanced, with {n} out of 5 for everything.'],
  top: ['Top of the day: {a}, at {n} out of 5', 'Best bit: {a}, with {n} out of 5', 'The highlight: {a}, at {n} out of 5', 'Winner of the day: {a}, with {n} out of 5', 'Gold star: {a}, at {n} out of 5', 'What we’ll remember: {a}, at {n} out of 5'],
  close: [', and the rest weren’t far behind', ', with everything else close behind', ', though it was a tight race', ', and nothing else let us down'],
  last: ['. Bottom of the list: {a}, with {n}', '. Less of a hit: {a}, at {n}', '. Room for improvement: {a}, at {n}', '. Probably skipping next time: {a}, at {n}']
};
function daySummary(L, id = '') { // your ratings plus a phrase; the date's id picks the phrase, so each date keeps its own
  const R = L.filter(x => x.rating); if (R.length < 2) return '';
  let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const say = (k, a, n) => { h = (h * 1103515245 + 12345) >>> 0; return SAY[k][(h >>> 8) % SAY[k].length].replace('{a}', () => a).replace('{n}', n); };
  const hi = Math.max(...R.map(x => x.rating)), lo = Math.min(...R.map(x => x.rating)), at = n => andList(R.filter(x => x.rating === n).map(x => x.title)), day = dayRating(L), mood = say(day >= 4.5 ? 'great' : day >= 3.5 ? 'good' : day >= 2.5 ? 'mixed' : 'low');
  if (hi === lo) return `${mood} ${say('same', '', hi)}`;
  return `${mood} ${say('top', at(hi), hi)}${lo >= 4 ? say('close') : R.filter(x => x.rating === lo).length < 3 ? say('last', at(lo), lo) : ''}.`;
}
const said = (L, k) => L.filter(x => x[k]);
const stopsOf = d => d.stops && d.stops.length ? d.stops : (planOf(d) ? planOf(d).steps : []); // what you logged, or the plan if you haven't changed it
function openDate(id, pre = {}) {
  const d = id ? byId(S.dates, id) : { date: today(), title: '', place: '', rating: 0, liked: '', disliked: '', photos: [], ...pre }; if (!d) return;
  DF = { id, photos: [], ideaId: id ? undefined : pre.ideaId, stops: stopsOf(d).length > 1 ? stopsOf(d).map(x => ({ ...x, cat: catOf(x) })) : [{ spent: d.spent, payer: d.payer, ideaId: undefined, title: d.title, place: d.place, map: d.map, cat: catOf(d, true), rating: d.rating || 0, liked: d.liked, disliked: d.disliked }] }; DF.photos = d.photos.map(x => ({ id: x, st: DF.stops.length > 1 ? DF.stops.find(s => (s.pics || []).includes(x)) : undefined }));
  openSheet(head(id ? 'Edit date' : 'Log a date') + `<label class="f" style="margin-top:0" for="d-date">When</label><input class="in" type="date" id="d-date" value="${d.date}"><p class="hint" id="d-plan">This is a plan for later. You can rate it once it’s happened.</p><p class="hint warn" id="d-clash" hidden></p>
   <div id="d-stops"></div><button class="btn ghost sm" style="margin-top:12px" data-act="dsadd">＋ Add another stop</button>
   <div id="d-nw"><div class="card" id="d-day"></div><label class="f" for="d-name">Name for the day <span class="opt">(optional)</span></label><input class="in" id="d-name" value="${DF.stops.length > 1 && d.title !== stopsName(DF.stops) ? esc(d.title) : ''}" placeholder="Leave empty to name it after the stops" autocomplete="off"></div>
   <div class="f" id="d-phl"></div><div class="pgrid" id="d-ph"></div>
   <div class="err"></div><button class="btn" id="d-save" data-act="dsave">Save</button>`, 'form datesheet'); drawDStops(); drawDPhotos(); datePlan();
}
const rateHtml = (i, n) => [1, 2, 3, 4, 5].map(v => `<button data-act="drate" data-i="${i}" data-v="${v}" aria-label="${pl(v, 'heart')}" aria-pressed="${v <= n}">${heart(v <= n)}</button>`).join('');
const tagRow = (k, act, i, keep) => pickTypes('cat', keep || k).map(c => `<button class="chip ${c === k ? 'on' : ''}" data-act="${act}" data-i="${i}" data-v="${c}" aria-pressed="${c === k}">${esc(catText(c))}</button>`).join('') + `<button class="chip" data-act="tagnew" data-w="${act}" data-i="${i}" style="border-style:dashed">＋ New tag</button>`;
const catChips = (i, k) => tagRow(k, 'dtag', i);
const drawDStops = () => { const many = DF.stops.length > 1, id = (i, n) => i ? '' : `id="${n}"`; $('#d-nw').hidden = !many; $('#d-stops').innerHTML = DF.stops.map((x, i) => (many ? `<div class="step"><div class="row-e"><input class="in" ${id(i, 'd-title')} data-ds="title" data-i="${i}" value="${esc(x.title)}" placeholder="What did you do?" aria-label="Stop ${i + 1}" autocomplete="off"><button class="mini" data-act="dsx" data-i="${i}" aria-label="Remove stop ${i + 1}">✕</button></div><input class="in" ${id(i, 'd-place')} style="margin-top:8px" data-ds="place" data-i="${i}" value="${esc(x.place)}" placeholder="Where (optional)" aria-label="Place for stop ${i + 1}" autocomplete="off"><div style="margin-top:8px">${mapIn(`${id(i, 'd-map')} data-ds="map" data-i="${i}"`, x.map, `Google Maps link for stop ${i + 1}`)}</div>`
  : `<div><label class="f" for="d-title">What did you do?</label><input class="in" id="d-title" data-ds="title" data-i="0" value="${esc(x.title)}" placeholder="e.g. Ramen" autocomplete="off"><label class="f" for="d-place">Where <span class="opt">(optional)</span></label><input class="in" id="d-place" data-ds="place" data-i="0" value="${esc(x.place)}" placeholder="e.g. Tiong Bahru" autocomplete="off"><label class="f" for="d-map">Google Maps link <span class="opt">(optional)</span></label>${mapIn('id="d-map" data-ds="map" data-i="0"', x.map)}`)
  + `${many ? `<div class="sl" style="display:flex;justify-content:space-between;align-items:center"><span>Tag <span class="opt">(optional)</span></span>${i ? '' : '<button class="link" style="padding:0" data-act="tyedit" data-v="cat">Edit tags</button>'}</div>` : typeHead('cat', true)}<div class="chips tags" data-tags="${i}">${catChips(i, x.cat)}</div>`
  + `<div class="rv">${many ? '' : '<div class="f">How would you both rate it?</div>'}<div class="rate" ${id(i, 'd-rate')} data-r="${i}">${rateHtml(i, x.rating || 0)}</div>${[['liked', 'What we liked', 'd-liked'], ['disliked', 'What we didn’t like', 'd-dis']].map(([k, l, n]) => many ? `<div class="sl">${l} <span class="opt">(optional)</span></div><textarea class="in" ${id(i, n)} data-ds="${k}" data-i="${i}" rows="2" aria-label="${l}, stop ${i + 1}">${esc(x[k])}</textarea>` : `<label class="f" for="${n}">${l} <span class="opt">(optional)</span></label><textarea class="in" id="${n}" data-ds="${k}" data-i="0" rows="3">${esc(x[k])}</textarea>`).join('')}${spendIn(x, i, many)}${many ? `<div class="sl">Photos <span class="opt">(optional)</span></div><div class="spics" data-sp="${i}"></div>` : ''}</div></div>`).join(''); drawDay(); if ($('#d-ph')) drawDPhotos(); };
const drawDay = () => { const n = dayRating(DF.stops), R = DF.stops.filter(x => x.rating).length; $('#d-day').innerHTML = `<div class="card-h" style="margin:0"><h3>Rating for the day</h3>${n ? `<span style="display:flex;gap:8px;align-items:center">${hearts(n)}<b>${n}</b></span>` : ''}</div><div class="sub">${n ? `The average of ${R === 1 ? 'your 1 rated stop' : `your ${R} rated stops`}` : 'Rate the stops and this fills itself in'}</div>${(p => p.n ? `<div class="sub" style="margin-top:8px"><b style="color:var(--text)">${p.sum ? `${costText(p.sum)} spent` : 'Free'}</b>${p.sum ? ` · ${costText(p.each)} per person` : ''}</div>` : '')(spendOf(DF.stops.map(x => ({ spent: readCost(x.spent), payer: x.payer }))))}`; };
const stopName = x => x && DF.stops.includes(x) ? x.title.trim() || `Stop ${DF.stops.indexOf(x) + 1}` : '';
const drawDPhotos = () => {
  const b = $('#d-ph'), many = DF.stops.length > 1, P = DF.photos; $('#d-phl').innerHTML = many ? 'All photos and cover' : 'Photos <span class="opt">(optional)</span>';
  b.innerHTML = P.map((p, i) => `<div class="cell"><button class="full" data-act="${many ? 'dphoto' : 'dcover'}" data-i="${i}" aria-label="${many ? `Choose what to do with photo ${i + 1}` : i ? `Use photo ${i + 1} as the cover` : 'Cover photo'}">${ph(p.id, 'Photo ' + (i + 1))}</button>${i ? '' : '<span class="cov">Cover</span>'}${many && i && stopName(p.st) ? `<span class="cov st">${esc(stopName(p.st))}</span>` : ''}<button class="rm" data-act="dphx" data-i="${i}" aria-label="Remove photo ${i + 1}"><span>✕</span></button></div>`).join('') + `<button class="addp" data-act="dpha">＋ Add<br>${many ? 'for the<br>whole day' : 'photos'}</button>` + (many ? `<p class="hint" style="grid-column:1/-1;margin:4px 2px 0">${P.length ? 'Tap a photo to make it the cover, or to move it to another stop.' : 'Add photos to a stop above, or here if they’re from the whole day.'}</p>` : P.length > 1 ? '<p class="hint" style="grid-column:1/-1;margin:4px 2px 0">The cover shows on your calendar. Tap another photo to use it instead.</p>' : ''); hydrate(b);
  $$('[data-sp]').forEach(e => { const st = DF.stops[+e.dataset.sp]; e.innerHTML = P.map((p, i) => p.st === st ? `<button data-act="dphoto" data-i="${i}" aria-label="Photo ${i + 1}">${ph(p.id)}</button>` : '').join('') + `<button class="addp" data-act="dpha" data-i="${e.dataset.sp}" aria-label="Add photos to this stop">＋</button>`; hydrate(e); });
};
function openDPhoto(i) { // one photo, when a date has several stops
  const p = DF.photos[i]; if (!p) return; openSheet(head('Photo') + `<span class="cell xn" style="width:150px;height:150px">${ph(p.id)}</span><div class="f">Where was this?</div><div class="chips">${DF.stops.map((x, k) => `<button class="chip ${p.st === x ? 'on' : ''}" data-act="dpst" data-i="${i}" data-v="${k}">${esc(stopName(x))}</button>`).join('')}<button class="chip ${stopName(p.st) ? '' : 'on'}" data-act="dpst" data-i="${i}" data-v="">Whole day</button></div>${i ? `<button class="btn" data-act="dpcov" data-i="${i}">Use as cover</button>` : '<p class="hint" style="margin-top:14px">This is the cover. To change it, tap another photo.</p>'}<button class="btn danger" data-act="dpdel" data-i="${i}">Remove photo</button>`, 'dpsheet');
}
const dpDone = () => { drawDPhotos(); const o = $('.datesheet'); if (o) o._dirty = true; closeSheet($('.dpsheet')); };
const datePlan = () => { const later = val('d-date') > today(); $('#d-plan').hidden = !later; $('#d-stops').classList.toggle('later', later); $('#d-day').hidden = later; showClash('d-clash', val('d-date')); };
async function saveDate() {
  const stops = DF.stops.map(x => ({ ...x, spent: readCost(x.spent), payer: readCost(x.spent) ? x.payer || '' : '', pics: DF.photos.filter(p => p.st === x).map(p => p.id), title: x.title.trim(), place: (x.place || '').trim(), map: readMap(x.map) })).filter(x => x.title || x.place || x.map !== '' || x.rating || x.liked || x.disliked || hasCost(x.spent) || (DF.stops.length > 1 && x.pics.length)); if (stops.some(x => !x.title)) return setErr('Say what you did at each stop.'); if (stops.some(x => x.map === null)) return setErr(MAPERR); const title = stops.length > 1 ? val('d-name') || stopsName(stops) : stops.length ? stops[0].title : '', date = val('d-date'); if (!title) return setErr('Say what you did.'); if (!validDate(date)) return setErr('Pick a day.');
  const later = date > today(), old = DF.id && byId(S.dates, DF.id), ids = DF.photos.map(p => p.id), cov = DF.cov, btn = $('#d-save'); btn.disabled = true;
  const many = stops.length > 1, one = stops[0], had = old && old.stops && old.stops.length > 1, whole = had && !old.stops.some(x => x.rating),  txt = x => (x || '').trim();
  const data = { title, date, place: [...new Set(stops.map(x => x.place).filter(Boolean))].join(', '), map: many ? '' : one.map, cat: many ? '' : one.cat || '', spent: many ? null : one.spent, payer: many ? '' : one.payer, rating: dayRating(stops) || (many && whole ? old.rating : 0), liked: many ? (had ? old.liked : '') : txt(one.liked), disliked: many ? (had ? old.disliked : '') : txt(one.disliked),
    stops: many ? stops.map(x => ({ title: x.title, place: x.place, map: x.map, cat: x.cat || '', time: x.time || '', rating: x.rating || 0, liked: txt(x.liked), disliked: txt(x.disliked), ...(hasCost(x.spent) ? { spent: x.spent, payer: x.payer } : {}), ...(x.pics.length ? { pics: x.pics } : {}), ...(x.ideaId ? { ideaId: x.ideaId } : {}) })) : old && planOf(old) && planOf(old).steps.length > 1 ? [{ title: one.title, place: one.place, map: one.map, cat: one.cat || '', time: one.time || '', rating: one.rating || 0, liked: txt(one.liked), disliked: txt(one.disliked), ...(one.ideaId ? { ideaId: one.ideaId } : {}) }] : [], photos: ids, ...(cov ? { cov } : {}) };
  try { // photos first, then the entry that points at them
    const fresh = DF.photos.filter(p => p.data); if (fresh.length) await Store.write(fresh.map(p => [p.id, p.data]), [], 'photos');
    let gone = [];
    if (old) { gone = old.photos.filter(x => !ids.includes(x)); Object.assign(old, data, later ? { planned: true, reviewed: false } : { reviewed: true }); }
    else { const d = { id: uid(), ...data, planned: later, created: Date.now() }; S.dates.push(d); const i = DF.ideaId && byId(S.ideas, DF.ideaId); if (i) i.dateId = d.id; }
    sortDates(); await save('dates', 'ideas'); await dropPhotos(gone);
  } catch (e) { btn.disabled = false; return setErr('Couldn’t save: ' + (e.message || e.name) + '. Your phone may be low on space.'); }
  UI.mk = date.slice(0, 7); closeAll(); render(); toast(later ? 'Planned' : 'Saved');
}
function viewDate(id) {
  const d = byId(S.dates, id); if (!d) return; const plan = isPlan(d), L = stopsOf(d).length > 1 ? stopsOf(d) : [];
  const words = k => [d[k] ? `<div class="why">${esc(d[k])}</div>` : '', ...said(L, k).map(x => `<div class="why"><small>${esc(x.title)}</small>${esc(x[k])}</div>`)].join('');
  openSheet(head(esc(d.title)) + `<div class="sub">${longDate(d.date)}${d.place ? ` · ${esc(d.place)}` : ''}${plan ? ` · ${inDays(dn(d.date) - dn(today()))}` : ''}</div>${stopsOf(d).length > 1 ? '' : (catOf(d, true) ? `<div class="facts"><span class="pill">${esc(catText(catOf(d, true)))}</span></div>` : '') + mapBtn(d)}
   ${d.rating ? `<div style="margin-top:10px;display:flex;align-items:center;gap:10px"><span style="zoom:1.5">${hearts(d.rating)}</span>${dayRating(L) ? `<b style="font-size:18px">${d.rating}</b><span class="sub">Average of ${pl(L.filter(x => x.rating).length, 'stop')}</span>` : ''}</div>` : ''}
   ${daySummary(L, d.id) ? `<p style="font-size:15.5px;line-height:1.5;margin:10px 0 0">${esc(daySummary(L, d.id))}</p>` : ''}
   ${stopsOf(d).length > 1 ? `<div class="card"><div class="card-h"><h3>${plan ? 'The plan' : 'What we did'}</h3>${plan && planOf(d) ? `<button class="link" data-act="pedit" data-id="${planOf(d).id}">Edit plan</button>` : ''}</div>${stepsHtml(stopsOf(d), false, d)}${plan ? costLine(stopsOf(d)) : ''}</div>` : ''}
   ${(R => R.length ? `${R.length < d.photos.length ? '<div class="dh" style="margin-bottom:0">The whole day</div>' : ''}<div class="pgrid" style="margin-top:14px">${R.map(p => `<button data-act="pview" data-id="${d.id}" data-i="${d.photos.indexOf(p)}" aria-label="Open photo ${d.photos.indexOf(p) + 1}">${ph(p, d.title)}</button>`).join('')}</div>` : '')(d.photos.filter(p => !L.some(x => picsOf(d, x).includes(p))))}
   ${plan ? '' : spendCard(d)}
   ${words('liked') ? `<div class="card" style="background:var(--inc-bg);border-color:#C3CEDD"><b style="color:var(--inc);font-size:14px">What we liked</b>${words('liked')}</div>` : ''}
   ${words('disliked') ? `<div class="card" style="background:var(--exp-bg);border-color:#F1CDC9"><b style="color:var(--exp);font-size:14px">What we didn’t like</b>${words('disliked')}</div>` : ''}
   ${!plan && !d.rating && !words('liked') && !words('disliked') ? '<p class="hint" style="margin-top:12px">No rating or notes yet. Tap Edit to add them.</p>' : ''}
   ${d.date >= today() ? calBtn('date', id) : ''}
   <div class="row2"><button class="btn ghost sm" data-act="dedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="ddel" data-id="${id}">Delete</button></div>`);
}
function openDay(iso) {
  const D = S.dates.filter(d => d.date === iso), ev = eventsOn(iso), mt = S.meets.filter(m => m.date === iso), ks = keysOn(iso), n = D.length + ev.length + mt.length + ks.length; if (!n) return openAdd(iso);
  if (n === 1 && D.length) return viewDate(D[0].id);
  openSheet(head(shortDate(iso)) + `<div class="card list" style="margin-top:0">${ev.map(e => `<div class="tx"><span class="ic">${esc(e.emoji)}</span><span class="m"><div class="t1">${esc(evTitle(e, nextOf(e, iso)))}</div></span></div>`).join('')}${ks.map(k => keyRow(k, iso)).join('')}${D.map(dateRow).join('')}${mt.map(meetRow).join('')}</div><button class="btn" data-act="dayadd" data-d="${iso}">＋ Add something on this day</button>`);
}

/* ---------- photo of the month and full-screen viewer ---------- */
let VW = null;
const spareExtras = mk => S.extra.filter(x => x.mk === mk && x.id !== favOf(mk)); // added straight to the wall, but not the chosen one
function monthPickHtml(mk) {
  const P = monthPhotos(mk), cur = favOf(mk), mine = P.some(p => !p.d), spare = cur ? spareExtras(mk).length : 0;
  return `<p class="hint" style="margin:0 2px 12px">${P.length ? `Tap your favourite to put it on the wall.${mine ? ' Tap ✕ to delete a photo you added here.' : ''}` : 'No photos from this month yet. Add one here, or log a date or meet-up with photos.'}</p><div class="pgrid">${P.map((p, i) => `<div class="cell ${p.id === cur ? 'on' : ''}"><button class="full" data-act="mset" data-mk="${mk}" data-id="${esc(p.id)}" aria-label="${esc(p.d ? p.d.title : 'Photo')} ${i + 1}">${ph(p.id)}</button>${p.d ? '' : `<button class="rm" data-act="mrm" data-mk="${mk}" data-id="${esc(p.id)}" aria-label="Delete photo ${i + 1}"><span>✕</span></button>`}</div>`).join('')}<button class="addp" data-act="madd" data-mk="${mk}">＋ Add<br>a photo</button></div>
   ${P.some(p => p.d) && P.length ? '<p class="hint" style="margin-top:10px">Photos without a ✕ belong to a date or meet-up. To remove one, edit it there.</p>' : ''}${spare > 1 ? `<button class="btn danger" data-act="mrmall" data-mk="${mk}">Delete the ${spare} I didn’t choose</button>` : ''}${cur ? `<button class="btn ghost" data-act="munset" data-mk="${mk}">Take it off the wall</button>` : ''}`;
}
function openMonthPick(mk) { openSheet(head(`Photo of ${monthLabel(mk)}`) + `<div id="mp">${monthPickHtml(mk)}</div>`); }
async function rmExtras(mk, ids) {
  const n = ids.length, chosen = ids.includes(favOf(mk)); if (!n || !await ask(n === 1 ? 'Delete this photo?' : `Delete ${n} photos?`, `${chosen ? 'It’s the one on your wall, so that month will go back to empty. ' : ''}${n === 1 ? 'It’s' : 'They’re'} removed from 자기 only. ${n === 1 ? 'The original' : 'The originals'} in your phone’s Photos ${n === 1 ? 'isn’t' : 'aren’t'} touched.`, 'Delete', true)) return;
  S.extra = S.extra.filter(x => !ids.includes(x.id)); if (ids.includes(S.fav[mk])) delete S.fav[mk]; await save('extra', 'fav'); await dropPhotos(ids);
  render(); const b = $('#mp'); if (b) { b.innerHTML = monthPickHtml(mk); hydrate(b); } toast(n === 1 ? 'Photo deleted' : 'Photos deleted');
}
const extraOf = id => S.extra.find(x => x.id === id);
function viewMonth(mk) {
  const id = favOf(mk), p = monthPhotos(mk).find(x => x.id === id); if (!p) return; const x = extraOf(id);
  openViewer([{ id, title: monthLabel(mk), sub: p.d ? p.d.title : 'Photo of the month' }], 0, `${x && x.note ? `<p class="vnote">${esc(x.note)}</p>` : ''}${x ? `<button class="btn ghost" data-act="mnote" data-id="${id}" data-mk="${mk}">${x.note ? 'Edit note' : 'Add a note'}</button>` : ''}<button class="btn" data-act="mchange" data-mk="${mk}">Choose a different photo</button>`);
}
let XN = null;
function openNote(id, back) { const x = extraOf(id); if (!x) return; XN = { id, back }; openSheet(head(!back ? 'On your photo wall' : x.note ? 'Edit note' : 'Add a note') + `<span class="cell xn">${ph(id)}</span><label class="f" for="x-note">Note <span class="opt">(optional)</span></label><textarea class="in" id="x-note" rows="3" maxlength="500" placeholder="What was happening here?">${esc(x.note)}</textarea><button class="btn" data-act="xnsave">Save</button>${back ? '' : '<button class="btn ghost" style="margin-top:10px" data-act="close">Skip</button>'}`, 'form'); }
async function saveNote() { const x = extraOf(XN.id), back = XN.back; if (x) x.note = val('x-note'); await save('extra'); closeAll(); render(); toast('Saved'); if (back) viewMonth(back); }
async function openViewer(items, i, foot) { // items: [{id, title, sub}]
  VW = { urls: [] }; const el = $('#viewer'); el.innerHTML = `<div class="view"><div class="vt"><span id="v-cap"></span><button data-act="vclose" aria-label="Close">✕</button></div><div class="vs">${items.map(p => `<div><img alt="${esc(p.title)}"></div>`).join('')}</div><div class="vb">${foot || ''}</div></div>`;
  const s = $('.vs', el), imgs = $$('img', s), me = VW, cap = k => { const p = items[k]; if (p) $('#v-cap').innerHTML = `<b>${esc(p.title)}</b><br><span style="opacity:.75">${esc(p.sub)}${items.length > 1 ? ` · ${k + 1} of ${items.length}` : ''}</span>`; };
  const load = async k => { const im = imgs[k]; if (!im || im._l) return; im._l = 1; const p = await Store.get(items[k].id, 'photos'); if (p && VW === me) { const u = blobUrl(p.full); me.urls.push(u); im.src = u; } };
  s.scrollLeft = i * s.clientWidth; cap(i); load(i); load(i + 1); load(i - 1);
  s.addEventListener('scroll', () => { const k = Math.round(s.scrollLeft / s.clientWidth); cap(k); load(k); load(k + 1); load(k - 1); }, { passive: true });
}
function closeViewer() { if (VW) VW.urls.forEach(u => URL.revokeObjectURL(u)); VW = null; $('#viewer').innerHTML = ''; }

/* ---------- wishlist ---------- */
const WKIND = { wants: ['🎁', () => `${subj(partner())} wants it`], think: ['💭', () => 'Thinking of getting'] };
const waitDaysFor = p => p <= 30 ? 1 : p <= 150 ? 7 : 30; // same waits as Pocketbook
const STORES = [[/shopee/, 'Shopee'], [/lazada/, 'Lazada'], [/amazon/, 'Amazon'], [/taobao|tmall/, 'Taobao'], [/carousell/, 'Carousell'], [/uniqlo/, 'Uniqlo'], [/ikea/, 'IKEA'], [/shein/, 'SHEIN'], [/zalora/, 'Zalora'], [/tiktok/, 'TikTok Shop'], [/etsy/, 'Etsy'], [/sephora/, 'Sephora']];
function storeFrom(url) { let h; try { h = new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, ''); } catch (e) { return ''; } for (const [re, n] of STORES) if (re.test(h)) return n; const p = h.split('.'), c = p.length > 2 && /^(com|co|org|net)$/.test(p[p.length - 2]) ? p[p.length - 3] : p[p.length - 2] || p[0]; return c ? c[0].toUpperCase() + c.slice(1) : ''; }
const fixUrl = u => !u ? '' : /^https?:\/\//i.test(u) ? u : 'https://' + u;
/* Maps links. They're only opened when tapped, never looked up by the app. */
const readMap = t => { t = (t || '').trim(); if (!t) return ''; const m = t.match(/https?:\/\/[^\s<>"]+/i) || t.match(/^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*/i); return m ? fixUrl(m[0]) : null; }; // null means it isn't a link
const MAPERR = 'That Maps link doesn’t look right. In Google Maps, tap Share, then Copy link.';
const HOMEY = /^(home|my place|her place|his place|our place)$/i;
const mapIn = (attrs, v, label = 'Google Maps link') => `<div class="row-e"><input class="in" ${attrs} value="${esc(v)}" placeholder="Google Maps link" aria-label="${label}" autocomplete="off" autocapitalize="none" spellcheck="false" inputmode="url"><button class="btn ghost sm" style="width:auto;flex:none;padding:11px 14px" data-act="mappaste">Paste</button></div>`;
const mapBtn = x => { const u = safeUrl(x.map), p = (x.place || '').trim(), q = !u && p && !HOMEY.test(p); return u || q ? `<a class="btn ghost sm" style="margin-top:12px" href="${esc(u || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p))}" target="_blank" rel="noopener noreferrer">📍 ${u ? 'Open in Maps' : 'Find in Maps'}</a>` : ''; };
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const occasion = w => { const ev = w.occ && events().find(e => e.id === w.occ); if (!ev) return null; const n = nextOf(ev); return n.left < 0 ? null : { ev, n, text: `${evTitle(ev, n).replace(/^(Her|His) /, m => m.toLowerCase())} ${inDays(n.left).toLowerCase()}` }; };
function wRow(w) {
  const st = wState(w), o = occasion(w); let sub, bar = '';
  if (st === 'wait') { const left = Math.ceil((w.readyAt - Date.now()) / DAY), p = Math.max(0, Math.min(1, (Date.now() - w.waitFrom) / Math.max(1, w.readyAt - w.waitFrom))); sub = `${pl(left, 'day')} left to think`; bar = `<div class="bar"><i style="width:${(p * 100).toFixed(0)}%"></i></div>`; }
  else if (st === 'open') sub = o ? `For ${o.text}` : w.readyAt ? 'Ready to decide' : WKIND[w.kind][1](); else if (st === 'bought') sub = o ? `Bought · For ${o.text}` : 'Bought, not given yet'; else if (st === 'given') sub = `Given ${shortDate(w.givenOn)}`; else sub = 'Decided not to';
  return `<button class="tx" data-act="wopen" data-id="${w.id}"><span class="ic">${w.photo ? `<img src="${esc(w.photo)}" alt="">` : WKIND[w.kind][0]}</span><span class="m"><div class="t1">${esc(w.name)}</div><div class="t2">${esc([sub, w.store].filter(Boolean).join(' · '))}</div>${bar}</span>${w.price ? `<span class="r">${money(w.paid || w.price)}</span>` : ''}</button>`;
}
function vWish() {
  const act = S.wish.filter(w => w.status === 'open'), B = S.wish.filter(w => w.status === 'bought'), G = S.wish.filter(w => w.status === 'given').sort((a, b) => a.givenOn < b.givenOn ? 1 : -1), K = S.wish.filter(w => w.status === 'skipped'), sum = L => round2(L.reduce((s, w) => s + (w.paid || w.price || 0), 0));
  const sec = k => { const L = act.filter(w => w.kind === k); return (UI.wk === 'all' || UI.wk === k) && L.length ? `<div class="dh">${k === 'wants' ? `Things ${esc(pron(partner()) ? subj(partner()).toLowerCase() : partner())} wants` : 'I’m thinking of getting'}</div><div class="card list">${L.map(wRow).join('')}</div>` : ''; };
  const H = UI.wh === 'given' ? G : UI.wh === 'skipped' ? K : null, body = sec('wants') + sec('think');
  return `<div class="row2"><div class="stat tint"><div class="l">On the list</div><div class="v">${money(sum(act))}</div><div class="s">${pl(act.length, 'item')}</div></div><div class="stat inc"><div class="l">Given</div><div class="v">${G.length}</div><div class="s">${money(sum(G))} in gifts</div></div></div>
  <button class="btn" data-act="wadd">＋ Add to wishlist</button>
  <div class="chips filt">${[['all', 'All'], ['wants', `${subj(partner())} wants`], ['think', 'Thinking of getting']].map(([k, l]) => `<button class="chip ${UI.wk === k ? 'on' : ''}" data-act="wkind" data-v="${k}">${esc(l)}</button>`).join('')}</div>
  ${B.length ? `<div class="dh">Bought, waiting to be given</div><div class="card list">${B.map(wRow).join('')}</div>` : ''}
  ${body || `<div class="empty">${act.length ? 'Nothing under this filter.' : 'When your partner mentions something they’d love, put it here before you forget.'}</div>`}
  ${G.length || K.length ? `<div class="chips" style="margin-top:18px"><button class="chip ${UI.wh === 'given' ? 'on' : ''}" data-act="whist" data-v="given">Given (${G.length})</button><button class="chip ${UI.wh === 'skipped' ? 'on' : ''}" data-act="whist" data-v="skipped">Decided not to (${K.length})</button></div>${H ? (H.length ? `<div class="card list">${H.map(wRow).join('')}</div>` : '<div class="empty">Nothing here yet.</div>') : ''}` : ''}`;
}
let WF = null;
function openWishEdit(id, occ = '') {
  const w = id ? byId(S.wish, id) : { name: '', price: 0, url: '', store: '', why: '', photo: '', kind: UI.wk === 'think' ? 'think' : 'wants', occ }; if (!w) return; WF = { id, photo: w.photo || '', kind: w.kind, wait: !!w.readyAt };
  const ev = upcoming().filter(x => x.n.left >= 0 && x.ev.kind !== 'mon');
  openSheet(head(id ? 'Edit item' : 'Add to wishlist') + `<div class="seg" id="w-kind">${[['wants', `${subj(partner())} wants it`], ['think', 'Thinking of getting']].map(([k, l]) => `<button class="${w.kind === k ? 'on' : ''}" data-act="wfk" data-v="${k}">${esc(l)}</button>`).join('')}</div>
   <label class="f" for="w-name">What is it?</label><input class="in" id="w-name" value="${esc(w.name)}" placeholder="e.g. Film camera" autocomplete="off">
   <label class="f" for="w-price">Price <span class="opt">(optional)</span></label><div class="row-e"><span class="in" style="width:auto;flex:none;color:var(--muted)">$</span><input class="in" id="w-price" inputmode="decimal" value="${w.price || ''}" placeholder="0.00" autocomplete="off"></div>
   <label class="f" for="w-url">Link <span class="opt">(optional)</span></label><div class="row-e"><input class="in" id="w-url" value="${esc(w.url)}" placeholder="Shop link" autocomplete="off" autocapitalize="none" spellcheck="false" inputmode="url"><button class="btn ghost sm" style="width:auto;flex:none;padding:11px 14px" data-act="wpaste">Paste</button></div>
   <label class="f" for="w-store">Shop <span class="opt">(optional)</span></label><input class="in" id="w-store" value="${esc(w.store)}" placeholder="e.g. Shopee" autocomplete="off">
   <label class="f" for="w-occ">For an occasion <span class="opt">(optional)</span></label><select class="in" id="w-occ"><option value="">No occasion</option>${ev.map(({ ev, n }) => `<option value="${esc(ev.id)}" ${w.occ === ev.id ? 'selected' : ''}>${esc(ev.emoji)} ${esc(evTitle(ev, n))} · ${shortDate(n.date)}</option>`).join('')}</select>
   <label class="f" for="w-why">Notes <span class="opt">(optional)</span></label><textarea class="in" id="w-why" rows="3" placeholder="Size, colour, or what they said about it">${esc(w.why)}</textarea>
   <div class="f">Photo or screenshot <span class="opt">(optional)</span></div><div id="w-ph"></div>
   <label class="tog"><input type="checkbox" id="w-wait" ${WF.wait ? 'checked' : ''}> Sleep on it before buying</label><p class="hint" id="w-hint"></p>
   <div class="err"></div><button class="btn" data-act="wsave">Save</button>`, 'form'); drawWPhoto(); wHint();
}
const drawWPhoto = () => { $('#w-ph').innerHTML = WF.photo ? `<img class="wphoto" src="${esc(WF.photo)}" alt=""><div class="row-e" style="margin-top:6px"><button class="btn ghost sm" data-act="wphoto">Change</button><button class="btn ghost sm" data-act="wphotox">Remove</button></div>` : '<button class="btn ghost sm" data-act="wphoto">Add a photo</button>'; };
const wHint = () => { const h = $('#w-hint'), d = waitDaysFor(toPrice(val('w-price'))); if (h) h.textContent = $('#w-wait').checked ? `Buying is locked for ${pl(d, 'day')}, based on the price. Same waits as Pocketbook.` : 'Turn this on to add a waiting period, like in Pocketbook.'; };
async function saveWish() {
  const name = val('w-name'); if (!name) return setErr('Say what it is.'); const price = toPrice(val('w-price')), url = fixUrl(val('w-url')), wait = $('#w-wait').checked, old = WF.id && byId(S.wish, WF.id), now = Date.now();
  const data = { name, price, url, store: val('w-store') || (url ? storeFrom(url) : ''), why: val('w-why'), photo: WF.photo, kind: WF.kind, occ: val('w-occ') };
  if (!wait) data.readyAt = data.waitFrom = 0; else if (!old || !old.readyAt || old.price !== price) { data.waitFrom = old && old.waitFrom || now; data.readyAt = data.waitFrom + waitDaysFor(price) * DAY; }
  if (old) Object.assign(old, data); else S.wish.unshift({ id: uid(), added: now, status: 'open', ...data }); await save('wish'); if (UI.wk !== WF.kind) UI.wk = 'all'; closeAll(); go('lists', { list: 'wish' }); toast('Saved');
}
function viewWish(id) {
  const w = byId(S.wish, id); if (!w) return; const st = wState(w), o = occasion(w), link = safeUrl(w.url);
  const body = st === 'wait' ? `<div class="card"><h3>Sleeping on it</h3><div class="sub" style="margin-top:4px">You can decide from ${shortDate(isoOf(new Date(w.readyAt)))}. Need it sooner? Turn the wait off in Edit.</div></div><button class="btn ok" data-act="wset" data-id="${id}" data-v="skipped">Decided not to get it</button>`
    : st === 'open' ? `<button class="btn" data-act="wbuy" data-id="${id}">I bought it</button><button class="btn ghost" style="margin-top:10px" data-act="wset" data-id="${id}" data-v="skipped">Decided not to get it</button>`
      : st === 'bought' ? `<button class="btn" data-act="wset" data-id="${id}" data-v="given">I gave it to ${esc(obj(partner()))}</button><button class="btn ghost" style="margin-top:10px" data-act="wset" data-id="${id}" data-v="open">Not bought after all</button>`
        : `<button class="btn ghost" data-act="wset" data-id="${id}" data-v="${st === 'given' ? 'bought' : 'open'}">${st === 'given' ? 'Undo, not given yet' : 'Put it back on the list'}</button>`;
  openSheet(head(esc(w.name)) + `${w.photo ? `<img class="wphoto" src="${esc(w.photo)}" alt="">` : ''}<div class="card" style="margin-top:${w.photo ? 10 : 0}px">${w.price ? `<div style="font-size:28px;font-weight:700;letter-spacing:-.5px">${money(w.paid || w.price)}</div>` : ''}<div class="facts" style="margin-top:${w.price ? 8 : 0}px"><span class="pill">${esc(WKIND[w.kind][0] + ' ' + WKIND[w.kind][1]())}</span>${w.store ? `<span class="pill">${esc(w.store)}</span>` : ''}${o ? `<span class="pill">${esc(o.ev.emoji + ' ' + o.text)}</span>` : ''}${st === 'given' ? `<span class="pill">Given ${shortDate(w.givenOn)}</span>` : ''}</div>${link ? `<a class="btn ghost sm" style="margin-top:12px" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}</div>
   ${w.why ? `<div class="card"><div class="sub">Notes</div><div class="why">${esc(w.why)}</div></div>` : ''}${body}
   <div class="row2"><button class="btn ghost sm" data-act="wedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="wdel" data-id="${id}">Delete</button></div>`);
}

/* ---------- check-ins ---------- */
const CSEC = [['good', 'Going well'], ['work', 'To work on'], ['agreed', 'What we agreed to do'], ['notes', 'Important to remember']];
function vChecks() {
  const op = openAgreed(), L = [...S.checks].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created);
  return checkCard().replace('<button class="link" data-act="golist" data-v="checks">View all</button>', `<span class="pill">Every ${pl(every(), 'day')}</span>`) + `
  ${op.length ? `<div class="dh">Still open</div><div class="card list">${op.map(({ c, a, i }) => `<label class="wq"><input type="checkbox" data-agree="${c.id}" data-i="${i}"><span>${esc(a.t)}<small>From ${shortDate(c.date)}</small></span></label>`).join('')}</div>` : ''}
  ${L.length ? `<div class="dh">Past conversations</div><div class="card list">${L.map(c => { const first = [...c.good, ...c.work, ...c.agreed.map(a => a.t), ...c.notes][0] || ''; return `<button class="tx" data-act="copen" data-id="${c.id}"><span class="ic">${c.counts ? '📩' : '📝'}</span><span class="m"><div class="t1">${c.title ? esc(c.title) : c.counts ? 'Check-in' : 'Conversation'}</div><div class="t2">${esc([shortDate(c.date), first].filter(Boolean).join(' · '))}</div></span></button>`; }).join('')}</div>` : '<div class="empty">After you talk, write down what matters.<br>Next time you’ll know where you left off.</div>'}`;
}
let CF = null;
function openCheck(id) {
  const c = id ? byId(S.checks, id) : { date: today(), title: '', counts: true, good: [], work: [], agreed: [], notes: [] }; if (!c) return; CF = { id, touched: false };
  const nx = id && c.date === lastCheck() ? nextCheck() : addDays(c.date, every());
  openSheet(head(id ? 'Edit check-in' : 'New check-in') + `<label class="f" for="c-date">When did you talk?</label><input class="in" type="date" id="c-date" value="${c.date}" max="${today()}">
   <label class="f" for="c-title">Topic <span class="opt">(optional)</span></label><input class="in" id="c-title" value="${esc(c.title)}" placeholder="e.g. Planning the Japan trip" autocomplete="off">
   <p class="hint" style="margin-top:14px">Put each point on its own line.</p>
   ${CSEC.map(([k, l]) => `<label class="f" for="c-${k}">${l}</label><textarea class="in" id="c-${k}" rows="3">${esc(c[k].map(x => x.t ?? x).join('\n'))}</textarea>`).join('')}
   <label class="tog"><input type="checkbox" id="c-counts" ${c.counts ? 'checked' : ''}> Count this as a check-in</label><p class="hint">Turn off for a one-off talk you just want to remember.</p>
   <div id="c-nx"><label class="f" for="c-next">Next check-in</label><input class="in" type="date" id="c-next" value="${nx}"></div>
   <div class="err"></div><button class="btn" data-act="csave">Save</button>`, 'form'); checkNx();
}
const checkNx = () => { const l = lastCheck(); $('#c-nx').hidden = !$('#c-counts').checked || (l && val('c-date') < l && !(CF.id && byId(S.checks, CF.id).date === l)); };
async function saveCheck() {
  const date = val('c-date'), lines = k => val('c-' + k).split('\n').map(s => s.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean); if (!validDate(date)) return setErr('Pick a day.'); if (date > today()) return setErr('That day hasn’t happened yet. Use “Change next” to schedule one.');
  const old = CF.id && byId(S.checks, CF.id), data = { date, title: val('c-title'), counts: $('#c-counts').checked, good: lines('good'), work: lines('work'), notes: lines('notes') }, was = old ? old.agreed.slice() : [];
  data.agreed = lines('agreed').map(t => { const i = was.findIndex(a => a.t === t); return i < 0 ? { t, done: false } : was.splice(i, 1)[0]; });
  if (!data.title && !data.good.length && !data.work.length && !data.agreed.length && !data.notes.length) return setErr('Write at least one point.');
  const nxShown = !$('#c-nx').hidden, nx = val('c-next'); if (old) Object.assign(old, data); else S.checks.push({ id: uid(), created: Date.now(), ...data });
  if (nxShown && data.counts) S.settings.nextCheck = validDate(nx) && nx > date && nx !== addDays(lastCheck(), every()) ? nx : '';
  await save('checks', 'settings'); closeAll(); go('lists', { list: 'checks' }); toast('Saved');
}
function viewCheck(id) {
  const c = byId(S.checks, id); if (!c) return;
  openSheet(head(esc(c.title || (c.counts ? 'Check-in' : 'Conversation'))) + `<div class="sub">${longDate(c.date)}</div>${CSEC.map(([k, l]) => !c[k].length ? '' : `<div class="card"><h3>${l}</h3>${k === 'agreed' ? `<div style="margin-top:4px">${c.agreed.map((a, i) => `<label class="wq ${a.done ? 'done' : ''}"><input type="checkbox" data-agree="${c.id}" data-i="${i}" ${a.done ? 'checked' : ''}><span>${esc(a.t)}</span></label>`).join('')}</div>` : `<ul class="pts">${c[k].map(t => `<li>${esc(t)}</li>`).join('')}</ul>`}</div>`).join('')}
   <div class="row2"><button class="btn ghost sm" data-act="cedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="cdel" data-id="${id}">Delete</button></div>`);
}
function openCheckSet() {
  const e = every(), pre = [[7, 'Every week'], [14, 'Every 2 weeks'], [30, 'Every 30 days']];
  openSheet(head('Check-in schedule') + `<label class="f" style="margin-top:0" for="cs-every">How often?</label><select class="in" id="cs-every">${pre.concat(pre.some(p => p[0] === e) ? [] : [[e, `Every ${e} days`]]).concat([[0, 'Another number of days']]).map(([v, l]) => `<option value="${v}" ${v === e ? 'selected' : ''}>${l}</option>`).join('')}</select>
   <div id="cs-cw" hidden><label class="f" for="cs-c">Number of days</label><input class="in" id="cs-c" inputmode="numeric" placeholder="e.g. 21"></div>
   <label class="f" for="cs-next">Next check-in</label><input class="in" type="date" id="cs-next" value="${nextCheck()}"><p class="hint">자기 shows this on Home. It can’t send notifications, but your iPhone’s Calendar can.</p><div class="err"></div><button class="btn" data-act="cssave">Save</button>${nextCheck() >= today() ? calBtn('check') : ''}`, 'form');
}

/* ---------- date ideas ---------- */
const ICAT = { food: ['🍜', 'Food'], out: ['🌿', 'Outdoors'], act: ['🎨', 'Activity'], home: ['🏠', 'Stay in'], trip: ['✈️', 'Trip'], other: ['✨', 'Other'] };
/* The tag on something you did: what you picked, or the category of the date idea it came from. '' means you took the tag off. */
const tagOf = k => { if (Object.hasOwn(ICAT, k || '')) return ICAT[k]; const x = ownTypes().find(x => x.for === 'cat' && x.id === k); return x ? [x.emoji, x.name] : null; }; // built in, or one you added
const catOf = (x, whole) => { if (typeof x.cat === 'string') return tagOf(x.cat) ? x.cat : ''; const i = whole ? S.ideas.find(i => i.dateId === x.id) : x.ideaId && byId(S.ideas, x.ideaId); return i ? i.cat : ''; };
const catText = k => (tagOf(k) || []).join(' ');
const hasCost = n => typeof n === 'number' && n >= 0;
const costText = n => !hasCost(n) ? '' : n === 0 ? 'Free' : money(n).replace(/\.00$/, '');
const readCost = t => { const v = String(t ?? '').replace(/[^0-9.]/g, ''); return v === '' || !Number.isFinite(parseFloat(v)) ? null : round2(parseFloat(v)); };
const dayCost = st => ({ sum: round2(st.reduce((a, x) => a + (hasCost(x.cost) ? x.cost : 0), 0)), known: st.filter(x => hasCost(x.cost)).length, left: st.filter(x => !hasCost(x.cost)).length });
/* ---------- what a date really cost: each amount is the total for both of you ---------- */
const payName = k => ({ me: nameMe(), her: partner(), both: 'Split' }[k] || '');
const paidText = k => k === 'both' ? 'Split' : k ? `${subj(payName(k))} paid` : '';
function spendOf(items) { // items: [{ spent, payer }]
  const L = items.filter(x => hasCost(x.spent)), sum = round2(L.reduce((a, x) => a + x.spent, 0)), by = k => round2(L.reduce((a, x) => a + (x.payer === k ? x.spent : x.payer === 'both' ? x.spent / 2 : 0), 0));
  return { n: L.length, sum, each: round2(sum / 2), me: by('me'), her: by('her'), open: round2(L.filter(x => !x.payer).reduce((a, x) => a + x.spent, 0)), split: L.length > 0 && L.every(x => x.payer === 'both') };
}
const dateSpend = d => spendOf(itemsOf(d).map(o => o.x));
const spendWho = p => p.sum && (p.me || p.her) ? (p.split ? 'Split between you' : [p.me && `${subj(nameMe())} paid ${costText(p.me)}`, p.her && `${subj(partner())} paid ${costText(p.her)}`, p.open && `${costText(p.open)} not marked`].filter(Boolean).join(' · ')) : '';
function plannedFor(d) { const p = d && planOf(d), c = p ? dayCost(p.steps) : null; return c && c.known ? c.sum : null; }
function spendCard(d) {
  const p = dateSpend(d); if (!p.n) return ''; const plan = plannedFor(d), gap = plan === null ? 0 : round2(p.sum - plan), who = spendWho(p), total = itemsOf(d).length;
  return `<div class="card"><h3>What it cost</h3><div class="spend"><div><b>${p.sum ? costText(p.sum) : 'Free'}</b><span>For both of us</span></div>${p.sum ? `<div><b>${costText(p.each)}</b><span>Per person</span></div>` : ''}</div>${who ? `<div class="sub" style="margin-top:8px">${esc(who)}</div>` : ''}${plan !== null ? `<div class="sub" style="margin-top:4px">Planned ${costText(plan)}${gap ? ` · ${costText(Math.abs(gap))} ${gap > 0 ? 'over' : 'under'}` : ' · Right on plan'}</div>` : ''}${total > 1 && p.n < total ? `<div class="sub" style="margin-top:4px">From ${p.n} of ${total} stops</div>` : ''}</div>`;
}
const planCost = x => { const d = DF.id && byId(S.dates, DF.id), p = d && planOf(d); if (!p) return null; const s = DF.stops.length > 1 || p.steps.length === 1 ? p.steps.find(s => s === x || (x.ideaId && s.ideaId === x.ideaId) || s.title.trim().toLowerCase() === (x.title || '').trim().toLowerCase()) : null; return s && hasCost(s.cost) ? s.cost : null; };
const paySeg = (x, i) => ['me', 'her', 'both'].map(k => `<button class="${x.payer === k ? 'on' : ''}" data-act="dpay" data-i="${i}" data-v="${k}" aria-pressed="${x.payer === k}">${esc(payName(k))}</button>`).join('');
const eachHint = x => { const n = readCost(x.spent); return n ? `${costText(round2(n / 2))} per person` : ''; };
const spendIn = (x, i, many) => { const pc = planCost(x); return `<${many ? 'div class="sl"' : `label class="f" for="d-spent"`}>What it cost, for both of you <span class="opt">(optional)</span></${many ? 'div' : 'label'}><div class="row-e"><div class="dol"><span>$</span><input class="in" ${i ? '' : 'id="d-spent"'} data-ds="spent" data-i="${i}" inputmode="decimal" autocomplete="off" value="${esc(x.spent ?? '')}" placeholder="${pc === null ? '0.00' : `Planned ${pc}`}" aria-label="What ${many ? `stop ${i + 1}` : 'it'} cost for both of you"></div></div><div data-payw="${i}" ${readCost(x.spent) ? '' : 'hidden'}><p class="hint" data-each="${i}" style="margin:6px 2px 8px">${eachHint(x)}</p><div class="${many ? 'sl' : 'f'}" style="margin-top:10px">Who paid?</div><div class="seg" data-pay="${i}" aria-label="Who paid">${paySeg(x, i)}</div></div>`; };
const drawSpend = i => { const x = DF.stops[i], w = $(`[data-payw="${i}"]`); if (!w) return; w.hidden = !readCost(x.spent); $(`[data-each="${i}"]`).textContent = eachHint(x); $(`[data-pay="${i}"]`).innerHTML = paySeg(x, i); drawDay(); };
function costLine(st) { const c = dayCost(st); if (!c.known) return ''; return `<div class="total"><span>Expected cost<small>${[c.sum ? `About ${costText(round2(c.sum / 2))} each` : '', c.left ? `${pl(c.left, 'stop')} without a cost` : ''].filter(Boolean).join(' · ') || 'For both of you'}</small></span><b>${c.sum ? costText(c.sum) : c.left ? '$0' : 'Free'}</b></div>`; }
const iRow = i => { const st = ideaState(i), d = i.dateId && byId(S.dates, i.dateId); return `<button class="tx" data-act="iopen" data-id="${i.id}"><span class="ic">${esc(tagOf(i.cat)[0])}</span><span class="m"><div class="t1">${esc(i.title)}</div><div class="t2">${esc([st === 'plan' ? `Planned for ${shortDate(d.date)}` : st === 'done' && d ? `Did it ${shortDate(d.date)}` : '', i.place, costText(i.cost)].filter(Boolean).join(' · ') || tagOf(i.cat)[1])}</div></span>${st === 'done' && d ? hearts((stopsOf(d).find(x => x.ideaId === i.id) || {}).rating || d.rating) : ''}</button>`; };
function vIdeas() {
  if (UI.cat && !S.ideas.some(i => i.cat === UI.cat)) UI.cat = '';
  const F = S.ideas.filter(i => !UI.cat || i.cat === UI.cat), by = s => F.filter(i => ideaState(i) === s), o = by('open'), p = by('plan'), d = by('done'), used = allTypes('cat').filter(k => S.ideas.some(i => i.cat === k));
  return `<div class="row-e" style="margin-top:16px"><button class="btn" style="margin:0" data-act="iadd">＋ Add an idea</button>${o.length > 1 ? '<button class="btn ghost" style="margin:0" data-act="irand">Pick one for us</button>' : ''}</div>
  ${used.length > 1 ? `<div class="chips filt"><button class="chip ${UI.cat ? '' : 'on'}" data-act="icat" data-v="">All</button>${used.map(k => `<button class="chip ${UI.cat === k ? 'on' : ''}" data-act="icat" data-v="${k}">${esc(catText(k))}</button>`).join('')}</div>` : ''}
  ${p.length ? `<div class="dh">Planned</div><div class="card list">${p.map(iRow).join('')}</div>` : ''}
  ${o.length ? `<div class="dh">To try</div><div class="card list">${o.map(iRow).join('')}</div>` : ''}${d.length ? `<div class="dh">Done</div><div class="card list">${d.map(iRow).join('')}</div>` : ''}
  ${F.length ? '' : '<div class="empty">Save places and things you want to do together, then plan one when you’re free.</div>'}`;
}
let IF = null;
const ideaChips = () => tagRow(IF.cat, 'ifcat', '', IF.keep);
function openIdea(id) {
  const i = id ? byId(S.ideas, id) : { title: '', cat: UI.cat || (typeOff('food') ? 'other' : 'food'), place: '', cost: null, url: '', notes: '' }; if (!i) return; IF = { id, keep: id ? i.cat : '', cat: i.cat, when: i.when || '' };
  openSheet(head(id ? 'Edit idea' : 'Add a date idea') + `<label class="f" style="margin-top:0" for="i-title">What’s the idea?</label><input class="in" id="i-title" value="${esc(i.title)}" placeholder="e.g. Pottery class" autocomplete="off">
   ${typeHead('cat')}<div class="chips" id="i-cat">${ideaChips()}</div>
   <label class="f" for="i-place">Where <span class="opt">(optional)</span></label><input class="in" id="i-place" value="${esc(i.place)}" autocomplete="off">
   <label class="f" for="i-map">Google Maps link <span class="opt">(optional)</span></label>${mapIn('id="i-map"', i.map)}
   <label class="f" for="i-cost">Expected cost for both of you <span class="opt">(optional)</span></label><div class="row-e"><span class="in" style="width:auto;flex:none;color:var(--muted)">$</span><input class="in" id="i-cost" inputmode="decimal" value="${hasCost(i.cost) ? i.cost : ''}" placeholder="e.g. 45, or 0 if it’s free" autocomplete="off"></div>
   <div class="f">Best time</div><div class="seg" id="i-when">${[['', 'Any'], ['m', 'Morning'], ['a', 'Afternoon'], ['e', 'Evening']].map(([k, l]) => `<button class="${IF.when === k ? 'on' : ''}" data-act="ifwhen" data-v="${k}">${l}</button>`).join('')}</div>
   <label class="f" for="i-url">Link <span class="opt">(optional)</span></label><input class="in" id="i-url" value="${esc(i.url)}" autocomplete="off" autocapitalize="none" inputmode="url">
   <label class="f" for="i-notes">Notes <span class="opt">(optional)</span></label><textarea class="in" id="i-notes" rows="3">${esc(i.notes)}</textarea><div class="err"></div><button class="btn" data-act="isave">Save</button>`, 'form');
}
async function saveIdea() { const title = val('i-title'); if (!title) return setErr('Say what the idea is.'); const map = readMap(val('i-map')); if (map === null) return setErr(MAPERR); const data = { title, map, cat: IF.cat, cost: readCost(val('i-cost')), when: IF.when, place: val('i-place'), url: fixUrl(val('i-url')), notes: val('i-notes') }; if (IF.id) Object.assign(byId(S.ideas, IF.id), data); else S.ideas.unshift({ id: uid(), added: Date.now(), ...data }); await save('ideas'); if (UI.cat !== IF.cat) UI.cat = ''; closeAll(); go('lists', { list: 'ideas' }); toast('Saved'); }
function viewIdea(id, picked) {
  const i = byId(S.ideas, id); if (!i) return; const st = ideaState(i), d = i.dateId && byId(S.dates, i.dateId), link = safeUrl(i.url);
  openSheet(head(picked ? 'How about this?' : esc(i.title)) + `<div class="card" style="margin-top:0"><div style="font-size:34px;line-height:1.2">${esc(tagOf(i.cat)[0])}</div>${picked ? `<div style="font-size:20px;font-weight:700;margin-top:4px">${esc(i.title)}</div>` : ''}<div class="facts"><span class="pill">${esc(tagOf(i.cat)[1])}</span>${i.place ? `<span class="pill">${esc(i.place)}</span>` : ''}${hasCost(i.cost) ? `<span class="pill">${costText(i.cost)}${i.cost ? ' for two' : ''}</span>` : ''}</div>${i.notes ? `<div class="why" style="margin-top:10px">${esc(i.notes)}</div>` : ''}${mapBtn(i)}${link ? `<a class="btn ghost sm" style="margin-top:12px" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}</div>
   ${d ? `<button class="btn ghost" data-act="dopen" data-id="${d.id}">${st === 'plan' ? 'See the plan' : 'See how it went'}</button>` : ''}${st === 'open' ? `<button class="btn" data-act="iplan" data-id="${id}">Plan this date</button><button class="btn ghost" style="margin-top:10px" data-act="isug" data-id="${id}">Suggest a date around it</button>` : ''}${picked ? '<button class="btn ghost" style="margin-top:10px" data-act="irand">Pick another</button>' : ''}
   ${!d ? `<button class="btn ghost" style="margin-top:10px" data-act="idone" data-id="${id}">${i.done ? 'Move back to “To try”' : 'We already did this'}</button>` : ''}
   ${picked ? '' : `<div class="row2"><button class="btn ghost sm" data-act="iedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="idel" data-id="${id}">Delete</button></div>`}`);
}

/* ---------- places you've used before ---------- */
let SUG = [];
const PLACEIN = '[data-ds=place],[data-ps=place],#i-place,#m-place';
function pastPlaces() { // one entry for each place and link, newest first
  const all = [], m = new Map(), put = (x, title, date) => { const place = (x.place || '').trim(); if (place) all.push({ place, map: safeUrl(x.map), title: title || '', date: date || '' }); };
  S.dates.forEach(d => { const L = stopsOf(d); L.length > 1 ? L.forEach(x => put(x, x.title, d.date)) : put(d, d.title, d.date); });
  S.meets.forEach(x => put(x, x.title, x.date)); S.ideas.forEach(x => put(x, x.title)); S.plans.filter(p => !p.dateId).forEach(p => p.steps.forEach(x => put(x, x.title)));
  const linked = new Set(all.filter(x => x.map).map(x => x.place.toLowerCase()));
  all.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0).forEach(x => { const n = x.place.toLowerCase(), k = n + '|' + x.map; if (!x.map && linked.has(n)) return; const o = m.get(k); if (o) o.titles.push(x.title); else m.set(k, { ...x, titles: [x.title] }); });
  return [...m.values()];
}
const mapFor = el => el.id === 'i-place' ? $('#i-map') : el.id === 'm-place' ? $('#m-map') : $(el.dataset.ds ? `[data-ds=map][data-i="${el.dataset.i}"]` : `[data-ps=map][data-i="${el.dataset.i}"]`);
const closeSug = () => $$('.sug').forEach(x => x.remove());
function showSug(el) {
  closeSug(); const q = el.value.trim().toLowerCase(); if (!q) return; const cur = mapFor(el).value.trim(), P = pastPlaces().filter(p => !(p.place.toLowerCase() === q && p.map === cur));
  const at = p => { const n = p.place.toLowerCase(); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : p.titles.some(t => t.toLowerCase().includes(q)) ? 2 : 9; };
  SUG = P.map(p => ({ p, k: at(p) })).filter(x => x.k < 9).sort((a, b) => a.k - b.k).slice(0, 5).map(x => x.p); if (!SUG.length) return;
  const box = document.createElement('div'); box.className = 'sug'; box._for = el;
  box.innerHTML = SUG.map((p, i) => { const t = p.titles.find(x => x.toLowerCase().includes(q)) || p.titles[0]; return `<button data-act="sugpick" data-i="${i}"><span><b>${esc(p.place)}</b><small>${esc([t, p.date ? shortDate(p.date) : 'Date idea'].filter(Boolean).join(' · '))}</small></span>${p.map ? '<em>📍 Link</em>' : ''}</button>`; }).join('');
  (el.closest('.row-e') || el).after(box);
}
function pickSug(b) {
  const p = SUG[+b.dataset.i], el = b.closest('.sug')._for, m = mapFor(el), cur = m.value.trim(), known = new Set(pastPlaces().map(x => x.map)), set = (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); };
  set(el, p.place); if (!cur || known.has(cur)) set(m, p.map); closeSug(); dirty(); // a link you pasted yourself is left alone
}

/* ---------- the Us page ---------- */
function vUs() {
  const c = cycle(), open = S.wish.filter(w => w.status === 'open').length, draft = S.plans.filter(p => !p.dateId).length, nx = nextCheck();
  const t = (list, ic, name, sub) => `<button class="tile" data-act="golist" data-v="${list}"><span class="hic">${esc(ic)}</span><b>${esc(name)}</b><small>${esc(sub)}</small></button>`;
  return `<h1>Us</h1><div class="tiles">${t('plans', '🖨️', 'Date planner', draft ? pl(draft, 'draft') : 'Put a date together')}${t('ideas', '💡', 'Date ideas', `${S.ideas.filter(i => ideaState(i) === 'open').length} to try`)}${t('about', '❣️', `About ${obj(partner())}`, S.about.length ? pl(S.about.length, 'note') : 'Orders, sizes, quirks')}${t('jar', '🫙', 'Little things', S.jar.length ? `${S.jar.length} in the jar` : 'Things worth keeping')}${t('wish', '🎁', 'Wishlist', pl(open, 'item'))}${t('checks', '📩', 'Check-ins', nx ? (nx < today() ? 'Overdue' : `Next ${inDays(dn(nx) - dn(today())).toLowerCase()}`) : 'Not started')}${t('cycle', cycEmo(), 'Cycle', c.last ? (c.left >= 0 ? `Expected ${inDays(c.left).toLowerCase()}` : 'Later than expected') : 'Not started')}${t('places', '📍', 'Our places', ourPlaces().length ? pl(ourPlaces().length, 'place') : 'Nothing yet')}${t('recaps', '🎞️', 'Recaps', recapPeriods().M.length ? pl(recapPeriods().M.length, 'month') : 'Nothing yet')}${t('pins', '📌', pinName(), pinLocked() ? 'Private' : S.pins.length ? pl(S.pins.length, 'pin') : 'Pictures and ideas')}</div>`;
}

/* ---------- cycle tracker ---------- */
const CYC_DEF = 28;
function cycle() { // everything here is worked out from the start dates you log
  const L = [...S.cycles].sort((a, b) => a.start < b.start ? -1 : 1), gaps = L.slice(1).map((c, i) => ({ from: L[i].start, n: dn(c.start) - dn(L[i].start) }));
  gaps.forEach(g => { g.odd = g.n < 15 || g.n > 60; }); // probably a missed or doubled entry, so it's left out of the estimate
  const mean = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length), ok = gaps.filter(g => !g.odd).map(g => g.n), use = ok.slice(-6), avg = use.length ? mean(use) : CYC_DEF, last = L[L.length - 1];
  const next = last ? addDays(last.start, avg) : '';
  return { L, gaps, use, avg, all: ok.length ? { avg: mean(ok), lo: Math.min(...ok), hi: Math.max(...ok) } : null, last, next, lo: Math.min(...use), hi: Math.max(...use), day: last ? dn(today()) - dn(last.start) + 1 : 0, left: next ? dn(next) - dn(today()) : 0 };
}
const cycEmo = () => emo('cyc');
function cycMarks() { const C = cycle(), m = {}; if (!C.last || S.settings.cycCal === false) return m; C.L.forEach(c => { m[c.start] = 'log'; }); if (C.left >= 0) m[C.next] = 'est'; return m; }
const cycWhen = C => C.left > 1 ? `in ${C.left} days` : C.left === 1 ? 'tomorrow' : C.left === 0 ? 'today' : `${pl(-C.left, 'day')} later than estimated`;
function cycHero(C) { return C.last ? `<div class="hero" style="cursor:default"><div class="d" style="margin:0">Next period expected</div><div class="n" style="font-size:36px;letter-spacing:-1px;margin-top:4px">${C.use.length ? '' : '~ '}${shortDate(C.next)}</div><div class="y" style="margin-top:6px">${cycWhen(C)[0].toUpperCase() + cycWhen(C).slice(1)} · Today is Day ${C.day}</div>
   <div class="nx wrap">${C.use.length > 1 && C.lo !== C.hi ? `<span>Could be any time from ${shortDate(addDays(C.last.start, C.lo))} to ${shortDate(addDays(C.last.start, C.hi))}</span>` : C.use.length ? `<span>Based on ${pl(C.use.length, 'cycle')} so far, so it may be off</span>` : '<span>Assumes 28 days until you log a second one</span>'}</div></div>` : ''; }
function cycGaps(C) {
  const G = C.gaps.slice(-6).reverse(), reach = Math.max(4, ...G.filter(g => !g.odd).map(g => Math.abs(g.n - C.avg))), lastGap = C.use[C.use.length - 1], before = C.use.slice(0, -1), bavg = before.length ? Math.round(before.reduce((a, b) => a + b, 0) / before.length) : 0, diff = lastGap - bavg;
  // each row: how far that gap was from the average, which is the line down the middle
  const gapRow = g => { const d = g.n - C.avg, at = Math.round(d / reach * 44), when = `${parts(g.from)[2]} ${MON[parts(g.from)[1] - 1]}`; return `<div class="gd"><span>${when}</span><div>${g.odd ? '<em>Left out</em>' : `${d ? `<i class="${d > 0 ? 'up' : 'dn'}" style="left:${50 + Math.min(at, 0)}%;width:${Math.abs(at)}%"></i>` : ''}<u class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}" style="left:${50 + at}%"></u>`}</div><b>${g.n}<small>${g.odd ? '' : d > 0 ? '+' + d : d < 0 ? '−' + -d : 'Same'}</small></b></div>`; };
  return C.use.length ? `<div class="card"><h3>Days between periods</h3><div class="st4"><span></span><small>Average</small><small>Shortest</small><small>Longest</small><span>Last 6</span><b>${C.avg}</b><b>${C.lo}</b><b>${C.hi}</b><span>All time</span><b>${C.all.avg}</b><b>${C.all.lo}</b><b>${C.all.hi}</b></div>
   <div class="gdh"><span></span><div><i>Shorter</i><i>Average</i><i>Longer</i></div></div>
   ${G.map(gapRow).join('')}
   ${bavg ? `<p class="hint" style="margin-top:10px">${Math.abs(diff) < 2 ? 'The latest one was about the same as usual.' : `The latest one was ${pl(Math.abs(diff), 'day')} ${diff > 0 ? 'longer' : 'shorter'} than the ones before.`}</p>` : ''}${G.some(g => g.odd) ? '<p class="hint">Rows marked “Left out” aren’t counted because they look like a missed or extra entry.</p>' : ''}</div>` : '';
}
function vCycle() {
  const C = cycle();
  return `<div class="top"><div><h1 style="margin-top:0">${esc(pos(partner()) + ' cycle')}</h1><div class="sub">Log the first day each time. The estimate gets better as you add more.</div></div></div>
  ${cycHero(C)}
  <div class="row-e" style="margin-top:14px"><button class="btn" style="margin:0" data-act="cyadd">＋ Log a period</button></div>
  ${cycGaps(C)}
  ${C.L.length ? `<div class="dh">History</div><div class="card list">${[...C.L].reverse().map(c => `<button class="tx" data-act="cyedit" data-id="${c.id}"><span class="ic">${esc(cycEmo())}</span><span class="m"><div class="t1">${shortDate(c.start)}</div>${c.note ? `<div class="t2">${esc(c.note)}</div>` : ''}</span></button>`).join('')}</div>
   <div class="card list"><button class="lrow" data-act="cyemo"><span class="ic sm">${esc(cycEmo())}</span><span>Change emoji<small>Used on the calendar, Home and the Us page</small></span><i>›</i></button></div>
   <label class="tog"><input type="checkbox" data-cyc="cycHome" ${S.settings.cycHome === false ? '' : 'checked'}> Show on Home</label><label class="tog"><input type="checkbox" data-cyc="cycCal" ${S.settings.cycCal === false ? '' : 'checked'}> Show on the calendar</label>` : '<div class="empty">Nothing logged yet. If you know a few past dates, add them too and you’ll get an estimate straight away.</div>'}
  <p class="foot">This is a rough estimate from past dates. Don’t use it to avoid or plan a pregnancy. If the timing changes a lot or periods stop, it’s worth seeing a doctor.</p>`;
}
let YF = null;
function openCyc(id) {
  const c = id ? byId(S.cycles, id) : { start: today(), note: '' }; if (!c) return; YF = { id };
  openSheet(head(id ? 'Edit period' : 'Log a period') + `<label class="f" style="margin-top:0" for="y-start">First day</label><input class="in" type="date" id="y-start" value="${c.start}" max="${today()}">
   <label class="f" for="y-note">Notes <span class="opt">(optional)</span></label><textarea class="in" id="y-note" rows="3" placeholder="e.g. Cramps on day 1, hot water bottle helped">${esc(c.note)}</textarea><div class="err"></div><button class="btn" data-act="cysave">Save</button>${id ? `<button class="btn danger" data-act="cydel" data-id="${id}">Delete</button>` : ''}`, 'form');
}
const CEMO = ['🚑', '🌷', '🌸', '🩸', '🌙', '🍓', '🍒', '🎀', '🧸', '🐻', '☁️'];
const oneEmoji = t => { let G; try { G = [...new Intl.Segmenter().segment(t)].map(x => x.segment); } catch (e) { G = [t.trim()]; } return G.filter(g => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(g)).pop() || ''; };
function openCycEmo() { openSheet(head('Cycle emoji') + `<div class="chips">${CEMO.map(e => `<button class="chip ${e === cycEmo() ? 'on' : ''}" style="font-size:24px;padding:9px 13px" data-act="cyemoset" data-v="${e}" aria-label="Use ${e}">${e}</button>`).join('')}</div><label class="f" for="cy-own">Or type your own</label><div class="row-e"><input class="in emoji" id="cy-own" value="${esc(cycEmo())}" autocomplete="off"><button class="btn sm" data-act="cyemoown">Use this</button></div>`); }
async function setCycEmo(e) { if (!e) return toast('Type an emoji first'); S.settings.cycEmoji = e; await save('settings'); closeAll(); render(); }
function openEmos() {
  const row = (k, l, own) => `<div class="er"><input class="in emoji" ${own ? 'data-emt' : 'data-emo'}="${k}" value="${esc(emo(k))}" autocomplete="off" aria-label="${esc(l)} emoji"><span>${esc(l)}</span>${canDot(k) ? `<div class="seg" data-dot="${k}"><button class="${isDot(k) ? '' : 'on'}" data-act="dotset" data-v="">Emoji</button><button class="${isDot(k) ? 'on' : ''}" data-act="dotset" data-v="1"><i class="dt" style="background:${dotCol(k)}"></i>Dot</button></div>` : ''}</div>`;
  openSheet(head('Calendar emojis and dots') + `<p class="hint" style="margin:0 2px 4px">Tap an emoji to change it. Choose whether each one shows as an emoji or a dot on the calendar.</p>${Object.entries(EMOS).filter(([k]) => !typeOff(k)).map(([k, [, l]]) => row(k, l)).join('')}${ownTypes().filter(x => x.for !== 'cat' && !typeOff(x.id)).map(x => row(x.id, x.name, true)).join('')}<p class="hint" style="margin-top:12px">Birthdays and other dates you added have their own emoji. Tap the date to change it. To add or delete a type, tap “Edit types” while adding an event or meet-up.</p><button class="btn" data-act="emosave">Save</button><button class="btn ghost" style="margin-top:10px" data-act="emoreset">Use the original ones</button>`, 'form');
}
async function saveEmos() { const o = S.settings, kept = x => Object.fromEntries(Object.entries(x || {}).filter(([k]) => typeOff(k))), m = kept(o.emo); $$('[data-emo]').forEach(i => { const k = i.dataset.emo, v = oneEmoji(i.value); if (k === 'cyc') S.settings.cycEmoji = v; else if (v && v !== EMOS[k][0]) m[k] = v; }); S.settings.emo = m; $$('[data-emt]').forEach(i => { const x = ownTypes().find(y => y.id === i.dataset.emt), v = oneEmoji(i.value); if (x && v) x.emoji = v; }); S.settings.dots = kept(o.dots); $$('[data-dot]').forEach(b => { S.settings.dots[b.dataset.dot] = !!$('.on', b).dataset.v; }); await save('settings'); closeAll(); render(); toast('Saved'); }
async function saveCyc() {
  const start = val('y-start'); if (!validDate(start)) return setErr('Pick the first day.'); if (start > today()) return setErr('That day hasn’t happened yet.');
  const near = S.cycles.find(c => c.id !== YF.id && Math.abs(dn(c.start) - dn(start)) < 10); if (near) return setErr(`You already logged one starting ${shortDate(near.start)}. Edit that one instead.`);
  const data = { start, note: val('y-note') }; if (YF.id) Object.assign(byId(S.cycles, YF.id), data); else S.cycles.push({ id: uid(), ...data }); await save('cycles'); closeAll(); render(); toast('Saved');
}

/* ---------- about my partner ---------- */
const ACAT = { care: ['⚠️', 'Allergies and must-avoids'], order: ['🧋', 'Usual orders'], self: ['🧠', 'Personality'], like: ['😍', 'Loves'], hate: ['🙅', 'Can’t stand'], size: ['📏', 'Sizes'], other: ['📌', 'Good to know'] };
const APRE = [['order', 'Bubble tea'], ['order', 'Cake'], ['order', 'Coffee'], ['order', 'Hawker go-to'], ['self', 'MBTI'], ['self', 'Love language'], ['self', 'When upset'], ['care', 'Allergies'], ['like', 'Flowers'], ['like', 'Snacks'], ['hate', 'Food'], ['size', 'Ring'], ['size', 'Shoes'], ['size', 'Clothes']];
function vAbout() {
  const q = (UI.aq || '').toLowerCase(), L = S.about.filter(a => !q || (a.label + ' ' + a.value).toLowerCase().includes(q)), left = APRE.filter(([c, l]) => !S.about.some(a => a.cat === c && a.label.toLowerCase() === l.toLowerCase()));
  return `<h1 style="margin-top:0">About ${esc(obj(partner()))}</h1><div class="sub">The little things worth remembering</div><button class="btn" data-act="aadd">＋ Add a note</button>
  ${S.about.length > 7 ? `<input class="in" id="a-q" style="margin-top:12px" type="search" placeholder="Search" aria-label="Search notes" value="${esc(UI.aq || '')}">` : ''}<div id="a-list">${aboutList(L)}</div>
  ${left.length && !q ? `<div class="dh">Quick add</div><div class="chips" style="margin-top:14px">${left.map(([c, l]) => `<button class="chip" data-act="aadd" data-cat="${c}" data-label="${esc(l)}">${ACAT[c][0]} ${esc(l)}</button>`).join('')}</div>` : ''}`;
}
const aboutList = L => Object.keys(ACAT).map(k => { const R = L.filter(a => a.cat === k); return R.length ? `<div class="dh">${ACAT[k][0]} ${ACAT[k][1]}</div><div class="card list ${k === 'care' ? 'care' : ''}">${R.map(a => `<button class="fact" data-act="aopen" data-id="${a.id}"><small>${esc(a.label)}</small><span>${esc(a.value)}</span></button>`).join('')}</div>` : ''; }).join('') || (UI.aq ? '<div class="empty">No matches.</div>' : '');
let AF = null;
function openAbout(id, pre = {}) {
  const a = id ? byId(S.about, id) : { cat: 'order', label: '', value: '', ...pre }; if (!a) return; AF = { id, cat: a.cat };
  openSheet(head(id ? 'Edit note' : 'Add a note') + `<div class="f" style="margin-top:0">Goes under</div><div class="chips" id="a-cat">${Object.entries(ACAT).map(([k, [e, l]]) => `<button class="chip ${a.cat === k ? 'on' : ''}" data-act="afcat" data-v="${k}">${e} ${l}</button>`).join('')}</div>
   <label class="f" for="a-label">What is it about?</label><input class="in" id="a-label" value="${esc(a.label)}" placeholder="e.g. Bubble tea" autocomplete="off"><label class="f" for="a-value">Details</label><textarea class="in" id="a-value" rows="4" placeholder="e.g. Earl grey milk tea, 30% sugar, less ice, add pearls">${esc(a.value)}</textarea><div class="err"></div><button class="btn" data-act="asave">Save</button>`, 'form'); if (pre.label) setTimeout(() => $('#a-value')?.focus(), 300);
}
async function saveAbout() { const label = val('a-label'), value = val('a-value'); if (!label) return setErr('Say what it’s about.'); if (!value) return setErr('Add the details.'); const data = { cat: AF.cat, label, value }; if (AF.id) Object.assign(byId(S.about, AF.id), data); else S.about.push({ id: uid(), ...data }); await save('about'); UI.aq = ''; closeAll(); render(); toast('Saved'); }
function viewAbout(id) { const a = byId(S.about, id); if (!a) return; openSheet(head(esc(a.label)) + `<div class="card" style="margin-top:0"><div class="why" style="font-size:20px;font-weight:650;margin:0">${esc(a.value)}</div></div><button class="btn" data-act="acopy" data-id="${id}">Copy</button><div class="row2"><button class="btn ghost sm" data-act="aedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="adel" data-id="${id}">Delete</button></div>`); }
async function copyText(t) { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch (e) { const x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(x); x.select(); const ok = document.execCommand('copy'); x.remove(); toast(ok ? 'Copied' : 'Couldn’t copy'); } }

/* ---------- date planner ---------- */
const time12 = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + pad(m) : ''} ${h < 12 ? 'am' : 'pm'}`; };
const planOf = d => S.plans.find(p => p.dateId === d.id);
const planText = p => { const d = p.dateId && byId(S.dates, p.dateId); return [p.title + (d ? `, ${shortDate(d.date)}` : ''), ...p.steps.map(s => `${s.time ? time12(s.time) + ': ' : '• '}${s.title}${s.place ? ` (${s.place})` : ''}${s.map ? `\n${s.map}` : ''}`), p.notes].filter(Boolean).join('\n'); };
const picsOf = (d, x) => (x.pics || []).filter(p => d.photos.includes(p)); // a stop's own photos
const stepsHtml = (st, tag, d) => `<ol class="tl ${st.some(s => s.time) ? '' : 'nt'}">${st.map(s => `<li><span class="tm">${st.some(x => x.time) ? time12(s.time) : st.indexOf(s) + 1}</span><div><b>${esc(s.title)}</b>${tag && !s.ideaId ? '<em>New</em>' : ''}${s.place || hasCost(s.cost) || hasCost(s.spent) || (!tag && catOf(s)) ? `<small>${esc([tag ? '' : catText(catOf(s)), s.place, hasCost(s.spent) ? [costText(s.spent), s.spent ? paidText(s.payer) : ''].filter(Boolean).join(', ') : d && !isPlan(d) ? '' : costText(s.cost)].filter(Boolean).join(' · '))}</small>` : ''}${!tag && safeUrl(s.map) ? `<a class="mapl" href="${esc(s.map)}" target="_blank" rel="noopener noreferrer">📍 Open in Maps</a>` : ''}${s.rating ? `<div>${hearts(s.rating)}</div>` : ''}${d && picsOf(d, s).length ? `<div class="spics">${picsOf(d, s).map(p => `<button data-act="pview" data-id="${d.id}" data-i="${d.photos.indexOf(p)}" aria-label="Open photo from ${esc(s.title)}">${ph(p, s.title)}</button>`).join('')}</div>` : ''}</div></li>`).join('')}</ol>`;
/* Starter ideas for when your own list runs short: title, type, rough cost for two in Singapore dollars, part of the date, time of day (m/a/e), mood (c chill, a active, f food) */
const STARTERS = `Walk a nature trail|out|0|main|ma|a;Cycle a park connector|out|25|main|ma|a;Go kayaking|out|60|main|m|a;Try bouldering|act|60|main|mae|a;Ice skating|act|50|main|ae|a;Play badminton|act|15|main|ma|a;Arcade games|act|30|main|ae|a;Karaoke|act|50|main|ae|a;Visit a museum or gallery|act|30|main|ma|c;Browse a vintage market|act|0|main|ae|c;Catch a movie|act|30|main|ae|c;Pottery or craft workshop|act|140|main|a|c;Explore a neighbourhood you’ve never been to|out|0|main|mae|cf;City lights walk|out|0|main|e|c;Cooking class|act|180|main|a|f;Hawker crawl, share three dishes|food|25|main|mae|f;Farmers’ market or bakery hop|food|25|main|m|f
Café brunch|food|60|food|m|cf;Kopi and kaya toast|food|12|food|m|caf;Picnic with takeaway|food|25|food|ma|ca;Bubble tea and snacks|food|18|food|a|caf;High tea|food|110|food|a|cf;Ramen|food|45|food|ae|caf;Hawker dinner|food|18|food|e|caf;Korean barbecue|food|80|food|e|af;Hotpot|food|80|food|e|cf;Dinner with a view|food|160|food|e|cf
Dessert hunt|food|20|end|ae|cf;Waterfront stroll|out|0|end|ae|ca;Photobooth strip|act|15|end|mae|ca;Browse a bookshop|act|0|end|ma|c;Watch the sunset|out|0|end|a|ca;Ice cream|food|14|end|mae|caf;Supper|food|20|end|e|fa;A quiet drink|food|45|end|e|cf
Board game night|home|0|hmain|mae|;Do a big puzzle|home|30|hmain|mae|;Film marathon|home|0|hmain|mae|;Paint each other’s portrait|home|25|hmain|mae|;Cook a new recipe together|home|30|hfood|mae|;Make dumplings|home|25|hfood|mae|;Order each other’s favourites|home|40|hfood|mae|;Bake cookies|home|15|hend|mae|;Face masks and a playlist|home|10|hend|mae|;Look back through the photo wall|home|0|hend|mae|`.split(/[;\n]/).map(x => { const [title, cat, cost, role, when, mood] = x.split('|'); return { title, cat, cost: +cost, role, when, mood }; });
const PTIME = { m: ['Morning', ['10:00', '11:30', '14:00']], a: ['Afternoon', ['14:00', '16:30', '18:30']], e: ['Evening', ['18:00', '19:30', '21:30']] };
const PMOOD = { any: 'Anything', c: 'Chill', a: 'Active', f: 'Foodie', h: 'Stay in' }, PSRC = { mix: 'Mix of both', mine: 'My ideas', fresh: 'New ideas' }, PMAX = [['any', 'Any'], ['0', 'Free'], ['30', '$30'], ['60', '$60'], ['100', '$100'], ['200', '$200']];
/* which part of the day an idea suits: what you set, or a guess from its name */
const ideaWhen = i => i.when || (/sunrise|breakfast|brunch|kopi|kaya/i.test(i.title) ? 'm' : /sunset|high tea|afternoon/i.test(i.title) ? 'a' : /night|dinner|supper|\bbar\b|drinks|stargaz|concert/i.test(i.title) ? 'e' : i.cat === 'out' ? 'ma' : 'mae');
let SG = null;
const pickOne = L => L[Math.floor(Math.random() * L.length)];
function makeSuggestion(seen) { // must-includes first, then your own ideas, then starters to fill the gaps
  const { when, mood, src, max, inc } = SG, home = mood === 'h', slots = (when === 'm' ? ['food', 'main', 'end'] : ['main', 'food', 'end']).map(r => ({ r })), used = new Set();
  const roles = i => home ? (i.cat === 'home' ? ['main', 'food', 'end'] : i.cat === 'food' ? ['food'] : []) : i.cat === 'food' ? ['food'] : i.cat === 'home' ? [] : ['main', 'end'];
  const mine = i => ({ title: i.title, place: i.place, map: i.map || '', cat: i.cat, cost: i.cost, ideaId: i.id });
  for (const id of inc) { const i = byId(S.ideas, id); if (!i) continue; let s = slots.find(x => !x.s && roles(i).includes(x.r)) || slots.find(x => !x.s); if (!s) { s = { r: 'end' }; slots.push(s); } s.s = mine(i); used.add(i.title); }
  const okMood = i => mood !== 'a' || i.cat !== 'other', own = src === 'fresh' ? [] : S.ideas.filter(i => ideaState(i) === 'open' && !inc.includes(i.id) && ideaWhen(i).includes(when) && i.cat !== 'trip' && okMood(i) && (max > 0 || i.cost === 0));
  const order = slots.filter(x => !x.s).sort(() => Math.random() - .5).sort((a, b) => max < Infinity ? (b.r === 'food') - (a.r === 'food') : 0); let got = inc.length > 0, left = max - dayCost(slots.filter(x => x.s).map(x => x.s)).sum; const fits = i => !hasCost(i.cost) || i.cost <= left;
  for (const s of order) {
    const a0 = own.filter(i => roles(i).includes(s.r) && !used.has(i.title) && fits(i)), a1 = a0.filter(i => !seen.has(i.title)), a = a1.length || src === 'mine' ? (a1.length ? a1 : a0) : [], b = src === 'mine' ? [] : STARTERS.filter(i => i.role === (home ? 'h' : '') + s.r && i.when.includes(when) && fits(i) && (mood === 'any' || home || i.mood.includes(mood)) && !used.has(i.title)), fb = b.filter(i => !seen.has(i.title)), B = fb.length ? fb : b;
    const p = a.length && (!B.length || !got || Math.random() < .45) ? mine(pickOne(a)) : B.length ? (({ title, cost, cat }) => ({ title, place: '', cost, cat }))(pickOne(B)) : null; if (!p) continue; if (p.ideaId) got = true; s.s = p; used.add(p.title); seen.add(p.title); left -= p.cost || 0;
  }
  const T = PTIME[when][1]; return slots.filter(x => x.s).map((x, i) => ({ time: T[i] || '', place: '', ...x.s }));
}
function shuffleSuggest() { const seen = new Set(), keys = new Set(); SG.out = []; for (let t = 0; t < 30 && SG.out.length < 3; t++) { const s = makeSuggestion(seen), k = s.map(x => x.title).sort().join('|'); if (s.length && !keys.has(k)) { keys.add(k); SG.out.push(s); } } }
function openSuggest(ideaId) { SG = { when: ideaId ? [...ideaWhen(byId(S.ideas, ideaId))].pop() : 'e', mood: 'any', src: 'mix', max: Infinity, inc: ideaId ? [ideaId] : [], out: [] }; shuffleSuggest(); openSheet(head('Suggest a date') + '<div id="sg"></div>', 'sgsheet'); drawSuggest(); }
function drawSuggest() {
  const row = (k, o, l) => `<div class="f">${l}</div><div class="chips">${Object.entries(o).map(([v, n]) => `<button class="chip ${String(SG[k]) === v ? 'on' : ''}" data-act="sgset" data-k="${k}" data-v="${v}">${Array.isArray(n) ? n[0] : n}</button>`).join('')}</div>`, I = S.ideas.filter(i => ideaState(i) === 'open');
  $('#sg').innerHTML = `${row('when', PTIME, 'When')}${row('mood', PMOOD, 'Mood')}<div class="f">Budget for the day, for both of you</div><div class="chips">${PMAX.map(([v, n]) => `<button class="chip ${(v === 'any' ? Infinity : +v) === SG.max ? 'on' : ''}" data-act="sgset" data-k="max" data-v="${v}">${n}</button>`).join('')}</div>${row('src', PSRC, 'Use')}
   ${I.length ? `<div class="f">Must include <span class="opt">(optional)</span></div><div class="chips">${I.map(i => `<button class="chip ${SG.inc.includes(i.id) ? 'on' : ''}" data-act="sginc" data-id="${i.id}">${esc(tagOf(i.cat)[0])} ${esc(i.title)}</button>`).join('')}</div>` : ''}
   <div style="display:flex;justify-content:space-between;align-items:center;margin-top:22px"><h3>Suggestions</h3><button class="chip" data-act="sgmix">Shuffle</button></div>
   ${SG.out.map((s, i) => `<div class="card" style="margin-top:10px">${stepsHtml(s, true)}${costLine(s)}<button class="btn sm" style="margin-top:12px" data-act="sguse" data-i="${i}">Use this plan</button></div>`).join('') || '<div class="empty">Nothing fits those choices. Try a bigger budget, or include new ideas.</div>'}<p class="hint" style="margin-top:12px">Costs for new ideas are rough guesses. Change them once you use the plan.</p>`;
}
function vPlans() {
  const has = p => p.dateId && byId(S.dates, p.dateId), D = S.plans.filter(p => !has(p)), U = S.plans.filter(p => has(p) && has(p).date >= today()).sort((a, b) => has(a).date < has(b).date ? -1 : 1), O = S.plans.filter(p => has(p) && has(p).date < today()).sort((a, b) => has(a).date < has(b).date ? 1 : -1);
  const row = p => `<button class="tx" data-act="popen" data-id="${p.id}"><span class="ic">🖨️</span><span class="m"><div class="t1">${esc(p.title)}</div><div class="t2">${esc([has(p) ? shortDate(has(p).date) : '', dayCost(p.steps).sum ? costText(dayCost(p.steps).sum) : '', p.steps.map(s => s.title).join(' → ')].filter(Boolean).join(' · '))}</div></span></button>`, sec = (l, L) => L.length ? `<div class="dh">${l}</div><div class="card list">${L.map(row).join('')}</div>` : '';
  return `<h1 style="margin-top:0">Date planner</h1><div class="sub">Combine your ideas, or get suggestions</div><div class="row-e" style="margin-top:14px"><button class="btn" style="margin:0" data-act="psug">Suggest a date</button><button class="btn ghost" style="margin:0" data-act="padd">Build my own</button></div>
  ${sec('Drafts', D)}${sec('In the calendar', U)}${sec('Done', O)}${S.plans.length ? '' : '<div class="empty">No plans yet. Pick a mood and a budget, and you’ll get three to choose from.</div>'}`;
}
let PF = null;
const blankStep = () => ({ title: '', place: '', map: '', time: '', cost: null });
function openPlan(id, steps, date) {
  const p = id ? byId(S.plans, id) : { title: '', steps: steps || [blankStep()], notes: '', dateId: '' }; if (!p) return; const d = p.dateId && byId(S.dates, p.dateId); PF = { id, dateId: d ? d.id : '', steps: structuredClone(p.steps) };
  const ov = openSheet(head(id ? 'Edit plan' : 'Plan a date') + `<label class="f" style="margin-top:0" for="p-title">Name</label><input class="in" id="p-title" value="${esc(p.title)}" placeholder="Leave empty to name it after the stops" autocomplete="off"><div class="f">Stops</div><div id="p-steps"></div><div id="p-cost"></div>
   <div class="row-e" style="margin-top:10px"><button class="btn ghost sm" data-act="psadd">＋ New stop</button>${S.ideas.some(i => ideaState(i) !== 'done') ? '<button class="btn ghost sm" data-act="pspick">＋ From my ideas</button>' : ''}</div>
   <label class="tog"><input type="checkbox" id="p-keep"> Save new stops to my date ideas</label>
   <label class="f" for="p-date">Day ${d ? '' : '<span class="opt">(optional)</span>'}</label><input class="in" type="date" id="p-date" value="${d ? d.date : date || ''}"><p class="hint">${d ? 'Changing this moves it in the calendar too.' : 'Pick a day to put it in the calendar. Leave it empty to keep a draft.'}</p><p class="hint warn" id="p-clash" hidden></p>
   <label class="f" for="p-notes">Notes <span class="opt">(optional)</span></label><textarea class="in" id="p-notes" rows="2" placeholder="Bookings, what to bring">${esc(p.notes)}</textarea><div class="err"></div><button class="btn" data-act="psave">Save plan</button>`, 'form plansheet'); drawSteps(); showClash('p-clash', val('p-date')); if (steps) ov._dirty = true;
}
const drawSteps = () => { $('#p-steps').innerHTML = PF.steps.map((s, i) => `<div class="step"><div class="row-e"><input class="in" data-ps="title" data-i="${i}" value="${esc(s.title)}" placeholder="What" aria-label="Stop ${i + 1}" autocomplete="off"><input class="in tmin" type="time" data-ps="time" data-i="${i}" value="${s.time || ''}" aria-label="Time for stop ${i + 1}"></div><div class="row-e" style="margin-top:8px"><input class="in" data-ps="place" data-i="${i}" value="${esc(s.place)}" placeholder="Where (optional)" aria-label="Place for stop ${i + 1}" autocomplete="off"></div><div style="margin-top:8px">${mapIn(`data-ps="map" data-i="${i}"`, s.map, `Google Maps link for stop ${i + 1}`)}</div><div class="row-e" style="margin-top:8px"><div class="dol"><span>$</span><input class="in" data-ps="cost" data-i="${i}" inputmode="decimal" value="${hasCost(s.cost) ? s.cost : ''}" placeholder="For two" aria-label="Expected cost for stop ${i + 1}, for both of you" autocomplete="off"></div><button class="mini" data-act="psup" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move stop ${i + 1} up">↑</button><button class="mini" data-act="psdn" data-i="${i}" ${i < PF.steps.length - 1 ? '' : 'disabled'} aria-label="Move stop ${i + 1} down">↓</button><button class="mini" data-act="psx" data-i="${i}" aria-label="Remove stop ${i + 1}">✕</button></div></div>`).join('') || '<p class="hint">No stops yet.</p>'; drawCost(); };
const drawCost = () => { $('#p-cost').innerHTML = costLine(PF.steps.filter(x => x.title.trim() || hasCost(x.cost))); };
function pickIdeas() { const L = S.ideas.filter(i => ideaState(i) !== 'done' && !PF.steps.some(s => s.ideaId === i.id)); openSheet(head('Add from my ideas') + (L.length ? `<div class="card list" style="margin-top:0">${L.map(i => `<label class="wq" style="align-items:center"><input type="checkbox" data-pi="${i.id}"><span>${esc(tagOf(i.cat)[0])} ${esc(i.title)}${i.place ? `<small>${esc(i.place)}</small>` : ''}</span></label>`).join('')}</div><button class="btn" data-act="pspok">Add to plan</button>` : '<div class="empty">All your ideas are already in this plan.</div>'), 'pisheet'); }
const moveStep = (i, by) => { const S2 = PF.steps, a = S2[i], b = S2[i + by], t = a.time; a.time = b.time; b.time = t; S2[i] = b; S2[i + by] = a; drawSteps(); dirty(); }; // the times stay in place, so the plan still runs in order
async function savePlan() {
  const steps = PF.steps.map(s => ({ ...s, title: s.title.trim(), place: (s.place || '').trim(), map: readMap(s.map) })).filter(s => s.title), date = val('p-date'), t = today(), cur = PF.dateId && byId(S.dates, PF.dateId); if (!steps.length) return setErr('Add at least one stop.'); if (steps.some(s => s.map === null)) return setErr(MAPERR);
  if (date && !validDate(date)) return setErr('Check the day.'); if (cur && !date) return setErr('This one is in the calendar, so it needs a day. To take it off, delete it from the calendar.'); if (date && date < t && !(cur && cur.date === date)) return setErr('That day has passed. Pick a day ahead.');
  if ($('#p-keep').checked) for (const s of steps) if (!s.ideaId) { const i = { id: uid(), added: Date.now(), title: s.title, cat: tagOf(s.cat) ? s.cat : 'other', cost: s.cost ?? null, place: s.place, map: s.map, url: '', notes: '' }; S.ideas.unshift(i); s.ideaId = i.id; }
  const title = val('p-title') || steps.slice(0, 2).map(s => s.title).join(' + '), place = steps.map(s => s.place).filter(Boolean).join(', '), p = PF.id ? byId(S.plans, PF.id) : { id: uid(), created: Date.now(), dateId: '' }; if (!PF.id) S.plans.unshift(p); Object.assign(p, { title, steps, notes: val('p-notes') });
  if (date) { let d = cur; if (!d) { d = { id: uid(), rating: 0, liked: '', disliked: '', photos: [], planned: true, reviewed: false, created: Date.now() }; S.dates.push(d); p.dateId = d.id; } Object.assign(d, { title, date, place: place || d.place || '', map: steps.length > 1 ? '' : steps[0].map || d.map || '' }); if (steps.length === 1) { if (catOf(steps[0])) d.cat = catOf(steps[0]); } else delete d.cat; if (!(d.stops || []).some(x => x.rating || x.liked || x.disliked || hasCost(x.spent) || (x.pics || []).length)) d.stops = []; S.ideas.forEach(i => { if (i.dateId === d.id) i.dateId = ''; }); steps.forEach(s => { const i = s.ideaId && byId(S.ideas, s.ideaId); if (i) i.dateId = d.id; }); sortDates(); }
  await save('dates', 'ideas', 'plans'); closeAll(); go('lists', { list: 'plans' }); toast(date ? 'In your calendar' : 'Draft saved');
}
function viewPlan(id) {
  const p = byId(S.plans, id); if (!p) return; const d = p.dateId && byId(S.dates, p.dateId);
  openSheet(head(esc(p.title)) + `<div class="sub">${d ? `${longDate(d.date)} · ${inDays(dn(d.date) - dn(today()))}` : 'Draft, no day picked yet'}</div><div class="card">${stepsHtml(p.steps)}${costLine(p.steps)}</div>${p.notes ? `<div class="card"><div class="sub">Notes</div><div class="why">${esc(p.notes)}</div></div>` : ''}
   ${d ? '' : `<button class="btn" data-act="pedit" data-id="${id}">Pick a day</button>`}<button class="btn ghost" style="${d ? '' : 'margin-top:10px'}" data-act="pcopy" data-id="${id}">Copy to send</button><div class="row2"><button class="btn ghost sm" data-act="pedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="pdel" data-id="${id}">Delete</button></div>`);
}

/* ---------- moodboard: private ideas and pictures ---------- */
const PTAG = { place: ['📍', 'Place'], ring: ['💍', 'Ring'], flower: ['💐', 'Flowers'], decor: ['🕯️', 'Set-up'], outfit: ['👔', 'Outfit'], words: ['💌', 'Words'], music: ['🎵', 'Music'], other: ['✨', 'Other'] };
const pinName = () => S.settings.pinName || 'Moodboard', pinLocked = () => !!S.settings.pinLock && lockOn();
const pinsShown = () => S.pins.filter(p => UI.pt === 'fav' ? p.fav : !UI.pt || p.tag === UI.pt).sort((a, b) => b.added - a.added);
async function openPins() { if (pinLocked() && !(LOCK.cred && await faceIdCheck()) && !await checkPin(pinName())) return; go('lists', { list: 'pins', pt: '' }); }
function vPins() {
  const L = pinsShown(), used = Object.keys(PTAG).filter(k => S.pins.some(p => p.tag === k)), cols = [[], []], h = [0, 0];
  L.forEach(p => { const k = h[0] <= h[1] ? 0 : 1; cols[k].push(p); h[k] += (p.photo ? 1 / (p.ar || 1) : .35) + (p.title ? .22 : 0) + (p.photo ? 0 : (p.note || '').length / 160) + .08; }); // next pin goes to the shorter column
  const card = p => `<button class="pin ${p.photo ? '' : 'txt'}" data-act="pinopen" data-id="${p.id}" aria-label="${esc(p.title || PTAG[p.tag][1])}">${p.photo ? `<span class="pi" style="aspect-ratio:${p.ar || 1}">${ph(p.photo, p.title)}</span>` : ''}${p.fav ? `<span class="pf">${heart(true)}</span>` : ''}${p.title || !p.photo ? `<span class="pc">${p.title ? `<b>${esc(p.title)}</b>` : ''}${!p.photo && p.note ? `<span>${esc(p.note)}</span>` : ''}</span>` : ''}</button>`;
  return `<div class="top"><h1 style="margin-top:0">${esc(pinName())}</h1><button class="iconbtn" data-act="pinset" aria-label="Board settings">⚙️</button></div><div class="row-e" style="margin-top:12px"><button class="btn" style="margin:0" data-act="pinadd">＋ Add photos</button><button class="btn ghost" style="margin:0" data-act="pinnote">＋ Add a note</button></div>
  ${S.pins.length ? `<div class="chips filt">${[['', 'All'], ...(S.pins.some(p => p.fav) ? [['fav', 'Favourites']] : []), ...used.map(k => [k, PTAG[k].join(' ')])].map(([k, l]) => `<button class="chip ${(UI.pt || '') === k ? 'on' : ''}" data-act="pinf" data-v="${k}">${l}</button>`).join('')}</div>` : ''}
  ${L.length ? `<div class="board">${cols.map(c => `<div>${c.map(card).join('')}</div>`).join('')}</div>` : `<div class="empty">${S.pins.length ? 'Nothing under this filter.' : 'Save pictures or screenshots to your phone, then add them here. You can add several at once.'}</div>`}`;
}
async function addPins() {
  const files = await pickFiles('image/*', true); if (!files.length) return; toast(files.length > 1 ? 'Adding photos…' : 'Adding photo…'); let bad = 0; const made = [];
  for (const f of files) { let p; try { p = await makePhoto(f, true); } catch (e) { bad++; continue; }
    const id = uid(); try { await Store.write([[id, { full: p.full, thumb: p.thumb }]], [], 'photos'); } catch (e) { toast('Your phone may be low on space'); break; } made.push({ id: uid(), photo: id, ar: p.ar, title: '', note: '', url: '', tag: PTAG[UI.pt] ? UI.pt : 'other', fav: false, added: Date.now() + made.length }); }
  if (!made.length) return bad ? toast(`${pl(bad, 'photo')} couldn’t be read`) : undefined; S.pins.push(...made); if (UI.pt === 'fav') UI.pt = ''; await save('pins'); render(); toast(bad ? `Added ${made.length}, ${bad} couldn’t be read` : `Added ${pl(made.length, 'photo')}`); if (made.length === 1) after(() => openPinEdit(made[0].id));
}
let NF = null;
function openPinEdit(id) {
  const p = id ? byId(S.pins, id) : { title: '', note: '', url: '', tag: PTAG[UI.pt] ? UI.pt : 'other', photo: '' }; if (!p) return; NF = { id, tag: p.tag, photo: p.photo, ar: p.ar };
  openSheet(head(id ? 'Edit' : 'Add a note') + `<div id="n-ph"></div><label class="f" for="n-title">Title <span class="opt">(optional)</span></label><input class="in" id="n-title" value="${esc(p.title)}" autocomplete="off"><label class="f" for="n-note">Notes</label><textarea class="in" id="n-note" rows="4" placeholder="What you like about it, who to call, when to book">${esc(p.note)}</textarea>
   <div class="f">Goes under</div><div class="chips" id="n-tag">${Object.entries(PTAG).map(([k, [e, l]]) => `<button class="chip ${p.tag === k ? 'on' : ''}" data-act="nftag" data-v="${k}">${e} ${l}</button>`).join('')}</div>
   <label class="f" for="n-url">Link <span class="opt">(optional)</span></label><input class="in" id="n-url" value="${esc(p.url)}" placeholder="Pinterest, Instagram or shop link" autocomplete="off" autocapitalize="none" spellcheck="false" inputmode="url"><div class="err"></div><button class="btn" data-act="pinsave">Save</button>`, 'form'); drawPinPhoto();
}
const drawPinPhoto = () => { const b = $('#n-ph'); b.innerHTML = NF.photo ? `<span class="pi big" style="aspect-ratio:${NF.ar || 1}">${ph(NF.photo)}</span><div class="row-e" style="margin-top:8px"><button class="btn ghost sm" data-act="nfph">Change</button><button class="btn ghost sm" data-act="nfphx">Remove</button></div>` : '<button class="btn ghost sm" data-act="nfph">Add a photo</button>'; hydrate(b); };
async function savePin() {
  const old = NF.id && byId(S.pins, NF.id), data = { title: val('n-title'), note: val('n-note'), url: fixUrl(val('n-url')), tag: NF.tag, photo: NF.photo || '', ar: NF.ar || 1 }; if (!data.title && !data.note && !data.photo) return setErr('Add a photo, a title or a note.');
  if (NF.data) { try { await Store.write([[NF.photo, NF.data]], [], 'photos'); } catch (e) { return setErr('Couldn’t save the photo. Your phone may be low on space.'); } }
  const gone = old && old.photo && old.photo !== data.photo ? [old.photo] : []; if (old) Object.assign(old, data); else S.pins.push({ id: uid(), fav: false, added: Date.now(), ...data }); await save('pins'); await dropPhotos(gone); closeAll(); render(); toast('Saved');
}
function viewPin(id) {
  const p = byId(S.pins, id); if (!p) return; const link = safeUrl(p.url);
  openSheet(head(esc(p.title || PTAG[p.tag][1])) + `${p.photo ? `<button class="pi big" style="aspect-ratio:${p.ar || 1}" data-act="pinview" data-id="${id}" aria-label="Open full screen">${ph(p.photo, p.title)}</button>` : ''}<div class="facts"><span class="pill">${PTAG[p.tag].join(' ')}</span></div>${p.note ? `<div class="card"><div class="why" style="margin:0">${esc(p.note)}</div></div>` : ''}${link ? `<a class="btn ghost sm" style="margin-top:14px" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}
   <button class="btn ${p.fav ? 'ghost' : ''}" data-act="pinfav" data-id="${id}">${p.fav ? 'Remove from favourites' : 'Add to favourites'}</button><div class="row2"><button class="btn ghost sm" data-act="pinedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="pindel" data-id="${id}">Delete</button></div>`);
}
function openPinSet() { openSheet(head('Board settings') + `<label class="f" style="margin-top:0" for="ps-name">Name on the Us page</label><input class="in" id="ps-name" value="${esc(pinName())}" autocomplete="off"><label class="tog"><input type="checkbox" id="ps-lock" ${S.settings.pinLock ? 'checked' : ''} ${lockOn() ? '' : 'disabled'}> Ask for my passcode to open it</label><p class="hint">${lockOn() ? 'Uses your app lock passcode or Face ID, every time.' : 'Turn on App lock in Settings first, then you can lock this board on its own too.'}</p><button class="btn" data-act="pinsetsave">Save</button>`); }

/* ---------- meet-ups that aren't dates, and key dates (exams, interviews, time away) ---------- */
const metDays = per => { const t = today(), ok = x => x.date.startsWith(per) && x.date <= t; return new Set([...S.dates.filter(d => ok(d) && !(d.date === t && d.planned && !d.reviewed)), ...S.meets.filter(ok)].map(x => x.date)); }; // a date always counts as a day we met
const lastMet = () => [...metDays('')].sort().pop() || '';
function metRate(mk) { // days met per week, only once there's at least a week to go on
  const t = today(), f = S.settings.first, a = [mk + '-01', f && f.startsWith(mk) ? f : ''].sort().pop(), [y, m] = parts(mk), b = [t, mkDate(y, m, 31)].sort()[0], n = dn(b) - dn(a) + 1; return n >= 7 ? Math.round(metDays(mk).size / n * 70) / 10 : 0;
}
const STYPE = { exam: 'Exam', interview: 'Interview', class: 'Class', away: 'Away', work: 'Work', health: 'Appointment', surprise: 'Surprise', event: 'Event', other: 'Other' };
/* Types for events and for meet-ups. A deleted type stays known to the entries that already use it; it just can't be picked. */
const mkName = k => !k ? 'Meet-up' : k === 'church' ? 'Church' : (ownTypes().find(x => x.id === k) || { name: 'Meet-up' }).name;
const byName = f => (a, b) => f(a).localeCompare(f(b), 'en', { sensitivity: 'base', numeric: true });
const TYW = { '': { nm: k => typeName(k), base: 'other', word: 'type', title: 'Event types', add: 'New event type', e: '🎉', ph: 'e.g. Rehearsal, Shift, Match' }, meet: { nm: k => mkName(k), base: '', word: 'type', title: 'Meet-up types', add: 'New meet-up type', e: '🏸', ph: 'e.g. Gym, Family dinner, Errands' }, cat: { nm: k => (tagOf(k) || ['', 'Other'])[1], base: 'other', word: 'tag', title: 'Date tags', add: 'New tag', e: '🛍️', ph: 'e.g. Shopping, Movies, Dessert' } };
const allTypes = f => { const own = ownTypes().filter(x => (x.for || '') === f).map(x => x.id), sorted = L => L.sort(byName(TYW[f].nm)); return f === 'meet' ? ['', ...sorted(['church', ...own])] : [...sorted([...Object.keys(f ? ICAT : STYPE).filter(k => k !== 'other'), ...own]), 'other']; };
const pickTypes = (f, keep) => allTypes(f).filter(k => !typeOff(k) || k === keep);
const ownTypes = () => S.settings.types || [], typeOff = k => (S.settings.off || []).includes(k), typeName = t => STYPE[t] || (ownTypes().find(x => x.id === t) || {}).name || 'Other';
const whoText = w => w === 'both' ? 'Both of us' : w === 'me' ? nameMe() : partner(), endOf = k => k.end || k.start, weekly = k => k.rep === 'week' || k.rep === 'week2';
const secret = k => k.type === 'surprise' && k.hide !== false, keyTitle = k => secret(k) ? 'Private' : k.title; // a surprise only shows its details once you open it
const weekNo = iso => Math.floor((dn(iso) + 3) / 7); // weeks run Monday to Sunday when counting every second week
const isOn = (k, iso) => weekly(k) ? iso >= k.start && (!k.end || iso <= k.end) && k.days.includes(wdOf(iso)) && !(k.skip || []).includes(iso) && (k.rep === 'week' || (weekNo(iso) - weekNo(k.start)) % 2 === 0) : k.start <= iso && iso <= endOf(k);
const keysOn = iso => S.sched.filter(k => isOn(k, iso)).sort((a, b) => (a.time || '') < (b.time || '') ? -1 : 1);
const hoursText = k => k.time ? time12(k.time) + (k.till ? ` to ${time12(k.till)}` : '') : '';
const daysText = k => andList([1, 2, 3, 4, 5, 6, 0].filter(d => k.days.includes(d)).map(d => WD[d]));
const rangeText = k => [weekly(k) ? `Every ${k.rep === 'week2' ? 'second ' : ''}${daysText(k)}` : k.end && k.end > k.start ? `${shortDate(k.start)} to ${shortDate(k.end)}` : shortDate(k.start), hoursText(k)].filter(Boolean).join(', ');
const keyRow = (k, iso) => { iso = typeof iso === 'string' ? iso : ''; const t = today(), on = isOn(k, t), left = weekly(k) ? 0 : dn(k.start) - dn(t); return `<button class="tx" data-act="kedit" data-id="${k.id}" ${iso ? `data-d="${iso}"` : ''}><span class="ic">${esc(emo(k.type))}</span><span class="m"><div class="t1">${esc(keyTitle(k))}</div><div class="t2">${esc([secret(k) ? '' : whoText(k.who), iso ? hoursText(k) || (secret(k) ? 'Tap to see' : typeName(k.type)) : rangeText(k)].filter(Boolean).join(' · '))}</div></span>${iso ? '' : on ? `<span class="cd now"><b>${!weekly(k) && k.end && k.end > t ? 'Now' : 'Today'}</b></span>` : left > 0 ? cd(left) : ''}</button>`; };
const meetIcon = m => (m.photos || [])[0] ? ph(m.photos[0]) : esc(emo(m.kind || 'meet'));
const meetRow = m => { const left = dn(m.date) - dn(today()); return `<button class="tx" data-act="mopen" data-id="${m.id}"><span class="ic">${meetIcon(m)}</span><span class="m"><div class="t1">${esc(m.title)}</div><div class="t2">${esc([shortDate(m.date), m.place, m.note].filter(Boolean).join(' · '))}</div></span>${left >= 0 ? cd(left) : ''}</button>`; };
/* a gentle heads-up when you plan something on a day that's already taken */
const clash = iso => validDate(iso) && iso >= today() ? keysOn(iso).map(k => secret(k) ? `something private (${rangeText(k)})` : `${whoText(k.who)}: ${k.title} (${rangeText(k)})`).join('; ') : '';
const showClash = (id, iso) => { const e = $('#' + id); if (e) { const c = clash(iso); e.hidden = !c; e.textContent = c ? `Heads-up, that day has ${c}` : ''; } };
function openAdd(iso) {
  const d = iso ? ` data-d="${iso}"` : '', later = iso && iso > today(), row = (act, ic, t, s) => `<button class="lrow" data-act="${act}"${d}><span class="ic">${ic}</span><span><b style="font-weight:650">${t}</b><small>${s}</small></span><i>›</i></button>`;
  openSheet(head(iso ? shortDate(iso) : 'What are you adding?') + `<div class="card list" style="margin-top:0">${row('dadd', '💗', later ? 'Plan a date' : 'A date', later ? 'Something for the two of you' : 'With ratings, likes and photos')}${row('mtadd', esc(emo('meet')), 'A meet-up', 'Time together that wasn’t a date, like church or errands')}${row('kadd', esc(emo('event')), 'Something else', 'Exams, interviews, weekly classes, time away, anything')}${iso ? '' : row('jadd2', '🫙', 'A little thing', `Something ${esc(pron(partner()) ? subj(partner()).toLowerCase() : partner())} said or did`)}</div>`, 'addsheet');
}
function viewMeet(id) {
  const m = byId(S.meets, id); if (!m) return; const left = dn(m.date) - dn(today());
  openSheet(head(esc(m.title)) + `<div class="sub">${longDate(m.date)}${m.place ? ` · ${esc(m.place)}` : ''}${left > 0 ? ` · ${inDays(left)}` : ''}</div><div class="facts"><span class="pill">${esc(emo(m.kind || 'meet'))} ${esc(mkName(m.kind))}</span></div>${mapBtn(m)}
   ${m.note ? `<div class="card"><div class="sub">Notes</div><div class="why">${esc(m.note)}</div></div>` : ''}
   ${(m.photos || []).length ? `<div class="pgrid" style="margin-top:14px">${m.photos.map((p, i) => `<button data-act="mpview" data-id="${id}" data-i="${i}" aria-label="Open photo ${i + 1}">${ph(p, m.title)}</button>`).join('')}</div>` : ''}
   ${left >= 0 ? calBtn('meet', id) : ''}
   <div class="row2"><button class="btn ghost sm" data-act="medit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="mdel" data-id="${id}">Delete</button></div>`);
}
let MF = null;
function openMeet(id, iso) {
  const m = id ? byId(S.meets, id) : { date: iso || today(), title: '', place: '', note: '', kind: '' }; if (!m) return; MF = { id, keep: m.kind || '', kind: m.kind || '', auto: !id, photos: (m.photos || []).map(x => ({ id: x })) };
  const seen = new Map(); [...S.meets].sort((a, b) => a.date < b.date ? 1 : -1).forEach(x => { const k = x.title.toLowerCase(); if (!seen.has(k)) seen.set(k, x); });
  openSheet(head(id ? 'Edit meet-up' : 'Log a meet-up') + `<label class="f" style="margin-top:0" for="m-date">When</label><input class="in" type="date" id="m-date" value="${m.date}">${typeHead('meet')}<div class="chips" id="m-kind">${meetChips()}</div><label class="f" for="m-title">What was it?</label><input class="in" id="m-title" value="${esc(m.title)}" placeholder="e.g. Volunteering at church" autocomplete="off">
   ${!id && seen.size ? `<div class="chips" style="margin-top:10px">${[...seen.values()].slice(0, 6).map(x => `<button class="chip" data-act="mfill" data-id="${x.id}">${esc(x.title)}</button>`).join('')}</div>` : ''}
   <label class="f" for="m-place">Where <span class="opt">(optional)</span></label><input class="in" id="m-place" value="${esc(m.place)}" autocomplete="off"><label class="f" for="m-map">Google Maps link <span class="opt">(optional)</span></label>${mapIn('id="m-map"', m.map)}<label class="f" for="m-note">Notes <span class="opt">(optional)</span></label><textarea class="in" id="m-note" rows="2">${esc(m.note)}</textarea><div class="f">Photos <span class="opt">(optional)</span></div><div class="pgrid" id="m-ph"></div><div class="err"></div><button class="btn" id="m-save" data-act="msave">Save</button>`, 'form'); drawMPhotos();
}
const drawMPhotos = () => { const b = $('#m-ph'); b.innerHTML = MF.photos.map((p, i) => `<div class="cell"><button class="full" data-act="mpfirst" data-i="${i}" aria-label="${i ? `Put photo ${i + 1} first` : 'First photo'}">${ph(p.id, 'Photo ' + (i + 1))}</button>${i || MF.photos.length < 2 ? '' : '<span class="cov">First</span>'}<button class="rm" data-act="mprm" data-i="${i}" aria-label="Remove photo ${i + 1}"><span>✕</span></button></div>`).join('') + '<button class="addp" data-act="mpadd">＋ Add<br>photos</button>' + (MF.photos.length > 1 ? '<p class="hint" style="grid-column:1/-1;margin:4px 2px 0">The first one shows in your lists. Tap another to put it first.</p>' : ''); hydrate(b); };
const autoKind = t => pickTypes('meet').find(k => k && t.toLowerCase().includes(mkName(k).toLowerCase())) || ''; // “Church lunch” picks Church by itself
const setMeetKind = v => { MF.kind = v; $$('#m-kind [data-act=mkind]').forEach(b => b.classList.toggle('on', b.dataset.v === v)); };
async function saveMeet() { const date = val('m-date'), title = val('m-title') || (MF.kind ? mkName(MF.kind) : ''); if (!validDate(date)) return setErr('Pick a day.'); if (!title) return setErr('Say what it was.'); const map = readMap(val('m-map')); if (map === null) return setErr(MAPERR); const data = { date, title, map, place: val('m-place'), note: val('m-note'), kind: MF.kind }; data.photos = MF.photos.map(p => p.id); const old = MF.id && byId(S.meets, MF.id), gone = old ? (old.photos || []).filter(x => !data.photos.includes(x)) : [], fresh = MF.photos.filter(p => p.data);
  if (fresh.length) { try { await Store.write(fresh.map(p => [p.id, p.data]), [], 'photos'); } catch (e) { return setErr('Couldn’t save the photos. Your phone may be low on space.'); } }
  if (old) Object.assign(old, data); else S.meets.push({ id: uid(), ...data }); await save('meets'); await dropPhotos(gone); UI.mk = date.slice(0, 7); closeAll(); render(); toast('Saved'); }
let KF = null;
const NEWCHIP = act => `<button class="chip" data-act="${act}" style="border-style:dashed">＋ New type</button>`;
const typeChips = () => pickTypes('', KF.keep).map(v => `<button class="chip ${KF.type === v ? 'on' : ''}" data-act="ktype" data-v="${v}">${esc(emo(v))} ${esc(typeName(v))}</button>`).join('') + NEWCHIP('ktnew');
const meetChips = () => pickTypes('meet', MF.keep).map(v => `<button class="chip ${MF.kind === v ? 'on' : ''}" data-act="mkind" data-v="${v}">${esc(emo(v || 'meet'))} ${esc(mkName(v))}</button>`).join('') + NEWCHIP('mtnew');
const typeHead = (f, opt) => { const w = TYW[f].word; return `<div class="f" style="display:flex;justify-content:space-between;align-items:center"><span>${w[0].toUpperCase() + w.slice(1)}${opt ? ' <span class="opt">(optional)</span>' : ''}</span><button class="link" data-act="tyedit" data-v="${f}">Edit ${w}s</button></div>`; };
const firstType = () => typeOff('event') ? 'other' : 'event';
function openKey(id, iso) {
  const k = id ? byId(S.sched, id) : { title: '', type: firstType(), who: 'her', start: iso || '', end: '', note: '', rep: '', days: [], time: '', till: '' }; if (!k) return; KF = { id, keep: id ? k.type : '', type: k.type, who: k.who, rep: k.rep || '', days: [...(k.days || [])], auto: !id };
  openSheet(head(id ? 'Edit event' : 'Add an event') + `<div class="f" style="margin-top:0">Whose is it?</div><div class="seg" id="k-who">${[['her', partner()], ['me', nameMe()], ['both', 'Both']].map(([v, l]) => `<button class="${k.who === v ? 'on' : ''}" data-act="kwho" data-v="${v}">${esc(l)}</button>`).join('')}</div>
   ${typeHead('')}<div class="chips" id="k-type">${typeChips()}</div>
   <label class="f" for="k-title">What is it?</label><input class="in" id="k-title" value="${esc(k.title)}" placeholder="e.g. Final exam, Statistics lecture" autocomplete="off">
   <div id="k-hw"><label class="tog"><input type="checkbox" id="k-hide" ${k.hide === false ? '' : 'checked'}> Hide the details</label><p class="hint">Home and the calendar lists only say “Private”. Tap it to see what it is.</p></div>
   <div class="f">Repeats</div><div class="seg" id="k-rep">${[['', 'One time'], ['week', 'Every week'], ['week2', 'Every 2 weeks']].map(([v, l]) => `<button class="${KF.rep === v ? 'on' : ''}" data-act="krep" data-v="${v}">${l}</button>`).join('')}</div>
   <div id="k-days"></div>
   <div class="row-e"><div style="flex:1;min-width:0"><label class="f" for="k-start" id="k-ls"></label><input class="in" type="date" id="k-start" value="${k.start}"></div><div style="flex:1;min-width:0"><label class="f" for="k-end" id="k-le"></label><input class="in" type="date" id="k-end" value="${k.end || ''}"></div></div>
   <div class="row-e"><div style="flex:1;min-width:0"><label class="f" for="k-time">From <span class="opt">(optional)</span></label><input class="in" type="time" id="k-time" value="${k.time || ''}"></div><div style="flex:1;min-width:0"><label class="f" for="k-till">To <span class="opt">(optional)</span></label><input class="in" type="time" id="k-till" value="${k.till || ''}"></div></div>
   <label class="f" for="k-note">Notes <span class="opt">(optional)</span></label><textarea class="in" id="k-note" rows="2" placeholder="e.g. Room 3-12, call her after">${esc(k.note)}</textarea><div class="err"></div><button class="btn" data-act="ksave">Save</button>${id && (weekly(k) ? !k.end || k.end >= today() : endOf(k) >= today()) ? calBtn('key', id) : ''}${id ? `<button class="btn danger" data-act="kdel" data-id="${id}">Delete</button>` : ''}`, 'form'); drawKDays();
}
const drawKDays = () => { $('#k-hw').hidden = KF.type !== 'surprise'; const w = !!KF.rep, st = val('k-start'); if (w && KF.auto && validDate(st)) KF.days = [wdOf(st)]; const ws = S.settings.week || 0;
  $('#k-days').innerHTML = w ? `<div class="f">On</div><div class="wdays">${Array.from({ length: 7 }, (_, i) => (i + ws) % 7).map(d => `<button class="${KF.days.includes(d) ? 'on' : ''}" data-act="kday" data-v="${d}" aria-pressed="${KF.days.includes(d)}">${WD[d]}</button>`).join('')}</div>` : ''; $('#k-ls').textContent = w ? 'Starts' : 'First day'; $('#k-le').innerHTML = `${w ? 'Until' : 'Last day'} <span class="opt">(optional)</span>`; };
async function saveKey() {
  const title = val('k-title'), start = val('k-start'), end = val('k-end'), time = val('k-time'), till = val('k-till'), w = !!KF.rep; if (!title) return setErr('Say what it is.'); if (w && !KF.days.length) return setErr('Pick at least one day of the week.'); if (!validDate(start)) return setErr(w ? 'Pick when it starts.' : 'Pick the first day.');
  if (end && (!validDate(end) || end < start)) return setErr(w ? 'It needs to end after it starts.' : 'The last day needs to be after the first.'); if (!w && end && dn(end) - dn(start) > 400) return setErr('That’s more than a year. Check the dates.'); if (till && !time) return setErr('Add a start time too.');
  const old = KF.id && byId(S.sched, KF.id), data = { title, type: KF.type, who: KF.who, start, end: w ? end : end > start ? end : '', note: val('k-note'), hide: $('#k-hide').checked, rep: KF.rep, days: w ? [...KF.days].sort() : [], time, till, skip: w && old ? old.skip || [] : [] }; if (old) Object.assign(old, data); else S.sched.push({ id: uid(), ...data });
  await save('sched'); if (start.slice(0, 7) > curMonth() || !w) UI.mk = start.slice(0, 7); closeAll(); render(); toast('Saved');
}
function viewKeyDay(id, iso) { // one day of something that repeats
  const k = byId(S.sched, id); openSheet(head(esc(k.title)) + `<div class="sub">${shortDate(iso)}${hoursText(k) ? ` · ${hoursText(k)}` : ''}</div><div class="card"><div class="t1">${esc(rangeText(k))}</div><div class="sub">${esc([whoText(k.who), typeName(k.type), k.end ? `Until ${shortDate(k.end)}` : ''].filter(Boolean).join(' · '))}</div>${k.note ? `<div class="why" style="margin-top:8px">${esc(k.note)}</div>` : ''}</div><button class="btn ghost" data-act="kskip" data-id="${id}" data-d="${iso}">Remove just this day</button><button class="btn ghost" style="margin-top:10px" data-act="kall" data-id="${id}">Edit every week</button>`);
}
let NT = '', NTUSE = null; // which list is being edited, and what to do with a new one once it's added
function openNewType(f, use) { NT = f; NTUSE = use || null; const w = TYW[f]; openSheet(head(w.add) + `<div class="row-e"><input class="in emoji" id="nt-e" value="${w.e}" autocomplete="off" aria-label="Emoji"><input class="in" id="nt-n" placeholder="${w.ph}" autocomplete="off" aria-label="Name"></div><div class="err"></div><button class="btn" data-act="ntsave">Add ${w.word}</button>`, 'ntsheet'); setTimeout(() => $('#nt-n')?.focus(), 280); }
async function saveNewType() {
  const name = val('nt-n'), nm = TYW[NT].nm; if (!name) return setErr('Give it a name.'); let k = allTypes(NT).find(x => nm(x).toLowerCase() === name.toLowerCase());
  if (k !== undefined && !typeOff(k)) return setErr('You already have that one.');
  if (k !== undefined) S.settings.off = S.settings.off.filter(x => x !== k); else { k = 't-' + uid(); S.settings.types = [...ownTypes(), { id: k, emoji: oneEmoji(val('nt-e')) || '📌', name, ...(NT ? { for: NT } : {}) }]; }
  await save('settings'); closeSheet($('.ntsheet')); if (NTUSE) await NTUSE(k); drawTypes();
}
function drawTypes() { // the chips in the form, and the list if it's open on top
  if ($('#k-type')) { $('#k-type').innerHTML = typeChips(); $('#k-hw').hidden = KF.type !== 'surprise'; } if ($('#m-kind')) $('#m-kind').innerHTML = meetChips(); if ($('#i-cat')) $('#i-cat').innerHTML = ideaChips(); $$('[data-tags]').forEach(b => { b.innerHTML = catChips(b.dataset.tags, DF.stops[+b.dataset.tags].cat); }); $$('[data-tg]').forEach(b => { b.innerHTML = tagChips(TG[+b.dataset.tg], b.dataset.tg); }); if ($('#ty-list')) $('#ty-list').innerHTML = typeList();
}
const typeUses = k => S.sched.filter(x => x.type === k).length + S.meets.filter(x => x.kind === k).length + S.dates.flatMap(d => [d, ...(d.stops || [])]).filter(x => x.cat === k).length + S.ideas.filter(x => x.cat === k).length + S.plans.flatMap(p => p.steps).filter(x => x.cat === k).length;
function typeList() {
  const { nm, base, word } = TYW[NT], all = allTypes(NT), icon = k => NT === 'cat' ? tagOf(k)[0] : emo(k || 'meet'), row = (k, end) => `<div class="tx" style="cursor:default"><span class="ic sm">${esc(icon(k))}</span><span class="m"><div class="t1">${esc(nm(k))}</div></span>${end}</div>`, off = all.filter(typeOff);
  return `<div class="card list" style="margin-top:0">${all.filter(k => !typeOff(k)).map(k => row(k, k === base ? '<span class="sub">Always here</span>' : `<button class="link" style="color:var(--exp)" data-act="tydel" data-id="${k}" aria-label="Delete ${esc(nm(k))}">Delete</button>`)).join('')}</div>
   ${off.length ? `<div class="dh">Deleted</div><div class="card list">${off.map(k => row(k, `<button class="link" data-act="tyback" data-id="${k}" aria-label="Add back ${esc(nm(k))}">Add back</button>`)).join('')}</div>` : ''}<button class="btn ghost" data-act="tynew">＋ New ${word}</button>`;
}
function openTypes(f) { NT = f; openSheet(head(TYW[f].title) + `<div id="ty-list">${typeList()}</div>`, 'tysheet'); }
async function delType(k) {
  const n = typeUses(k), own = ownTypes().some(x => x.id === k); if (!await ask(`Delete “${TYW[NT].nm(k)}”?`, n ? `${pl(n, 'entry').replace('entrys', 'entries')} already ${n === 1 ? 'uses' : 'use'} it and will stay as ${n === 1 ? 'it is' : 'they are'}. You just won’t be able to pick it for new ones.` : 'You won’t be able to pick it any more.', 'Delete', true)) return;
  if (own && !n) S.settings.types = ownTypes().filter(x => x.id !== k); else S.settings.off = [...(S.settings.off || []), k];
  if (KF && KF.type === k && KF.keep !== k) KF.type = firstType(); if (MF && MF.kind === k && MF.keep !== k) MF.kind = ''; if (IF && IF.cat === k && IF.keep !== k) IF.cat = typeOff('food') ? 'other' : 'food'; if (DF && own && !n) DF.stops.forEach(x => { if (x.cat === k) x.cat = ''; }); await save('settings'); drawTypes();
}

/* ---------- recaps: a look back at a month ("2026-11") or a year ("2026") ---------- */
const RCAT = { food: 'Food', out: 'Outdoors', act: 'Activities', home: 'Staying in', trip: 'Trips', other: 'Other' };
/* Everything done on a date: each stop, or the date itself. x is the saved thing, so a tag can be put straight on it. */
const itemsOf = d => { const L = stopsOf(d); return L.length > 1 ? L.map((x, i) => ({ d, x, i, title: x.title, cat: catOf(x) })) : [{ d, x: d, i: 0, title: d.title, cat: catOf(d, true) }]; };
const actsOf = L => L.flatMap(d => itemsOf(d).map(o => ({ title: o.title, place: o.x.place, rating: o.x.rating, date: d.date, cat: o.cat })));
const untagged = () => S.dates.filter(d => d.date <= today() && !(d.planned && !d.reviewed)).sort((a, b) => a.date < b.date ? 1 : -1).flatMap(itemsOf).filter(o => !o.cat);
const tally = L => { const m = new Map(); L.forEach(x => { const k = x.trim().toLowerCase(); if (k) m.set(k, { n: (m.get(k)?.n || 0) + 1, t: m.get(k)?.t || x.trim() }); }); return [...m.values()].sort((a, b) => b.n - a.n); };
const times = n => n === 2 ? 'twice' : `${n} times`;
function kindsOf(A) { return allTypes('cat').map(k => ({ k, e: tagOf(k)[0], l: RCAT[k] || tagOf(k)[1], n: A.filter(a => a.cat === k).length })).filter(k => k.n).sort((a, b) => (a.k === 'other') - (b.k === 'other') || b.n - a.n); } // only what's been tagged
function recap(per) {
  const yr = per.length === 4, t = today(), L = S.dates.filter(d => d.date.startsWith(per) && d.date <= t && !(d.date === t && d.planned && !d.reviewed)).sort((a, b) => a.date < b.date ? -1 : 1), A = actsOf(L), prev = yr ? String(per - 1) : shiftMonth(per, -1);
  const P = S.dates.filter(d => d.date.startsWith(prev)), name = yr ? per : MONTH[+per.slice(5) - 1], rated = L.filter(d => d.rating), best = [...rated].sort((a, b) => b.rating - a.rating || (b.photos.length > 0) - (a.photos.length > 0) || (a.date < b.date ? 1 : -1))[0];
  const days = new Set(L.map(d => d.date)).size, kinds = kindsOf(A), F = [], add = (e, big, sub) => F.push({ e, big, sub });
  const places = tally(A.map(a => a.place || '').filter(x => !HOMEY.test(x.trim()))), again = tally(A.map(a => a.title)), wd = Array(7).fill(0); L.forEach(d => wd[wdOf(d.date)]++);
  if (kinds.length && kinds[0].k !== 'other' && (kinds[0].n > 1 || A.length === 1)) { const top = kinds.filter(k => k.n === kinds[0].n && k.k !== 'other'); add(top[0].e, top.length > 1 ? andList(top.slice(0, 2).map(k => k.l)).replace(/ and (\w)/, (m, c) => ' and ' + c.toLowerCase()) : top[0].l, `What we did most, ${kinds[0].n === 1 ? 'once' : times(kinds[0].n)}${top.length > 1 ? ' each' : ''}`); }
  const most = F[0] && F[0].big;
  if (again[0] && again[0].n > 1) add('🔁', again[0].t, `We did this ${times(again[0].n)}`);
  const mtd = [...metDays(per)], onlyMet = mtd.filter(d => !L.some(x => x.date === d)).length; if (onlyMet) add(emo('meet'), `Met on ${pl(mtd.length, 'day')}`, `${days} ${days === 1 ? 'was a date' : 'were dates'}, ${onlyMet} ${onlyMet === 1 ? 'was' : 'were'} just time together`);
  if (places[0] && places[0].n > 1) add('📍', places[0].t, `Our most visited place, ${times(places[0].n)}`);
  const before = new Set(actsOf(S.dates.filter(d => d.date < (L[0] ? L[0].date : t))).map(a => (a.place || '').trim().toLowerCase())), fresh = places.filter(p => !before.has(p.t.toLowerCase()));
  if (before.size && fresh.length) add('🆕', pl(fresh.length, 'new place'), fresh.length < 4 ? andList(fresh.map(p => p.t)) : 'Places we’d never been together before');
  const mw = Math.max(...wd); if (L.length > 2 && mw > 1 && wd.filter(n => n === mw).length === 1) add('🗓️', ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][wd.indexOf(mw)], `Our favourite day for dates, ${mw} of ${L.length}`);
  if (yr) {
    const M = Array.from({ length: 12 }, (_, i) => L.filter(d => +d.date.slice(5, 7) === i + 1)), mx = Math.max(...M.map(m => m.length)), bi = M.map(m => m.length).indexOf(mx); if (L.length > 2 && mx > 1) add('🔥', MONTH[bi], `Our busiest month, with ${pl(mx, 'date')}`);
    const R = M.map((m, i) => ({ i, a: m.filter(d => d.rating).length > 1 ? avg(m) : 0 })).sort((a, b) => b.a - a.a)[0]; if (R.a) add('🏆', MONTH[R.i], `Our best rated month, at ${R.a} out of 5`);
    const W = [...new Set(L.map(d => Math.floor((dn(d.date) + 3) / 7)))]; let run = 1, top = 1; W.forEach((w, i) => { if (i) { run = w === W[i - 1] + 1 ? run + 1 : 1; top = Math.max(top, run); } }); if (top > 2) add('⚡', `${top} weeks in a row`, 'Our longest run of weekly dates');
  }
  const ph0 = L.reduce((a, d) => a + d.photos.length, 0); if (ph0) add('📸', pl(ph0, 'photo'), 'Saved from our dates');
  const ci = S.checks.filter(c => c.counts && c.date.startsWith(per)).length; if (ci) add('📩', pl(ci, 'check-in'), 'Good talks we made time for');
  const jn = S.jar.filter(j => j.date.startsWith(per)).length; if (jn) add('🫙', pl(jn, 'little thing'), 'Saved in the jar');
  const gifts = S.wish.filter(w => w.status === 'given' && (w.givenOn || '').startsWith(per)).length; if (gifts) add('🎁', `${pl(gifts, 'gift')} given`, 'From the wishlist');
  return { per, yr, name, most, L, A, days, avg: avg(L), best, F, kinds, stops: A.length, diff: P.length ? L.length - P.length : null, prevName: yr ? prev : MONTH[+prev.slice(5) - 1], open: yr ? per === t.slice(0, 4) : per === t.slice(0, 7) };
}
const recapPeriods = () => { const t = today(), M = [...new Set(S.dates.filter(d => d.date <= t).map(d => d.date.slice(0, 7)))].sort().reverse(); return { M, Y: [...new Set(M.map(m => m.slice(0, 4)))] }; };
/* Home: last month's card stays until you close it or the month ends; the year's card comes up in January */
function recapCards() {
  const mk = curMonth(), pm = shiftMonth(mk, -1), py = String(+mk.slice(0, 4) - 1), out = [], s = S.settings, card = R => `<div class="card insight"><button data-act="recap" data-v="${R.per}"><span class="e">${R.yr ? '🎆' : '🎞️'}</span><span><b>Our ${R.name} in review</b><small>${esc([`${pl(R.L.length, 'date')}${R.avg ? `, ${R.avg} out of 5` : ''}`, R.best ? `Best one: ${R.best.title}` : ''].filter(Boolean).join(' · '))}</small></span></button><button class="ix" data-act="recapx" data-v="${R.per}" aria-label="Close">✕</button></div>`;
  if (mk.endsWith('-01') && s.recapY !== py) { const R = recap(py); if (R.L.length) out.push(card(R)); }
  if (s.recapM !== pm) { const R = recap(pm); if (R.L.length) out.push(card(R)); }
  return out.join('');
}
function tagCard() {
  const U = untagged(); if (!U.length) return ''; const n = U.length, names = U.slice(0, 2).map(o => o.title);
  return `<div class="banner"><div class="bt"><b>${n === 1 ? '1 thing isn’t tagged yet' : `${n} things aren’t tagged yet`}</b>${esc(n > 2 ? `${names.join(', ')} and ${n - 2} more` : andList(names))}. Tag ${n === 1 ? 'it' : 'them'} to count ${n === 1 ? 'it' : 'them'} in your recaps.<div class="acts"><button data-act="tagall">${n === 1 ? 'Tag it' : 'Tag them'}</button></div></div></div>`;
}
let TG = [];
const tagChips = (o, n) => tagRow(o.cat, 'tagset', n);
function openTags() { // tagged ones stay in the list until it's closed, so a slip is easy to fix
  TG = untagged(); if (!TG.length) return toast('Everything is tagged'); openSheet(head('What was it?') + `<p class="hint" style="margin:0 2px">Saved as you tap. If nothing fits, use Other.</p>${TG.map((o, n) => `<div class="card"><div class="t1">${esc(o.title)}</div><div class="sub">${esc([shortDate(o.d.date), o.x.place].filter(Boolean).join(' · '))}</div><div class="chips tags" style="margin-top:10px" data-tg="${n}">${tagChips(o, n)}</div></div>`).join('')}<button class="btn" data-act="close">Done</button>`, 'tagsheet');
}
async function putTag(n, v) { const o = TG[n]; o.cat = o.x.cat = o.cat === v ? '' : v; $(`[data-tg="${n}"]`).innerHTML = tagChips(o, n); await save('dates', 'plans'); render(); }
const setTag = el => putTag(+el.dataset.i, el.dataset.v);
function openRecap(per) {
  const R = recap(per); if (!R.L.length) return toast('No dates to look back on yet');
  const pics = R.yr ? Array.from({ length: 12 }, (_, i) => favOf(`${per}-${pad(i + 1)}`)).filter(Boolean) : [...new Set([favOf(per), ...(R.best ? R.best.photos : []), ...R.L.flatMap(d => d.photos)].filter(Boolean))].slice(0, 6), mx = R.yr ? Math.max(...Array.from({ length: 12 }, (_, i) => R.L.filter(d => +d.date.slice(5, 7) === i + 1).length)) : 0;
  const cmp = R.diff === null || R.open ? '' : R.diff === 0 ? `Same as ${R.prevName}` : `${Math.abs(R.diff)} ${R.diff > 0 ? 'more' : 'fewer'} than ${R.prevName}`;
  openSheet(head(`Our ${R.name}${R.open ? ' so far' : ''}`) + `<div class="rhero"><div><b>${R.L.length}</b><span>${R.L.length === 1 ? 'Date' : 'Dates'}</span></div><div><b>${R.avg || '–'}</b><span>Average rating</span></div><div><b>${R.stops}</b><span>${R.stops === 1 ? 'Thing' : 'Things'} we did</span></div></div>${cmp ? `<p class="hint" style="text-align:center;margin-top:8px">${cmp}</p>` : ''}
   ${pics.length ? `<div class="pgrid" style="margin-top:14px">${pics.slice(0, pics.length > 3 && pics.length < 6 ? 3 : 12).map(p => `<span class="cell">${ph(p)}</span>`).join('')}</div>` : ''}
   ${R.best ? `<button class="card rbest" data-act="dopen" data-id="${R.best.id}"><small>Our best date</small><b>${esc(R.best.title)}</b><span class="sub">${shortDate(R.best.date)}${R.best.place ? ` · ${esc(R.best.place)}` : ''}</span><span style="display:flex;gap:8px;align-items:center;margin-top:4px">${hearts(R.best.rating)}<b style="font-size:14px">${R.best.rating}</b></span></button>` : ''}
   ${R.F.length ? `<div class="facts2">${R.F.slice(0, R.yr ? 10 : 6).map(f => `<div><span>${esc(f.e)}</span><b>${esc(f.big)}</b><small>${esc(f.sub)}</small></div>`).join('')}</div>` : ''}
   ${(p => { const L = R.L.filter(d => dateSpend(d).n), who = spendWho(p); return p.sum ? `<div class="card"><h3>What we spent</h3><div class="spend"><div><b>${costText(Math.round(p.sum))}</b><span>For both</span></div><div><b>${costText(Math.round(p.each))}</b><span>Per person</span></div>${L.length > 1 ? `<div><b>${costText(Math.round(p.sum / L.length))}</b><span>Per date</span></div>` : ''}</div>${who ? `<div class="sub" style="margin-top:8px">${esc(who)}</div>` : ''}${L.length < R.L.length ? `<div class="sub" style="margin-top:4px">From the ${pl(L.length, 'date')} with a cost, out of ${R.L.length}</div>` : ''}</div>` : ''; })(spendOf(R.L.flatMap(d => itemsOf(d).map(o => o.x))))}
   ${R.yr ? `<div class="card"><h3>Month by month</h3><div class="mbars">${Array.from({ length: 12 }, (_, i) => { const n = R.L.filter(d => +d.date.slice(5, 7) === i + 1).length; return `<div aria-label="${MONTH[i]}: ${pl(n, 'date')}"><small>${n || ''}</small><i style="height:${n ? Math.max(6, n / mx * 80) : 2}px"></i><span>${MON[i][0]}</span></div>`; }).join('')}</div></div>` : ''}
   ${(n => n ? `<p class="hint" style="margin-top:14px">${n === 1 ? '1 thing isn’t tagged yet, so it isn’t' : `${n} things aren’t tagged yet, so they aren’t`} counted by type. <button class="link" style="padding:0" data-act="tagall">Tag ${n === 1 ? 'it' : 'them'}</button></p>` : '')(untagged().filter(o => o.d.date.startsWith(per)).length)}
   ${R.kinds.length > 1 ? `<div class="card"><h3>What we got up to</h3>${R.kinds.map(k => `<div class="gap k"><span>${esc(k.e)} ${esc(k.l)}</span><div><i style="width:${Math.round(k.n / Math.max(...R.kinds.map(x => x.n)) * 100)}%"></i></div><b>${k.n}</b></div>`).join('')}</div>` : ''}
   ${R.yr ? '' : `<div class="dh">Everything we did</div><div class="card list">${R.L.map(dateRow).join('')}</div>`}`);
}
function vRecaps() {
  const { M, Y } = recapPeriods(), row = per => { const R = recap(per); return `<button class="tx" data-act="recap" data-v="${per}"><span class="ic">${R.yr ? '🎆' : R.L.some(d => d.photos.length) ? ph(favOf(per) || R.L.find(d => d.photos.length).photos[0]) : '💗'}</span><span class="m"><div class="t1">${R.name}${R.open ? ' so far' : ''}</div><div class="t2">${pl(R.L.length, 'date')}${R.L.length > 1 && R.most ? ' · Mostly ' + esc(R.most.toLowerCase()) : R.best ? ' · ' + esc(R.best.title) : ''}</div></span>${R.avg ? hearts(R.avg) : ''}</button>`; };
  return `<h1 style="margin-top:0">Recaps</h1><div class="sub">A look back at every month and year. Last month’s also pops up on Home when a new month starts.</div>${Y.length ? Y.map(y => `<h2 class="yr">${y}</h2><div class="card list">${row(y)}${M.filter(m => m.startsWith(y)).map(row).join('')}</div>`).join('') : '<div class="empty">Log a few dates and your first recap will appear here.</div>'}`;
}

/* ---------- add to the phone's calendar ----------
   Makes a small calendar file on this phone and hands it to the phone's own Calendar. Nothing goes online. */
const calEsc = t => String(t || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
function calFold(line) { // calendar files want lines of at most 75 bytes, without cutting a character in half
  const out = []; let cur = '', n = 0; for (const c of line) { const b = enc.encode(c).length; if (n + b > 73) { out.push(cur); cur = ' '; n = 1; } cur += c; n += b; } return [...out, cur].join('\r\n');
}
const calDay = iso => iso.replace(/-/g, ''), calTime = (iso, t) => `${calDay(iso)}T${t.replace(':', '')}00`;
const calLater = (iso, t, mins) => { const [h, m] = t.split(':').map(Number), x = h * 60 + m + mins; return [addDays(iso, Math.floor(x / 1440)), `${pad(Math.floor(x % 1440 / 60))}:${pad(x % 60)}`]; };
const lastDays = d => d < 29 ? `BYMONTHDAY=${d}` : `BYMONTHDAY=${[28, 29, 30, 31].filter(x => x <= d).join(',')};BYSETPOS=-1`; // short months use their last day, same as the app
/* what goes in the calendar: { name, start, end, time, till, tillOn, rule, skip, place, note, when, hide } */
const CALOF = {
  date: id => { const d = byId(S.dates, id), L = stopsOf(d), T = L.map(x => x.time).filter(Boolean).sort(), p = planOf(d), z = T.length ? calLater(d.date, T[T.length - 1], 90) : [];
    return { name: `Date: ${d.title}`, start: d.date, time: T[0] || '', till: z[1] || '', tillOn: z[0], place: d.place, note: p ? planText(p) : d.map || '' }; },
  meet: id => { const m = byId(S.meets, id); return { name: m.title, start: m.date, place: m.place, note: [m.note, m.map].filter(Boolean).join('\n') }; },
  day: id => { const e = events().find(x => x.id === id), n = nextOf(e), [, m, d] = parts(e.date); return { name: e.name, start: n.date, when: evTitle(e, n), rule: e.rep === 'year' ? `FREQ=YEARLY;BYMONTH=${m};${m === 2 && d === 29 ? 'BYMONTHDAY=-1' : `BYMONTHDAY=${d}`}` : e.rep === 'month' ? `FREQ=MONTHLY;${lastDays(d)}` : '', reps: { year: 'Every year', month: 'Every month' }[e.rep] }; },
  key: id => { const k = byId(S.sched, id), who = k.who === 'her' ? `${partner()}: ` : '', w = weekly(k); let start = k.start; if (w) while (!isOn({ ...k, skip: [], end: '' }, start)) start = addDays(start, 1);
    return { name: who + k.title, start, end: w ? '' : k.end, time: k.time, till: k.till, note: k.note, hide: secret(k), skip: w ? (k.skip || []) : [], reps: w ? rangeText({ ...k, time: '' }) : '', rule: w ? `FREQ=WEEKLY;INTERVAL=${k.rep === 'week2' ? 2 : 1};WKST=MO;BYDAY=${k.days.map(d => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join(',')}${k.end ? `;UNTIL=${calDay(k.end)}${k.time ? 'T235959' : ''}` : ''}` : '' }; },
  check: () => ({ name: `Check-in with ${obj(partner())}`, start: nextCheck() })
};
const CALAL = t => t ? [['', 'No alert'], ['-PT0S', 'When it starts'], ['-PT30M', '30 minutes before'], ['-PT1H', '1 hour before'], ['-PT2H', '2 hours before'], ['-P1D', '1 day before'], ['-P7D', '1 week before']] : [['', 'No alert'], ['PT9H', 'On the day, 9 am'], ['-PT15H', 'The day before, 9 am'], ['-PT63H', '3 days before, 9 am'], ['-PT159H', '1 week before, 9 am']];
function calFile(c) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chagi//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${uid()}@chagi`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `SUMMARY:${calEsc(c.name)}`];
  if (c.time) { const last = c.end && c.end > c.start ? c.end : c.start; let e = c.till ? [c.tillOn || (last === c.start && c.till <= c.time ? addDays(last, 1) : last), c.till] : last > c.start ? [last, c.time] : calLater(c.start, c.time, 60); L.push(`DTSTART:${calTime(c.start, c.time)}`, `DTEND:${calTime(...e)}`); }
  else L.push(`DTSTART;VALUE=DATE:${calDay(c.start)}`, `DTEND;VALUE=DATE:${calDay(addDays(c.end && c.end > c.start ? c.end : c.start, 1))}`);
  if (c.rule) L.push(`RRULE:${c.rule}`); (c.skip || []).forEach(d => L.push(c.time ? `EXDATE:${calTime(d, c.time)}` : `EXDATE;VALUE=DATE:${calDay(d)}`));
  if (c.place) L.push(`LOCATION:${calEsc(c.place)}`); if (c.note) L.push(`DESCRIPTION:${calEsc(c.note)}`);
  [c.alert, c.alert2].filter(Boolean).forEach(a => L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${calEsc(c.name)}`, `TRIGGER:${a}`, 'END:VALARM'));
  return [...L, 'END:VEVENT', 'END:VCALENDAR'].map(calFold).join('\r\n') + '\r\n';
}
const calBtn = (kind, id = '') => `<button class="btn ghost" style="margin-top:10px" data-act="cal" data-v="${kind}" data-id="${esc(id)}">🔔 Add to iPhone Calendar</button>`;
let CL = null;
function openCal(kind, id) {
  const c = CALOF[kind](id); if (!c || !c.start) return; CL = c; const al = (n, on) => `<select class="in" id="${n}">${CALAL(c.time).map(([v, l]) => `<option value="${v}" ${v === on ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  openSheet(head('Add to Calendar') + `<div class="card" style="margin-top:0"><div class="t1" style="font-size:17px">${esc(c.reps || longDate(c.start))}</div><div class="sub">${esc([c.reps ? `Next on ${shortDate(c.start)}` : WD[wdOf(c.start)], c.end && c.end > c.start ? `Until ${shortDate(c.end)}` : '', c.time ? time12(c.time) : 'All day'].filter(Boolean).join(' · '))}</div></div>
   <div id="cl-nw"><label class="f" for="cl-n">Name in your calendar</label><input class="in" id="cl-n" value="${esc(c.name)}" autocomplete="off"></div>
   <label class="tog"><input type="checkbox" id="cl-hide" ${c.hide ? 'checked' : ''}> Keep it private</label><p class="hint">Only says “Private”, with no place or notes. Alerts can show on your lock screen.</p>
   <label class="f" for="cl-a">Remind me</label>${al('cl-a', c.time ? '-PT1H' : 'PT9H')}<label class="f" for="cl-b">Remind me again <span class="opt">(optional)</span></label>${al('cl-b', c.rule && !c.time ? '-PT159H' : '')}
   <div class="err"></div><button class="btn" data-act="calgo">Open in Calendar</button>
   <p class="hint" style="margin-top:14px">Pick a calendar only you can see if it’s a secret. If you change this in 자기 later, change it in Calendar too.</p>`, 'calsheet'); calHide();
}
const calHide = () => { $('#cl-nw').hidden = $('#cl-hide').checked; };
function calText() { const hide = $('#cl-hide').checked, a = val('cl-a'), b = val('cl-b'); return calFile({ ...CL, name: hide ? 'Private' : val('cl-n') || CL.name, place: hide ? '' : CL.place, note: hide ? '' : CL.note, alert: a, alert2: b === a ? '' : b }); }
const calBlob = () => new Blob([calText()], { type: 'text/calendar;charset=utf-8' });
function calGo() { // straight from the tap, or the iPhone ignores it
  if (DEMO) return toast('This works in the real app, not in this preview');
  if (isIOS) { const u = URL.createObjectURL(calBlob()); setTimeout(() => URL.revokeObjectURL(u), 120000); location.href = u; } else dl(calBlob(), 'event.ics');
}

/* ---------- our places: everywhere you've been, worked out from your dates and meet-ups ---------- */
const placeKey = t => (t || '').trim().toLowerCase();
function ourPlaces() {
  const m = new Map(), t = today(), put = o => { const k = placeKey(o.place); if (!k || HOMEY.test(o.place.trim())) return; if (!m.has(k)) m.set(k, { k, name: o.place.trim(), map: '', all: [] }); const p = m.get(k); if (!p.map) p.map = safeUrl(o.map); p.all.push(o); };
  S.dates.filter(d => d.date <= t && !(d.date === t && d.planned && !d.reviewed)).forEach(d => { const L = itemsOf(d); L.forEach(({ x, title, cat }) => put({ place: x.place, map: x.map, title, cat, rating: x.rating || 0, liked: x.liked, disliked: x.disliked, date: d.date, id: d.id, act: 'dopen', pics: L.length === 1 ? d.photos : picsOf(d, x) })); });
  S.meets.filter(x => x.date <= t).forEach(x => put({ place: x.place, map: x.map, title: x.title, cat: '', rating: 0, date: x.date, id: x.id, act: 'mopen', kind: x.kind || 'meet', pics: x.photos || [] }));
  return [...m.values()].map(p => { p.all.sort((a, b) => a.date < b.date ? 1 : -1); const c = {}; p.all.forEach(o => { if (o.cat) c[o.cat] = (c[o.cat] || 0) + 1; }); const nm = {}; p.all.forEach(o => { const n = o.place.trim(); nm[n] = (nm[n] || 0) + 1; }); const name = Object.keys(nm).sort((a, b) => nm[b] - nm[a] || (b.match(/\p{Lu}/gu) || []).length - (a.match(/\p{Lu}/gu) || []).length)[0]; return { ...p, name, visits: new Set(p.all.map(o => o.date)).size, last: p.all[0].date, avg: dayRating(p.all), cats: Object.keys(c).sort((a, b) => c[b] - c[a]), pic: p.all.flatMap(o => o.pics)[0] || '', again: (S.settings.again || {})[p.k] || '' }; });
}
const PLSORT = { last: ['Latest', (a, b) => a.last < b.last ? 1 : a.last > b.last ? -1 : 0], best: ['Best rated', (a, b) => b.avg - a.avg || b.visits - a.visits], most: ['Most visited', (a, b) => b.visits - a.visits || (a.last < b.last ? 1 : -1)] };
const AGAIN = { yes: ['🔁', 'Go again'], no: ['🙅', 'Not again'] };
const placeIcon = p => p.pic ? ph(p.pic) : p.cats[0] ? esc(tagOf(p.cats[0])[0]) : p.all[0].kind ? esc(emo(p.all[0].kind)) : '📍';
function vPlaces() {
  const P = ourPlaces(), by = PLSORT[UI.plsort] ? UI.plsort : 'last', used = allTypes('cat').filter(k => P.some(p => p.cats.includes(k))), opts = [['', 'All'], ...Object.entries(AGAIN).filter(([k]) => P.some(p => p.again === k)).map(([k, v]) => [k, v.join(' ')]), ...(used.length > 1 ? used.map(k => ['c-' + k, catText(k)]) : [])]; if (!opts.some(o => o[0] === UI.plf)) UI.plf = '';
  const f = UI.plf, L = P.filter(p => !f || (f.startsWith('c-') ? p.cats.includes(f.slice(2)) : p.again === f)).sort(PLSORT[by][1]);
  const row = p => `<button class="tx" data-act="plopen" data-id="${esc(p.k)}"><span class="ic">${placeIcon(p)}</span><span class="m"><div class="t1">${esc(p.name)}</div><div class="t2">${esc([pl(p.visits, 'visit'), `Last ${shortDate(p.last).split(' ').slice(1).join(' ')}`].join(' · '))}</div></span><span class="r">${p.avg ? hearts(p.avg) : ''}${p.again ? `<div style="font-size:14px;margin-top:3px" aria-label="${AGAIN[p.again][1]}">${AGAIN[p.again][0]}</div>` : ''}</span></button>`;
  return `<h1 style="margin-top:0">Our places</h1><div class="sub">${P.length ? `${pl(P.length, 'place')} we’ve been to together` : 'Everywhere we’ve been together'}</div>
  ${P.length ? `<div class="seg" style="margin-top:14px">${Object.entries(PLSORT).map(([k, v]) => `<button class="${by === k ? 'on' : ''}" data-act="plsort" data-v="${k}">${v[0]}</button>`).join('')}</div>${opts.length > 1 ? `<div class="chips filt">${opts.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="plf" data-v="${k}">${esc(l)}</button>`).join('')}</div>` : ''}<div class="card list">${L.map(row).join('')}</div>` : '<div class="empty">Fill in “Where” when you log a date or meet-up, and the place shows up here.</div>'}`;
}
const againSeg = p => Object.entries(AGAIN).map(([k, v]) => `<button class="${p.again === k ? 'on' : ''}" data-act="plagain" data-id="${esc(p.k)}" data-v="${k}" aria-pressed="${p.again === k}">${v.join(' ')}</button>`).join('');
function viewPlace(k) {
  const p = ourPlaces().find(x => x.k === k); if (!p) return; const pics = [...new Set(p.all.flatMap(o => o.pics))].slice(0, 9), rated = p.all.filter(o => o.rating).length, words = (key, t, c) => { const W = p.all.filter(o => o[key]); return W.length ? `<div class="card" style="${c}"><b style="font-size:14px">${t}</b>${W.slice(0, 5).map(o => `<div class="why"><small>${shortDate(o.date)}</small>${esc(o[key])}</div>`).join('')}</div>` : ''; };
  openSheet(head(esc(p.name)) + `<div class="sub">${pl(p.visits, 'visit')} · ${p.visits > 1 ? `First ${shortDate(p.all[p.all.length - 1].date)}` : shortDate(p.last)}</div>${p.avg ? `<div style="margin-top:10px;display:flex;align-items:center;gap:10px"><span style="zoom:1.5">${hearts(p.avg)}</span><b style="font-size:18px">${p.avg}</b>${rated > 1 ? `<span class="sub">Average of ${pl(rated, 'rating')}</span>` : ''}</div>` : ''}${p.cats.length ? `<div class="facts">${p.cats.map(c => `<span class="pill">${esc(catText(c))}</span>`).join('')}</div>` : ''}
   <div class="f">Would we go back?</div><div class="seg" id="pl-ag">${againSeg(p)}</div>${mapBtn({ place: p.name, map: p.map })}
   ${pics.length ? `<div class="strip">${pics.map(x => `<button data-act="${p.all.find(o => o.pics.includes(x)).act}" data-id="${p.all.find(o => o.pics.includes(x)).id}" aria-label="Photo from ${esc(p.name)}">${ph(x)}</button>`).join('')}</div>` : ''}
   ${words('liked', 'What we liked', 'background:var(--inc-bg);border-color:#C3CEDD')}${words('disliked', 'What we didn’t like', 'background:var(--exp-bg);border-color:#F1CDC9')}
   <div class="dh">What we did here</div><div class="card list">${p.all.map(o => `<button class="tx" data-act="${o.act}" data-id="${o.id}"><span class="ic">${o.pics[0] ? ph(o.pics[0]) : o.kind ? esc(emo(o.kind)) : o.cat ? esc(tagOf(o.cat)[0]) : '💗'}</span><span class="m"><div class="t1">${esc(o.title)}</div><div class="t2">${shortDate(o.date)}</div></span>${o.rating ? hearts(o.rating) : ''}</button>`).join('')}</div>
   <button class="btn" data-act="plplan" data-id="${esc(k)}">Plan a date here</button><button class="btn ghost" style="margin-top:10px" data-act="plname" data-id="${esc(k)}">Rename this place</button>`);
}
async function setAgain(k, v) { const a = { ...(S.settings.again || {}) }; if (a[k] === v) delete a[k]; else a[k] = v; S.settings.again = a; await save('settings'); const p = ourPlaces().find(x => x.k === k), b = $('#pl-ag'); if (p && b) b.innerHTML = againSeg(p); render(); }
async function renamePlace(k) { // everywhere it's used, so two spellings of one place can be joined
  const p = ourPlaces().find(x => x.k === k); if (!p) return; const name = ((await askText('Rename this place', 'It changes in every date, meet-up, idea and plan that uses it.', { ok: 'Rename', value: p.name })) || '').trim(); if (!name || name === p.name) return;
  const n = placeKey(name), other = n !== k && ourPlaces().find(x => x.k === n); if (other && !await ask(`Join it with “${other.name}”?`, 'You already have that place, so their visits will be counted together. This can’t be undone.', 'Join them')) return;
  const to = other ? other.name : name, fix = x => { if (placeKey(x.place) === k) x.place = to; }, joined = L => [...new Set(L.map(x => x.place).filter(Boolean))].join(', ');
  S.plans.forEach(x => x.steps.forEach(fix)); S.ideas.forEach(fix); S.meets.forEach(fix); S.dates.forEach(d => { (d.stops || []).forEach(fix); const L = stopsOf(d); if (L.length > 1) d.place = joined(L); else fix(d); });
  const a = { ...(S.settings.again || {}) }; if (n !== k) { if (a[k] && !a[n]) a[n] = a[k]; delete a[k]; } S.settings.again = a; await save('dates', 'meets', 'ideas', 'plans', 'settings'); closeAll(); render(); toast(other ? 'Joined together' : 'Renamed'); after(() => viewPlace(n));
}

/* ---------- gift nudge: 30, 14 and 7 days before her birthday, your anniversary, or any yearly date you turn it on for ---------- */
const plainQ = t => t.toLowerCase().replace(/[’‘]/g, "'");
const giftGuess = (name, kind) => kind === 'bday' && plainQ(name).startsWith(plainQ(pos(partner()))); // her own birthday is on unless you turn it off
const giftOn = ev => ev.auto ? ev.kind === 'ann' && S.settings.giftAnn !== false : ev.rep === 'year' && (ev.gift ?? giftGuess(ev.name, ev.kind));
const evWords = (ev, n) => isAnn(ev) && n.nth ? `your ${ord(n.nth)} ${ev.name.replace(/^our /i, '').toLowerCase()}` : ev.kind === 'ann' ? `your ${evTitle(ev, n)}` : evTitle(ev, n).replace(/^(Her|His) /, m => m.toLowerCase());
function giftDue() {
  return events().filter(giftOn).map(ev => { const n = nextOf(ev), stage = n.left > 14 ? 30 : n.left > 7 ? 14 : 7, W = S.wish.filter(w => w.occ === ev.id && (w.status === 'open' || w.status === 'bought' || (w.status === 'given' && dn(n.date) - dn(w.givenOn) < 60)));
    return { ev, n, tag: `${n.date}:${stage}`, picked: W, buy: W.length && W.every(w => w.status === 'open') ? W : null }; })
    .filter(g => g.n.left > 0 && g.n.left <= 30 && (g.ev.kind !== 'ann' || g.n.nth > 0) && (!g.picked.length || (g.buy && g.n.left <= 14)) && (S.settings.giftx || {})[g.ev.id] !== g.tag).sort((a, b) => a.n.left - b.n.left);
}
const giftCards = () => giftDue().slice(0, 2).map(g => { const w = esc(evWords(g.ev, g.n)), when = `${inDays(g.n.left)} · ${shortDate(g.n.date)}`, id = esc(g.ev.id), any = S.wish.some(x => x.status === 'open' || x.status === 'bought');
  return `<div class="banner"><div class="bt"><b>${esc(g.ev.emoji)} ${g.buy ? `Bought the gift for ${w}?` : `Gift idea for ${w}?`}</b>${when}. ${g.buy ? `You picked ${esc(andList(g.buy.slice(0, 2).map(x => x.name)))}, but ${g.buy.length === 1 ? 'it isn’t' : 'they aren’t'} marked as bought.` : 'Nothing on the wishlist is picked for it yet.'}<div class="acts">${g.buy ? `<button data-act="wopen" data-id="${g.buy[0].id}">Open it</button>` : `${any ? `<button data-act="gpick" data-id="${id}">Pick one</button>` : ''}<button ${any ? 'class="g"' : ''} data-act="gadd" data-id="${id}">Add an idea</button>`}<button class="g" data-act="gx" data-id="${id}" data-v="${g.tag}">Not now</button></div></div></div>`; }).join('');
function openGiftPick(id) {
  const ev = events().find(e => e.id === id), L = S.wish.filter(w => w.status === 'open' || w.status === 'bought'); if (!ev) return;
  openSheet(head(`For ${esc(evWords(ev, nextOf(ev)))}`) + `<p class="hint" style="margin:0 2px 10px">Tap the one you’d like to give.</p><div class="card list" style="margin-top:0">${L.map(w => `<button class="tx" data-act="gset" data-id="${w.id}" data-v="${esc(id)}"><span class="ic">${w.photo ? `<img src="${esc(w.photo)}" alt="">` : WKIND[w.kind][0]}</span><span class="m"><div class="t1">${esc(w.name)}</div><div class="t2">${esc([w.price ? money(w.paid || w.price) : '', w.status === 'bought' ? 'Bought' : '', occasion(w) ? `For ${occasion(w).text}` : ''].filter(Boolean).join(' · ') || WKIND[w.kind][1]())}</div></span></button>`).join('')}</div><button class="btn ghost" data-act="gadd" data-id="${esc(id)}">＋ Add something new</button>`);
}

/* ---------- little things jar: sweet or funny things worth keeping ---------- */
const jarList = () => [...S.jar].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.added - a.added);
const jarText = j => j.kind === 'said' ? `“${j.text.replace(/^["“”']+|["“”']+$/g, '')}”` : j.text;
const jarWho = () => `${subj(partner())} said`;
const JARH = 'M50 80C20 61 15 42 24 31C33 20 46 25 50 36C54 25 67 20 76 31C85 42 80 61 50 80Z', JARC = ['#F2B0BD', '#C3CFE0', '#F6CBD3', '#F2D3A2', '#B9C8DD', '#EFABB9'];
function jarSvg(n) { // one heart for each note, up to a full jar
  const at = [[72, 137], [94, 140], [116, 137], [138, 139], [62, 122], [83, 124], [105, 123], [127, 124], [147, 121], [72, 107], [94, 109], [116, 107], [138, 108], [62, 92], [83, 94], [105, 92], [127, 94], [147, 91], [73, 78], [94, 79], [116, 77], [137, 78]], k = Math.min(n, at.length);
  return `<svg viewBox="0 0 210 170" aria-hidden="true"><ellipse cx="105" cy="158" rx="66" ry="6" fill="#EFE4D3"/><path d="M58 44h94c10 7 17 16 17 29v66c0 11-7 17-18 17H59c-11 0-18-6-18-17V73c0-13 7-22 17-29z" fill="#fff" stroke="#D7DFEB" stroke-width="3"/><path d="M54 82v42" stroke="#EEF2F8" stroke-width="6" stroke-linecap="round"/>${at.slice(0, k).map(([x, y], i) => `<g transform="translate(${x} ${y}) rotate(${[-14, 9, -5, 16, 4, -10][i % 6]}) scale(.27) translate(-50 -52)"><path d="${JARH}" fill="${JARC[(i * 5 + (i >> 2)) % 6]}"/></g>`).join('')}<rect x="50" y="22" width="110" height="22" rx="8" fill="#F2D3A2"/><rect x="50" y="35" width="110" height="4" fill="#E6C08A" opacity=".6"/>${k ? '' : '<g fill="none" stroke="#5B6679" stroke-width="2.6" stroke-linecap="round"><path d="M96 116q9 8 18 0"/></g><circle cx="88" cy="103" r="3.4" fill="#5B6679"/><circle cx="122" cy="103" r="3.4" fill="#5B6679"/><ellipse cx="78" cy="112" rx="5.5" ry="3" fill="#F6CBD3"/><ellipse cx="132" cy="112" rx="5.5" ry="3" fill="#F6CBD3"/>'}</svg>`;
}
function vJar() {
  const all = jarList(), fav = all.filter(j => j.fav); if (UI.jf && !fav.length) UI.jf = ''; const L = UI.jf ? fav : all, months = [...new Set(L.map(j => j.date.slice(0, 7)))];
  const row = j => `<button class="jn ${j.kind}" data-act="jopen" data-id="${j.id}"><span>${esc(jarText(j))}</span><small>${esc([j.kind === 'said' ? jarWho() : 'A moment', shortDate(j.date)].join(' · '))}${j.fav ? ` ${heart(true)}` : ''}</small></button>`;
  return `<h1 style="margin-top:0">Little things</h1><div class="sub">Sweet or funny things worth keeping</div>
  <button class="jar" data-act="${all.length ? 'jpull' : 'jadd'}" aria-label="${all.length ? 'Pull one out' : 'Add the first one'}">${jarSvg(all.length)}<b>${all.length ? `${pl(all.length, 'little thing')} in the jar` : 'The jar is empty'}</b><small>${all.length ? 'Tap the jar to pull one out' : 'Add the first thing that made you smile'}</small></button>
  <button class="btn" data-act="jadd">＋ Add a little thing</button>
  ${fav.length && all.length > 1 ? `<div class="chips filt"><button class="chip ${UI.jf ? '' : 'on'}" data-act="jf" data-v="">All</button><button class="chip ${UI.jf ? 'on' : ''}" data-act="jf" data-v="1">Favourites</button></div>` : ''}
  ${months.map(m => `<div class="dh">${monthLabel(m)}</div>${L.filter(j => j.date.startsWith(m)).map(row).join('')}`).join('')}
  ${L.length > 1 ? `<button class="btn ghost" data-act="jcopy">Copy ${UI.jf ? 'favourites' : 'all'}</button><p class="hint" style="text-align:center">Handy for a card, a letter or a speech.</p>` : ''}`;
}
let JF = null;
function openJar(id) {
  const j = id ? byId(S.jar, id) : { text: '', date: today(), kind: 'said' }; if (!j) return; JF = { id, kind: j.kind };
  openSheet(head(id ? 'Edit' : 'Add a little thing') + `<div class="seg" id="j-kind">${[['said', jarWho()], ['moment', 'A moment']].map(([k, l]) => `<button class="${j.kind === k ? 'on' : ''}" data-act="jkind" data-v="${k}">${esc(l)}</button>`).join('')}</div><textarea class="in" id="j-text" rows="4" style="margin-top:14px" aria-label="What was it?" placeholder="${jarPh(j.kind)}">${esc(j.text)}</textarea><label class="f" for="j-date">When</label><input class="in" type="date" id="j-date" value="${j.date}" max="${today()}"><div class="err"></div><button class="btn" data-act="jsave">${id ? 'Save' : 'Put it in the jar'}</button>`, 'form');
  if (!id) $('#j-text').focus({ preventScroll: true });
}
const jarPh = k => k === 'said' ? 'Type it the way it was said' : 'e.g. Fell asleep on my shoulder on the last train';
async function saveJar() { const text = val('j-text'), date = val('j-date'); if (!text) return setErr('Write it down first.'); if (!validDate(date)) return setErr('Pick a day.'); if (date > today()) return setErr('That day hasn’t happened yet.'); const data = { text, date, kind: JF.kind }; if (JF.id) Object.assign(byId(S.jar, JF.id), data); else S.jar.push({ id: uid(), fav: false, added: Date.now(), ...data }); await save('jar'); if (!JF.id) UI.jf = ''; closeAll(); render(); toast(JF.id ? 'Saved' : 'In the jar'); }
function viewJar(id, pulled) {
  const j = byId(S.jar, id); if (!j) return; const ago = dn(today()) - dn(j.date);
  openSheet(head(pulled ? 'From the jar' : j.kind === 'said' ? esc(jarWho()) : 'A moment') + `<div class="jbig ${j.kind}"><p>${esc(jarText(j))}</p><small>${esc([pulled ? (j.kind === 'said' ? jarWho() : 'A moment') : '', longDate(j.date), ago > 1 ? `${ago.toLocaleString()} days ago` : ''].filter(Boolean).join(' · '))}</small></div>
   ${pulled && S.jar.length > 1 ? '<button class="btn" data-act="jpull">Pull another</button>' : ''}<button class="btn ghost" style="margin-top:10px" data-act="jfav" data-id="${id}">${j.fav ? 'Remove from favourites' : 'Add to favourites'}</button><button class="btn ghost" style="margin-top:10px" data-act="jcopy1" data-id="${id}">Copy</button>
   <div class="row2"><button class="btn ghost sm" data-act="jedit" data-id="${id}">Edit</button><button class="btn danger sm" style="margin-top:0" data-act="jdel" data-id="${id}">Delete</button></div>`, 'jsheet');
}
function pullJar() { let L = S.jar.filter(j => !UI.jseen?.includes(j.id)); if (!L.length) { L = S.jar.filter(j => S.jar.length < 2 || j.id !== UI.jseen?.at(-1)); UI.jseen = []; } const j = pickOne(L); if (!j) return; UI.jseen = [...(UI.jseen || []), j.id]; const show = () => viewJar(j.id, true); if ($('#sheets .ov')) swap(show); else show(); } // goes through them all before repeating

/* ---------- search ----------
   Hidden surprises and the moodboard are left out on purpose, and nothing on screen says so. */
const fold = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function searchAll(q) { // [{ name, rows: [{ kind, id, icon, title, sub, date, hit }] }], best matches first
  const W = fold(q).split(/\s+/).filter(Boolean), out = []; if (!W.length) return out;
  const add = (name, L) => { // a: { title, sub, more: [longer text], tags }
    const rows = L.map(a => { const T = fold(a.title), full = [T, fold(a.sub), fold(a.words), ...a.more.map(fold)].join(' \n '); if (!W.every(w => full.includes(w))) return null;
      const seen = fold(a.title + ' ' + a.sub), miss = W.find(w => !seen.includes(w)), from = miss && a.more.find(m => fold(m).includes(miss)); // if the word is buried in the notes, show that part
      return { ...a, k: T.startsWith(W[0]) ? 0 : W.every(w => T.includes(w)) ? 1 : 2, hit: from ? around(from, miss) : '' }; }).filter(Boolean);
    if (rows.length) out.push({ name, rows: rows.sort((a, b) => a.k - b.k || ((a.date || '') < (b.date || '') ? 1 : (a.date || '') > (b.date || '') ? -1 : 0)) }); };
  const when = iso => iso ? `${longDate(iso)} ${WD[wdOf(iso)]}` : '', join = L => L.filter(Boolean).join(' · ');
  add('Dates', S.dates.map(d => { const L = stopsOf(d).length > 1 ? stopsOf(d) : []; return { kind: 'date', id: d.id, icon: d.photos[0] ? ph(d.photos[0]) : '💗', title: d.title, sub: join([shortDate(d.date), d.place]), date: d.date, words: [when(d.date), ...itemsOf(d).map(o => catText(o.cat))].join(' '), more: [...L.map(x => join([x.title, x.place])), d.liked, d.disliked, ...L.flatMap(x => [x.liked, x.disliked])].filter(Boolean) }; }));
  add('Places', ourPlaces().map(p => ({ kind: 'place', id: p.k, icon: placeIcon(p), title: p.name, sub: join([pl(p.visits, 'visit'), p.avg ? `${p.avg} out of 5` : '', p.again ? AGAIN[p.again][1] : '']), date: p.last, words: '', more: [] })));
  add('Meet-ups', S.meets.map(m => ({ kind: 'meet', id: m.id, icon: meetIcon(m), title: m.title, sub: join([shortDate(m.date), m.place]), date: m.date, words: `${when(m.date)} ${mkName(m.kind)}`, more: [m.note].filter(Boolean) })));
  add('Events', S.sched.filter(k => !secret(k)).map(k => ({ kind: 'key', id: k.id, icon: esc(emo(k.type)), title: k.title, sub: join([whoText(k.who), rangeText(k)]), date: k.start, words: `${when(k.start)} ${typeName(k.type)}`, more: [k.note].filter(Boolean) })));
  add('Important dates', S.days.map(e => ({ kind: 'day', id: e.id, icon: esc(e.emoji), title: e.name, sub: longDate(e.date), date: e.date, words: '', more: [] })));
  add('Date ideas', S.ideas.map(i => ({ kind: 'idea', id: i.id, icon: esc(tagOf(i.cat)[0]), title: i.title, sub: join([i.place, { done: 'Done', plan: 'Planned', open: '' }[ideaState(i)]]) || tagOf(i.cat)[1], words: tagOf(i.cat)[1], more: [i.notes].filter(Boolean) })));
  add('Plans', S.plans.map(p => { const d = p.dateId && byId(S.dates, p.dateId); return { kind: 'plan', id: p.id, icon: '🖨️', title: p.title, sub: d ? shortDate(d.date) : 'Draft', date: d ? d.date : '', words: d ? when(d.date) : '', more: [...p.steps.map(x => join([x.title, x.place])), p.notes].filter(Boolean) }; }));
  add(`About ${obj(partner())}`, S.about.map(a => ({ kind: 'about', id: a.id, icon: ACAT[a.cat][0], title: a.label, sub: ACAT[a.cat][1], words: '', more: [a.value] })));
  add('Little things', S.jar.map(j => ({ kind: 'jar', id: j.id, icon: '🫙', title: jarText(j).length > 90 ? jarText(j).slice(0, 88).trim() + '…' : jarText(j), sub: join([j.kind === 'said' ? jarWho() : 'A moment', shortDate(j.date)]), date: j.date, words: when(j.date), more: [j.text] })));
  add('Wishlist', S.wish.map(w => ({ kind: 'wish', id: w.id, icon: WKIND[w.kind][0], title: w.name, sub: join([w.store, w.price ? money(w.paid || w.price) : '', { given: 'Given', bought: 'Bought', skipped: 'Decided not to' }[w.status]]) || 'On the list', words: '', more: [w.why].filter(Boolean) })));
  add('Check-ins', S.checks.map(c => ({ kind: 'check', id: c.id, icon: c.counts ? '📩' : '📝', title: c.title || (c.counts ? 'Check-in' : 'Conversation'), sub: shortDate(c.date), date: c.date, words: when(c.date), more: [...c.good, ...c.work, ...c.agreed.map(a => a.t), ...c.notes] })));
  add('Photo notes', S.extra.filter(x => x.note).map(x => ({ kind: 'photo', id: x.id, icon: ph(x.id), title: monthLabel(x.mk), sub: 'Photo wall', date: x.mk + '-01', words: '', more: [x.note] })));
  add('Period notes', S.cycles.filter(c => c.note).map(c => ({ kind: 'cyc', id: c.id, icon: esc(cycEmo()), title: shortDate(c.start), sub: 'Period', date: c.start, words: '', more: [c.note] })));
  return out;
}
const around = (t, w) => { t = t.replace(/\s+/g, ' ').trim(); const i = Math.max(0, fold(t).indexOf(w)), a = i > 34 ? t.indexOf(' ', i - 30) + 1 || i : 0; return (a ? '…' : '') + t.slice(a, a + 90).trim() + (a + 90 < t.length ? '…' : ''); };
function markHits(t, W) { // shows the words you typed in bold; falls back to plain text when accents change the length
  const f = fold(t); if (f.length !== t.length) return esc(t); const on = Array(t.length).fill(false); W.forEach(w => { for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + w.length)) on.fill(true, i, i + w.length); });
  let h = '', i = 0; while (i < t.length) { let j = i; while (j < t.length && on[j] === on[i]) j++; h += on[i] ? `<mark>${esc(t.slice(i, j))}</mark>` : esc(t.slice(i, j)); i = j; } return h;
}
let SRALL = new Set();
function openSearch() { SRALL = new Set(); openSheet(head('Search') + `<input class="in" id="sr-q" type="search" enterkeyhint="search" placeholder="Search everything" aria-label="Search" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(UI.sq || '')}"><div id="sr"></div>`, 'srsheet'); const i = $('#sr-q'); i.focus({ preventScroll: true }); i.select(); drawSearch(); }
function drawSearch() {
  const b = $('#sr'); if (!b) return; const q = (UI.sq || '').trim(), W = fold(q).split(/\s+/).filter(Boolean);
  if (q.length < 2 && !/[^\x00-\x7f]/.test(q)) { b.innerHTML = '<div class="empty">Look for a place, a food, a tag, a month,<br>or anything you wrote in your notes.</div>'; return; }
  const R = searchAll(q), n = R.reduce((a, g) => a + g.rows.length, 0), row = a => `<button class="tx" data-act="sropen" data-v="${a.kind}" data-id="${esc(a.id)}"><span class="ic">${a.icon}</span><span class="m"><div class="t1">${markHits(a.title, W)}</div><div class="t2">${markHits(a.sub, W)}</div>${a.hit ? `<div class="hit">${markHits(a.hit, W)}</div>` : ''}</span></button>`;
  b.innerHTML = n ? `<div class="sub" style="margin:12px 2px 0" role="status">${pl(n, 'result')}</div>` + R.map(g => { const all = SRALL.has(g.name) || g.rows.length <= 6, L = all ? g.rows : g.rows.slice(0, 5); return `<div class="dh">${esc(g.name)}</div><div class="card list">${L.map(row).join('')}${all ? '' : `<button class="link" style="padding:12px 0" data-act="srall" data-v="${esc(g.name)}">Show all ${g.rows.length}</button>`}</div>`; }).join('') : `<div class="empty">Nothing found for “${esc(q)}”.</div>`; hydrate(b);
}
/* opens on top of the results, so closing it brings you back to them */
const SROPEN = { jar: id => viewJar(id), place: viewPlace, date: viewDate, meet: viewMeet, key: id => openKey(id), day: id => openEvent(id), idea: id => viewIdea(id), plan: viewPlan, about: viewAbout, wish: viewWish, check: viewCheck, cyc: id => openCyc(id), photo: id => { const x = extraOf(id); if (x) favOf(x.mk) === id ? viewMonth(x.mk) : openMonthPick(x.mk); } };

/* ---------- on this day ---------- */
function memories(t = today()) { // [{ x, ago, meet }]: the same day in earlier months and years, years first
  const [y, m, d] = parts(t), end = d === daysIn(y, m), out = [];
  const back = iso => { const [a, b, c] = parts(iso); return iso < t && (c === d || (end && c > d)) ? (y - a) * 12 + m - b : 0; }; // on the last day of a short month, the 29th to 31st count too
  S.dates.forEach(x => { const n = back(x.date); if (n > 0 && !(x.rating && x.rating < 3)) out.push({ x, n }); }); // days you didn't enjoy aren't brought up
  S.meets.forEach(x => { const n = back(x.date); if (n > 0 && n % 12 === 0) out.push({ x, n, meet: true }); });
  const rank = o => (o.n % 12 === 0 ? 0 : o.n % 6 === 0 ? 1 : o.n === 1 || o.n % 3 === 0 ? 2 : 3) + (o.meet ? .5 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || ((b.x.photos || []).length > 0) - ((a.x.photos || []).length > 0) || a.n - b.n).map(o => ({ ...o, ago: `${o.n % 12 === 0 ? pl(o.n / 12, 'year') : pl(o.n, 'month')} ago today` }));
}
function memoryCard() {
  const M = memories(); if (!M.length || S.settings.otd === today()) return ''; const [f, ...rest] = M, P = f.x.photos || [], act = o => `data-act="${o.meet ? 'mopen' : 'dopen'}" data-id="${esc(o.x.id)}"`, said1 = f.meet ? f.x.note : [f.x.liked, ...(f.x.stops || []).map(x => x.liked)].find(Boolean);
  return `<div class="card mem"><div class="card-h"><h3>On this day</h3><button class="ix" data-act="memx" aria-label="Hide for today">✕</button></div>
   <button class="mm" ${act(f)}>${P.length ? `<span class="mp n${Math.min(3, P.length)}">${P.slice(0, 3).map(p => ph(p, f.x.title)).join('')}</span>` : ''}<small>${f.ago}</small><b>${esc(f.x.title)}</b><span class="sub">${esc([longDate(f.x.date), f.x.place].filter(Boolean).join(' · '))}</span>${f.x.rating ? hearts(f.x.rating) : ''}${said1 ? `<span class="mq">${esc(said1.length > 140 ? said1.slice(0, 138).trim() + '…' : said1)}</span>` : ''}</button>
   ${rest.slice(0, 2).map(o => `<button class="tx" ${act(o)}><span class="ic">${(o.x.photos || [])[0] ? ph(o.x.photos[0]) : o.meet ? esc(emo(o.x.kind || 'meet')) : '💗'}</span><span class="m"><div class="t1">${esc(o.x.title)}</div><div class="t2">${o.ago}</div></span></button>`).join('')}</div>`;
}

/* ---------- set-up and settings ---------- */
function openSetup(first) {
  const s = S.settings, hasB = S.days.some(d => d.kind === 'bday');
  openSheet(head(first ? 'Welcome to 자기' : 'About us') + `${first ? '<p class="hint" style="margin:0 2px">Everything you add stays on this phone.</p>' : ''}
   <div class="row-e"><div style="flex:1;min-width:0"><label class="f" for="s-me">Your name</label><input class="in" id="s-me" maxlength="30" value="${esc(s.me)}" placeholder="Him" autocomplete="off"></div><div style="flex:1;min-width:0"><label class="f" for="s-pa">Partner’s name</label><input class="in" id="s-pa" maxlength="30" value="${esc(s.partner)}" placeholder="Her" autocomplete="off"></div></div>
   <label class="f" for="s-first">Our first day</label><input class="in" type="date" id="s-first" value="${s.first || ''}">
   ${hasB ? '' : '<label class="f" for="s-bp">Partner’s birthday <span class="opt">(optional)</span></label><input class="in" type="date" id="s-bp"><label class="f" for="s-bm">Your birthday <span class="opt">(optional)</span></label><input class="in" type="date" id="s-bm">'}
   <label class="tog"><input type="checkbox" id="s-mon" ${s.monthsary !== false ? 'checked' : ''}> Count monthsaries</label><div class="err"></div><button class="btn" data-act="ssave">${first ? 'Start' : 'Save'}</button>${first ? '<button class="btn ghost" style="margin-top:10px" data-act="restore">Restore from a backup</button>' : ''}`, 'form');
}
async function saveSetup() {
  const f = val('s-first'); if (f && !validDate(f)) return setErr('Check the first day.'); const me = val('s-me'), pa = val('s-pa'), bd = n => pos(n) + ' birthday', was = [bd(nameMe()), bd(partner())]; Object.assign(S.settings, { me, partner: pa, first: f, monthsary: $('#s-mon').checked, onboarded: true });
  const now = [bd(nameMe()), bd(partner())]; S.days.forEach(d => { const i = was.indexOf(d.name); if (i >= 0 && was[0] !== was[1]) d.name = now[i]; }); // birthdays follow a name change
  for (const [k, n] of [['s-bp', now[1]], ['s-bm', now[0]]]) { const d = val(k); if (validDate(d)) S.days.push({ id: uid(), name: n, emoji: '🎂', date: d, rep: 'year', kind: 'bday' }); }
  await save('settings', 'days'); closeAll(); render(); toast('Saved');
}
async function openSettings() {
  const s = S.settings, n = (await Store.keys()).length; let used = ''; try { const e = await navigator.storage.estimate(); if (e.usage > 1e5) used = ` · About ${Math.max(1, Math.round(e.usage / 1048576))} MB used`; } catch (e) {}
  const row = (act, ic, t, sub, c = '') => `<button class="lrow ${c}" data-act="${act}"><span class="ic sm">${ic}</span><span>${t}${sub ? `<small>${sub}</small>` : ''}</span><i>›</i></button>`;
  openSheet(head('Settings') + `<div class="card list" style="margin-top:0">${row('setup', '💗', 'About us', s.first ? `Since ${longDate(s.first)}` : 'Names and first day')}${row('cset', '📩', 'Check-in schedule', `Every ${pl(every(), 'day')}`)}${row('emos', esc(emo('mon')), 'Calendar emojis and dots', 'Monthsary, exams, classes and more')}</div>
   <div class="sec">Privacy</div><div class="card list">${row('lockset', '🔒', 'App lock', lockOn() ? `On · ${LOCK.cred ? 'Face ID or passcode' : 'Passcode'}` : 'Off')}</div>
   <div class="sec">Your data</div><div class="card list">${row('backup', '💾', 'Back up now', s.lastBackup ? `Last saved ${shortDate(isoOf(new Date(s.lastBackup)))}` : 'Never backed up')}${row('restore', '📂', 'Restore from a backup file')}${row('drive', '☁️', 'Google Drive backup', esc(drvState()))}</div>
   <label class="f" for="st-week">Calendar week starts on</label><select class="in" id="st-week"><option value="0" ${s.week ? '' : 'selected'}>Sunday</option><option value="1" ${s.week ? 'selected' : ''}>Monday</option></select>
   <div class="card list" style="margin-top:20px">${row('erase', '🗑️', 'Erase everything', '', 'red')}</div>
   <p class="foot">${pl(n, 'photo')} on this phone${used}<br>${DRV ? 'Only sent to your own Google Drive, encrypted.' : 'Nothing is sent anywhere.'}<br>App version ${APP_VERSION}</p>`);
}

/* ---------- app lock: passcode, optional Face ID, privacy screen (from Pocketbook) ---------- */
let LOCK = null, lockHiddenAt = 0, lockOpen = false, lockEntry = '', lockResolve = null, lockBusy = false, LS = null;
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function pinHash(pin, salt, iters) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iters }, k, 256)); }
const lockSave = () => Store.write([['lock', LOCK]]);
const lockOn = () => !!(LOCK && LOCK.hash);
const ICON = window.DEMO_ICON || 'icons/icon-192.png';
async function faceIdAvailable() { try { return !DEMO && !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } }
async function faceIdSetup() {
  const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: '자기', id: location.hostname }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Chagi', displayName: '자기 app lock' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, timeout: 60000, attestation: 'none' } });
  if (!c) throw new Error('Face ID wasn’t set up'); LOCK.cred = b64(c.rawId); await lockSave();
}
async function faceIdCheck() { if (!LOCK || !LOCK.cred) return false; try { const a = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: unb64(LOCK.cred), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } }); return !!a && b64(a.rawId) === LOCK.cred; } catch (e) { return false; } }
const lockWait = () => LOCK.until > Date.now() ? Math.ceil((LOCK.until - Date.now()) / 1000) : 0;
function drawLock(msg) {
  let el = $('#lockscr'); if (!el) { el = document.createElement('div'); el.id = 'lockscr'; document.body.appendChild(el); } const n = LOCK.len || 4, w = lockWait();
  el.innerHTML = `<div class="lk-in"><img src="${ICON}" alt="" class="lk-ic"><h2>자기</h2><div class="sub" id="lk-msg">${esc(msg || (w ? `Too many tries. Wait ${w}s.` : 'Enter your passcode'))}</div><div class="lk-dots">${Array.from({ length: n }, (_, i) => `<i class="${i < lockEntry.length ? 'on' : ''}"></i>`).join('')}</div>
   <div class="lk-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-lk="${d}" ${w ? 'disabled' : ''}>${d}</button>`).join('')}${LOCK.cred ? '<button data-lk="face" class="lk-fn" aria-label="Unlock with Face ID">🙂<small>Face ID</small></button>' : '<span></span>'}<button data-lk="0" ${w ? 'disabled' : ''}>0</button><button data-lk="del" class="lk-fn" aria-label="Delete">⌫</button></div><button class="link" data-lk="forgot" style="margin-top:18px">Forgot passcode?</button></div>`;
  clearTimeout(drawLock._t); if (w) drawLock._t = setTimeout(() => { if (lockOpen && $('.lk-pad')) drawLock(); }, 1000);
}
function showLock() { if (!lockOn()) return Promise.resolve(); lockOpen = true; lockEntry = ''; document.body.classList.add('locked'); drawLock(); if (LOCK.cred && !lockWait()) setTimeout(() => tryFace(true), 400); return new Promise(r => { lockResolve = r; }); }
function unlockDone() { lockOpen = false; lockEntry = ''; $('#lockscr')?.remove(); document.body.classList.remove('locked', 'shielded'); const r = lockResolve; lockResolve = null; if (r) r(); }
async function lockOk() { LOCK.fails = 0; LOCK.until = 0; await lockSave(); unlockDone(); }
async function tryFace(auto) { if (!lockOpen) return; if (await faceIdCheck()) return lockOk(); if (!auto) { const m = $('#lk-msg'); if (m) m.textContent = 'Face ID didn’t work. Use your passcode.'; } }
async function lockFail() { LOCK.fails = (LOCK.fails || 0) + 1; if (LOCK.fails >= 5) LOCK.until = Date.now() + Math.min(15 * 60e3, 30e3 * 2 ** (LOCK.fails - 5)); await lockSave(); }
async function lockKey(k) {
  if (!lockOpen || lockBusy) return; if (k === 'face') return tryFace(false); if (k === 'forgot') return lockForgot(); if (k === 'back') return drawLock(); if (k === 'code') return lockCode(); if (k === 'wipe') return lockWipe(); if (lockWait()) return;
  if (k === 'del') { lockEntry = lockEntry.slice(0, -1); return drawLock(); } lockEntry += k; drawLock(); if (lockEntry.length < LOCK.len) return;
  lockBusy = true; try { if (await pinHash(lockEntry, LOCK.salt, LOCK.iters) === LOCK.hash) return await lockOk(); await lockFail(); lockEntry = ''; drawLock(LOCK.fails >= 5 ? `Wrong passcode. Wait ${lockWait()}s.` : `Wrong passcode${LOCK.fails >= 3 ? ` · ${pl(5 - LOCK.fails, 'try').replace('trys', 'tries')} before a wait` : ''}`); $('.lk-dots').classList.add('shake'); } finally { lockBusy = false; }
}
/* the recovery screen sits inside the lock, so nothing behind it is reachable */
function lockForgot() { $('#lockscr').innerHTML = `<div class="lk-in"><h2>Forgot your passcode?</h2><div class="sub" style="text-align:center">Type the recovery code you saved when you turned on app lock.</div><input class="in" id="lk-rec" style="margin-top:18px;text-align:center" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" aria-label="Recovery code"><div class="err" id="lk-e"></div><button class="btn" data-lk="code">Unlock</button><button class="btn ghost" data-lk="back" style="margin-top:10px">Back</button><button class="link" data-lk="wipe" style="margin-top:18px;color:var(--exp)">I don’t have the code</button></div>`; }
async function lockCode() { const e = $('#lk-e'); if (lockWait()) { e.textContent = `Too many tries. Wait ${lockWait()}s.`; return; } const v = $('#lk-rec').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); lockBusy = true; try { if (v && await pinHash(v, LOCK.salt, LOCK.iters) === LOCK.rec) { await lockOk(); after(() => { toast('Unlocked. Set a new passcode.'); openLockSet(true); }); } else { await lockFail(); e.textContent = 'That code doesn’t match.'; } } finally { lockBusy = false; } }
async function lockWipe() { const el = $('#lockscr .lk-in'); if (!el._sure) { el._sure = true; $('.sub', el).textContent = 'Without the code, the only way back in is to erase 자기 on this phone and restore a backup file. With no backup, everything is gone.'; $('[data-lk=wipe]', el).textContent = 'Erase everything on this phone'; return; } await wipe(true); location.reload(); }
document.addEventListener('click', e => { const b = e.target.closest('[data-lk]'); if (b && !b.disabled) { e.preventDefault(); e.stopPropagation(); lockKey(b.dataset.lk); } }, true);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') picking = false;
  if (document.visibilityState === 'hidden' && pinLocked() && UI.list === 'pins' && UI.tab === 'lists') { if (!picking) { closeViewer(); $$('#sheets .ov').forEach(o => o.remove()); go('lists', { list: '' }); } }
  if (lockOn()) { if (document.visibilityState === 'hidden') { lockHiddenAt = Date.now(); document.body.classList.add('shielded'); } else if (!lockOpen) { if (Date.now() - lockHiddenAt >= (LOCK.after ?? 60e3)) showLock(); document.body.classList.remove('shielded'); } }
  if (document.visibilityState === 'visible' && !$('#sheets .ov')) render(); // a new day may have started
});
const LOCK_AFTER = [[0, 'Immediately'], [60e3, 'After 1 minute'], [5 * 60e3, 'After 5 minutes'], [15 * 60e3, 'After 15 minutes']];
async function openLockSet(fresh) {
  const fa = await faceIdAvailable(); if (!lockOn() || fresh) { LS = { step: 'new', len: LOCK && LOCK.len || 4, a: '', reset: !!fresh }; openSheet(head(fresh ? 'New passcode' : 'Turn on app lock') + '<div class="body"></div>', 'locksheet'); return drawLockSet(); }
  openSheet(head('App lock') + `<label class="f" style="margin-top:0" for="lk-after">Lock again</label><select class="in" id="lk-after">${LOCK_AFTER.map(([v, l]) => `<option value="${v}" ${(LOCK.after ?? 60e3) === v ? 'selected' : ''}>${l} away from the app</option>`).join('')}</select>
   ${fa ? `<label class="tog"><input type="checkbox" id="lk-face" ${LOCK.cred ? 'checked' : ''}> Unlock with Face ID</label><p class="hint">Your passcode always works too.</p>` : '<p class="hint">Face ID isn’t available here, so the passcode is used.</p>'}<button class="btn ghost" data-act="lockchange">Change passcode</button><button class="btn danger" data-act="lockoff">Turn off app lock</button>`, 'locksheet');
}
function drawLockSet() {
  const b = $$('.locksheet .body').pop(); if (!b) return; const c = LS.step === 'confirm';
  b.innerHTML = `${c || LS.reset ? '' : `<p class="hint" style="margin:0 2px 8px">Pick one that’s different from your iPhone passcode.</p><div class="seg">${[4, 6].map(n => `<button class="${LS.len === n ? 'on' : ''}" data-act="lklen" data-v="${n}">${n} digits</button>`).join('')}</div>`}<label class="f" for="lk-new">${c ? 'Type it again' : 'New passcode'}</label><input class="in" id="lk-new" type="password" inputmode="numeric" autocomplete="off" maxlength="${LS.len}" style="font-size:24px;letter-spacing:10px;text-align:center"><div class="err"></div><button class="btn" data-act="lknext">${c ? 'Turn on' : 'Next'}</button>`; setTimeout(() => $('#lk-new')?.focus(), 250);
}
async function lockNext() {
  const v = val('lk-new').replace(/\D/g, ''); if (v.length !== LS.len) return setErr(`Type ${LS.len} digits.`); if (/^(\d)\1+$/.test(v) || '0123456789'.includes(v) || '9876543210'.includes(v)) return setErr('That’s easy to guess. Try another.');
  if (LS.step === 'new') { LS.a = v; LS.step = 'confirm'; return drawLockSet(); } if (v !== LS.a) { LS.step = 'new'; LS.a = ''; drawLockSet(); return setErr('Those didn’t match. Start again.'); }
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', rnd = []; while (rnd.length < 12) { const x = crypto.getRandomValues(new Uint8Array(1))[0]; if (x < 248) rnd.push(abc[x % 31]); } const code = rnd.join('');
  const salt = b64(crypto.getRandomValues(new Uint8Array(16))), iters = 150000, keep = LOCK || {}; const lock = { cred: keep.cred, after: keep.after ?? 60e3, hash: await pinHash(v, salt, iters), rec: await pinHash(code, salt, iters), salt, iters, len: LS.len, fails: 0, until: 0 };
  LOCK = lock; await lockSave(); closeAll(); render();
  after(async () => { await ask('Save your recovery code', 'If you forget your passcode, this is the only way back in without erasing. Write it down, or keep it in your password manager. It replaces any earlier code.', 'I’ve saved it', false, '', `<div class="code" style="margin-top:14px">${code.match(/.{4}/g).join('-')}</div>`); if (!LOCK.cred && await faceIdAvailable() && await ask('Use Face ID too?', 'Your passcode will always work as well.', 'Use Face ID', false, 'Not now')) { try { await faceIdSetup(); toast('Face ID is on'); } catch (e) { toast('Face ID couldn’t be set up. Your passcode still works.'); } } else toast('App lock is on'); });
}
async function checkPin(title) { const v = await askText(title, 'Type your current passcode.', { type: 'password', num: true }); if (v === null) return false; if (lockWait()) { toast(`Too many tries. Wait ${lockWait()}s.`); return false; } if (await pinHash(v.replace(/\D/g, ''), LOCK.salt, LOCK.iters) === LOCK.hash) { LOCK.fails = 0; await lockSave(); return true; } await lockFail(); toast('That passcode isn’t right'); return false; }

/* ---------- backup: one file with everything, photos included ----------
   Layout: "CHAGI001" | 1 byte locked? | 16 byte salt | 4 byte head length | head (JSON) | photo bytes.
   With a password, the head and every photo are encrypted separately (AES-GCM). */
const MAGIC = 'CHAGI001', enc = new TextEncoder();
async function fileKey(pw, salt) { const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
async function seal(key, buf) { if (!key) return new Uint8Array(buf); const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buf)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; }
const unseal = (key, buf) => key ? crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)) : Promise.resolve(buf);
const usedPhotos = d => [...new Set([...d.dates.flatMap(x => x.photos), ...d.meets.flatMap(x => x.photos || []), ...d.extra.map(x => x.id), ...d.pins.map(x => x.photo).filter(Boolean)])];
async function buildBackup(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), key = pw ? await fileKey(pw, salt) : null, body = [], photos = []; let at = 0;
  for (const id of usedPhotos(S)) { const p = await Store.get(id, 'photos'); if (!p) continue; const e = { id }; for (const k of ['full', 'thumb']) { const b = await seal(key, p[k]); e[k] = [at, b.length]; at += b.length; body.push(b); } photos.push(e); }
  const hd = await seal(key, enc.encode(JSON.stringify({ app: 'Chagi', version: 1, exportedAt: new Date().toISOString(), data: S, photos }))), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, hd.length);
  return new Blob([enc.encode(MAGIC), new Uint8Array([pw ? 1 : 0]), salt, len, hd, ...body], { type: 'application/octet-stream' });
}
function cleanData(d) { // only accept the shapes the app writes
  const o = blank(), id = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v), str = v => typeof v === 'string' ? v : '', num = v => Number.isFinite(v) ? v : 0, arr = v => Array.isArray(v) ? v : [], pic = v => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v || '') ? v : '';
  const TY = arr(d.settings && d.settings.types).filter(x => id(x.id) && !Object.hasOwn(EMOS, x.id) && !Object.hasOwn(ICAT, x.id)).map(x => ({ id: x.id, emoji: oneEmoji(str(x.emoji)) || '📌', name: str(x.name) || 'Other', ...(['meet', 'cat'].includes(x.for) ? { for: x.for } : {}) })), hm = v => /^\d\d:\d\d$/.test(v || '') ? v : '';
  const okTag = k => Object.hasOwn(ICAT, k || '') || TY.some(x => x.for === 'cat' && x.id === k), spentIn = x => hasCost(x.spent) && Number.isFinite(x.spent) ? { spent: x.spent, payer: ['me', 'her', 'both'].includes(x.payer) ? x.payer : '' } : {}, tagIn = x => typeof x.cat === 'string' ? { cat: okTag(x.cat) ? x.cat : '' } : {};
  o.dates = arr(d.dates).filter(x => id(x.id) && validDate(x.date)).map(x => ({ id: x.id, date: x.date, ...(num(x.cov) ? { cov: num(x.cov) } : {}), ...tagIn(x), ...spentIn(x), title: str(x.title), place: str(x.place), map: str(x.map), rating: Math.min(5, Math.max(0, Math.round(num(x.rating) * 10) / 10)), liked: str(x.liked), disliked: str(x.disliked), photos: arr(x.photos).filter(id), stops: arr(x.stops).map(t => ({ title: str(t.title), place: str(t.place), map: str(t.map), ...tagIn(t), ...spentIn(t), time: /^\d\d:\d\d$/.test(t.time) ? t.time : '', rating: Math.min(5, Math.max(0, Math.round(num(t.rating)))), liked: str(t.liked), disliked: str(t.disliked), ...(arr(t.pics).filter(id).length ? { pics: arr(t.pics).filter(p => id(p) && arr(x.photos).includes(p)) } : {}), ...(id(t.ideaId) ? { ideaId: t.ideaId } : {}) })), planned: !!x.planned, reviewed: !!x.reviewed, created: num(x.created) }));
  o.days = arr(d.days).filter(x => id(x.id) && validDate(x.date)).map(x => ({ id: x.id, name: str(x.name), emoji: oneEmoji(str(x.emoji)) || '💗', date: x.date, rep: ['year', 'month', 'none'].includes(x.rep) ? x.rep : 'none', kind: x.kind === 'bday' ? 'bday' : '', ...(typeof x.gift === 'boolean' ? { gift: x.gift } : {}), home: !!x.home, word: str(x.word).slice(0, 28) }));
  o.wish = arr(d.wish).filter(x => id(x.id)).map(x => ({ id: x.id, name: str(x.name), price: num(x.price), paid: num(x.paid), url: str(x.url), store: str(x.store), why: str(x.why), photo: pic(x.photo), kind: x.kind === 'think' ? 'think' : 'wants', occ: id(x.occ) ? x.occ : '', added: num(x.added), waitFrom: num(x.waitFrom), readyAt: num(x.readyAt), status: ['open', 'bought', 'given', 'skipped'].includes(x.status) ? x.status : 'open', givenOn: validDate(x.givenOn) ? x.givenOn : today() }));
  o.checks = arr(d.checks).filter(x => id(x.id) && validDate(x.date)).map(x => ({ id: x.id, date: x.date, created: num(x.created), title: str(x.title), counts: !!x.counts, good: arr(x.good).map(str), work: arr(x.work).map(str), notes: arr(x.notes).map(str), agreed: arr(x.agreed).map(a => ({ t: str(a.t), done: !!a.done })) }));
  o.ideas = arr(d.ideas).filter(x => id(x.id)).map(x => ({ id: x.id, title: str(x.title), cat: okTag(x.cat) ? x.cat : 'other', cost: hasCost(x.cost) ? x.cost : null, place: str(x.place), map: str(x.map), url: str(x.url), notes: str(x.notes), when: ['m', 'a', 'e'].includes(x.when) ? x.when : '', added: num(x.added), done: !!x.done, dateId: id(x.dateId) ? x.dateId : '' }));
  o.cycles = arr(d.cycles).filter(x => id(x.id) && validDate(x.start)).map(x => ({ id: x.id, start: x.start, note: str(x.note) }));
  o.about = arr(d.about).filter(x => id(x.id)).map(x => ({ id: x.id, cat: Object.hasOwn(ACAT, x.cat) ? x.cat : 'other', label: str(x.label), value: str(x.value) }));
  o.plans = arr(d.plans).filter(x => id(x.id)).map(x => ({ id: x.id, created: num(x.created), title: str(x.title), notes: str(x.notes), dateId: id(x.dateId) ? x.dateId : '', steps: arr(x.steps).map(s => ({ title: str(s.title), place: str(s.place), map: str(s.map), time: /^\d\d:\d\d$/.test(s.time) ? s.time : '', cost: hasCost(s.cost) ? s.cost : null, ...(id(s.ideaId) ? { ideaId: s.ideaId } : {}), ...(okTag(s.cat) ? { cat: s.cat } : {}) })) }));
  o.meets = arr(d.meets).filter(x => id(x.id) && validDate(x.date)).map(x => ({ id: x.id, date: x.date, title: str(x.title), place: str(x.place), map: str(x.map), note: str(x.note), photos: arr(x.photos).filter(id), kind: x.kind === 'church' || TY.some(y => y.for === 'meet' && y.id === x.kind) ? x.kind : '' }));
  o.sched = arr(d.sched).filter(x => id(x.id) && validDate(x.start)).map(x => { const w = ['week', 'week2'].includes(x.rep), days = arr(x.days).filter(n => Number.isInteger(n) && n >= 0 && n < 7); return { id: x.id, title: str(x.title), type: Object.hasOwn(STYPE, x.type) || TY.some(y => !y.for && y.id === x.type) ? x.type : 'other', who: ['her', 'me', 'both'].includes(x.who) ? x.who : 'her', start: x.start, end: validDate(x.end) && x.end > x.start ? x.end : '', note: str(x.note), rep: w ? x.rep : '', days: w ? (days.length ? days : [wdOf(x.start)]) : [], time: hm(x.time), till: hm(x.till), hide: x.hide !== false, skip: arr(x.skip).filter(validDate) }; });
  o.pins = arr(d.pins).filter(x => id(x.id)).map(x => ({ id: x.id, photo: id(x.photo) ? x.photo : '', ar: Math.min(5, Math.max(.2, num(x.ar) || 1)), title: str(x.title), note: str(x.note), url: str(x.url), tag: Object.hasOwn(PTAG, x.tag) ? x.tag : 'other', fav: !!x.fav, added: num(x.added) }));
  o.jar = arr(d.jar).filter(x => id(x.id) && validDate(x.date) && str(x.text)).map(x => ({ id: x.id, date: x.date, text: str(x.text), kind: x.kind === 'moment' ? 'moment' : 'said', fav: !!x.fav, added: num(x.added) }));
  o.extra = arr(d.extra).filter(x => id(x.id) && /^\d{4}-\d{2}$/.test(x.mk)).map(x => ({ id: x.id, mk: x.mk, note: str(x.note) }));
  for (const [k, v] of Object.entries(d.fav || {})) if (/^\d{4}-\d{2}$/.test(k) && id(v)) o.fav[k] = v;
  const s = d.settings || {}; o.settings = { me: str(s.me), partner: str(s.partner), first: validDate(s.first) ? s.first : '', monthsary: s.monthsary !== false, giftAnn: s.giftAnn !== false, firstHome: s.firstHome !== false, main: id(s.main) && arr(d.days).some(x => x.id === s.main) ? s.main : '', cycHome: s.cycHome !== false, cycCal: s.cycCal !== false, pinName: str(s.pinName), recapM: str(s.recapM), recapY: str(s.recapY), pinLock: !!s.pinLock, cycEmoji: oneEmoji(str(s.cycEmoji)), again: Object.fromEntries(Object.entries(s.again || {}).filter(([k, v]) => k.length < 300 && ['yes', 'no'].includes(v))), types: TY, off: arr((d.settings || {}).off).filter(k => k === 'church' || (k !== 'other' && (Object.hasOwn(STYPE, k) || Object.hasOwn(ICAT, k))) || TY.some(x => x.id === k)), dots: Object.fromEntries(Object.entries(s.dots || {}).filter(([k, v]) => typeof v === 'boolean' && canDot(k) && (Object.hasOwn(DOTC, k) || TY.some(x => x.id === k)))), emo: Object.fromEntries(Object.keys(EMOS).map(k => [k, oneEmoji(str((s.emo || {})[k]))]).filter(x => x[1])), week: s.week ? 1 : 0, every: Math.min(365, Math.max(1, num(s.every) | 0 || 14)), nextCheck: validDate(s.nextCheck) ? s.nextCheck : '', lastBackup: num(s.lastBackup), onboarded: true };
  return o;
}
async function readBackup(file, getPw) {
  const h = await file.slice(0, 29).arrayBuffer(); if (h.byteLength < 29 || new TextDecoder().decode(h.slice(0, 8)) !== MAGIC) throw new Error('This isn’t a 자기 backup file.');
  const locked = new Uint8Array(h)[8] === 1, len = new DataView(h).getUint32(25); let key = null; if (locked) { const pw = await getPw(); if (pw === null) return null; key = await fileKey(pw, h.slice(9, 25)); }
  let hd; try { hd = JSON.parse(new TextDecoder().decode(await unseal(key, await file.slice(29, 29 + len).arrayBuffer()))); } catch (e) { throw new Error(locked ? 'That password doesn’t open this file.' : 'This backup file is damaged.'); }
  const data = cleanData(hd.data || {}), want = new Set(usedPhotos(data)), P = (hd.photos || []).filter(p => want.has(p.id)); return { when: hd.exportedAt, data, count: P.length, photos: P, part: async ([a, n]) => { const b = await file.slice(29 + len + a, 29 + len + a + n).arrayBuffer(); if (b.byteLength !== n) throw new Error('This backup file is incomplete.'); return unseal(key, b); } };
}
async function applyBackup(b) { // photos go in first; your current data is only replaced once they're all safe
  const before = await Store.keys(), ids = b.photos.map(p => p.id), had = new Set(before), added = [];
  try { for (const p of b.photos) { const v = { full: await b.part(p.full), thumb: await b.part(p.thumb) }; await Store.write([[p.id, v]], [], 'photos'); if (!had.has(p.id)) added.push(p.id); } }
  catch (e) { await dropPhotos(added); throw e; }
  const old = S; S = b.data; sortDates(); try { await save(); } catch (e) { S = old; await dropPhotos(added); throw e; }
  thumbs.forEach(u => URL.revokeObjectURL(u)); thumbs.clear(); await dropPhotos(before.filter(k => !ids.includes(k)));
}
function openBackup() {
  if (DEMO) return toast('Backups work in the real app, not in this preview');
  openSheet(head('Back up') + `<p class="hint" style="margin:0 2px">Saves one file with everything, photos included. Set a password so only you can open it.</p><label class="f" for="b-pw">Password</label><input class="in" type="password" id="b-pw" autocomplete="new-password"><label class="f" for="b-pw2">Type it again</label><input class="in" type="password" id="b-pw2" autocomplete="new-password"><p class="hint">There’s no way to recover this password, so keep it somewhere safe.</p><div class="err"></div><button class="btn" id="b-go" data-act="bgo">Make backup</button><button class="btn ghost" style="margin-top:10px" data-act="bopen">Save without a password</button>`, 'bksheet');
}
async function makeBackup(pw) {
  const p = $('.bksheet .panel'); p.innerHTML = '<div class="grab"></div><div class="empty">Making your backup…</div>';
  try { const blob = await buildBackup(pw), name = `Chagi ${today()}.chagi`, file = new File([blob], name, { type: blob.type }); p.innerHTML = `<div class="grab"></div>${head('Your backup is ready')}<div class="sub">${esc(name)} · ${blob.size > 1048576 ? (blob.size / 1048576).toFixed(1) + ' MB' : Math.ceil(blob.size / 1024) + ' KB'}</div><button class="btn" id="b-save">Save the file</button><p class="hint">On iPhone, choose Save to Files, then iCloud Drive so it survives losing your phone.</p>`;
    $('#b-save').onclick = async () => { // needs its own tap, or the iPhone share sheet is refused
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; dl(file, name); } } else dl(file, name);
      S.settings.lastBackup = Date.now(); await save('settings'); closeAll(); render(); toast('Backup saved'); };
  } catch (e) { p.innerHTML = `<div class="grab"></div>${head('Backup didn’t work')}<div class="sub">${esc(e.message || e.name)}</div>`; }
}
function dl(file, name) { const u = URL.createObjectURL(file), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
async function doRestore() {
  if (DEMO) return toast('Backups work in the real app, not in this preview'); const [f] = await pickFiles('', false); if (!f) return;
  try { const b = await readBackup(f, () => askText('Backup password', 'Type the password you set for this backup.', { type: 'password', ok: 'Open' })); if (!b) return;
    if (!await ask('Replace what’s on this phone?', `Backup from ${b.when ? new Date(b.when).toLocaleString('en-SG') : 'an unknown date'}:\n${pl(b.data.dates.length, 'date')}, ${pl(b.count, 'photo')}, ${pl(b.data.checks.length, 'check-in')}, ${pl(b.data.wish.length, 'wishlist item')}.\n\nEverything in 자기 now will be replaced.`, 'Restore', S.dates.length > 0)) return;
    toast('Restoring…'); await applyBackup(b); closeAll(); render(); toast('Backup restored'); }
  catch (e) { await ask('Couldn’t restore', (e.message || e.name) + '\nNothing on this phone was changed.', 'OK', false, ''); }
}
async function wipe(lockToo) { S = blank(); await Store.write(Object.keys(KEYS).map(k => [k, S[k]]), lockToo ? ['lock', 'drive'] : []); if (lockToo) DRV = null; await dropPhotos(await Store.keys()); if (lockToo) LOCK = null; }

/* ---------- Google Drive backup ----------
   Encrypted here, then stored by your own Google script (google-drive-script.txt). Your password makes two separate keys:
   one that locks the data and never leaves this phone, and one that only proves to the script that it's you.
   The daily copy holds everything except photos; each photo is sent once. */
let DRV = null, drvBusy = false, drvNote = '';
const drvSave = () => Store.write([['drive', DRV]]);
const toB64 = buf => { const u = new Uint8Array(buf), out = []; for (let i = 0; i < u.length; i += 32766) out.push(btoa(String.fromCharCode.apply(null, u.subarray(i, i + 32766)))); return out.join(''); };
const fromB64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
const DRV_URL = /^https:\/\/script\.google\.com\/(a\/)?(macros\/)([\w.-]+\/)?s\/[\w-]+\/exec$/;
const DRV_ERR = { 'wrong-password': 'That password isn’t right.', 'not-found': 'That file isn’t in your Drive any more.', 'already-claimed': 'This script is already set up. Try again.', 'unknown-action': 'Your Google script is an older version.' };
async function drvCall(body, url = DRV.url) {
  let t; try { t = await (await fetch(url, { method: 'POST', body: JSON.stringify(body), redirect: 'follow', credentials: 'omit' })).text(); } catch (e) { throw new Error('Couldn’t reach Google. Check that you’re online and the link is right.'); }
  let j; try { j = JSON.parse(t); } catch (e) { throw new Error('Google didn’t let the app in. In the script, check that “Who has access” is set to “Anyone”.'); }
  if (!j.ok) throw new Error(DRV_ERR[j.error] || 'Google said: ' + String(j.error).slice(0, 160)); return j.result;
}
const drvAsk = (action, o = {}) => drvCall({ action, token: DRV.token, ...o });
async function drvKeys(pw, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']), bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 600000 }, base, 512);
  return { key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), token: b64(bits.slice(32)) };
}
const packPhoto = p => { const a = new Uint8Array(p.full), b = new Uint8Array(p.thumb), o = new Uint8Array(4 + a.length + b.length); new DataView(o.buffer).setUint32(0, a.length); o.set(a, 4); o.set(b, 4 + a.length); return o; };
const openPhoto = buf => { const n = new DataView(buf).getUint32(0); return { full: buf.slice(4, 4 + n), thumb: buf.slice(4 + n) }; };
const drvHasData = () => ['dates', 'days', 'wish', 'checks', 'ideas', 'extra', 'cycles', 'plans', 'about', 'pins', 'meets', 'sched', 'jar'].some(k => S[k].length);
const drvState = () => !DRV ? 'Off' : drvNote || (DRV.error ? 'Last try didn’t work' : DRV.on === false ? 'Paused' : DRV.last ? `Last saved ${isoOf(new Date(DRV.last)) === today() ? 'today' : shortDate(isoOf(new Date(DRV.last)))}` : 'Connected');
const drvShow = t => { drvNote = t; const e = $('#dv-now'); if (e) e.textContent = drvState(); };
async function drvBackup(manual) {
  if (!DRV || drvBusy || !drvHasData()) return false; drvBusy = true; const me = DRV; DRV.tried = Date.now();
  try {
    drvShow('Backing up…'); const ids = usedPhotos(S), data = await seal(me.key, enc.encode(JSON.stringify({ app: 'Chagi', version: 1, exportedAt: new Date().toISOString(), data: S })));
    if (manual || !me.sent) me.sent = Object.fromEntries((await drvAsk('have')).map(x => [x, 1]));
    await drvAsk('save', { name: today(), data: toB64(data) });
    const todo = ids.filter(x => !me.sent[x]); let n = 0;
    for (const id of todo) { if (DRV !== me) return false; const p = await Store.get(id, 'photos'); n++; if (!p) continue; drvShow(`Sending photo ${n} of ${todo.length}`); await drvAsk('photo', { id, data: toB64(await seal(me.key, packPhoto(p))) }); me.sent[id] = 1; if (n % 5 === 0) await drvSave(); }
    if (DRV !== me) return false; me.last = Date.now(); delete me.error; await drvSave(); S.settings.lastBackup = me.last; await save('settings'); if (manual) toast('Backed up to Google Drive'); return true;
  } catch (e) { if (DRV === me) { me.error = e.message || String(e); await drvSave().catch(() => {}); if (manual) toast('Couldn’t back up'); } return false; }
  finally { drvBusy = false; drvShow(''); drawDrive(); }
}
function drvAuto() { // about once a day, when the app is open and online
  if (DEMO || !DRV || DRV.on === false || lockOpen || !navigator.onLine || (DRV.last && isoOf(new Date(DRV.last)) === today()) || (DRV.error && Date.now() - (DRV.tried || 0) < 3 * 36e5)) return; drvBackup(false);
}
function openDrive() { if (DEMO) return toast('Backups work in the real app, not in this preview'); openSheet(head('Google Drive backup') + '<div id="dv"></div>', 'dvsheet'); drawDrive(); }
function drawDrive() {
  const b = $('#dv'); if (!b || $('#dv-url')) return;
  if (!DRV) { b.innerHTML = `<p class="hint" style="margin:0 2px;font-size:14px">Once a day, 자기 saves an encrypted copy to your own Google Drive. It’s locked with your password before it leaves this phone.</p><label class="f" for="dv-url">Your Google script link</label><input class="in" id="dv-url" placeholder="https://script.google.com/…/exec" autocomplete="off" autocapitalize="none" spellcheck="false" inputmode="url"><p class="hint">Set the script up once on a computer. The steps are at the top of google-drive-script.txt in your chagi repo on GitHub.</p><div class="err"></div><button class="btn" id="dv-go" data-act="dvnext">Next</button>`; return; }
  b.innerHTML = `<div class="card" style="margin-top:0"><div class="sub">Status</div><div id="dv-now" style="font-size:18px;font-weight:700;margin-top:2px">${esc(drvState())}</div>${DRV.error ? `<div class="err" style="margin-top:6px">${esc(DRV.error)}</div>` : ''}</div>
   <label class="tog"><input type="checkbox" id="dv-on" ${DRV.on === false ? '' : 'checked'}> Back up every day</label><p class="hint">It runs when you open 자기 online. The newest 30 days are kept in “Chagi backups” in your Drive.</p>
   <button class="btn" data-act="dvnow">Back up now</button><button class="btn ghost" style="margin-top:10px" data-act="dvlist">Restore from Drive</button><button class="btn danger" data-act="dvoff">Disconnect</button>`;
}
async function drvNext() { // the script tells us whether this is a first set-up or a phone joining an existing one
  const url = val('dv-url').replace(/\?.*$/, ''), go = $('#dv-go'); if (!DRV_URL.test(url)) return setErr('That doesn’t look right. The link starts with https://script.google.com and ends in /exec.');
  go.disabled = true; go.textContent = 'Checking…'; let h; try { h = await drvCall({ action: 'hello' }, url); } catch (e) { go.disabled = false; go.textContent = 'Next'; return setErr(e.message); }
  $('#dv').innerHTML = `<input type="hidden" id="dv-url" value="${esc(url)}"><p class="hint" style="margin:0 2px;font-size:14px">${h.claimed ? 'You’ve set this up before. Type the same backup password.' : 'Choose a password for your backups. You’ll need it to restore on a new phone.'}</p><label class="f" for="dv-pw">Backup password</label><input class="in" type="password" id="dv-pw" autocomplete="off">${h.claimed ? '' : '<label class="f" for="dv-pw2">Type it again</label><input class="in" type="password" id="dv-pw2" autocomplete="off"><p class="hint">Nobody can recover this for you. Without it, your backups can’t be opened, so save it in your password manager.</p>'}<div class="err"></div><button class="btn" id="dv-go" data-act="dvjoin" data-salt="${esc(h.claimed ? h.salt : '')}">Connect</button>`;
}
async function drvJoin(el) {
  const url = val('dv-url'), pw = $('#dv-pw').value, old = el.dataset.salt, two = $('#dv-pw2'); if (!old && pw.length < 10) return setErr('Use at least 10 characters.'); if (two && pw !== two.value) return setErr('Those don’t match.'); if (!pw) return setErr('Type your password.');
  el.disabled = true; el.textContent = 'Connecting…';
  try { const salt = old || b64(crypto.getRandomValues(new Uint8Array(16))), k = await drvKeys(pw, salt); if (!old) await drvCall({ action: 'claim', salt, token: k.token }, url); const have = await drvCall({ action: 'have', token: k.token }, url); DRV = { url, token: k.token, key: k.key, on: true, sent: Object.fromEntries(have.map(x => [x, 1])) }; await drvSave(); }
  catch (e) { DRV = null; el.disabled = false; el.textContent = 'Connect'; return setErr(e.message); }
  $('#dv').innerHTML = ''; drawDrive(); if (old && !drvHasData()) { toast('Connected'); return drvList(); } toast('Connected'); drvBackup(true); render();
}
async function drvList() {
  toast('Looking in your Drive…'); let L; try { L = await drvAsk('list'); } catch (e) { return ask('Couldn’t look in your Drive', e.message, 'OK', false, ''); }
  openSheet(head('Restore from Drive') + (L.length ? `<p class="hint" style="margin:0 2px 10px">Pick a day. What’s on this phone will be replaced.</p><div class="card list" style="margin-top:0">${L.map(x => `<button class="lrow" data-act="dvget" data-v="${esc(x.name)}"><span>${shortDate(x.name)}<small>${Math.max(1, Math.round(x.size / 1024))} KB, photos not included</small></span><i>›</i></button>`).join('')}</div>` : '<div class="empty">No backups in your Drive yet.</div>'), 'dvlist');
}
async function drvRestore(name) {
  if (drvBusy) return toast('Wait for the backup to finish first'); drvBusy = true;
  try {
    let raw; try { raw = JSON.parse(new TextDecoder().decode(await unseal(DRV.key, fromB64(await drvAsk('load', { name }))))); } catch (e) { throw e.name === 'OperationError' ? new Error('That backup couldn’t be unlocked.') : e; }
    const data = cleanData(raw.data || {}), local = new Set(await Store.keys()), have = new Set(await drvAsk('have')), all = usedPhotos(data), ids = all.filter(x => local.has(x) || have.has(x)), miss = all.length - ids.length;
    if (!await ask('Replace what’s on this phone?', `Backup from ${longDate(name)}:\n${pl(data.dates.length, 'date')}, ${pl(ids.length, 'photo')}, ${pl(data.checks.length, 'check-in')}, ${pl(data.wish.length, 'wishlist item')}.${miss ? `\n\n${pl(miss, 'photo')} hadn’t finished uploading and can’t be restored.` : ''}\n\nEverything in 자기 now will be replaced.`, 'Restore', drvHasData())) return;
    const box = $('.dvlist .panel'); let n = 0, cur = null; const step = () => { if (box) box.innerHTML = `<div class="grab"></div><div class="empty" style="font-size:16px">Restoring… ${ids.length ? `photo ${Math.min(n, ids.length)} of ${ids.length}` : ''}<br><small>Keep 자기 open until it’s done.</small></div>`; }; step();
    const get = async id => { if (cur && cur.id === id) return cur.p; n++; step(); cur = { id, p: local.has(id) ? await Store.get(id, 'photos') : openPhoto(await unseal(DRV.key, fromB64(await drvAsk('getphoto', { id })))) }; return cur.p; };
    await applyBackup({ data, photos: ids.map(id => ({ id, full: [id, 'full'], thumb: [id, 'thumb'] })), part: async ([id, k]) => (await get(id))[k] }); closeAll(); go('home', { ht: 'ov' }); toast('Restored from Google Drive');
  } catch (e) { closeSheet($('.dvlist')); await ask('Couldn’t restore', (e.message || e.name) + '\nNothing on this phone was changed.', 'OK', false, ''); }
  finally { drvBusy = false; }
}

/* ---------- what each button does ---------- */
const swap = fn => { closeAll(); after(fn); };
const seg = (box, el) => $$(`${box} button`).forEach(b => b.classList.toggle('on', b === el));
const dirty = () => { const o = $$('#sheets .ov').filter(x => !x._closing).pop(); if (o) o._dirty = true; };
const A = {
  tab: el => go(el.dataset.tab, el.dataset.tab === 'cal' && UI.tab !== 'cal' ? { mk: curMonth() } : el.dataset.tab === 'home' && UI.tab === 'home' ? { ht: 'ov' } : { list: '', aq: '' }), hometab: el => { UI.ht = el.dataset.v; render(); }, close: el => tryClose(el.closest('.ov')), settings: openSettings, golist: el => el.dataset.v === 'pins' ? openPins() : go('lists', { list: el.dataset.v }), gomonth: el => go('cal', { mk: el.dataset.v }),
  setup2: () => swap(() => openSetup()), cal: el => { const { v, id } = el.dataset, ov = el.closest('.ov'); if (ov && ov._dirty) return toast('Save your changes first'); openCal(v, id); }, calgo: calGo,
  setup: () => { closeAll(); openSetup(); }, ssave: saveSetup, snooze: async () => { S.settings.snooze = Date.now(); await save('settings'); render(); },
  mileadd: () => openEvent(null, true), milepick: el => { const own = el.dataset.i === '-1', [e, n, w, g] = own ? ['💗', '', '', false] : MILES[+el.dataset.i]; $('#e-nw').hidden = false; $('#e-emos').hidden = !own; $('#e-nl').textContent = own ? 'Name' : 'Name (change it if you like)'; $('#e-emoji').value = e; $('#e-name').value = n; $('#e-word').value = w; EF.gift = g; $('#e-bday').checked = false; $$('[data-act=milepick]').forEach(b => b.classList.toggle('on', b === el)); EF.rep = 'year'; seg('#e-rep', $('#e-rep [data-v=year]')); evHint(); dirty(); },
  evadd: () => openEvent(), evedit: el => openEvent(el.dataset.id), evauto: el => viewAuto(el.dataset.id), evsave: saveEvent, evemo: el => { $('#e-emoji').value = el.dataset.v; dirty(); }, evrep: el => { EF.rep = el.dataset.v; seg('#e-rep', el); evHint(); dirty(); },
  evdel: async el => { if (!await ask('Delete this date?', 'It will stop counting.', 'Delete', true)) return; S.days = S.days.filter(d => d.id !== el.dataset.id); if (S.settings.main === el.dataset.id) S.settings.main = ''; await save('days', 'settings'); closeAll(); render(); },
  mon: el => { UI.mk = shiftMonth(UI.mk, +el.dataset.n); render(); }, monnow: () => { UI.mk = curMonth(); render(); }, day: el => openDay(el.dataset.d), dayadd: el => { const d = el.dataset.d; swap(() => openAdd(d)); },
  dotset: el => { $$('button', el.parentNode).forEach(b => b.classList.toggle('on', b === el)); dirty(); },
  emos: () => { if ($('#sheets .ov')) swap(openEmos); else openEmos(); }, emosave: saveEmos, tydel: el => delType(el.dataset.id), tyback: async el => { S.settings.off = S.settings.off.filter(x => x !== el.dataset.id); await save('settings'); drawTypes(); }, tyedit: el => openTypes(el.dataset.v), tynew: () => openNewType(NT), tagnew: el => { const { w, i } = el.dataset; openNewType('cat', async k => { if (w === 'dtag') { DF.stops[+i].cat = k; dirty(); } else if (w === 'ifcat') { IF.cat = k; dirty(); } else { TG[+i].cat = ''; await putTag(+i, k); } }); }, emoreset: async () => { S.settings.emo = {}; S.settings.dots = {}; S.settings.cycEmoji = ''; await save('settings'); closeAll(); render(); toast('Back to the original ones'); },
  add: () => openAdd(), dadd: el => { const d = el.dataset.d; swap(() => openDate(null, d ? { date: d } : {})); }, mtadd: el => { const d = el.dataset.d; swap(() => openMeet(null, d)); }, kadd: el => { const d = el.dataset.d; swap(() => openKey(null, d)); },
  mpadd: async () => { const f = MF, P = await pickPhotos(); if (MF !== f || !$('#m-ph')) return; f.photos.push(...P); drawMPhotos(); dirty(); }, mprm: el => { MF.photos.splice(+el.dataset.i, 1); drawMPhotos(); dirty(); }, mpfirst: el => { const i = +el.dataset.i; if (!i) return; MF.photos.unshift(...MF.photos.splice(i, 1)); drawMPhotos(); dirty(); },
  mpview: el => { const m = byId(S.meets, el.dataset.id); openViewer(m.photos.map(id => ({ id, title: m.title, sub: shortDate(m.date) })), +el.dataset.i, m.date > today() ? '' : `<button class="btn" data-act="vmfav" data-id="${m.id}">Make it ${MONTH[+m.date.slice(5, 7) - 1]}’s photo</button>`); },
  vmfav: async el => { const m = byId(S.meets, el.dataset.id), v = $('.view .vs'); S.fav[m.date.slice(0, 7)] = m.photos[Math.round(v.scrollLeft / v.clientWidth)]; await save('fav'); closeViewer(); render(); toast('On your photo wall'); },
  msave: saveMeet, mkind: el => { MF.auto = false; setMeetKind(el.dataset.v); dirty(); }, mfill: el => { const m = byId(S.meets, el.dataset.id); MF.auto = false; setMeetKind(typeOff(m.kind) ? '' : m.kind || ''); $('#m-title').value = m.title; $('#m-place').value = m.place; $('#m-map').value = m.map || ''; dirty(); }, mopen: el => { const id = el.dataset.id; if ($('#sheets .ov')) swap(() => viewMeet(id)); else viewMeet(id); }, medit: el => { const id = el.dataset.id; if ($('#sheets .ov')) swap(() => openMeet(id)); else openMeet(id); }, mdel: async el => { const pics = byId(S.meets, el.dataset.id).photos || []; if (!await ask('Delete this meet-up?', `It will stop counting as a day you met.${pics.length ? ` Its ${pl(pics.length, 'photo')} will be deleted from 자기 too. Your phone’s own photos aren’t touched.` : ''}`, 'Delete', true)) return; S.meets = S.meets.filter(m => m.id !== el.dataset.id); await save('meets'); await dropPhotos(pics); closeAll(); render(); },
  ksave: saveKey, krep: el => { KF.rep = el.dataset.v; seg('#k-rep', el); drawKDays(); dirty(); }, kday: el => { const d = +el.dataset.v; KF.auto = false; KF.days = KF.days.includes(d) ? KF.days.filter(x => x !== d) : [...KF.days, d]; drawKDays(); dirty(); }, ktnew: () => openNewType('', k => { KF.type = k; dirty(); }), mtnew: () => openNewType('meet', k => { MF.kind = k; MF.auto = false; dirty(); }), ntsave: saveNewType, kall: el => { const id = el.dataset.id; swap(() => openKey(id)); }, kskip: async el => { const k = byId(S.sched, el.dataset.id); k.skip = [...(k.skip || []), el.dataset.d]; await save('sched'); closeAll(); render(); toast('Removed for that day'); },
  kwho: el => { KF.who = el.dataset.v; seg('#k-who', el); dirty(); }, ktype: el => { KF.type = el.dataset.v; seg('#k-type', el); if (KF.type === 'surprise' && !KF.id) { KF.who = 'me'; $$('#k-who button').forEach(b => b.classList.toggle('on', b.dataset.v === 'me')); } $('#k-hw').hidden = KF.type !== 'surprise'; dirty(); }, kedit: el => { const { id, d } = el.dataset, k = byId(S.sched, id), f = () => d && weekly(k) ? viewKeyDay(id, d) : openKey(id); if ($('#sheets .ov')) swap(f); else f(); }, kdel: async el => { if (!await ask('Delete this event?', weekly(byId(S.sched, el.dataset.id)) ? 'Every week of it will be removed.' : 'This can’t be undone.', 'Delete', true)) return; S.sched = S.sched.filter(k => k.id !== el.dataset.id); await save('sched'); closeAll(); render(); },
  dopen: el => { const id = el.dataset.id; if ($('#sheets .ov')) swap(() => viewDate(id)); else viewDate(id); }, dedit: el => { const id = el.dataset.id; if ($('#sheets .ov')) swap(() => openDate(id)); else openDate(id); }, dsave: saveDate,
  dsadd: () => { DF.stops.push({ title: '', place: '' }); drawDStops(); dirty(); $$('[data-ds=title]').pop().focus(); }, dsx: el => { DF.stops.splice(+el.dataset.i, 1); drawDStops(); dirty(); },
  drate: el => { const x = DF.stops[+el.dataset.i], v = +el.dataset.v; x.rating = x.rating === v ? 0 : v; $(`[data-r="${el.dataset.i}"]`).innerHTML = rateHtml(el.dataset.i, x.rating); drawDay(); dirty(); }, drev: async el => { byId(S.dates, el.dataset.id).reviewed = true; await save('dates'); render(); },
  dcover: el => { const i = +el.dataset.i; if (!i) return; DF.photos.unshift(...DF.photos.splice(i, 1)); DF.cov = Date.now(); drawDPhotos(); dirty(); },
  vcover: async el => { const d = byId(S.dates, el.dataset.id), s = $('.view .vs'), id = d.photos[Math.round(s.scrollLeft / s.clientWidth)]; d.photos = [id, ...d.photos.filter(x => x !== id)]; d.cov = Date.now(); await save('dates'); closeViewer(); render(); if ($('#sheets .ov')) swap(() => viewDate(d.id)); toast('Cover photo changed'); },
  dphoto: el => openDPhoto(+el.dataset.i), dpst: el => { DF.photos[+el.dataset.i].st = el.dataset.v === '' ? undefined : DF.stops[+el.dataset.v]; dpDone(); }, dpcov: el => { DF.photos.unshift(...DF.photos.splice(+el.dataset.i, 1)); DF.cov = Date.now(); dpDone(); }, dpdel: el => { DF.photos.splice(+el.dataset.i, 1); dpDone(); },
  dpha: async el => { const f = DF, st = el.dataset.i ? f.stops[+el.dataset.i] : undefined, P = await pickPhotos(); if (DF !== f || !$('#d-ph')) return; f.photos.push(...P.map(p => ({ ...p, st }))); drawDPhotos(); dirty(); }, dphx: el => { DF.photos.splice(+el.dataset.i, 1); drawDPhotos(); dirty(); },
  ddel: async el => { const d = byId(S.dates, el.dataset.id); if (!await ask(`Delete “${d.title}”?`, d.photos.length ? `Its ${pl(d.photos.length, 'photo')} will be deleted from 자기 too. Your phone’s own photos aren’t touched.` : 'This can’t be undone.', 'Delete', true)) return; S.dates = S.dates.filter(x => x !== d); S.ideas.concat(S.plans).forEach(i => { if (i.dateId === d.id) i.dateId = ''; }); await save('dates', 'ideas', 'plans'); await dropPhotos(d.photos); closeAll(); render(); toast('Deleted'); },
  pview: el => { const d = byId(S.dates, el.dataset.id); openViewer(d.photos.map(id => ({ id, title: ((stopsOf(d).length > 1 && stopsOf(d).find(x => (x.pics || []).includes(id))) || d).title, sub: shortDate(d.date) })), +el.dataset.i, (d.photos.length > 1 || S.dates.some(x => x !== d && x.date === d.date && x.photos.length) ? `<button class="btn ghost" data-act="vcover" data-id="${d.id}">Use as calendar cover</button>` : '') + (isPlan(d) ? '' : `<button class="btn" data-act="vfav" data-id="${d.id}">Make it ${MONTH[+d.date.slice(5, 7) - 1]}’s photo</button>`)); },
  vfav: async el => { const d = byId(S.dates, el.dataset.id), s = $('.view .vs'), id = d.photos[Math.round(s.scrollLeft / s.clientWidth)]; S.fav[d.date.slice(0, 7)] = id; await save('fav'); closeViewer(); render(); toast('On your photo wall'); }, vclose: closeViewer,
  mview: el => viewMonth(el.dataset.mk), mnote: el => { const { id, mk } = el.dataset; closeViewer(); openNote(id, mk); }, xnsave: saveNote, mchange: el => { closeViewer(); openMonthPick(el.dataset.mk); }, mpick: el => openMonthPick(el.dataset.mk),
  mset: async el => { S.fav[el.dataset.mk] = el.dataset.id; await save('fav'); closeAll(); render(); toast('On your photo wall'); }, munset: async el => { delete S.fav[el.dataset.mk]; await save('fav'); closeAll(); render(); },
  mrm: el => rmExtras(el.dataset.mk, [el.dataset.id]), mrmall: el => rmExtras(el.dataset.mk, spareExtras(el.dataset.mk).map(x => x.id)),
  madd: async el => { const mk = el.dataset.mk, P = await pickPhotos(); if (!P.length) return; try { await Store.write(P.map(p => [p.id, p.data]), [], 'photos'); P.forEach(p => S.extra.push({ id: p.id, mk })); if (P.length === 1) S.fav[mk] = P[0].id; await save('extra', 'fav'); } catch (e) { return toast('Couldn’t save that photo. Your phone may be low on space.'); } closeAll(); render(); if (P.length > 1) after(() => openMonthPick(mk)); else after(() => openNote(P[0].id)); },
  wadd: () => openWishEdit(), wsave: saveWish, wopen: el => viewWish(el.dataset.id), wedit: el => { const id = el.dataset.id; swap(() => openWishEdit(id)); }, wkind: el => { UI.wk = el.dataset.v; render(); }, whist: el => { UI.wh = UI.wh === el.dataset.v ? '' : el.dataset.v; render(); }, wfk: el => { WF.kind = el.dataset.v; seg('#w-kind', el); dirty(); if (!WF.id && !WF.wt) { $('#w-wait').checked = WF.kind === 'think'; wHint(); } },
  plopen: el => viewPlace(el.dataset.id), plsort: el => { UI.plsort = el.dataset.v; render(); }, plf: el => { UI.plf = el.dataset.v; render(); }, plagain: el => setAgain(el.dataset.id, el.dataset.v), plname: el => renamePlace(el.dataset.id), plplan: el => { const p = ourPlaces().find(x => x.k === el.dataset.id); swap(() => openPlan(null, [{ ...blankStep(), place: p.name, map: p.map }])); },
  gpick: el => openGiftPick(el.dataset.id), gadd: el => { const id = el.dataset.id; if ($('#sheets .ov')) swap(() => openWishEdit(null, id)); else openWishEdit(null, id); }, gset: async el => { byId(S.wish, el.dataset.id).occ = el.dataset.v; await save('wish'); closeAll(); render(); toast('Picked'); }, gx: async el => { S.settings.giftx = { ...(S.settings.giftx || {}), [el.dataset.id]: el.dataset.v }; await save('settings'); render(); },
  jadd: () => openJar(), jadd2: () => { closeAll(); openJar(); }, jsave: saveJar, jkind: el => { JF.kind = el.dataset.v; seg('#j-kind', el); $('#j-text').placeholder = jarPh(JF.kind); dirty(); }, jopen: el => viewJar(el.dataset.id), jpull: pullJar, jf: el => { UI.jf = el.dataset.v; render(); }, jedit: el => { const id = el.dataset.id; swap(() => openJar(id)); }, jfav: async el => { const j = byId(S.jar, el.dataset.id); j.fav = !j.fav; await save('jar'); el.textContent = j.fav ? 'Remove from favourites' : 'Add to favourites'; render(); },
  jcopy1: el => copyText(jarText(byId(S.jar, el.dataset.id))), jcopy: () => copyText(jarList().filter(j => !UI.jf || j.fav).map(j => `${jarText(j)}\n${longDate(j.date)}`).join('\n\n')), jdel: async el => { if (!await ask('Take this out of the jar?', 'This can’t be undone.', 'Delete', true)) return; S.jar = S.jar.filter(j => j.id !== el.dataset.id); await save('jar'); closeAll(); render(); },
  search: openSearch, srall: el => { SRALL.add(el.dataset.v); drawSearch(); }, sropen: el => { document.activeElement && document.activeElement.blur(); SROPEN[el.dataset.v](el.dataset.id); }, memx: async () => { S.settings.otd = today(); await save('settings'); render(); },
  tagall: () => { if ($('#sheets .ov')) swap(openTags); else openTags(); }, tagset: setTag,
  dpay: el => { const x = DF.stops[+el.dataset.i]; x.payer = x.payer === el.dataset.v ? '' : el.dataset.v; drawSpend(+el.dataset.i); dirty(); },
  dtag: el => { const x = DF.stops[+el.dataset.i], v = el.dataset.v; x.cat = x.cat === v ? '' : v; $(`[data-tags="${el.dataset.i}"]`).innerHTML = catChips(el.dataset.i, x.cat); dirty(); },
  sugpick: pickSug,
  mappaste: async el => { const x = el.previousElementSibling; try { const t = (await navigator.clipboard.readText()).trim(); x.value = readMap(t) || t; x.dispatchEvent(new Event('input', { bubbles: true })); dirty(); } catch (e) { toast('Press and hold in the link box, then tap Paste'); } },
  wpaste: async () => { try { const t = (await navigator.clipboard.readText()).trim(), u = (t.match(/https?:\/\/\S+/) || [t])[0]; $('#w-url').value = u; if (!val('w-store')) $('#w-store').value = storeFrom(fixUrl(u)); dirty(); } catch (e) { toast('Press and hold in the link box, then tap Paste'); } },
  wphoto: async () => { const f = WF, [x] = await pickFiles('image/*'); if (!x) return; try { const c = drawTo(await loadImg(x), 700); if (WF !== f) return; f.photo = c.toDataURL('image/jpeg', .75); drawWPhoto(); dirty(); } catch (e) { toast('That photo couldn’t be read'); } }, wphotox: () => { WF.photo = ''; drawWPhoto(); dirty(); },
  wbuy: async el => { const w = byId(S.wish, el.dataset.id), v = await askText('How much did you pay?', w.price ? `Listed at ${money(w.price)}. Leave it empty to use that.` : 'Leave it empty to skip.', { ok: 'Mark as bought' }); if (v === null) return; w.paid = toPrice(v) || w.price; w.status = 'bought'; await save('wish'); closeAll(); render(); toast('Marked as bought'); },
  wset: async el => { const w = byId(S.wish, el.dataset.id), v = el.dataset.v; w.status = v; if (v === 'given') w.givenOn = today(); if (v === 'open') w.paid = 0; await save('wish'); closeAll(); render(); toast({ given: 'Marked as given', skipped: 'Taken off the list', open: 'Back on the list', bought: 'Marked as bought' }[v]); },
  wdel: async el => { const w = byId(S.wish, el.dataset.id); if (!await ask(`Delete “${w.name}”?`, 'This can’t be undone.', 'Delete', true)) return; S.wish = S.wish.filter(x => x !== w); await save('wish'); closeAll(); render(); },
  cadd: () => openCheck(), csave: saveCheck, copen: el => viewCheck(el.dataset.id), cedit: el => { const id = el.dataset.id; swap(() => openCheck(id)); }, cset: () => { if ($('#sheets .ov')) swap(openCheckSet); else openCheckSet(); }, cssave: async () => { let e = +val('cs-every') || parseInt(val('cs-c'), 10); if (!(e >= 1 && e <= 365)) return setErr('Enter a number of days from 1 to 365.'); const n = val('cs-next'), l = lastCheck(); S.settings.every = e; S.settings.nextCheck = validDate(n) && !(l && n === addDays(l, e)) ? n : ''; await save('settings'); closeAll(); render(); toast('Saved'); },
  cdel: async el => { if (!await ask('Delete this conversation?', 'This can’t be undone.', 'Delete', true)) return; S.checks = S.checks.filter(c => c.id !== el.dataset.id); await save('checks'); closeAll(); render(); },
  iadd: () => openIdea(), isave: saveIdea, iopen: el => viewIdea(el.dataset.id), iedit: el => { const id = el.dataset.id; swap(() => openIdea(id)); }, icat: el => { UI.cat = el.dataset.v; render(); }, ifcat: el => { IF.cat = el.dataset.v; $('#i-cat').innerHTML = ideaChips(); dirty(); },
  ifwhen: el => { IF.when = el.dataset.v; seg('#i-when', el); dirty(); },
  irand: () => { const L = S.ideas.filter(i => ideaState(i) === 'open' && (!UI.cat || i.cat === UI.cat)), C = L.length > 1 ? L.filter(i => i.id !== UI.last) : L, p = C[Math.floor(Math.random() * C.length)]; if (!p) return; UI.last = p.id; if ($('#sheets .ov')) swap(() => viewIdea(p.id, true)); else viewIdea(p.id, true); },
  iplan: el => { const i = byId(S.ideas, el.dataset.id); swap(() => openPlan(null, [{ title: i.title, place: i.place, map: i.map || '', cat: i.cat, time: '', cost: i.cost, ideaId: i.id }])); }, isug: el => { const id = el.dataset.id; swap(() => openSuggest(id)); }, idone: async el => { const i = byId(S.ideas, el.dataset.id); i.done = !i.done; await save('ideas'); closeAll(); render(); }, idel: async el => { if (!await ask('Delete this idea?', 'This can’t be undone.', 'Delete', true)) return; S.ideas = S.ideas.filter(i => i.id !== el.dataset.id); await save('ideas'); closeAll(); render(); },
  cyadd: () => openCyc(), cyedit: el => openCyc(el.dataset.id), cysave: saveCyc, cyemo: openCycEmo, cyemoset: el => setCycEmo(el.dataset.v), cyemoown: () => setCycEmo(oneEmoji(val('cy-own'))), cydel: async el => { if (!await ask('Delete this entry?', 'The estimate will be worked out again without it.', 'Delete', true)) return; S.cycles = S.cycles.filter(c => c.id !== el.dataset.id); await save('cycles'); closeAll(); render(); },
  aadd: el => openAbout(null, el.dataset.cat ? { cat: el.dataset.cat, label: el.dataset.label } : {}), asave: saveAbout, aopen: el => viewAbout(el.dataset.id), aedit: el => { const id = el.dataset.id; swap(() => openAbout(id)); }, afcat: el => { AF.cat = el.dataset.v; seg('#a-cat', el); dirty(); }, acopy: el => copyText(byId(S.about, el.dataset.id).value), adel: async el => { if (!await ask('Delete this note?', 'This can’t be undone.', 'Delete', true)) return; S.about = S.about.filter(a => a.id !== el.dataset.id); await save('about'); closeAll(); render(); },
  psug: () => openSuggest(), padd: () => openPlan(), sgset: el => { SG[el.dataset.k] = el.dataset.k === 'max' ? (el.dataset.v === 'any' ? Infinity : +el.dataset.v) : el.dataset.v; shuffleSuggest(); drawSuggest(); }, sginc: el => { const id = el.dataset.id; SG.inc = SG.inc.includes(id) ? SG.inc.filter(x => x !== id) : [...SG.inc, id]; shuffleSuggest(); drawSuggest(); }, sgmix: () => { shuffleSuggest(); drawSuggest(); }, sguse: el => { const st = structuredClone(SG.out[+el.dataset.i]); swap(() => openPlan(null, st)); },
  psadd: () => { PF.steps.push(blankStep()); drawSteps(); dirty(); $$('[data-ps=title]').pop().focus(); }, psup: el => moveStep(+el.dataset.i, -1), psdn: el => moveStep(+el.dataset.i, 1), psx: el => { PF.steps.splice(+el.dataset.i, 1); drawSteps(); dirty(); }, pspick: pickIdeas, pspok: el => { const ids = $$('[data-pi]:checked').map(x => x.dataset.pi); PF.steps = PF.steps.filter(s => s.title.trim() || s.place).concat(ids.map(id => { const i = byId(S.ideas, id); return { title: i.title, place: i.place, map: i.map || '', cat: i.cat, time: '', cost: i.cost, ideaId: i.id }; })); closeSheet(el.closest('.ov')); drawSteps(); const o = $('.plansheet'); if (o) o._dirty = true; },
  psave: savePlan, popen: el => viewPlan(el.dataset.id), pedit: el => { const id = el.dataset.id; swap(() => openPlan(id)); }, pcopy: el => copyText(planText(byId(S.plans, el.dataset.id))), pdel: async el => { const p = byId(S.plans, el.dataset.id); if (!await ask('Delete this plan?', p.dateId ? 'The date stays in your calendar. Only the list of stops is deleted.' : 'This can’t be undone.', 'Delete', true)) return; S.plans = S.plans.filter(x => x !== p); await save('plans'); closeAll(); render(); },
  recap: el => openRecap(el.dataset.v), recapx: async el => { const v = el.dataset.v; S.settings[v.length === 4 ? 'recapY' : 'recapM'] = v; await save('settings'); render(); toast('It’s saved under Us, Recaps'); },
  pinadd: addPins, pinnote: () => openPinEdit(), pinf: el => { UI.pt = el.dataset.v; render(); }, pinopen: el => viewPin(el.dataset.id), pinedit: el => { const id = el.dataset.id; swap(() => openPinEdit(id)); }, pinsave: savePin, nftag: el => { NF.tag = el.dataset.v; seg('#n-tag', el); dirty(); }, nfphx: () => { NF.photo = ''; NF.data = null; drawPinPhoto(); dirty(); },
  nfph: async () => { const f = NF, [x] = await pickFiles('image/*'); if (!x) return; try { const p = await makePhoto(x, true); if (NF !== f || !$('#n-ph')) return; f.photo = uid(); f.ar = p.ar; f.data = { full: p.full, thumb: p.thumb }; thumbs.set(f.photo, blobUrl(p.thumb)); drawPinPhoto(); dirty(); } catch (e) { toast('That photo couldn’t be read'); } },
  pinview: el => { const L = pinsShown().filter(p => p.photo), i = L.findIndex(p => p.id === el.dataset.id); openViewer(L.map(p => ({ id: p.photo, title: p.title || PTAG[p.tag][1], sub: PTAG[p.tag][1] })), Math.max(0, i)); }, pinfav: async el => { const p = byId(S.pins, el.dataset.id); p.fav = !p.fav; await save('pins'); closeAll(); render(); }, pindel: async el => { const p = byId(S.pins, el.dataset.id); if (!await ask('Delete this?', 'This can’t be undone. Your phone’s own photos aren’t touched.', 'Delete', true)) return; S.pins = S.pins.filter(x => x !== p); if (UI.pt && !pinsShown().length) UI.pt = ''; await save('pins'); if (p.photo) await dropPhotos([p.photo]); closeAll(); render(); },
  pinset: openPinSet, pinsetsave: async () => { S.settings.pinName = val('ps-name'); S.settings.pinLock = $('#ps-lock').checked; await save('settings'); closeAll(); render(); toast('Saved'); },
  lockset: () => { if (!window.isSecureContext) return toast('App lock needs the https link'); swap(() => openLockSet()); }, lklen: el => { LS.len = +el.dataset.v; drawLockSet(); }, lknext: lockNext, lockchange: async () => { if (await checkPin('Change passcode')) swap(() => openLockSet(true)); }, lockoff: async () => { if (await checkPin('Turn off app lock')) { LOCK = null; await Store.write([], ['lock']); closeAll(); render(); toast('App lock is off'); } },
  backup: () => { if (DEMO) return openBackup(); swap(openBackup); }, bgo: () => { const a = $('#b-pw').value, b = $('#b-pw2').value; if (a.length < 8) return setErr('Use at least 8 characters.'); if (a !== b) return setErr('Those don’t match.'); makeBackup(a); }, bopen: async () => { if (await ask('Save without a password?', 'Anyone who gets the file can read your notes and see your photos.', 'Save without a password')) makeBackup(''); }, restore: doRestore, drive: () => { if (DEMO) return openDrive(); swap(openDrive); }, dvnext: drvNext, dvjoin: drvJoin, dvnow: () => { if (!drvHasData()) return toast('Nothing to back up yet'); drvBackup(true); }, dvlist: drvList, dvget: el => drvRestore(el.dataset.v), dvoff: async () => { if (!await ask('Disconnect Google Drive?', 'Daily backups will stop. The copies already in your Drive stay there. To reconnect, you’ll need the script link and your backup password.', 'Disconnect', true)) return; DRV = null; await Store.write([], ['drive']); drawDrive(); render(); },
  erase: async () => { if (!await ask('Erase everything?', 'All your dates, meet-ups, events, photos, check-ins, plans, notes, little things, cycle history, moodboard, wishlist and ideas on this phone will be deleted. Make a backup first if you might want them.', 'Erase everything', true)) return; await wipe(false); closeAll(); go('home'); after(() => openSetup(true)); }
};
const saving = new Set();
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el || el.disabled || lockOpen) return; const act = el.dataset.act, f = A[act]; if (!f) return; e.preventDefault();
  const ov = el.closest('.ov'); if ((ov && ov._closing) || saving.has(act)) return; // a second tap on something already saving or closing
  if (/save$/.test(act)) saving.add(act); (async () => f(el))().catch(err => { console.error(err); }).finally(() => saving.delete(act)); });
document.addEventListener('focusin', e => { if (!e.target.closest('.sug')) closeSug(); if (e.target.matches(PLACEIN)) showSug(e.target); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('.sug') && !e.target.matches(PLACEIN)) setTimeout(closeSug, 250); });
document.addEventListener('input', e => { const x = e.target; if (x.matches(PLACEIN)) setTimeout(() => { if (x.isConnected && document.activeElement === x) showSug(x); }); if (x.classList.contains('emoji') && !e.isComposing) { const v = oneEmoji(x.value); if (v && v !== x.value) x.value = v; } if (x.dataset.ds && DF) { DF.stops[+x.dataset.i][x.dataset.ds] = x.value; if (x.dataset.ds === 'spent') drawSpend(+x.dataset.i); } if (x.dataset.ps && PF) { const st = PF.steps[+x.dataset.i]; st[x.dataset.ps] = x.dataset.ps === 'cost' ? readCost(x.value) : x.value; if (x.dataset.ps === 'title') delete st.ideaId; drawCost(); } if (x.id === 'm-title' && MF && MF.auto) setMeetKind(autoKind(x.value)); if (x.id === 'sr-q') { UI.sq = x.value; SRALL = new Set(); drawSearch(); } if (x.id === 'a-q') { UI.aq = x.value; const q = x.value.trim().toLowerCase(); $('#a-list').innerHTML = aboutList(S.about.filter(a => (a.label + ' ' + a.value).toLowerCase().includes(q))); } if (x.id === 'e-name' && EF && EF.gift === undefined) evHint(); if (e.target.id === 'w-price') wHint(); if (e.target.id === 'cs-c') { const n = parseInt(e.target.value, 10); if (n >= 1 && n <= 365 && lastCheck()) $('#cs-next').value = addDays(lastCheck(), n); } });
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.cyc) { S.settings[el.dataset.cyc] = el.checked; await save('settings'); } else if (el.id === 'd-date') datePlan(); else if (el.dataset.ds === 'title' && $('#d-ph') && DF.stops.length > 1) drawDPhotos(); else if (el.id === 'e-gift') EF.gift = el.checked; else if (el.id === 'e-bday' || el.id === 'e-home') evHint(); else if (el.id === 'au-home') { S.settings.firstHome = el.checked; await save('settings'); render(); } else if (el.id === 'au-gift') { S.settings.giftAnn = el.checked; await save('settings'); render(); } else if (el.id === 'cl-hide') calHide(); else if (el.id === 'k-start') drawKDays(); else if (el.id === 'p-date') showClash('p-clash', el.value); else if (el.id === 'w-wait') { WF.wt = true; wHint(); } else if (el.id === 'w-url') { if (!val('w-store') && el.value.trim()) $('#w-store').value = storeFrom(fixUrl(el.value.trim())); }
  else if (el.id === 'c-date') { if (!CF.touched && validDate(el.value)) $('#c-next').value = addDays(el.value, every()); checkNx(); } else if (el.id === 'c-next') CF.touched = true; else if (el.id === 'c-counts') checkNx();
  else if (el.id === 'cs-every') { $('#cs-cw').hidden = el.value !== '0'; if (+el.value && lastCheck()) { $('#cs-next').value = addDays(lastCheck(), +el.value); } }
  else if (el.id === 'dv-on') { DRV.on = el.checked; await drvSave(); toast(el.checked ? 'Daily backups on' : 'Daily backups paused'); }
  else if (el.id === 'st-week') { S.settings.week = +el.value; await save('settings'); render(); }
  else if (el.id === 'lk-after') { LOCK.after = +el.value; await lockSave(); toast('Saved'); } else if (el.id === 'lk-face') { if (el.checked) { try { await faceIdSetup(); toast('Face ID is on'); } catch (x) { el.checked = false; toast('Face ID couldn’t be set up'); } } else { delete LOCK.cred; await lockSave(); toast('Face ID is off'); } }
  else if (el.dataset.agree) { const c = byId(S.checks, el.dataset.agree); c.agreed[+el.dataset.i].done = el.checked; await save('checks'); if (el.closest('.ov')) el.closest('.wq').classList.toggle('done', el.checked); setTimeout(render, el.closest('.ov') ? 0 : 350); }
});
document.addEventListener('keydown', e => { if (lockOpen) { if (/^\d$/.test(e.key) && $('.lk-pad')) lockKey(e.key); return; } if (e.key === 'Escape') { if (VW) closeViewer(); else if ($('#sheets .ov')) tryClose(); } if (VW && /^Arrow(Left|Right)$/.test(e.key)) $('.view .vs').scrollBy({ left: (e.key === 'ArrowLeft' ? -1 : 1) * innerWidth, behavior: 'smooth' }); });

/* ---------- start ---------- */
(async () => {
  await Store.init();
  try { const vals = await Promise.all(Object.keys(KEYS).map(k => Store.get(k))); Object.keys(KEYS).forEach((k, i) => { if (vals[i] !== undefined) S[k] = vals[i]; }); LOCK = await Store.get('lock') || null; DRV = await Store.get('drive') || null; }
  catch (e) { $('#view').innerHTML = '<div class="empty">자기 couldn’t read its data. Close it fully and open it again.</div>'; return; }
  if (DEMO) await window.DEMO_SEED();
  sortDates(); if (lockOn()) await showLock(); render();
  if (!S.settings.onboarded && !S.dates.length && !(isIOS && !standalone())) setTimeout(() => openSetup(true), 350);
  setTimeout(drvAuto, 3000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(drvAuto, 1500); });
  if (!DEMO && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
})();
