import { firebaseConfig, ADMIN_UIDS } from './config.js';
import { RIVAAZ, TEMPLATE_NAME, templateFor } from './rivaaz.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile, signOut, deleteUser } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, getCountFromServer, onSnapshot, query, where,
  writeBatch, arrayUnion, arrayRemove, deleteField, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

/* ================= helpers ================= */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rand = (n, a) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => a[x % a.length]).join('');
const token = () => rand(22, 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789');
const joinCode = () => rand(8, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
const uid = () => Date.now().toString(36) + rand(5, 'abcdefghijklmnopqrstuvwxyz0123456789');
const money = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const pd = s => { if (!s) return null; const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fmtD = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => { const d = pd(s); return d ? d.toLocaleDateString('en-IN', o) : 'Date not set'; };
const fmtT = t => { if (!t) return ''; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + String(m).padStart(2, '0') + ' ' + ap; };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const daysTo = s => { const d = pd(s); return d ? Math.round((d - today()) / 864e5) : null; };
const num = v => { const n = Math.round(Number(v)); return isFinite(n) && n > 0 ? n : 0; };
const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 3000); };
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
const fail = e => { console.error(e); toast(e && e.code === 'permission-denied' ? "You don't have access to change this." : "Couldn't save — check your connection."); };
const sum = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0);

/* Shrink a photo to a small JPEG data URL (kept in Firestore, so no paid storage is needed). */
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    let max = 1000, q = 0.72, out = '';
    for (let k = 0; k < 6; k++) {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', q);
      if (out.length < 240000) break; max *= 0.8; q -= 0.08;
    }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

const VCATS = ['Venue', 'Catering', 'Decor & tent', 'Photo & video', 'Pandit & puja', 'Mehendi', 'Makeup', 'Music, DJ & dhol', 'Attire', 'Jewellery', 'Invitations', 'Travel & stay', 'Gifts & shagun', 'Shopping', 'Other expense'];
const TCATS = ['Planning', 'Invitations', 'Vendors', 'Shopping', 'Rituals & samagri', 'Travel & stay', 'Day-of'];
const ST = { new: ['Not sent', ''], sent: ['Awaiting reply', 'p-sent'], yes: ['Coming', 'p-yes'], no: ['Declined', 'p-no'], maybe: ['Maybe', 'p-maybe'] };
const FOOD = { veg: 'Veg', jain: 'Jain', nonveg: 'Non-veg' };
const SIDE = { both: 'Both sides', groom: 'Ladkewale', bride: 'Ladkiwale' };
const PSIDE = { shared: 'Shared', groom: 'Ladkewale', bride: 'Ladkiwale' };
const MODES = ['Cash', 'UPI', 'Bank transfer', 'Card', 'Cheque'];
const GTYPES = { cash: 'Cash / shagun', item: 'Gift item', gold: 'Gold / jewellery', envelope: 'Envelope (not opened)' };
const DEF_MSG = "Namaste {name} ji 🙏\n\nWith the blessings of our families, we joyfully invite you and your family to celebrate the wedding of {couple}.\n\n{events}\n\nPlease tap the link to tell us which functions you'll attend:\n{link}\n\nWe look forward to celebrating with you!";
const DEF_REM = "Namaste {name} ji 🙏 A gentle reminder for {event} — {when} at {venue}.{dress}{map}\n\nWe look forward to seeing you! — {couple}";
const SUBS = ['events', 'guests', 'vendors', 'tasks', 'rsvp', 'payments', 'gifts', 'lenadena'];
const ALLCOLS = [...SUBS, 'photos'];

/* ================= state ================= */
let auth, db, user = null, weddings = [], wid = null, W = null, unsubs = [], wUnsub = null, pendingJoin = null, pendingOpen = null, pendingCheckin = null;
let view = 'loading', route = { tab: 'home' }, authMode = 'in', busy = false, ro = false, adminData = null, adminQ = '', adminTab = 'weddings';
let gq = '', gside = 'all', gstat = 'all', topen = true, rvFilter = 'all', giftQ = '', queue = null, importList = null;
let S = { events: {}, guests: {}, vendors: {}, tasks: {}, rsvp: {}, payments: {}, gifts: {}, lenadena: {} }, loaded = new Set();
{
  const p = new URLSearchParams(location.search); let changed = false;
  if (p.get('join')) { pendingJoin = p.get('join').toUpperCase(); changed = true; }
  if (p.get('checkin')) { const [w, t] = p.get('checkin').split('~'); if (w && t) pendingCheckin = { w, t }; changed = true; }
  if (changed) history.replaceState(null, '', location.pathname);
}

/* ================= derived ================= */
const arr = c => Object.entries(S[c]).map(([id, v]) => ({ id, ...v }));
const couple = (w = W) => [w?.a, w?.b].filter(Boolean).join(' & ') || 'Our Wedding';
const sortEv = (m = S.events) => Object.entries(m).map(([id, v]) => ({ id, ...v })).sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999') || (x.time || '').localeCompare(y.time || '') || (x.order || 0) - (y.order || 0));
const R = g => (g.token && S.rsvp[g.token]) || {};
const gCount = g => { const c = R(g).count; return c != null ? +c : (+g.count || 1); };
const gFood = g => R(g).food || g.food || 'veg';
const isOwner = () => W && user && W.ownerId === user.uid;
const appUrl = q => new URL(q, location.href).href;
const rsvpUrl = g => appUrl('rsvp.html?w=' + encodeURIComponent(wid) + '&t=' + encodeURIComponent(g.token));
const joinUrl = () => appUrl('./?join=' + encodeURIComponent(W.joinCode));
const wref = (col, id) => doc(db, 'weddings', wid, col, id);
const roBlock = () => { if (ro) { toast('Admin view is read-only.'); return true; } return false; };
const put = (col, id, obj) => roBlock() ? Promise.resolve() : setDoc(wref(col, id), obj).catch(fail);
const upd = (col, id, obj) => roBlock() ? Promise.resolve() : updateDoc(wref(col, id), obj).catch(fail);
const del = (col, id) => roBlock() ? Promise.resolve() : deleteDoc(wref(col, id)).catch(fail);
const isAdmin = () => !!user && (ADMIN_UIDS || []).includes(user.uid);
const payFor = vid => arr('payments').filter(p => p.vendorId === vid);
const vPaid = v => (+v.paid || 0) + sum(payFor(v.id).filter(p => p.status !== 'due'), p => p.amount);
const vDueSched = v => payFor(v.id).filter(p => p.status === 'due');
const steps = e => [...((e && e.steps) || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/* ================= boot ================= */
if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('PASTE')) {
  $('#app').innerHTML = hero('<h1>Shubh Muhurat</h1><div class="sub">Almost ready</div>', 1, true) + '<main><div class="card"><h2>Firebase isn’t connected yet</h2><p>Paste your Firebase web config into <b>config.js</b>, then reload.</p></div></main>';
} else {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, u => {
    user = u; closeWedding(); if (wUnsub) { wUnsub(); wUnsub = null; }
    if (!u) { weddings = []; view = 'auth'; render(); return; }
    view = 'loading'; render(); watchWeddings(); touchProfile(u);
  });
}

function watchWeddings() {
  wUnsub = onSnapshot(query(collection(db, 'weddings'), where('memberIds', 'array-contains', user.uid)), snap => {
    weddings = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    if (pendingJoin && !busy) { const c = pendingJoin; pendingJoin = null; joinWedding(c); }
    if (pendingCheckin && !busy) {
      const w = pendingCheckin.w;
      if (weddings.some(x => x.id === w)) { if (wid !== w) { openWedding(w); return; } }
      else { pendingCheckin = null; toast('That check-in code is for a wedding you’re not a member of.'); }
    }
    if (pendingOpen && weddings.some(w => w.id === pendingOpen)) { const p = pendingOpen; pendingOpen = null; openWedding(p); return; }
    if (wid && ro) { render(); return; }
    if (view === 'admin') return;
    if (wid) {
      W = weddings.find(w => w.id === wid) || null;
      if (!W) { closeWedding(); view = 'picker'; toast('You no longer have access to that wedding.'); }
      render(); return;
    }
    const saved = ls.get('sm-wedding');
    const pick = weddings.find(w => w.id === saved) || (weddings.length === 1 ? weddings[0] : null);
    if (pick && !busy) openWedding(pick.id); else { view = 'picker'; render(); }
  }, e => { console.error(e); view = 'picker'; render(); toast("Couldn't load your weddings."); });
}

function openWedding(id, readOnly = false) {
  closeWedding();
  ro = readOnly; wid = id; W = weddings.find(w => w.id === id) || (adminData && adminData.weddings.find(w => w.id === id)) || null;
  if (!ro) ls.set('sm-wedding', id);
  document.body.classList.toggle('ro', ro);
  view = 'app'; route = { tab: 'home' }; $('#app').dataset.v = '';
  for (const c of SUBS) unsubs.push(onSnapshot(collection(db, 'weddings', id, c), s => {
    const o = {}; s.forEach(d => { o[d.id] = d.data(); }); S[c] = o; loaded.add(c); render();
    if (pendingCheckin && pendingCheckin.w === wid && SUBS.every(x => loaded.has(x))) { const t = pendingCheckin.t; pendingCheckin = null; openCheckin(t); }
  }, e => { console.error(e); loaded.add(c); render(); }));
  render();
}
function closeWedding() {
  unsubs.forEach(f => f()); unsubs = []; wid = null; W = null; loaded = new Set(); queue = null; ro = false; document.body.classList.remove('ro');
  S = { events: {}, guests: {}, vendors: {}, tasks: {}, rsvp: {}, payments: {}, gifts: {}, lenadena: {} };
}

/* ================= RSVP mirror docs (guest-facing) ================= */
function guestEvents(g, evMap = S.events) {
  return sortEv(evMap).filter(e => (g.events || []).includes(e.id)).map(e => ({
    id: e.id, name: e.name || '', date: e.date || '', time: e.time || '', venue: e.venue || '', dress: e.dress || '', map: e.map || '',
    flow: steps(e).filter(s => s.guests).map(s => [s.time || '', s.title || ''])
  }));
}
function rsvpDoc(gid, g, prev, evMap = S.events, w = W) {
  return { guestId: gid, name: g.name || '', couple: couple(w), date: w?.date || '', events: guestEvents(g, evMap),
    rsvp: prev?.rsvp || {}, count: prev?.count ?? (g.count || 1), food: prev?.food || g.food || 'veg', note: prev?.note || '', respondedAt: prev?.respondedAt || null };
}
async function syncRsvps(evMap = S.events, w = W) {
  if (ro) return;
  const ops = [];
  for (const g of arr('guests')) {
    if (!g.token) continue;
    const prev = S.rsvp[g.token]; const next = rsvpDoc(g.id, g, prev, evMap, w);
    if (prev && JSON.stringify([prev.events, prev.couple, prev.date, prev.name]) === JSON.stringify([next.events, next.couple, next.date, next.name])) continue;
    ops.push([g.token, prev ? { events: next.events, couple: next.couple, date: next.date, name: next.name } : next, !!prev]);
  }
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach(([t, d, exists]) => exists ? b.update(wref('rsvp', t), d) : b.set(wref('rsvp', t), d));
    await b.commit().catch(fail);
  }
}

/* ================= common UI ================= */
function toran() { return '<div class="toran" aria-hidden="true"></div>'; }
function hero(title, small, bare, back) {
  return `<header class="hero ${small ? 'small' : ''}">${toran()}<div class="top">${back ? `<button class="iconbtn" data-act="back">‹ Back</button>` : '<span class="brand">Shubh Muhurat</span>'}${bare ? '' : '<button class="iconbtn" data-act="settings">Settings</button>'}</div>${title}</header>`;
}
const chip = (act, v, cur, label, extra = '') => `<button data-act="${act}" data-v="${esc(v)}" ${extra} class="${cur === v ? 'on' : ''}">${label}</button>`;
const stat = (b, s) => `<div class="stat"><b>${b}</b><small>${s}</small></div>`;
const sideBadge = s => `<span class="pill ${s === 'groom' ? 'p-sent' : s === 'bride' ? 'p-maybe' : ''}">${SIDE[s] || SIDE.both}</span>`;
const go = r => { route = r; $('#app').dataset.v = ''; close(); render(); scrollTo(0, 0); };

/* ================= AUTH / PICKER ================= */
function vAuth() {
  const up = authMode === 'up';
  return hero('<h1>Plan your shaadi, together</h1><div class="sub">Functions and rivaaz, guests, WhatsApp invites, RSVPs, gifts and money — shared with your family.</div>', 0, true) +
  `<main>${pendingJoin ? '<div class="card"><b>You’ve been invited to help plan a wedding.</b><p class="note">Sign in or create an account and you’ll join it automatically.</p></div>' : ''}
  ${pendingCheckin ? '<div class="card"><b>Guest check-in</b><p class="note">Sign in as a family member to mark this guest as arrived.</p></div>' : ''}
  <div class="card"><h2>${up ? 'Create your account' : 'Sign in'}</h2>
  <button class="gbtn" data-act="google" style="margin-top:12px"><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continue with Google</button>
  <div class="or">or with email</div>
  <form id="f-auth">${up ? '<label class="fld"><span>Your name</span><input name="name" required autocomplete="name"></label>' : ''}
  <label class="fld"><span>Email</span><input name="email" type="email" required autocomplete="email"></label>
  <label class="fld"><span>Password</span><input name="pw" type="password" required minlength="6" autocomplete="${up ? 'new-password' : 'current-password'}"></label>
  <div class="actions"><button class="btn">${up ? 'Create account' : 'Sign in'}</button></div></form>
  <button class="link" data-act="authmode">${up ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>
  ${up ? '' : '<br><button class="link" data-act="forgot">Forgot password?</button>'}</div>
  <p class="foot"><a href="privacy.html">Privacy</a></p></main>`;
}
function vPicker() {
  return hero('<h1>Your weddings</h1><div class="sub">Namaste ' + esc(user.displayName || user.email || '') + '</div>', 1, true) + `<main>
  ${weddings.length ? `<div class="list">${weddings.map(w => `<button class="row" data-act="open" data-id="${esc(w.id)}"><div class="main"><div class="t">${esc(couple(w))}</div><div class="m">${w.date ? esc(fmtD(w.date, { day: 'numeric', month: 'long', year: 'numeric' })) : 'Date not set'} · ${w.ownerId === user.uid ? 'Owner' : 'Family member'}</div></div></button>`).join('')}</div>` : ''}
  <div class="card"><h2>Plan a new wedding</h2><form id="f-new">
  <div class="two"><label class="fld"><span>Groom’s name</span><input name="a" required></label><label class="fld"><span>Bride’s name</span><input name="b" required></label></div>
  <label class="fld"><span>Wedding date (optional)</span><input type="date" name="date"></label>
  <label class="tog"><input type="checkbox" name="tpl" checked> Add the usual functions with their rivaaz, and a 33-task checklist</label>
  <div class="actions"><button class="btn">Create wedding</button></div></form></div>
  <div class="card"><h2>Join your family’s wedding</h2><p class="note">Ask whoever set it up for the 8-letter code (Settings → Family &amp; access).</p><form id="f-join">
  <label class="fld"><span>Invite code</span><input name="code" required autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;letter-spacing:.1em"></label>
  <div class="actions"><button class="btn alt">Join</button></div></form></div>
  ${isAdmin() ? '<div class="actions"><button class="btn gold" data-act="admin">Super admin</button></div>' : ''}
  <p class="foot"><button class="link" data-act="signout">Sign out</button> · <a href="privacy.html">Privacy</a></p></main>`;
}

/* ================= HOME ================= */
function vHome() {
  const c = W || {}; const evs = sortEv(); const gs = arr('guests'); const vs = arr('vendors'); const ts = arr('tasks');
  const ready = SUBS.every(x => loaded.has(x));
  let cd = ''; const wd = pd(c.date);
  if (wd) { const d = daysTo(c.date); cd = d > 0 ? `<div class="count"><b>${d}</b><span>day${d == 1 ? '' : 's'} to go</span></div>` : d === 0 ? `<div class="count"><b>Aaj</b><span>is the day! Shubh vivah</span></div>` : `<div class="count"><span>Married ${-d} days ago</span></div>`; }
  else cd = `<div class="count"><button class="btn gold" data-act="settings">Set the wedding date</button></div>`;
  let h = hero(`<h1>${esc(couple())}</h1><div class="sub">${wd ? esc(fmtD(c.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) : 'Wedding planner'}</div>${cd}`) + '<main>';
  if (!ready) h += `<div class="empty">Loading your planner…</div>`;
  else if (!evs.length && !ts.length) h += `<div class="empty"><h3>Start with the Indian wedding template</h3><p>Adds Roka, Tilak, Haldi, Mehendi, Sangeet, Baraat &amp; Phere, Vidaai and Reception with a draft rivaaz for each, plus a 33-task checklist.</p><button class="btn" data-act="seed">Add template</button></div>`;
  const people = sum(gs, gCount);
  const coming = sum(gs.filter(g => Object.values(R(g).rsvp || {}).includes('yes')), gCount);
  const cost = sum(vs, v => v.cost), paid = sum(vs, vPaid);
  const cash = sum(arr('gifts').filter(g => g.type === 'cash'), g => g.amount);
  h += `<div class="stats sec">${stat(people, `guests invited (${gs.length} families)`)}${stat(coming, 'confirmed coming')}${stat(money(paid), `paid of ${money(c.budget || cost)}`)}${stat(ts.filter(t => !t.done).length, `tasks left of ${ts.length}`)}</div>`;
  for (const e of evs.filter(e => e.date === iso(today()))) { const s = evStats(e.id); h += `<section class="sec"><h2>${esc(e.name)} today</h2><div class="stats">${stat(s.arrived, 'arrived so far')}${stat(s.yes, 'confirmed')}</div><div class="actions"><button class="btn alt sm" data-act="open-ev" data-id="${esc(e.id)}">Day plan</button><button class="btn alt sm" data-act="checkin-search" data-id="${esc(e.id)}">Check in a guest</button></div></section>`; }
  const dueSoon = arr('payments').filter(p => p.status === 'due' && p.date && daysTo(p.date) <= 7).sort((a, b) => a.date.localeCompare(b.date));
  if (dueSoon.length) h += `<section class="sec"><h2>Payments due <button class="btn alt sm" data-act="tab" data-v="money">Money</button></h2><div class="list">${dueSoon.slice(0, 4).map(payRow).join('')}</div></section>`;
  const recent = gs.filter(g => R(g).respondedAt).sort((a, b) => (R(b).respondedAt?.seconds || 0) - (R(a).respondedAt?.seconds || 0)).slice(0, 3);
  if (recent.length) h += `<section class="sec"><h2>Latest RSVPs <button class="btn alt sm" data-act="tab" data-v="guests">All guests</button></h2><div class="list">${recent.map(gRow).join('')}</div></section>`;
  const up = evs.filter(e => !e.date || pd(e.date) >= today()).slice(0, 3);
  if (up.length) h += `<section class="sec"><h2>Coming up <button class="btn alt sm" data-act="tab" data-v="events">All functions</button></h2><div class="list">${up.map(evRow).join('')}</div></section>`;
  const due = ts.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 4);
  if (due.length) h += `<section class="sec"><h2>Next to do <button class="btn alt sm" data-act="page" data-v="tasks">Checklist</button></h2><div class="list">${due.map(tRow).join('')}</div></section>`;
  if (arr('gifts').length) h += `<section class="sec"><button class="row" data-act="page" data-v="gifts"><div class="main"><div class="t">Gifts received</div><div class="m">${arr('gifts').length} gifts recorded</div></div><div class="money"><b>${money(cash)}</b><div class="m">cash</div></div></button></section>`;
  return h + '</main>';
}

/* ================= EVENTS + RIVAAZ ================= */
function evStats(id) {
  let inv = 0, yes = 0, arrived = 0; const f = { veg: 0, jain: 0, nonveg: 0 };
  for (const g of arr('guests')) {
    const n = gCount(g);
    if ((g.events || []).includes(id)) { inv += n; if ((R(g).rsvp || {})[id] === 'yes') { yes += n; const k = gFood(g); f[k] = (f[k] || 0) + n; } }
    arrived += +(g.arrived || {})[id] || 0;
  }
  return { inv, yes, f, arrived };
}
function evRow(e) {
  const d = pd(e.date); const s = evStats(e.id); const st = steps(e); const disc = st.filter(x => x.status === 'discuss').length;
  return `<button class="row" data-act="open-ev" data-id="${esc(e.id)}"><div class="when"><b>${d ? d.getDate() : '–'}</b><small>${d ? esc(d.toLocaleDateString('en-IN', { month: 'short' })) : 'TBD'}</small></div><div class="main"><div class="t">${esc(e.name)}</div><div class="m">${esc([d ? d.toLocaleDateString('en-IN', { weekday: 'short' }) : '', fmtT(e.time), e.venue].filter(Boolean).join(' · ') || 'Add date, time & venue')}</div><div class="m">${s.inv ? `${s.yes}/${s.inv} coming` : 'No guests yet'} · ${st.length ? `${st.length} rivaaz steps` : 'No rivaaz yet'}${disc ? ` · <b style="color:var(--on)">${disc} to discuss</b>` : ''}</div></div></button>`;
}
function vEvents() {
  const evs = sortEv();
  return hero('<h1>Functions</h1><div class="sub">Every rasam, its rivaaz, and who does what</div>', 1) + `<main>${evs.length ? `<div class="list">${evs.map(evRow).join('')}</div>` : `<div class="empty"><h3>No functions yet</h3><p>Tap + to add one, or use the template on Home.</p></div>`}</main><button class="fab" data-act="add-event" aria-label="Add function">+</button>`;
}
function stepRow(e, s) {
  const items = s.items || []; const done = items.filter(i => i.done).length;
  return `<button class="row step ${s.status === 'discuss' ? 'disc' : ''}" data-act="edit-step" data-e="${esc(e.id)}" data-id="${esc(s.id)}"><div class="when"><b style="font-size:16px">${s.time ? esc(fmtT(s.time)) : '·'}</b></div><div class="main"><div class="t">${esc(s.title)}</div><div class="m">${sideBadge(s.side)}${s.who ? ' · ' + esc(s.who) : ''}${s.person ? ' → <b>' + esc(s.person) + '</b>' : ''}</div>${items.length ? `<div class="m">${done}/${items.length} items ready</div>` : ''}${s.status === 'discuss' ? '<div class="m" style="color:var(--on);font-weight:600">To discuss between families</div>' : ''}${s.note ? `<div class="m">${esc(s.note)}</div>` : ''}</div></button>`;
}
function vEvent(id) {
  const e = S.events[id]; if (!e) return hero('<h1>Not found</h1>', 1, 0, 1) + '<main><div class="empty">This function was deleted.</div></main>';
  const ev = { id, ...e }; const st = steps(ev); const s = evStats(id);
  let h = hero(`<h1>${esc(e.name)}</h1><div class="sub">${esc([e.date ? fmtD(e.date, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date not set', fmtT(e.time)].filter(Boolean).join(' · '))}</div>`, 1, 0, 1) + '<main>';
  h += `<div class="card" style="margin-top:0"><div class="m">${e.venue ? '📍 ' + esc(e.venue) : 'No venue yet'}${e.map && /^https:\/\//.test(e.map) ? ` · <a href="${esc(e.map)}" target="_blank" rel="noopener">Map</a>` : ''}</div>${e.dress ? `<div class="m">Dress: ${esc(e.dress)}</div>` : ''}<div class="m">${s.yes}/${s.inv} coming · ${s.f.veg} veg, ${s.f.jain} Jain, ${s.f.nonveg} non-veg${s.arrived ? ` · ${s.arrived} arrived` : ''}</div>
  <div class="actions"><button class="btn alt sm" data-act="edit-event" data-id="${esc(id)}">Edit details</button><button class="btn alt sm" data-act="remind" data-id="${esc(id)}">Remind guests</button><button class="btn alt sm" data-act="checkin-search" data-id="${esc(id)}">Check-in</button></div></div>`;
  h += `<section class="sec"><h2>Rivaaz &amp; day plan <button class="btn alt sm" data-act="add-step" data-e="${esc(id)}">+ Step</button></h2>`;
  if (!st.length) {
    const t = templateFor(e.name);
    h += `<div class="empty"><p>No steps yet. ${t ? `Start from the <b>${esc(TEMPLATE_NAME)}</b> for ${esc(e.name)} and edit it with your elders.` : 'Add the steps of this function in order.'}</p>${t ? `<button class="btn" data-act="load-rivaaz" data-e="${esc(id)}">Load draft rivaaz</button>` : ''}</div>`;
  } else {
    const disc = st.filter(x => x.status === 'discuss').length;
    h += `<div class="chips">${chip('rvf', 'all', rvFilter, 'Day plan')}${chip('rvf', 'compare', rvFilter, 'Side by side')}${chip('rvf', 'discuss', rvFilter, `To discuss (${disc})`)}${chip('rvf', 'items', rvFilter, 'Things needed')}</div>`;
    if (rvFilter === 'compare') {
      const col = sd => `<div><h3 style="font-size:19px;margin:10px 0 6px">${SIDE[sd]}</h3><div class="list">${st.filter(x => x.side === sd).map(x => stepRow(ev, x)).join('') || '<div class="empty">Nothing specific to this side yet.</div>'}</div></div>`;
      h += `<p class="note">Steps both families do together are in the day plan. Below are the customs each side brings.</p><div class="cmp">${col('groom')}${col('bride')}</div>`;
    } else if (rvFilter === 'items') {
      const all = st.flatMap(x => (x.items || []).map((it, i) => ({ s: x, it, i })));
      h += all.length ? `<div class="list">${all.map(({ s: x, it, i }) => `<div class="row ${it.done ? 'done' : ''}"><button class="check ${it.done ? 'on' : ''}" data-act="tick-item" data-e="${esc(id)}" data-s="${esc(x.id)}" data-i="${i}" aria-label="Mark ${esc(it.name)} ready">${it.done ? '✓' : ''}</button><div class="main"><div class="t">${esc(it.name)}</div><div class="m">${esc(x.title)}${it.by ? ' · brought by <b>' + esc(it.by) + '</b>' : ''}</div></div></div>`).join('')}</div>` : '<div class="empty">No items listed in the steps yet.</div>';
    } else {
      const l = rvFilter === 'discuss' ? st.filter(x => x.status === 'discuss') : st;
      h += l.length ? `<div class="list">${l.map(x => stepRow(ev, x)).join('')}</div>` : '<div class="empty">Nothing left to discuss. 🎉</div>';
    }
    h += `<p class="note">Draft customs are only a starting point — they differ by region and family, so confirm with your pandit ji and elders.</p>`;
  }
  h += '</section>';
  const ex = e.exp || [];
  h += `<section class="sec"><h2>Lena-dena at this function <button class="btn alt sm" data-act="add-exp" data-e="${esc(id)}">+ Add</button></h2>${ex.length ? `<div class="list">${ex.map((x, i) => `<button class="row" data-act="edit-exp" data-e="${esc(id)}" data-i="${i}"><div class="main"><div class="t">${esc(x.what)}</div><div class="m">${SIDE[x.from] || ''} → ${SIDE[x.to] || ''}${x.amount ? ' · ' + money(x.amount) : ''}${x.done ? ' · ✓ arranged' : ''}</div></div></button>`).join('')}</div>` : '<div class="empty">Who gives what to whom (milni, shagun, clothes) — write it down so both sides agree.</div>'}</section>`;
  if (e.notes) h += `<section class="sec"><h2>Notes from elders</h2><div class="card" style="margin-top:0;white-space:pre-wrap">${esc(e.notes)}</div></section>`;
  return h + '</main>';
}
function formEvent(id) {
  const e = id ? S.events[id] : {};
  sheet(id ? 'Edit function' : 'New function', `<form id="f-event" data-id="${esc(id || '')}">
  <label class="fld"><span>Name</span><input name="name" required value="${esc(e.name)}" placeholder="e.g. Sangeet"></label>
  <div class="two"><label class="fld"><span>Date</span><input type="date" name="date" value="${esc(e.date)}"></label><label class="fld"><span>Time</span><input type="time" name="time" value="${esc(e.time)}"></label></div>
  <label class="fld"><span>Venue</span><input name="venue" value="${esc(e.venue)}"></label>
  <label class="fld"><span>Google Maps link (optional)</span><input name="map" inputmode="url" value="${esc(e.map)}" placeholder="https://maps.app.goo.gl/…"></label>
  <label class="fld"><span>Dress code / colour</span><input name="dress" value="${esc(e.dress)}"></label>
  <label class="fld"><span>Notes from elders (private)</span><textarea name="notes">${esc(e.notes)}</textarea></label>
  <p class="note">Guests see the name, date, time, venue, map and dress code, plus any rivaaz steps you mark “show to guests”.</p>
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="events" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}
function saveSteps(eid, list) { const e = S.events[eid]; if (!e) return; const obj = { ...e, steps: list }; put('events', eid, obj); if (list.some(s => s.guests) || (e.steps || []).some(s => s.guests)) syncRsvps({ ...S.events, [eid]: obj }); }
function formStep(eid, sid) {
  const st = steps(S.events[eid]); const s = sid ? st.find(x => x.id === sid) : { side: 'both', status: 'agreed', items: [] };
  if (!s) return;
  const idx = sid ? st.findIndex(x => x.id === sid) : -1;
  sheet(sid ? 'Edit step' : 'New step', `<form id="f-step" data-e="${esc(eid)}" data-id="${esc(sid || '')}">
  <label class="fld"><span>What happens</span><input name="title" required value="${esc(s.title)}" placeholder="e.g. Milni"></label>
  <div class="two"><label class="fld"><span>Time (optional)</span><input type="time" name="time" value="${esc(s.time)}"></label><label class="fld"><span>Whose custom</span><select name="side">${Object.entries(SIDE).map(([k, v]) => `<option value="${k}" ${s.side === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
  <div class="two"><label class="fld"><span>Traditional role</span><input name="who" value="${esc(s.who)}" placeholder="e.g. Bride's mama"></label><label class="fld"><span>Assigned to</span><input name="person" value="${esc(s.person)}" placeholder="e.g. Rakesh Mama"></label></div>
  <label class="fld"><span>Status</span><select name="status"><option value="agreed" ${s.status !== 'discuss' ? 'selected' : ''}>Agreed by both families</option><option value="discuss" ${s.status === 'discuss' ? 'selected' : ''}>To discuss — families do it differently</option></select></label>
  <label class="fld"><span>How it’s done / notes</span><textarea name="note">${esc(s.note)}</textarea></label>
  <label class="fld"><span>Things needed — one per line, “item | who brings”</span><textarea name="items" placeholder="Kalash | Chachi&#10;Coconut">${esc((s.items || []).map(i => i.name + (i.by ? ' | ' + i.by : '')).join('\n'))}</textarea></label>
  <label class="tog"><input type="checkbox" name="guests" ${s.guests ? 'checked' : ''}> Show this step to guests on their RSVP page</label>
  <div class="actions"><button class="btn">Save</button>${sid ? `<button type="button" class="btn alt sm" data-act="mv-step" data-e="${esc(eid)}" data-id="${esc(sid)}" data-d="-1" ${idx <= 0 ? 'disabled' : ''}>Move up</button><button type="button" class="btn alt sm" data-act="mv-step" data-e="${esc(eid)}" data-id="${esc(sid)}" data-d="1" ${idx >= st.length - 1 ? 'disabled' : ''}>Move down</button><button type="button" class="btn danger" data-act="del-step" data-e="${esc(eid)}" data-id="${esc(sid)}">Delete</button>` : ''}</div></form>`);
}
function formExp(eid, i) {
  const x = i != null ? (S.events[eid].exp || [])[i] : { from: 'bride', to: 'groom' };
  const so = cur => Object.entries(SIDE).filter(([k]) => k !== 'both').map(([k, v]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${v}</option>`).join('');
  sheet(i != null ? 'Edit lena-dena' : 'Add lena-dena', `<form id="f-exp" data-e="${esc(eid)}" data-i="${i ?? ''}">
  <label class="fld"><span>What is given</span><input name="what" required value="${esc(x.what)}" placeholder="e.g. Milni gifts for 11 relatives"></label>
  <div class="two"><label class="fld"><span>From</span><select name="from">${so(x.from)}</select></label><label class="fld"><span>To</span><select name="to">${so(x.to)}</select></label></div>
  <label class="fld"><span>Amount / budget (₹, optional)</span><input name="amount" type="number" min="0" inputmode="numeric" value="${esc(x.amount)}"></label>
  <label class="tog"><input type="checkbox" name="done" ${x.done ? 'checked' : ''}> Arranged</label>
  <div class="actions"><button class="btn">Save</button>${i != null ? `<button type="button" class="btn danger" data-act="del-exp" data-e="${esc(eid)}" data-i="${i}">Delete</button>` : ''}</div></form>`);
}
function rivaazFromTemplate(t) {
  return { steps: t.steps.map((s, i) => ({ id: uid() + i, ...s, items: s.items.map(n => { const [name, by] = n.split('|').map(z => z.trim()); return { name, by: by || '', done: false }; }), status: 'agreed', person: '', order: i, guests: false })), exp: t.exp.map(x => ({ ...x, done: false })) };
}

/* ================= GUESTS ================= */
function gStatus(g) {
  const r = R(g).rsvp || {}, ev = g.events || []; const v = ev.map(e => r[e]).filter(Boolean);
  if (v.includes('yes')) return 'yes'; if (ev.length && ev.every(e => r[e] === 'no')) return 'no'; if (v.includes('maybe')) return 'maybe'; return g.sent ? 'sent' : 'new';
}
function inviteMsg(g) {
  const evs = sortEv().filter(e => (g.events || []).includes(e.id));
  const lines = evs.map(e => { const det = [e.date ? fmtD(e.date) : '', fmtT(e.time), e.venue].filter(Boolean).join(', '); return '• ' + e.name + (det ? ' — ' + det : ''); }).join('\n');
  let m = (W?.msg || DEF_MSG); if (!m.includes('{link}')) m += '\n\nRSVP: {link}';
  return m.replaceAll('{name}', g.name || '').replaceAll('{couple}', couple()).replaceAll('{date}', W?.date ? fmtD(W.date, { day: 'numeric', month: 'long', year: 'numeric' }) : '').replaceAll('{events}', lines).replaceAll('{link}', g.token ? rsvpUrl(g) : '');
}
function reminderMsg(g, e) {
  const d = daysTo(e.date); const when = (d === 0 ? 'today' : d === 1 ? 'tomorrow' : fmtD(e.date, { weekday: 'long', day: 'numeric', month: 'long' })) + (e.time ? ', ' + fmtT(e.time) : '');
  return (W?.rem || DEF_REM).replaceAll('{name}', g.name || '').replaceAll('{event}', e.name || '').replaceAll('{when}', when).replaceAll('{venue}', e.venue || 'the venue')
    .replaceAll('{dress}', e.dress ? `\nDress: ${e.dress}` : '').replaceAll('{map}', e.map ? `\nMap: ${e.map}` : '').replaceAll('{couple}', couple());
}
const waLink = (g, text) => 'https://wa.me/' + String(g.phone || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(text);
function gRow(g) {
  const s = ST[gStatus(g)]; const r = R(g);
  return `<div class="row"><button class="main" style="all:unset;flex:1;cursor:pointer" data-act="edit-guest" data-id="${esc(g.id)}"><div class="t">${esc(g.name)} <span class="m">×${gCount(g)}</span></div><div class="m">${esc([g.side === 'bride' ? 'Ladkiwale' : 'Ladkewale', g.group].filter(Boolean).join(' · '))}${g.stay ? ' · needs stay' : ''}</div><div style="margin-top:4px"><span class="pill ${s[1]}">${s[0]}</span>${r.respondedAt ? ' <span class="m">replied online</span>' : ''}</div>${r.note ? `<div class="m">“${esc(r.note)}”</div>` : ''}</button><a class="wa" href="${esc(waLink(g, inviteMsg(g)))}" target="_blank" rel="noopener" data-act="wa" data-id="${esc(g.id)}">WhatsApp</a></div>`;
}
function gFiltered() {
  const q = gq.trim().toLowerCase();
  return arr('guests').filter(g => (gside === 'all' || g.side === gside) && (gstat === 'all' || gStatus(g) === gstat) && (!q || (g.name + ' ' + (g.group || '') + ' ' + (g.phone || '')).toLowerCase().includes(q))).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}
function guestDyn() {
  const gs = arr('guests'); const n = k => gs.filter(g => gStatus(g) === k).length;
  const stats = `<div class="stats">${stat(sum(gs, gCount), `people · ${gs.length} families`)}${stat(`${sum(gs.filter(g => g.side !== 'bride'), gCount)} / ${sum(gs.filter(g => g.side === 'bride'), gCount)}`, 'ladkewale / ladkiwale')}${stat(n('new'), 'invites not sent')}${stat(n('yes'), 'families coming')}</div>`;
  const chips = `<div class="chips">${chip('gside', 'all', gside, 'Both sides')}${chip('gside', 'groom', gside, 'Ladkewale')}${chip('gside', 'bride', gside, 'Ladkiwale')}</div><div class="chips" style="margin-top:6px">${chip('gstat', 'all', gstat, 'All')}${Object.entries(ST).map(([k, v]) => chip('gstat', k, gstat, v[0])).join('')}</div>`;
  const list = gFiltered();
  return { stats, chips, list: list.length ? `<div class="list">${list.map(gRow).join('')}</div>` : `<div class="empty">${gs.length ? 'No guests match.' : '<h3>No guests yet</h3><p>Import from your contacts, paste a list, or tap + to add one family.</p>'}</div>` };
}
function vGuests() {
  const d = guestDyn();
  return hero('<h1>Guests &amp; RSVP</h1><div class="sub">Invite on WhatsApp — guests reply with one tap</div>', 1) + `<main><div id="gstats">${d.stats}</div>
  <div class="actions" style="margin-top:12px"><button class="btn sm" data-act="queue-setup">Send invites</button><button class="btn alt sm" data-act="import">Import contacts</button><button class="btn alt sm" data-act="bulk">Paste list</button><button class="btn alt sm" data-act="page" data-v="rooms">Rooms &amp; pickups</button><button class="btn alt sm" data-act="copy-csv">Copy list</button></div>
  <input class="search" id="gsearch" type="search" placeholder="Search name, group or phone" value="${esc(gq)}"><div id="gchips">${d.chips}</div><div id="glist" class="sec" style="margin-top:12px">${d.list}</div></main><button class="fab" data-act="add-guest" aria-label="Add guest">+</button>`;
}
function evPicker(g) {
  const evs = sortEv(); if (!evs.length) return '<p class="note">Add functions first to invite guests to them.</p>';
  const rr = R(g).rsvp || {};
  return evs.map(e => { const on = (g.events || []).includes(e.id), r = rr[e.id] || ''; return `<div class="evrow"><label><input type="checkbox" name="ev" value="${esc(e.id)}" ${on ? 'checked' : ''}> ${esc(e.name)}</label><select name="r_${esc(e.id)}" aria-label="RSVP for ${esc(e.name)}"><option value="">No reply</option>${['yes', 'no', 'maybe'].map(v => `<option value="${v}" ${r === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}</select></div>`; }).join('');
}
function formGuest(id) {
  const g = id ? S.guests[id] : { side: 'groom', count: 1, events: sortEv().map(e => e.id), food: 'veg' };
  const cnt = id ? gCount(g) : 1, food = id ? gFood(g) : 'veg';
  sheet(id ? 'Edit guest' : 'New guest', `<form id="f-guest" data-id="${esc(id || '')}">
  <label class="fld"><span>Name (family head)</span><input name="name" required value="${esc(g.name)}" placeholder="e.g. Sharma Uncle"></label>
  <div class="two"><label class="fld"><span>WhatsApp number</span><input name="phone" inputmode="tel" value="${esc(g.phone)}" placeholder="+91 98…"></label><label class="fld"><span>People</span><input name="count" type="number" min="0" value="${esc(cnt)}"></label></div>
  <div class="two"><label class="fld"><span>Side</span><select name="side"><option value="groom" ${g.side !== 'bride' ? 'selected' : ''}>Ladkewale (groom)</option><option value="bride" ${g.side === 'bride' ? 'selected' : ''}>Ladkiwale (bride)</option></select></label><label class="fld"><span>Group / relation</span><input name="group" value="${esc(g.group)}" placeholder="Mama's family, office…"></label></div>
  <div class="fld"><span>Invited to · RSVP</span>${evPicker(g)}</div>
  <label class="tog"><input type="checkbox" name="sent" ${g.sent ? 'checked' : ''}> Invitation sent</label>
  <label class="fld"><span>Food</span><select name="food">${Object.entries(FOOD).map(([k, v]) => `<option value="${k}" ${food === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
  <label class="tog"><input type="checkbox" name="stay" ${g.stay ? 'checked' : ''}> Needs a room (outstation)</label>
  <div class="two"><label class="fld"><span>Room / hotel</span><input name="room" value="${esc(g.room)}"></label><label class="fld"><span>Arrival</span><input name="arrival" value="${esc(g.arrival)}" placeholder="12 Dec, Rajdhani 6 PM"></label></div>
  <label class="fld"><span>Pickup by</span><input name="pickup" value="${esc(g.pickup)}" placeholder="e.g. Rohit (car)"></label>
  <label class="fld"><span>Notes (private)</span><textarea name="notes">${esc(g.notes)}</textarea></label>
  ${id && g.token ? `<div class="actions"><button type="button" class="btn alt sm" data-act="copy-rsvp" data-id="${esc(id)}">Copy RSVP link</button><button type="button" class="btn alt sm" data-act="checkin" data-id="${esc(id)}">Check-in</button><button type="button" class="btn alt sm" data-act="gift-for" data-id="${esc(id)}">Record gift</button></div>` : ''}
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="guests" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}
const importOpts = () => `<div class="two"><label class="fld"><span>Side</span><select name="side"><option value="groom">Ladkewale</option><option value="bride">Ladkiwale</option></select></label><label class="fld"><span>Group</span><input name="group"></label></div>
  <div class="fld"><span>Invite to</span>${sortEv().map(e => `<label class="tog"><input type="checkbox" name="ev" value="${esc(e.id)}" checked> ${esc(e.name)}</label>`).join('') || '<p class="note">No functions yet.</p>'}</div>`;
function formBulk() {
  sheet('Paste a guest list', `<form id="f-bulk"><p class="note">One family per line: <b>Name, phone, people</b>. Phone and count are optional.</p>
  <label class="fld"><span>Guest list</span><textarea name="list" required placeholder="Sharma Uncle, +91 9812345678, 4&#10;Neha Didi, , 2"></textarea></label>
  ${importOpts()}<div class="actions"><button class="btn">Add guests</button></div></form>`);
}
function addGuests(rows, side, group, ev) {
  const b = writeBatch(db); let n = 0;
  for (const r of rows.slice(0, 240)) {
    const gid = uid() + n, tk = token(); const obj = { name: r.name, phone: r.phone || '', count: r.count || 1, side, group, events: ev, sent: false, food: 'veg', stay: false, room: '', arrival: '', pickup: '', notes: '', token: tk };
    b.set(wref('guests', gid), obj); b.set(wref('rsvp', tk), rsvpDoc(gid, obj, null)); n++;
  }
  if (rows.length > 240) toast('Added the first 240 — add the rest in another batch.');
  return b.commit().then(() => { toast(n + ' guests added'); return n; }).catch(fail);
}
function parseVcf(text) {
  const out = []; const unfolded = text.replace(/\r?\n[ \t]/g, '');
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    let fn = '', n = '', phone = '';
    for (const l of card.split(/\r?\n/)) {
      const i = l.indexOf(':'); if (i < 0) continue; const key = l.slice(0, i).toUpperCase().replace(/^ITEM\d+\./, ''); const val = l.slice(i + 1).trim();
      if (/^FN(;|$)/.test(key) && !fn) fn = val.replace(/\\,/g, ',');
      else if (/^N(;|$)/.test(key) && !n) n = val.split(';').slice(0, 2).filter(Boolean).reverse().join(' ');
      else if (/^TEL(;|$)/.test(key) && !phone) phone = val.replace(/^tel:/i, '');
    }
    const name = fn || n; if (name) out.push({ name, phone, on: true });
  }
  return out;
}
function formImport() {
  const can = 'contacts' in navigator && 'ContactsManager' in window;
  if (!importList) {
    sheet('Import contacts', `${can ? '<button class="btn" data-act="pick-contacts" style="width:100%">Choose from phone contacts</button><div class="or">or</div>' : ''}
    <label class="fld"><span>Choose a contacts file (.vcf)</span><input type="file" id="vcf" accept=".vcf,text/vcard,text/x-vcard"></label>
    <div class="card"><b>On iPhone</b><p class="note">Open the Contacts app, select the people (or a whole list), tap Share and choose <b>Save to Files</b>. Then choose that .vcf file above. You can untick anyone before importing.</p></div>`);
    return;
  }
  const n = importList.filter(x => x.on).length;
  sheet('Import contacts', `<form id="f-import"><p class="note">${importList.length} contacts found. Untick anyone you don’t want.</p>
  <div class="actions"><button type="button" class="btn alt sm" data-act="imp-all" data-v="1">Select all</button><button type="button" class="btn alt sm" data-act="imp-all" data-v="0">Select none</button></div>
  <div style="max-height:40vh;overflow:auto;margin-top:8px">${importList.map((c, i) => `<label class="tog" style="margin:0;border-bottom:1px solid var(--line)"><input type="checkbox" data-imp="${i}" ${c.on ? 'checked' : ''}> <span><b>${esc(c.name)}</b><br><span class="m">${esc(c.phone || 'No number')}</span></span></label>`).join('')}</div>
  ${importOpts()}<div class="actions"><button class="btn">Add ${n} guests</button><button type="button" class="btn alt" data-act="imp-cancel">Start over</button></div></form>`);
}
function queueSetup() {
  const gs = arr('guests'); const notSent = gs.filter(g => gStatus(g) === 'new').length;
  sheet('Send invitations', `<form id="f-queue"><p class="note">WhatsApp opens with each family’s own message. Tap Send there, come back here, and the next family is ready.</p>
  <label class="fld"><span>Who to send to</span><select name="who"><option value="new">Not sent yet (${notSent})</option><option value="noreply">Sent but no reply (${gs.filter(g => gStatus(g) === 'sent').length})</option><option value="all">Everyone (${gs.length})</option></select></label>
  <label class="fld"><span>Side</span><select name="side"><option value="all">Both sides</option><option value="groom">Ladkewale</option><option value="bride">Ladkiwale</option></select></label>
  <div class="actions"><button class="btn">Start</button><button type="button" class="btn alt" data-act="settings">Edit message</button></div></form>`);
}
function startQueue(ids, kind, ev) { if (!ids.length) { toast('Nobody to send to.'); return; } queue = { ids, i: 0, kind, ev, sent: 0 }; renderQueue(); }
function renderQueue() {
  if (!queue) return close();
  if (queue.i >= queue.ids.length) { const n = queue.sent; queue = null; sheet('All done', `<div style="text-align:center;padding:20px 0"><h2 style="font-size:32px;color:var(--on)">Shabash!</h2><p>${n} WhatsApp message${n == 1 ? '' : 's'} opened.</p><button class="btn" data-act="close">Close</button></div>`); return; }
  const g = S.guests[queue.ids[queue.i]]; if (!g) { queue.i++; return renderQueue(); }
  const gg = { id: queue.ids[queue.i], ...g }; const e = queue.ev ? S.events[queue.ev] : null;
  const text = queue.kind === 'reminder' && e ? reminderMsg(gg, e) : inviteMsg(gg);
  const hasPhone = String(g.phone || '').replace(/\D/g, '').length >= 8;
  sheet(`${queue.kind === 'reminder' ? 'Reminders' : 'Invitations'} · ${queue.i + 1} of ${queue.ids.length}`, `<div class="meter"><i style="width:${queue.i / queue.ids.length * 100}%"></i></div>
  <h3 style="font-size:26px;margin-top:14px">${esc(g.name)}</h3><p class="m">${esc(g.phone || 'No number saved')}</p>
  <pre class="msg">${esc(text)}</pre>
  ${hasPhone ? `<a class="wa big" href="${esc(waLink(gg, text))}" target="_blank" rel="noopener" data-act="q-sent">Open WhatsApp for ${esc(g.name)}</a>` : `<p class="note">No WhatsApp number — add one, or skip.</p><button class="btn alt" data-act="edit-guest" data-id="${esc(gg.id)}">Add number</button>`}
  <div class="actions"><button class="btn alt" data-act="q-next">${hasPhone ? 'Next' : 'Skip'} ›</button><button class="btn alt" data-act="q-stop">Stop</button></div>`);
}
function openCheckin(tk) { const g = arr('guests').find(x => x.token === tk); if (!g) { toast('Guest not found in this wedding.'); return; } formCheckin(g.id); }
function formCheckin(gid, onlyEv) {
  const g = S.guests[gid]; if (!g) return; const evs = sortEv().filter(e => (g.events || []).includes(e.id) && (!onlyEv || e.id === onlyEv));
  const r = R(g).rsvp || {};
  sheet('Check-in · ' + g.name, `<form id="f-checkin" data-id="${esc(gid)}"><p class="note">${esc(g.side === 'bride' ? 'Ladkiwale' : 'Ladkewale')}${g.group ? ' · ' + esc(g.group) : ''} · expected ${gCount(g)}</p>
  ${evs.map(e => `<div class="evrow"><label>${esc(e.name)} <span class="m">${r[e.id] ? '(' + esc(r[e.id]) + ')' : ''}</span></label><input type="number" min="0" name="a_${esc(e.id)}" value="${esc((g.arrived || {})[e.id] ?? '')}" placeholder="arrived" aria-label="People arrived for ${esc(e.name)}"></div>`).join('') || '<p class="note">Not invited to any function.</p>'}
  <div class="actions"><button class="btn">Save</button>${evs.length === 1 ? `<button type="button" class="btn gold" data-act="checkin-all" data-id="${esc(gid)}" data-e="${esc(evs[0].id)}">All ${gCount(g)} arrived</button>` : ''}</div></form>`);
}
function checkinSearch(eid) {
  const e = S.events[eid];
  sheet('Check in · ' + (e?.name || ''), `<input class="search" id="cisearch" type="search" placeholder="Search guest name" data-e="${esc(eid)}"><div id="cilist"></div><p class="note">Tip: each guest’s RSVP page shows a QR code. Scan it with your phone camera to open their check-in directly.</p>`);
  ciList(eid, '');
}
function ciList(eid, q) {
  const l = arr('guests').filter(g => (g.events || []).includes(eid) && (!q || g.name.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 40);
  const el = $('#cilist'); if (el) el.innerHTML = `<div class="list">${l.map(g => `<button class="row" data-act="checkin" data-id="${esc(g.id)}" data-e="${esc(eid)}"><div class="main"><div class="t">${esc(g.name)}</div><div class="m">expected ${gCount(g)}${(g.arrived || {})[eid] ? ' · <b>' + esc(g.arrived[eid]) + ' arrived</b>' : ''}</div></div></button>`).join('') || '<div class="empty">No match.</div>'}</div>`;
}
function vRooms() {
  const gs = arr('guests').filter(g => g.stay || g.room || g.arrival || g.pickup);
  const rooms = {}; gs.filter(g => g.stay || g.room).forEach(g => { const k = g.room || 'Not assigned yet'; (rooms[k] = rooms[k] || []).push(g); });
  const keys = Object.keys(rooms).sort((a, b) => (a === 'Not assigned yet') - (b === 'Not assigned yet') || a.localeCompare(b));
  const arrivals = gs.filter(g => g.arrival).sort((a, b) => a.arrival.localeCompare(b.arrival));
  const row = g => `<button class="row" data-act="edit-guest" data-id="${esc(g.id)}"><div class="main"><div class="t">${esc(g.name)} <span class="m">×${gCount(g)}</span></div><div class="m">${esc([g.arrival, g.pickup ? 'pickup: ' + g.pickup : (g.arrival ? 'no pickup assigned' : '')].filter(Boolean).join(' · '))}</div></div></button>`;
  return hero('<h1>Rooms &amp; pickups</h1><div class="sub">Outstation guests, where they stay and who fetches them</div>', 1, 0, 1) + `<main>
  <div class="stats">${stat(sum(gs.filter(g => g.stay), gCount), 'people need a room')}${stat(sum(rooms['Not assigned yet'] || [], gCount), 'not assigned yet')}${stat(arrivals.length, 'arrivals noted')}${stat(arrivals.filter(g => !g.pickup).length, 'without pickup')}</div>
  <section class="sec"><h2>Rooms</h2>${keys.length ? keys.map(k => `<h3 style="font-size:19px;margin:14px 0 6px">${esc(k)} <span class="m">· ${sum(rooms[k], gCount)} people</span></h3><div class="list">${rooms[k].map(row).join('')}</div>`).join('') : '<div class="empty">Tick “Needs a room” on a guest to see them here.</div>'}</section>
  <section class="sec"><h2>Arrivals &amp; pickups</h2>${arrivals.length ? `<div class="list">${arrivals.map(row).join('')}</div>` : '<div class="empty">Add arrival details on a guest (train, flight, time).</div>'}</section></main>`;
}

/* ================= MONEY ================= */
function payRow(p) {
  const v = S.vendors[p.vendorId]; const d = daysTo(p.date); const late = p.status === 'due' && d != null && d < 0;
  return `<button class="row" data-act="edit-pay" data-id="${esc(p.id)}"><div class="main"><div class="t">${esc(v?.name || 'Payment')}</div><div class="m" style="${late ? 'color:var(--red);font-weight:600' : ''}">${p.status === 'due' ? (late ? 'Overdue · ' : 'Due · ') : ''}${esc(p.date ? fmtD(p.date) : 'no date')}${p.mode ? ' · ' + esc(p.mode) : ''}${p.side ? ' · ' + esc(PSIDE[p.side] || '') : ''}${p.note ? ' · ' + esc(p.note) : ''}${p.photoId ? ' · 🧾' : ''}</div></div><div class="money"><b>${money(p.amount)}</b><div class="m">${p.status === 'due' ? 'to pay' : 'paid'}</div></div></button>`;
}
function vRow(v) {
  const paid = vPaid(v), due = (+v.cost || 0) - paid; const next = vDueSched(v).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))[0];
  return `<button class="row" data-act="open-vendor" data-id="${esc(v.id)}"><div class="main"><div class="t">${esc(v.name)}</div><div class="m">${esc(v.cat || 'Other')} · ${esc(PSIDE[v.side || 'shared'])}${next ? ' · next ' + esc(fmtD(next.date)) : ''}</div><div class="meter" style="height:6px;margin-top:6px"><i style="width:${v.cost ? Math.min(100, paid / v.cost * 100) : 0}%"></i></div></div><div class="money"><b>${money(v.cost)}</b><div class="m">${due > 0 ? money(due) + ' pending' : 'Paid'}</div></div></button>`;
}
function vMoney() {
  const vs = arr('vendors'); const pays = arr('payments'); const cost = sum(vs, v => v.cost), paid = sum(vs, vPaid); const B = +W?.budget || 0;
  const bySide = k => sum(pays.filter(p => p.status !== 'due' && (p.side || 'shared') === k), p => p.amount) + (k === 'shared' ? sum(vs, v => v.paid) : 0);
  const cats = {}; vs.forEach(v => { const k = v.cat || 'Other expense'; cats[k] = (cats[k] || 0) + (+v.cost || 0); });
  const due = pays.filter(p => p.status === 'due').sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const giftsCash = sum(arr('gifts').filter(g => g.type === 'cash'), g => g.amount);
  let h = hero(`<h1>Money</h1><div class="sub">${B ? money(B) + ' total budget' : 'Vendors, payments, expenses and gifts'}</div>`, 1) + '<main>';
  h += `<div class="stats">${stat(money(cost), 'booked')}${stat(money(paid), 'paid so far')}${stat(money(cost - paid), 'still to pay')}${stat(B ? money(Math.abs(B - cost)) : '—', B && B < cost ? 'over budget' : 'left in budget')}</div>`;
  h += B ? `<div class="sec"><div class="meter ${cost > B ? 'over' : ''}"><i style="width:${Math.min(100, cost / B * 100)}%"></i></div><p class="note">${Math.round(cost / B * 100)}% of budget booked</p></div>` : `<div class="sec"><button class="btn alt" data-act="settings">Set total budget</button></div>`;
  h += `<section class="sec"><h2>Who has paid</h2><div class="stats">${stat(money(bySide('groom')), 'Ladkewale')}${stat(money(bySide('bride')), 'Ladkiwale')}${stat(money(bySide('shared')), 'Shared / not marked')}${stat(money(giftsCash), 'cash gifts received')}</div></section>`;
  if (due.length) h += `<section class="sec"><h2>Scheduled payments</h2><div class="list">${due.slice(0, 8).map(payRow).join('')}</div></section>`;
  const ck = Object.keys(cats).sort((a, b) => cats[b] - cats[a]);
  if (ck.length) h += `<section class="sec"><h2>By category</h2>${ck.map(k => `<div class="catrow"><span>${esc(k)}</span><span class="money">${money(cats[k])}</span><div class="meter"><i style="width:${cost ? cats[k] / cost * 100 : 0}%"></i></div></div>`).join('')}</section>`;
  h += `<section class="sec"><h2>Vendors &amp; expenses</h2>${vs.length ? `<div class="list">${vs.sort((a, b) => VCATS.indexOf(a.cat) - VCATS.indexOf(b.cat)).map(vRow).join('')}</div>` : `<div class="empty"><h3>Nothing yet</h3><p>Add your caterer, decorator, pandit ji, photographer, shopping and other expenses. Then record each payment against them.</p></div>`}</section>`;
  return h + '</main><button class="fab" data-act="add-vendor" aria-label="Add vendor or expense">+</button>';
}
function vVendor(id) {
  const v0 = S.vendors[id]; if (!v0) return hero('<h1>Not found</h1>', 1, 0, 1) + '<main><div class="empty">This vendor was deleted.</div></main>';
  const v = { id, ...v0 }; const paid = vPaid(v); const ps = payFor(id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const tel = String(v.phone || '').replace(/[^\d+]/g, '');
  let h = hero(`<h1>${esc(v.name)}</h1><div class="sub">${esc(v.cat || '')} · ${esc(PSIDE[v.side || 'shared'])}</div>`, 1, 0, 1) + '<main>';
  h += `<div class="stats">${stat(money(v.cost), 'agreed')}${stat(money(paid), 'paid')}${stat(money((+v.cost || 0) - paid), 'pending')}${stat(money(sum(ps.filter(p => p.status === 'due'), p => p.amount)), 'scheduled')}</div>`;
  h += `<div class="actions"><button class="btn sm" data-act="add-pay" data-id="${esc(id)}">+ Payment</button><button class="btn alt sm" data-act="edit-vendor" data-id="${esc(id)}">Edit</button>${tel ? `<a class="btn alt sm" style="display:inline-flex;align-items:center;text-decoration:none" href="tel:${esc(tel)}">Call ${esc(v.phone)}</a>` : ''}</div>`;
  h += `<section class="sec"><h2>Payments</h2>${ps.length || v.paid ? `<div class="list">${ps.map(payRow).join('')}${v.paid ? `<div class="row"><div class="main"><div class="t">Earlier payments</div><div class="m">entered before the payment log</div></div><div class="money"><b>${money(v.paid)}</b></div></div>` : ''}</div>` : '<div class="empty">Record the advance, each instalment and the final payment — with a photo of the receipt. Add future instalments as “Scheduled” to get reminders on Home.</div>'}</section>`;
  if (v.notes) h += `<section class="sec"><h2>Notes</h2><div class="card" style="margin-top:0;white-space:pre-wrap">${esc(v.notes)}</div></section>`;
  return h + '</main>';
}
function formVendor(id) {
  const v = id ? S.vendors[id] : { cat: 'Catering', side: 'shared' };
  sheet(id ? 'Edit vendor / expense' : 'New vendor / expense', `<form id="f-vendor" data-id="${esc(id || '')}">
  <label class="fld"><span>Name</span><input name="name" required value="${esc(v.name)}" placeholder="e.g. Shree Caterers"></label>
  <div class="two"><label class="fld"><span>Category</span><select name="cat">${VCATS.map(c => `<option ${v.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="fld"><span>Phone</span><input name="phone" inputmode="tel" value="${esc(v.phone)}"></label></div>
  <div class="two"><label class="fld"><span>Total agreed (₹)</span><input name="cost" type="number" min="0" inputmode="numeric" value="${esc(v.cost)}"></label><label class="fld"><span>Whose expense</span><select name="side">${Object.entries(PSIDE).map(([k, l]) => `<option value="${k}" ${(v.side || 'shared') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  ${v.paid ? `<label class="fld"><span>Earlier payments (₹)</span><input name="paid" type="number" min="0" value="${esc(v.paid)}"></label>` : ''}
  <label class="fld"><span>Notes (menu, package, terms)</span><textarea name="notes">${esc(v.notes)}</textarea></label>
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="vendors" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}
function formPay(id, vendorId) {
  const p = id ? S.payments[id] : { vendorId, status: 'paid', date: iso(today()), mode: 'UPI', side: S.vendors[vendorId]?.side || 'shared' };
  if (!p) return;
  sheet(id ? 'Edit payment' : 'New payment · ' + (S.vendors[p.vendorId]?.name || ''), `<form id="f-pay" data-id="${esc(id || '')}" data-v="${esc(p.vendorId)}">
  <div class="chips">${chip('pstatus', 'paid', p.status, 'Paid', 'type="button"')}${chip('pstatus', 'due', p.status, 'Scheduled (to pay)', 'type="button"')}</div><input type="hidden" name="status" value="${esc(p.status)}">
  <div class="two"><label class="fld"><span>Amount (₹)</span><input name="amount" type="number" min="1" inputmode="numeric" required value="${esc(p.amount)}"></label><label class="fld"><span>Date</span><input name="date" type="date" value="${esc(p.date)}"></label></div>
  <div class="two"><label class="fld"><span>Mode</span><select name="mode">${MODES.map(m => `<option ${p.mode === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label><label class="fld"><span>Paid by</span><select name="side">${Object.entries(PSIDE).map(([k, l]) => `<option value="${k}" ${(p.side || 'shared') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
  <label class="fld"><span>Note (advance, 2nd instalment, UPI ref…)</span><input name="note" value="${esc(p.note)}"></label>
  <label class="fld"><span>Receipt photo</span><input type="file" name="photo" accept="image/*"></label>
  ${p.photoId ? `<button type="button" class="btn alt sm" data-act="view-photo" data-id="${esc(p.photoId)}">View saved receipt</button>` : ''}
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="payments" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}

/* ================= MORE ================= */
function vMore() {
  const tile = (v, t, s) => `<button class="row" data-act="page" data-v="${v}"><div class="main"><div class="t">${t}</div><div class="m">${s}</div></div><span aria-hidden="true">›</span></button>`;
  const gifts = arr('gifts'); const ts = arr('tasks');
  return hero('<h1>More</h1><div class="sub">Gifts, lena-dena, rooms and the checklist</div>', 1) + `<main><div class="list">
  ${tile('gifts', 'Gifts received', `${gifts.length} recorded · ${money(sum(gifts.filter(g => g.type === 'cash'), g => g.amount))} cash`)}
  ${tile('lenadena', 'Lena-dena register', 'What each family gave, and what you have given them')}
  ${tile('rooms', 'Rooms &amp; pickups', `${arr('guests').filter(g => g.stay).length} families need a room`)}
  ${tile('tasks', 'Checklist', `${ts.filter(t => !t.done).length} of ${ts.length} left`)}
  ${isAdmin() && !ro ? '<button class="row" data-act="admin"><div class="main"><div class="t">Super admin</div><div class="m">All weddings and users on Shubh Muhurat</div></div><span aria-hidden="true">›</span></button>' : ''}
  <button class="row" data-act="settings"><div class="main"><div class="t">Settings &amp; family access</div><div class="m">Wedding details, invite code, messages, account</div></div><span aria-hidden="true">›</span></button>
  </div><p class="foot"><a href="privacy.html">Privacy</a></p></main>`;
}
function giftRow(g) {
  return `<button class="row" data-act="edit-gift" data-id="${esc(g.id)}"><div class="main"><div class="t">${esc(g.from)}</div><div class="m">${esc(GTYPES[g.type] || '')}${g.desc ? ' · ' + esc(g.desc) : ''}${g.eventId && S.events[g.eventId] ? ' · ' + esc(S.events[g.eventId].name) : ''}${g.photoId ? ' · 📷' : ''}</div><div class="m">${g.thanked ? '✓ thanked' : '<span style="color:var(--on)">thank-you pending</span>'}</div></div><div class="money"><b>${g.amount ? money(g.amount) : ''}</b></div></button>`;
}
function giftList() {
  const gs = arr('gifts'); const q = giftQ.trim().toLowerCase();
  const l = gs.filter(g => !q || (g.from + ' ' + (g.desc || '')).toLowerCase().includes(q)).sort((a, b) => (b.at || 0) - (a.at || 0));
  return l.length ? `<div class="list">${l.map(giftRow).join('')}</div>` : `<div class="empty">${gs.length ? 'No match.' : '<h3>No gifts yet</h3><p>At the venue, tap + for each gift: take a photo, pick the guest, note cash or the item. “Save &amp; next” keeps the function selected.</p>'}</div>`;
}
function vGifts() {
  const gs = arr('gifts'); const cash = gs.filter(g => g.type === 'cash');
  const byEv = {}; cash.forEach(g => { const k = S.events[g.eventId]?.name || 'Other'; byEv[k] = (byEv[k] || 0) + (+g.amount || 0); });
  return hero(`<h1>Gifts received</h1><div class="sub">${money(sum(cash, g => g.amount))} cash · ${gs.length} gifts</div>`, 1, 0, 1) + `<main>
  <div class="stats">${stat(money(sum(cash.filter(g => g.side !== 'bride'), g => g.amount)), 'cash from ladkewale guests')}${stat(money(sum(cash.filter(g => g.side === 'bride'), g => g.amount)), 'cash from ladkiwale guests')}${stat(gs.filter(g => g.type !== 'cash').length, 'items, gold &amp; envelopes')}${stat(gs.filter(g => !g.thanked).length, 'thank-yous pending')}</div>
  ${Object.keys(byEv).length ? `<section class="sec"><h2>Cash by function</h2>${Object.entries(byEv).map(([k, v]) => `<div class="catrow"><span>${esc(k)}</span><span class="money">${money(v)}</span></div>`).join('')}</section>` : ''}
  <div class="actions"><button class="btn alt sm" data-act="copy-gifts">Copy list for Excel</button></div>
  <input class="search" id="giftsearch" type="search" placeholder="Search name or gift" value="${esc(giftQ)}">
  <div id="giftlist" class="sec" style="margin-top:12px">${giftList()}</div>
  </main><button class="fab" data-act="add-gift" aria-label="Add gift">+</button>`;
}
function formGift(id, preset = {}) {
  const g = id ? S.gifts[id] : { type: 'cash', side: 'groom', eventId: ls.get('sm-gift-ev') || '', ...preset };
  sheet(id ? 'Edit gift' : 'Record a gift', `<form id="f-gift" data-id="${esc(id || '')}">
  <label class="fld"><span>From (guest or family)</span><input name="from" required list="guestnames" value="${esc(g.from)}" autocomplete="off"></label>
  <datalist id="guestnames">${arr('guests').map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
  <div class="chips" style="margin-top:12px">${Object.entries(GTYPES).map(([k, v]) => chip('gtype', k, g.type, v, 'type="button"')).join('')}</div><input type="hidden" name="type" value="${esc(g.type)}">
  <div class="two"><label class="fld"><span>Amount (₹)</span><input name="amount" type="number" min="0" inputmode="numeric" value="${esc(g.amount)}"></label><label class="fld"><span>Side</span><select name="side"><option value="groom" ${g.side !== 'bride' ? 'selected' : ''}>Ladkewale</option><option value="bride" ${g.side === 'bride' ? 'selected' : ''}>Ladkiwale</option></select></label></div>
  <label class="fld"><span>What was given</span><input name="desc" value="${esc(g.desc)}" placeholder="e.g. Silver glass set, gold chain"></label>
  <label class="fld"><span>Function</span><select name="eventId"><option value="">—</option>${sortEv().map(e => `<option value="${esc(e.id)}" ${g.eventId === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
  <label class="fld"><span>Photo</span><input type="file" name="photo" accept="image/*" capture="environment"></label>
  ${g.photoId ? `<button type="button" class="btn alt sm" data-act="view-photo" data-id="${esc(g.photoId)}">View saved photo</button>` : ''}
  <label class="tog"><input type="checkbox" name="thanked" ${g.thanked ? 'checked' : ''}> Thank-you sent</label>
  <div class="actions"><button class="btn" name="go" value="done">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="gifts" data-id="${esc(id)}">Delete</button>` : '<button class="btn gold" name="go" value="next">Save &amp; next</button>'}</div></form>`);
}
function vLenaDena() {
  const fam = {}; const key = n => String(n || '').trim().toLowerCase();
  arr('gifts').forEach(g => { const k = key(g.from); (fam[k] = fam[k] || { name: g.from, rec: [], giv: [] }).rec.push({ what: (GTYPES[g.type] || '') + (g.desc ? ' · ' + g.desc : ''), amount: g.type === 'cash' ? +g.amount || 0 : 0, occ: (S.events[g.eventId]?.name || 'our wedding'), date: '' }); });
  arr('lenadena').forEach(x => { const k = key(x.family); const f = (fam[k] = fam[k] || { name: x.family, rec: [], giv: [] }); (x.dir === 'received' ? f.rec : f.giv).push({ id: x.id, what: x.what, amount: +x.amount || 0, occ: x.occasion, date: x.date }); });
  const fs = Object.values(fam).sort((a, b) => a.name.localeCompare(b.name));
  const line = (x, dir) => `<div class="m">${dir} ${esc(x.occ || '')}${x.date ? ' (' + esc(fmtD(x.date, { day: 'numeric', month: 'short', year: 'numeric' })) + ')' : ''}: ${esc(x.what || '')}${x.amount ? ' · <b>' + money(x.amount) + '</b>' : ''}${x.id ? ` <button class="link" style="min-height:0;padding:0 4px" data-act="edit-ld" data-id="${esc(x.id)}">edit</button>` : ''}</div>`;
  return hero('<h1>Lena-dena register</h1><div class="sub">So you know what to return at their family’s functions</div>', 1, 0, 1) + `<main>
  <p class="note">Gifts you record at your functions appear here automatically. Add what you have given (or received earlier) at other families’ occasions.</p>
  ${fs.length ? `<div class="list">${fs.map(f => `<div class="row" style="display:block"><div class="t">${esc(f.name)}</div>${f.rec.map(x => line(x, 'Received at')).join('')}${f.giv.map(x => line(x, 'Given at')).join('')}<div class="m">Received ${money(sum(f.rec, x => x.amount))} · Given ${money(sum(f.giv, x => x.amount))}</div></div>`).join('')}</div>` : '<div class="empty">Nothing recorded yet.</div>'}
  </main><button class="fab" data-act="add-ld" aria-label="Add entry">+</button>`;
}
function formLD(id) {
  const x = id ? S.lenadena[id] : { dir: 'given', date: iso(today()) };
  sheet(id ? 'Edit entry' : 'Add lena-dena entry', `<form id="f-ld" data-id="${esc(id || '')}">
  <label class="fld"><span>Family / person</span><input name="family" required list="guestnames2" value="${esc(x.family)}" autocomplete="off"></label><datalist id="guestnames2">${arr('guests').map(g => `<option value="${esc(g.name)}">`).join('')}</datalist>
  <label class="fld"><span>Direction</span><select name="dir"><option value="given" ${x.dir !== 'received' ? 'selected' : ''}>We gave them</option><option value="received" ${x.dir === 'received' ? 'selected' : ''}>They gave us (earlier occasion)</option></select></label>
  <div class="two"><label class="fld"><span>Occasion</span><input name="occasion" value="${esc(x.occasion)}" placeholder="e.g. Their son's wedding"></label><label class="fld"><span>Date</span><input type="date" name="date" value="${esc(x.date)}"></label></div>
  <div class="two"><label class="fld"><span>What</span><input name="what" value="${esc(x.what)}" placeholder="Shagun, saree…"></label><label class="fld"><span>Amount (₹)</span><input name="amount" type="number" min="0" value="${esc(x.amount)}"></label></div>
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="lenadena" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}
function tRow(t) {
  const late = !t.done && t.due && pd(t.due) < today();
  return `<div class="row ${t.done ? 'done' : ''}"><button class="check ${t.done ? 'on' : ''}" data-act="tick" data-id="${esc(t.id)}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${t.done ? '✓' : ''}</button><button class="main" style="all:unset;flex:1;cursor:pointer" data-act="edit-task" data-id="${esc(t.id)}"><div class="t">${esc(t.title)}</div><div class="m" style="${late ? 'color:var(--red);font-weight:600' : ''}">${esc(t.cat || '')}${t.who ? ' · ' + esc(t.who) : ''}${t.due ? ' · ' + (late ? 'overdue, ' : '') + esc(fmtD(t.due)) : ''}</div></button></div>`;
}
function vTasks() {
  const ts = arr('tasks'); const done = ts.filter(t => t.done).length;
  let h = hero(`<h1>Checklist</h1><div class="sub">${done} of ${ts.length} done</div>`, 1, 0, 1) + '<main>';
  if (ts.length) h += `<div class="meter"><i style="width:${done / ts.length * 100}%;background:var(--leaf)"></i></div>`;
  h += `<div class="chips sec" style="margin-top:14px">${chip('topen', '1', topen ? '1' : '0', 'To do')}${chip('topen', '0', topen ? '1' : '0', 'All')}</div>`;
  const cats = [...TCATS, ...new Set(ts.map(t => t.cat).filter(c => c && !TCATS.includes(c)))]; let any = false;
  for (const c of cats) {
    const l = ts.filter(t => (t.cat || 'Planning') === c && (!topen || !t.done)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.order || 0) - (b.order || 0));
    if (!l.length) continue; any = true;
    h += `<section class="sec"><h2>${esc(c)}</h2><div class="list">${l.map(tRow).join('')}</div></section>`;
  }
  if (!any) h += `<div class="empty sec">${ts.length ? 'All done here. 🎉' : '<h3>No tasks yet</h3><p>Tap + or add the template from Home.</p>'}</div>`;
  return h + '</main><button class="fab" data-act="add-task" aria-label="Add task">+</button>';
}
function formTask(id) {
  const t = id ? S.tasks[id] : { cat: 'Planning' };
  sheet(id ? 'Edit task' : 'New task', `<form id="f-task" data-id="${esc(id || '')}">
  <label class="fld"><span>Task</span><input name="title" required value="${esc(t.title)}"></label>
  <div class="two"><label class="fld"><span>Category</span><select name="cat">${TCATS.map(c => `<option ${t.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="fld"><span>Due</span><input type="date" name="due" value="${esc(t.due)}"></label></div>
  <label class="fld"><span>Who’s handling it</span><input name="who" value="${esc(t.who)}" placeholder="Papa, Didi, Chachu…"></label>
  <label class="fld"><span>Notes</span><textarea name="notes">${esc(t.notes)}</textarea></label>
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="tasks" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}

/* ================= SETTINGS ================= */
function formSettings() {
  const c = W || {}; const mem = Object.entries(c.members || {});
  sheet('Settings', `<form id="f-set">
  <div class="two"><label class="fld"><span>Groom</span><input name="a" value="${esc(c.a)}"></label><label class="fld"><span>Bride</span><input name="b" value="${esc(c.b)}"></label></div>
  <div class="two"><label class="fld"><span>Wedding date</span><input type="date" name="date" value="${esc(c.date)}"></label><label class="fld"><span>Total budget (₹)</span><input type="number" min="0" inputmode="numeric" name="budget" value="${esc(c.budget || '')}"></label></div>
  <label class="fld"><span>WhatsApp invitation message</span><textarea name="msg" style="min-height:200px">${esc(c.msg || DEF_MSG)}</textarea></label>
  <p class="note">{name}, {couple}, {date}, {events} and {link} are filled in for each guest. {link} is that guest’s personal RSVP page.</p>
  <label class="fld"><span>Reminder message</span><textarea name="rem" style="min-height:120px">${esc(c.rem || DEF_REM)}</textarea></label>
  <p class="note">{name}, {event}, {when}, {venue}, {dress}, {map} and {couple} are filled in.</p>
  <div class="actions"><button class="btn">Save</button></div></form>
  <div class="card"><h2>Family &amp; access</h2><p class="note">Share this code or link so family can join and edit this wedding.</p>
  <div class="code">${esc(c.joinCode)}</div>
  <div class="actions"><a class="wa" style="flex:1;text-align:center" href="${esc('https://wa.me/?text=' + encodeURIComponent('Join our wedding planner on Shubh Muhurat 🙏\n' + joinUrl() + '\n\nInvite code: ' + c.joinCode))}" target="_blank" rel="noopener">Share on WhatsApp</a><button class="btn alt sm" data-act="copy-join">Copy link</button><button class="btn alt sm" data-act="newcode">New code</button></div>
  <div style="margin-top:12px">${mem.map(([id, m]) => `<div class="mem"><div><b>${esc(m.name || m.email || 'Member')}</b>${id === user.uid ? ' (you)' : ''}<div class="note">${esc(m.email || '')} · ${m.role === 'owner' ? 'Owner' : 'Can edit'}</div></div>${isOwner() && id !== user.uid ? `<button class="btn alt sm" data-act="kick" data-id="${esc(id)}">Remove</button>` : ''}</div>`).join('')}</div></div>
  <div class="card"><h2>Put it on your phone</h2><p class="note">iPhone: open this page in Safari → Share → Add to Home Screen. Android: Chrome menu → Add to Home screen.</p></div>
  <div class="card"><h2>Account</h2><p class="note">Signed in as ${esc(user.email || user.displayName || '')}</p>
  <div class="actions"><button class="btn alt" data-act="switch">Switch or add wedding</button><button class="btn alt" data-act="signout">Sign out</button></div>
  <div class="actions">${isOwner() ? '<button class="btn danger" data-act="delwed">Delete this wedding</button>' : '<button class="btn danger" data-act="leave">Leave this wedding</button>'}<button class="btn alt" data-act="delacct">Delete my account</button></div>
  <p class="foot"><a href="privacy.html">Privacy</a></p></div>`);
}

/* ================= data actions ================= */
const TASKS = { 'Planning': ['Fix muhurat with pandit ji', 'Set total budget', 'Book venue(s)', 'Finalise guest list with both families', 'Decide functions and dates'],
  'Invitations': ['Design invitation card', 'Print cards', 'Send e-invites on WhatsApp', 'Hand-deliver cards to elders', 'Follow up for RSVPs'],
  'Vendors': ['Book caterer and do menu tasting', 'Book decorator and mandap', 'Book photographer and videographer', 'Book mehendi artist', 'Book bridal makeup artist', 'Book DJ, dhol and band', 'Book pandit ji', 'Book ghodi / baggi for baraat'],
  'Shopping': ['Bridal lehenga and groom sherwani', 'Jewellery', 'Outfits for each function', 'Gifts and shagun for relatives', 'Return gifts'],
  'Rituals & samagri': ['Agree on each function’s rivaaz with both families', 'Get puja samagri list from pandit ji', 'Varmala', 'Kalash, nariyal and mandap items'],
  'Travel & stay': ['Book rooms for outstation guests', 'Plan station / airport pickups', 'Room allocation list'],
  'Day-of': ['Shagun envelopes ready', 'Assign a family coordinator per function', 'Emergency kit: safety pins, medicines, chargers'] };
async function seedBatch(wedId) {
  const E = [['Roka / Sagai', '', 'roka'], ['Tilak', 'Traditional', 'tilak'], ['Haldi', 'Yellow', 'haldi'], ['Mehendi', 'Green', 'mehendi'], ['Sangeet', 'Glam / Indo-western', 'sangeet'], ['Baraat & Phere', 'Traditional', 'baraat'], ['Vidaai', '', 'vidaai'], ['Reception', 'Formal', 'reception']];
  const b = writeBatch(db); let i = 0;
  for (const [name, dress, k] of E) { const rv = rivaazFromTemplate(RIVAAZ[k]); b.set(doc(db, 'weddings', wedId, 'events', uid() + i), { name, dress, notes: '', date: '', time: '', venue: '', map: '', order: i++, steps: rv.steps, exp: rv.exp }); }
  i = 0; for (const [cat, l] of Object.entries(TASKS)) for (const title of l) b.set(doc(db, 'weddings', wedId, 'tasks', uid() + i), { title, cat, done: false, due: '', who: '', notes: '', order: i++ });
  await b.commit();
}
async function createWedding(a, b, date, tpl) {
  busy = true;
  try {
    const ref = doc(collection(db, 'weddings')); const code = joinCode();
    await setDoc(ref, { a, b, date, budget: 0, msg: DEF_MSG, rem: DEF_REM, ownerId: user.uid, memberIds: [user.uid],
      members: { [user.uid]: { name: user.displayName || '', email: user.email || '', role: 'owner' } }, joinCode: code, createdAt: serverTimestamp() });
    await setDoc(doc(db, 'invites', code), { weddingId: ref.id });
    if (tpl) await seedBatch(ref.id);
    pendingOpen = ref.id; if (weddings.some(w => w.id === ref.id)) { pendingOpen = null; openWedding(ref.id); }
  } catch (e) { fail(e); } finally { busy = false; }
}
async function joinWedding(raw) {
  const code = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!code) return; busy = true;
  try {
    const inv = await getDoc(doc(db, 'invites', code));
    if (!inv.exists()) { toast('That invite code isn’t valid. Ask for a new one.'); return; }
    const w = inv.data().weddingId;
    if (weddings.some(x => x.id === w)) { openWedding(w); return; }
    await updateDoc(doc(db, 'weddings', w), { memberIds: arrayUnion(user.uid), ['members.' + user.uid]: { name: user.displayName || '', email: user.email || '', role: 'editor' }, joinAttempt: code });
    toast('Joined! Opening the wedding…');
    pendingOpen = w; if (weddings.some(x => x.id === w)) { pendingOpen = null; openWedding(w); }
  } catch (e) { console.error(e); toast(e.code === 'permission-denied' ? 'That invite code has expired. Ask for a new one.' : 'Couldn’t join — check your connection.'); }
  finally { busy = false; }
}
async function deleteWedding() {
  const id = wid; busy = true; close(); toast('Deleting…');
  try {
    for (const c of ALLCOLS) {
      const s = await getDocs(collection(db, 'weddings', id, c));
      for (let i = 0; i < s.docs.length; i += 400) { const b = writeBatch(db); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
    }
    if (W?.joinCode) await deleteDoc(doc(db, 'invites', W.joinCode)).catch(() => {});
    ls.set('sm-wedding', null); closeWedding(); view = 'picker';
    await deleteDoc(doc(db, 'weddings', id)); toast('Wedding deleted');
  } catch (e) { fail(e); } finally { busy = false; render(); }
}
async function leaveWedding(id = wid, quiet) {
  await updateDoc(doc(db, 'weddings', id), { memberIds: arrayRemove(user.uid), ['members.' + user.uid]: deleteField() });
  if (!quiet) { ls.set('sm-wedding', null); closeWedding(); close(); view = 'picker'; render(); toast('You left the wedding'); }
}
async function savePhoto(file, kind) {
  if (!file || !file.size) return '';
  const data = await shrinkPhoto(file); const id = uid();
  await setDoc(wref('photos', id), { data, kind, at: Date.now() }); return id;
}
async function viewPhoto(id) {
  sheet('Photo', '<p class="note">Loading…</p>');
  try { const s = await getDoc(wref('photos', id)); const d = s.exists() ? s.data().data : ''; $('#sh-b').innerHTML = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d) ? `<img src="${d}" alt="Saved photo" style="width:100%;border-radius:12px">` : '<p class="note">Photo not found.</p>'; }
  catch (e) { $('#sh-b').innerHTML = '<p class="note">Couldn’t load the photo.</p>'; }
}

const authErr = e => ({ 'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.', 'auth/user-not-found': 'No account with that email.',
  'auth/email-already-in-use': 'An account with that email already exists — sign in instead.', 'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/invalid-email': 'That email address doesn’t look right.', 'auth/popup-closed-by-user': 'Google sign-in was closed.', 'auth/popup-blocked': 'Your browser blocked the Google pop-up. Try again or use email.',
  'auth/unauthorized-domain': 'This site isn’t authorised in Firebase yet.', 'auth/operation-not-allowed': 'This sign-in method isn’t turned on in Firebase yet.',
  'auth/too-many-requests': 'Too many attempts. Please wait a minute.', 'auth/network-request-failed': 'No connection. Check your internet.' }[e?.code] || 'Sign-in failed. Please try again.');


/* ================= SUPER ADMIN ================= */
async function touchProfile(u) {
  const k = 'sm-seen-' + u.uid; const t = Date.now();
  if (+ls.get(k) > t - 6 * 3600e3) return; ls.set(k, String(t));
  const created = Date.parse(u.metadata?.creationTime || '') || t;
  setDoc(doc(db, 'users', u.uid), { name: u.displayName || '', email: u.email || '', provider: (u.providerData?.[0]?.providerId || 'password'), createdAt: created, lastSeen: t }, { merge: true }).catch(e => console.warn('profile', e));
}
async function loadAdmin() {
  closeWedding(); view = 'admin'; adminData = null; render();
  try {
    const [ws, us] = await Promise.all([getDocs(collection(db, 'weddings')), getDocs(collection(db, 'users'))]);
    const weds = ws.docs.map(d => ({ id: d.id, ...d.data() }));
    const users = us.docs.map(d => ({ id: d.id, ...d.data() }));
    const cnt = q => getCountFromServer(q).then(s => s.data().count).catch(() => null);
    for (let i = 0; i < weds.length; i += 8) {
      await Promise.all(weds.slice(i, i + 8).map(async w => {
        const c = n => collection(db, 'weddings', w.id, n);
        [w.nEvents, w.nGuests, w.nReplies, w.nVendors, w.nGifts] = await Promise.all([cnt(c('events')), cnt(c('guests')), cnt(query(c('rsvp'), where('respondedAt', '!=', null))), cnt(c('vendors')), cnt(c('gifts'))]);
      }));
    }
    adminData = { weddings: weds, users, at: Date.now() };
  } catch (e) { console.error(e); adminData = { error: e.code === 'permission-denied' ? 'The database rules don’t give this account admin access yet.' : 'Couldn’t load admin data — check your connection.' }; }
  if (view === 'admin') render();
}
const tsOf = v => typeof v === 'number' ? v : v?.seconds ? v.seconds * 1000 : Date.parse(v || '') || 0;
const ago = t => { if (!t) return '—'; const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
function weekBars(times, label) {
  const wk = 7 * 864e5, now = Date.now(); const n = 8; const b = Array(n).fill(0);
  times.forEach(t => { const i = Math.floor((now - t) / wk); if (t && i >= 0 && i < n) b[n - 1 - i]++; });
  const m = Math.max(1, ...b);
  return `<div class="bars" role="img" aria-label="${esc(label)}: ${b.join(', ')}">${b.map((v, i) => `<div class="bar"><span>${v || ''}</span><i style="height:${v / m * 100}%"></i><small>${i === n - 1 ? 'this wk' : (n - 1 - i) + 'w'}</small></div>`).join('')}</div>`;
}
function adminList() {
  const q = adminQ.trim().toLowerCase(); const D = adminData;
  if (adminTab === 'users') {
    const l = D.users.filter(u => !q || ((u.name || '') + ' ' + (u.email || '')).toLowerCase().includes(q)).sort((a, b) => tsOf(b.createdAt) - tsOf(a.createdAt));
    return l.length ? `<div class="list">${l.map(u => { const n = D.weddings.filter(w => (w.memberIds || []).includes(u.id)).length; return `<div class="row"><div class="main"><div class="t">${esc(u.name || u.email || 'User')}</div><div class="m">${esc(u.email || '')} · ${esc((u.provider || '').replace('.com', ''))}</div><div class="m">Joined ${esc(ago(tsOf(u.createdAt)))} · last seen ${esc(ago(tsOf(u.lastSeen)))} · ${n} wedding${n == 1 ? '' : 's'}</div></div></div>`; }).join('')}</div>` : '<div class="empty">No users match.</div>';
  }
  const l = D.weddings.filter(w => !q || (couple(w) + ' ' + Object.values(w.members || {}).map(m => (m.email || '') + ' ' + (m.name || '')).join(' ')).toLowerCase().includes(q)).sort((a, b) => tsOf(b.createdAt) - tsOf(a.createdAt));
  return l.length ? `<div class="list">${l.map(w => { const owner = (w.members || {})[w.ownerId] || {}; return `<button class="row" data-act="admin-open" data-id="${esc(w.id)}"><div class="main"><div class="t">${esc(couple(w))}</div><div class="m">${w.date ? esc(fmtD(w.date, { day: 'numeric', month: 'short', year: 'numeric' })) : 'Date not set'} · owner ${esc(owner.email || owner.name || '—')}</div><div class="m">${(w.memberIds || []).length} family · ${w.nGuests ?? '?'} guest families · ${w.nReplies ?? '?'} replies · ${w.nVendors ?? '?'} vendors · ${w.nGifts ?? '?'} gifts</div><div class="m">Created ${esc(ago(tsOf(w.createdAt)))}</div></div><span aria-hidden="true">›</span></button>`; }).join('')}</div>` : '<div class="empty">No weddings match.</div>';
}
function vAdmin() {
  const top = `<header class="hero small">${toran()}<div class="top"><button class="iconbtn" data-act="admin-exit">‹ My weddings</button><button class="iconbtn" data-act="admin">Refresh</button></div><h1>Super admin</h1><div class="sub">Everything on Shubh Muhurat${adminData?.at ? ' · updated ' + new Date(adminData.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : ''}</div></header>`;
  if (!adminData) return top + '<main><div class="empty">Loading all weddings and users…</div></main>';
  if (adminData.error) return top + `<main><div class="empty">${esc(adminData.error)}</div></main>`;
  const { weddings: ws, users: us } = adminData; const now = Date.now(); const day = 864e5;
  const fam = new Set(ws.flatMap(w => w.memberIds || [])).size;
  const s = k => sum(ws, w => w[k]);
  const upcoming = ws.filter(w => { const d = daysTo(w.date); return d != null && d >= 0 && d <= 90; }).sort((a, b) => a.date.localeCompare(b.date));
  const newU = x => us.filter(u => now - tsOf(u.createdAt) < x * day).length;
  const active = us.filter(u => now - tsOf(u.lastSeen) < 7 * day).length;
  return top + `<main>
  <div class="stats">${stat(ws.length, 'weddings registered')}${stat(us.length, 'user accounts')}${stat(fam, 'family members in weddings')}${stat(active, 'users active this week')}</div>
  <div class="stats sec">${stat(s('nGuests'), 'guest families added')}${stat(s('nReplies'), 'online RSVP replies')}${stat(s('nVendors'), 'vendors &amp; expenses')}${stat(s('nGifts'), 'gifts recorded')}</div>
  <section class="sec"><h2>New sign-ups</h2><p class="note">${newU(7)} in the last 7 days · ${newU(30)} in the last 30 days</p>${weekBars(us.map(u => tsOf(u.createdAt)), 'Sign-ups per week')}</section>
  <section class="sec"><h2>Weddings created</h2>${weekBars(ws.map(w => tsOf(w.createdAt)), 'Weddings created per week')}</section>
  ${upcoming.length ? `<section class="sec"><h2>Weddings in the next 90 days</h2><div class="list">${upcoming.map(w => `<button class="row" data-act="admin-open" data-id="${esc(w.id)}"><div class="when"><b>${pd(w.date).getDate()}</b><small>${esc(pd(w.date).toLocaleDateString('en-IN', { month: 'short' }))}</small></div><div class="main"><div class="t">${esc(couple(w))}</div><div class="m">in ${daysTo(w.date)} days · ${w.nGuests ?? '?'} guest families</div></div></button>`).join('')}</div></section>` : ''}
  <section class="sec"><div class="chips">${chip('admin-tab', 'weddings', adminTab, `Weddings (${ws.length})`)}${chip('admin-tab', 'users', adminTab, `Users (${us.length})`)}</div>
  <input class="search" id="adminsearch" type="search" placeholder="Search couple, name or email" value="${esc(adminQ)}">
  <div id="adminlist">${adminList()}</div>
  <p class="note">Tap a wedding to open it read-only. Users appear here after they next open the app.</p></section></main>`;
}

/* ================= shell ================= */
function sheet(t, html) { $('#sh-t').textContent = t; $('#sh-b').innerHTML = html; $('#sheet').hidden = false; $('.panel').scrollTop = 0; }
function close() { $('#sheet').hidden = true; $('#sh-b').innerHTML = ''; }
function render() {
  if (!db) return;
  const app = $('#app'); document.body.classList.toggle('in-app', view === 'app');
  if (view !== 'app') { app.dataset.v = view; app.innerHTML = view === 'admin' ? vAdmin() : view === 'auth' ? vAuth() : view === 'picker' ? vPicker() : '<main><p class="note" style="padding-top:40vh;text-align:center">Loading…</p></main>'; return; }
  const tab = route.tab, page = route.page;
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === tab));
  const key = tab + '/' + (page || '') + '/' + (route.id || '');
  const same = app.dataset.v === key;
  if (same && key === 'guests//' && $('#gsearch')) { const d = guestDyn(); $('#gstats').innerHTML = d.stats; $('#gchips').innerHTML = d.chips; $('#glist').innerHTML = d.list; return; }
  if (same && page === 'gifts' && document.activeElement && document.activeElement.id === 'giftsearch') { $('#giftlist').innerHTML = giftList(); return; }
  const y = same ? scrollY : 0;
  app.dataset.v = key;
  app.innerHTML = page === 'event' ? vEvent(route.id) : page === 'vendor' ? vVendor(route.id) : page === 'gifts' ? vGifts() : page === 'lenadena' ? vLenaDena() : page === 'rooms' ? vRooms() : page === 'tasks' ? vTasks()
    : tab === 'events' ? vEvents() : tab === 'guests' ? vGuests() : tab === 'money' ? vMoney() : tab === 'more' ? vMore() : vHome();
  if (ro) app.insertAdjacentHTML('afterbegin', `<div class="robar">Admin view · read-only · ${esc(couple())}<button data-act="admin">Back to admin</button></div>`);
  if (y) scrollTo(0, y);
}
async function copy(txt, ok) {
  try { await navigator.clipboard.writeText(txt); toast(ok); }
  catch (e) { sheet('Copy', `<p class="note">Select all and copy:</p><textarea readonly style="min-height:240px">${esc(txt)}</textarea>`); }
}
const csv = rows => rows.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act, id = el.dataset.id, D = el.dataset;
  if (a === 'wa') { const g = S.guests[id]; if (g && !g.sent) upd('guests', id, { sent: true }); return; }
  if (a === 'q-sent') { if (!queue) return; const gid = queue.ids[queue.i]; const g = S.guests[gid]; if (g && queue.kind === 'invite' && !g.sent) upd('guests', gid, { sent: true }); queue.sent++; setTimeout(() => { if (queue) { queue.i++; renderQueue(); } }, 400); return; }
  e.preventDefault();
  switch (a) {
    case 'tab': go({ tab: D.v }); break;
    case 'page': go({ tab: D.v === 'rooms' && route.tab === 'guests' ? 'guests' : 'more', page: D.v }); break;
    case 'back': go({ tab: route.tab }); break;
    case 'close': queue = null; close(); break;
    case 'google': signInWithPopup(auth, new GoogleAuthProvider()).catch(err => toast(authErr(err))); break;
    case 'authmode': authMode = authMode === 'in' ? 'up' : 'in'; render(); break;
    case 'forgot': { const em = $('#f-auth [name=email]')?.value.trim(); if (!em) { toast('Type your email above first.'); return; } sendPasswordResetEmail(auth, em).then(() => toast('Password reset email sent.')).catch(err => toast(authErr(err))); break; }
    case 'signout': close(); ls.set('sm-wedding', null); signOut(auth); break;
    case 'open': openWedding(id); break;
    case 'admin': if (!isAdmin()) return; close(); loadAdmin(); break;
    case 'admin-open': openWedding(id, true); break;
    case 'admin-tab': adminTab = D.v; render(); break;
    case 'admin-exit': adminData = null; view = weddings.length ? 'picker' : 'picker'; render(); break;
    case 'switch': close(); ls.set('sm-wedding', null); closeWedding(); view = 'picker'; render(); break;
    case 'settings': formSettings(); break;
    case 'seed': el.disabled = true; seedBatch(wid).catch(fail); break;
    case 'add-event': formEvent(); break;
    case 'edit-event': formEvent(id); break;
    case 'open-ev': rvFilter = 'all'; go({ tab: 'events', page: 'event', id }); break;
    case 'rvf': rvFilter = D.v; render(); break;
    case 'load-rivaaz': { const ev = S.events[D.e]; const t = templateFor(ev?.name); if (t) { const rv = rivaazFromTemplate(t); put('events', D.e, { ...ev, steps: rv.steps, exp: [...(ev.exp || []), ...rv.exp] }); toast('Draft rivaaz added — edit it with your elders'); } break; }
    case 'add-step': formStep(D.e); break;
    case 'edit-step': formStep(D.e, id); break;
    case 'mv-step': { const st = steps(S.events[D.e]); const i = st.findIndex(x => x.id === id); const j = i + +D.d; if (i < 0 || j < 0 || j >= st.length) return; [st[i], st[j]] = [st[j], st[i]]; saveSteps(D.e, st.map((x, k) => ({ ...x, order: k }))); close(); break; }
    case 'del-step': if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again to delete'; return; } saveSteps(D.e, steps(S.events[D.e]).filter(x => x.id !== id)); close(); break;
    case 'tick-item': { const st = steps(S.events[D.e]).map(x => x.id === D.s ? { ...x, items: x.items.map((it, k) => k === +D.i ? { ...it, done: !it.done } : it) } : x); saveSteps(D.e, st); break; }
    case 'add-exp': formExp(D.e); break;
    case 'edit-exp': formExp(D.e, +D.i); break;
    case 'del-exp': { const ev = S.events[D.e]; put('events', D.e, { ...ev, exp: (ev.exp || []).filter((_, k) => k !== +D.i) }); close(); break; }
    case 'remind': { const ev = S.events[id]; const ids = arr('guests').filter(g => ['yes', 'maybe'].includes((R(g).rsvp || {})[id])).sort((a, b) => a.name.localeCompare(b.name)).map(g => g.id);
      if (!ids.length) { toast('Nobody has said Yes or Maybe for ' + (ev?.name || 'this function') + ' yet.'); return; } startQueue(ids, 'reminder', id); break; }
    case 'add-guest': formGuest(); break;
    case 'edit-guest': formGuest(id); break;
    case 'bulk': formBulk(); break;
    case 'import': importList = null; formImport(); break;
    case 'imp-all': importList.forEach(x => x.on = D.v === '1'); formImport(); break;
    case 'imp-cancel': importList = null; formImport(); break;
    case 'pick-contacts': navigator.contacts.select(['name', 'tel'], { multiple: true }).then(cs => { importList = cs.map(c => ({ name: (c.name || [])[0] || '', phone: (c.tel || [])[0] || '', on: true })).filter(c => c.name); if (!importList.length) { importList = null; return; } formImport(); }).catch(() => toast('Couldn’t open contacts.')); break;
    case 'queue-setup': queueSetup(); break;
    case 'q-next': if (queue) { queue.i++; renderQueue(); } break;
    case 'q-stop': queue = null; close(); break;
    case 'checkin': formCheckin(id, D.e); break;
    case 'checkin-search': checkinSearch(id); break;
    case 'checkin-all': { const g = S.guests[id]; upd('guests', id, { ['arrived.' + D.e]: gCount(g) }); toast(g.name + ' checked in'); close(); break; }
    case 'gift-for': { const g = S.guests[id]; formGift(null, { from: g.name, side: g.side }); break; }
    case 'add-vendor': formVendor(); break;
    case 'edit-vendor': formVendor(id); break;
    case 'open-vendor': go({ tab: 'money', page: 'vendor', id }); break;
    case 'add-pay': formPay(null, id); break;
    case 'edit-pay': formPay(id); break;
    case 'pstatus': case 'gtype': { el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); el.closest('form').querySelector(`[name=${a === 'pstatus' ? 'status' : 'type'}]`).value = D.v; break; }
    case 'view-photo': viewPhoto(id); break;
    case 'add-gift': formGift(); break;
    case 'edit-gift': formGift(id); break;
    case 'add-ld': formLD(); break;
    case 'edit-ld': formLD(id); break;
    case 'add-task': formTask(); break;
    case 'edit-task': formTask(id); break;
    case 'tick': { const t = S.tasks[id]; if (t) upd('tasks', id, { done: !t.done }); break; }
    case 'topen': topen = D.v === '1'; render(); break;
    case 'gside': gside = D.v; render(); break;
    case 'gstat': gstat = D.v; render(); break;
    case 'copy-rsvp': { const g = S.guests[id]; if (g?.token) copy(rsvpUrl(g), 'RSVP link copied'); break; }
    case 'copy-join': copy(joinUrl(), 'Invite link copied'); break;
    case 'newcode': (async () => { const old = W.joinCode, c = joinCode(); try { await setDoc(doc(db, 'invites', c), { weddingId: wid }); await updateDoc(doc(db, 'weddings', wid), { joinCode: c }); await deleteDoc(doc(db, 'invites', old)).catch(() => {}); toast('New code made — the old one no longer works'); close(); } catch (err) { fail(err); } })(); break;
    case 'kick': if (el.dataset.armed) { updateDoc(doc(db, 'weddings', wid), { memberIds: arrayRemove(id), ['members.' + id]: deleteField() }).then(() => { toast('Removed'); close(); }).catch(fail); } else { el.dataset.armed = '1'; el.textContent = 'Tap to confirm'; } break;
    case 'leave': if (el.dataset.armed) leaveWedding().catch(fail); else { el.dataset.armed = '1'; el.textContent = 'Tap again to leave'; } break;
    case 'delwed': if (el.dataset.armed) deleteWedding(); else { el.dataset.armed = '1'; el.textContent = 'Tap again — deletes everything'; } break;
    case 'delacct':
      if (weddings.some(w => w.ownerId === user.uid)) { toast('Delete the weddings you own first (Settings → Delete this wedding).'); return; }
      if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again to delete account'; return; }
      (async () => { try { for (const w of weddings) await leaveWedding(w.id, true); await deleteDoc(doc(db, 'users', user.uid)).catch(() => {}); await deleteUser(user); close(); toast('Account deleted'); }
        catch (err) { toast(err.code === 'auth/requires-recent-login' ? 'For safety, sign out, sign in again, then delete.' : 'Couldn’t delete the account.'); } })();
      break;
    case 'del': {
      if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again to delete'; return; }
      const c = D.c; close();
      if (c === 'guests') { const t = S.guests[id]?.token; del('guests', id); if (t) del('rsvp', t); }
      else if (c === 'events') { const m = { ...S.events }; delete m[id]; del('events', id); syncRsvps(m); if (route.page === 'event') go({ tab: 'events' }); }
      else if (c === 'vendors') { payFor(id).forEach(p => { del('payments', p.id); if (p.photoId) del('photos', p.photoId); }); del('vendors', id); if (route.page === 'vendor') go({ tab: 'money' }); }
      else { const ph = S[c]?.[id]?.photoId; del(c, id); if (ph) del('photos', ph); }
      toast('Deleted'); break;
    }
    case 'copy-csv': {
      const evs = sortEv();
      const rows = [['Name', 'Phone', 'Side', 'Group', 'People', 'Status', 'Food', 'Stay', 'Room', 'Arrival', 'Pickup', 'Message', ...evs.map(x => x.name)]];
      for (const g of arr('guests')) rows.push([g.name, g.phone, g.side === 'bride' ? 'Ladkiwale' : 'Ladkewale', g.group, gCount(g), ST[gStatus(g)][0], FOOD[gFood(g)] || '', g.stay ? 'Yes' : '', g.room, g.arrival, g.pickup, R(g).note, ...evs.map(x => (g.events || []).includes(x.id) ? ((R(g).rsvp || {})[x.id] || 'invited') : '')]);
      copy(csv(rows), 'Guest list copied — paste into Sheets or Excel'); break;
    }
    case 'copy-gifts': {
      const rows = [['From', 'Side', 'Function', 'Type', 'Amount', 'What', 'Thanked']];
      arr('gifts').forEach(g => rows.push([g.from, g.side === 'bride' ? 'Ladkiwale' : 'Ladkewale', S.events[g.eventId]?.name || '', GTYPES[g.type] || '', g.amount || '', g.desc, g.thanked ? 'Yes' : '']));
      copy(csv(rows), 'Gift list copied — paste into Sheets or Excel'); break;
    }
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'gsearch') { gq = e.target.value; $('#glist').innerHTML = guestDyn().list; }
  if (e.target.id === 'giftsearch') { giftQ = e.target.value; $('#giftlist').innerHTML = giftList(); }
  if (e.target.id === 'adminsearch') { adminQ = e.target.value; const l = $('#adminlist'); if (l) l.innerHTML = adminList(); }
  if (e.target.id === 'cisearch') ciList(e.target.dataset.e, e.target.value);
});
document.addEventListener('change', async e => {
  if (e.target.id === 'vcf' && e.target.files[0]) {
    const txt = await e.target.files[0].text(); importList = parseVcf(txt);
    if (!importList.length) { importList = null; toast('No contacts found in that file.'); return; }
    formImport();
  }
  if (e.target.dataset && e.target.dataset.imp != null && importList) { importList[+e.target.dataset.imp].on = e.target.checked; const b = $('#f-import .btn:not(.alt)'); if (b) b.textContent = `Add ${importList.filter(x => x.on).length} guests`; }
});
document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault(); const d = new FormData(f); const g = k => String(d.get(k) || '').trim(); const id = f.dataset.id || uid();
  const btn = e.submitter || f.querySelector('button:not([type=button])'); if (btn) btn.disabled = true;
  try {
    if (f.id === 'f-auth') {
      if (authMode === 'up') { const c = await createUserWithEmailAndPassword(auth, g('email'), d.get('pw')); await updateProfile(c.user, { displayName: g('name') }); user = c.user; }
      else await signInWithEmailAndPassword(auth, g('email'), d.get('pw'));
      return;
    }
    if (f.id === 'f-new') { await createWedding(g('a'), g('b'), g('date'), d.has('tpl')); return; }
    if (f.id === 'f-join') { await joinWedding(g('code')); return; }
    if (ro) { toast('Admin view is read-only.'); close(); return; }
    if (f.id === 'f-event') {
      const map = g('map'); const obj = { ...(S.events[id] || { steps: [], exp: [] }), name: g('name'), date: g('date'), time: g('time'), venue: g('venue'), map: /^https:\/\//.test(map) ? map : '', dress: g('dress'), notes: g('notes'), order: S.events[id]?.order ?? Object.keys(S.events).length };
      put('events', id, obj); syncRsvps({ ...S.events, [id]: obj });
      if (!f.dataset.id) { toast('Function added'); go({ tab: 'events', page: 'event', id }); return; }
    } else if (f.id === 'f-step') {
      const eid = f.dataset.e; const st = steps(S.events[eid]); const old = st.find(x => x.id === f.dataset.id);
      const prevItems = old?.items || [];
      const items = g('items').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [name, by] = l.split('|').map(z => z.trim()); const p = prevItems.find(x => x.name === name); return { name, by: by || '', done: p ? !!p.done : false }; });
      const s = { ...(old || { id: uid(), order: st.length }), title: g('title'), time: g('time'), side: g('side'), who: g('who'), person: g('person'), status: g('status'), note: g('note'), items, guests: d.has('guests') };
      saveSteps(eid, old ? st.map(x => x.id === s.id ? s : x) : [...st, s]);
    } else if (f.id === 'f-exp') {
      const eid = f.dataset.e; const ev = S.events[eid]; const ex = [...(ev.exp || [])]; const x = { what: g('what'), from: g('from'), to: g('to'), amount: num(g('amount')) || '', done: d.has('done') };
      if (f.dataset.i !== '') ex[+f.dataset.i] = x; else ex.push(x);
      put('events', eid, { ...ev, exp: ex });
    } else if (f.id === 'f-guest') {
      const ev = d.getAll('ev').map(String); const rsvp = {}; ev.forEach(x => { const r = g('r_' + x); if (r) rsvp[x] = r; });
      const old = S.guests[id] || {}; const tk = old.token || token();
      const obj = { ...old, name: g('name'), phone: g('phone'), count: g('count') === '' ? 1 : num(g('count')), side: g('side'), group: g('group'), events: ev, sent: d.has('sent') || Object.keys(rsvp).length > 0, food: g('food'), stay: d.has('stay'), room: g('room'), arrival: g('arrival'), pickup: g('pickup'), notes: g('notes'), token: tk };
      put('guests', id, obj);
      put('rsvp', tk, { ...rsvpDoc(id, obj, S.rsvp[tk]), rsvp, count: obj.count, food: obj.food });
      if (queue) { S.guests[id] = obj; renderQueue(); return; }
    } else if (f.id === 'f-bulk') {
      const rows = g('list').split('\n').map(l => l.split(',').map(s => s.trim())).filter(p => p[0]).map(p => ({ name: p[0], phone: p[1], count: num(p[2]) }));
      addGuests(rows, g('side'), g('group'), d.getAll('ev').map(String));
    } else if (f.id === 'f-import') {
      addGuests(importList.filter(x => x.on), g('side'), g('group'), d.getAll('ev').map(String)); importList = null;
    } else if (f.id === 'f-queue') {
      const who = g('who'), side = g('side');
      const ids = arr('guests').filter(x => (side === 'all' || x.side === side) && (who === 'all' || (who === 'new' ? gStatus(x) === 'new' : gStatus(x) === 'sent'))).sort((a, b) => a.name.localeCompare(b.name)).map(x => x.id);
      startQueue(ids, 'invite'); return;
    } else if (f.id === 'f-checkin') {
      const u = {}; for (const [k, v] of d.entries()) if (k.startsWith('a_')) u['arrived.' + k.slice(2)] = v === '' ? deleteField() : num(v);
      upd('guests', f.dataset.id, u); toast('Check-in saved');
    } else if (f.id === 'f-vendor') {
      const old = S.vendors[id] || {};
      put('vendors', id, { ...old, name: g('name'), cat: g('cat'), phone: g('phone'), cost: num(g('cost')), side: g('side'), paid: d.has('paid') ? num(g('paid')) : (old.paid || 0), notes: g('notes') });
      if (!f.dataset.id) { go({ tab: 'money', page: 'vendor', id }); return; }
    } else if (f.id === 'f-pay') {
      const old = S.payments[id] || {}; let photoId = old.photoId || '';
      const file = d.get('photo'); if (file && file.size) { toast('Saving photo…'); photoId = await savePhoto(file, 'receipt'); if (old.photoId) del('photos', old.photoId); }
      put('payments', id, { vendorId: f.dataset.v, amount: num(g('amount')), date: g('date'), mode: g('mode'), side: g('side'), status: g('status') || 'paid', note: g('note'), photoId });
    } else if (f.id === 'f-gift') {
      const old = S.gifts[id] || {}; let photoId = old.photoId || '';
      const file = d.get('photo'); if (file && file.size) { toast('Saving photo…'); photoId = await savePhoto(file, 'gift'); if (old.photoId) del('photos', old.photoId); }
      ls.set('sm-gift-ev', g('eventId'));
      put('gifts', id, { from: g('from'), type: g('type') || 'cash', amount: num(g('amount')), side: g('side'), desc: g('desc'), eventId: g('eventId'), thanked: d.has('thanked'), photoId, at: old.at || Date.now() });
      if (btn?.value === 'next') { toast('Saved — next gift'); formGift(null, { side: g('side'), eventId: g('eventId') }); return; }
    } else if (f.id === 'f-ld') {
      put('lenadena', id, { family: g('family'), dir: g('dir'), occasion: g('occasion'), date: g('date'), what: g('what'), amount: num(g('amount')) });
    } else if (f.id === 'f-task') put('tasks', id, { ...(S.tasks[id] || { done: false }), title: g('title'), cat: g('cat'), due: g('due'), who: g('who'), notes: g('notes') });
    else if (f.id === 'f-set') {
      const u = { a: g('a'), b: g('b'), date: g('date'), budget: num(g('budget')), msg: g('msg') || DEF_MSG, rem: g('rem') || DEF_REM };
      updateDoc(doc(db, 'weddings', wid), u).catch(fail); syncRsvps(S.events, { ...W, ...u });
    }
    close();
  } catch (err) { toast(f.id === 'f-auth' ? authErr(err) : 'Something went wrong.'); console.error(err); }
  finally { if (btn && document.contains(btn)) btn.disabled = false; }
});
