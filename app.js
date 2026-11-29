import { firebaseConfig } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile, signOut, deleteUser } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, onSnapshot, query, where,
  writeBatch, arrayUnion, arrayRemove, deleteField, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rand = (n, a) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => a[x % a.length]).join('');
const token = () => rand(22, 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789');
const joinCode = () => rand(8, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
const uid = () => Date.now().toString(36) + rand(5, 'abcdefghijklmnopqrstuvwxyz0123456789');
const money = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const pd = s => { if (!s) return null; const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
const fmtD = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => { const d = pd(s); return d ? d.toLocaleDateString('en-IN', o) : 'Date not set'; };
const fmtT = t => { if (!t) return ''; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + String(m).padStart(2, '0') + ' ' + ap; };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const num = v => { const n = Math.round(Number(v)); return isFinite(n) && n > 0 ? n : 0; };
const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 3000); };
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
const fail = e => { console.error(e); toast(e && e.code === 'permission-denied' ? "You don't have access to change this." : "Couldn't save — check your connection."); };

const VCATS = ['Venue', 'Catering', 'Decor & tent', 'Photo & video', 'Pandit & puja', 'Mehendi', 'Makeup', 'Music, DJ & dhol', 'Attire', 'Jewellery', 'Invitations', 'Travel & stay', 'Gifts & shagun', 'Other'];
const TCATS = ['Planning', 'Invitations', 'Vendors', 'Shopping', 'Rituals & samagri', 'Travel & stay', 'Day-of'];
const ST = { new: ['Not sent', ''], sent: ['Awaiting reply', 'p-sent'], yes: ['Coming', 'p-yes'], no: ['Declined', 'p-no'], maybe: ['Maybe', 'p-maybe'] };
const FOOD = { veg: 'Veg', jain: 'Jain', nonveg: 'Non-veg' };
const DEF_MSG = "Namaste {name} ji 🙏\n\nWith the blessings of our families, we joyfully invite you and your family to celebrate the wedding of {couple}.\n\n{events}\n\nPlease tap the link to tell us which functions you'll attend:\n{link}\n\nWe look forward to celebrating with you!";
const SUBS = ['events', 'guests', 'vendors', 'tasks', 'rsvp'];

/* ---------- state ---------- */
let auth, db, user = null, weddings = [], wid = null, W = null, unsubs = [], wUnsub = null, pendingJoin = null, pendingOpen = null;
let view = 'loading', tab = 'home', gq = '', gside = 'all', gstat = 'all', topen = true, authMode = 'in', busy = false;
let S = { events: {}, guests: {}, vendors: {}, tasks: {}, rsvp: {} }, loaded = new Set();
const jp = new URLSearchParams(location.search).get('join');
if (jp) { pendingJoin = jp.toUpperCase(); history.replaceState(null, '', location.pathname); }

/* ---------- derived ---------- */
const arr = c => Object.entries(S[c]).map(([id, v]) => ({ id, ...v }));
const couple = (w = W) => [w?.a, w?.b].filter(Boolean).join(' & ') || 'Our Wedding';
const sortEv = (m = S.events) => Object.entries(m).map(([id, v]) => ({ id, ...v })).sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999') || (x.order || 0) - (y.order || 0));
const R = g => (g.token && S.rsvp[g.token]) || {};
const gCount = g => { const c = R(g).count; return c != null ? +c : (+g.count || 1); };
const gFood = g => R(g).food || g.food || 'veg';
const isOwner = () => W && user && W.ownerId === user.uid;
const rsvpUrl = g => new URL('rsvp.html?w=' + encodeURIComponent(wid) + '&t=' + encodeURIComponent(g.token), location.href).href;
const joinUrl = () => new URL('?join=' + encodeURIComponent(W.joinCode), location.href).href;
const wref = (col, id) => doc(db, 'weddings', wid, col, id);
const put = (col, id, obj) => setDoc(wref(col, id), obj).catch(fail);
const del = (col, id) => deleteDoc(wref(col, id)).catch(fail);

/* ---------- boot ---------- */
if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('PASTE')) {
  $('#app').innerHTML = hero('<h1>Shubh Muhurat</h1><div class="sub">Almost ready</div>', 1, true) +
    '<main><div class="card"><h2>Firebase isn’t connected yet</h2><p>Paste your Firebase web config into <b>config.js</b>, then reload. The README has step-by-step instructions.</p></div></main>';
} else {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, u => {
    user = u; closeWedding(); if (wUnsub) { wUnsub(); wUnsub = null; }
    if (!u) { weddings = []; view = 'auth'; render(); return; }
    view = 'loading'; render(); watchWeddings();
  });
}

function watchWeddings() {
  wUnsub = onSnapshot(query(collection(db, 'weddings'), where('memberIds', 'array-contains', user.uid)), snap => {
    weddings = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    if (pendingJoin && !busy) { const c = pendingJoin; pendingJoin = null; joinWedding(c); }
    if (pendingOpen && weddings.some(w => w.id === pendingOpen)) { const p = pendingOpen; pendingOpen = null; openWedding(p); return; }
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

function openWedding(id) {
  closeWedding();
  wid = id; W = weddings.find(w => w.id === id) || null; ls.set('sm-wedding', id);
  view = 'app'; tab = 'home'; $('#app').dataset.v = '';
  for (const c of SUBS) unsubs.push(onSnapshot(collection(db, 'weddings', id, c), s => {
    const o = {}; s.forEach(d => { o[d.id] = d.data(); }); S[c] = o; loaded.add(c); render();
  }, e => { console.error(e); loaded.add(c); render(); }));
  render();
}
function closeWedding() {
  unsubs.forEach(f => f()); unsubs = []; wid = null; W = null; loaded = new Set();
  S = { events: {}, guests: {}, vendors: {}, tasks: {}, rsvp: {} };
}

/* ---------- RSVP mirror docs (what guests see on rsvp.html) ---------- */
function rsvpDoc(gid, g, prev, evMap = S.events, w = W) {
  const evs = sortEv(evMap).filter(e => (g.events || []).includes(e.id))
    .map(e => ({ id: e.id, name: e.name || '', date: e.date || '', time: e.time || '', venue: e.venue || '', dress: e.dress || '' }));
  return { guestId: gid, name: g.name || '', couple: couple(w), date: w?.date || '', events: evs,
    rsvp: prev?.rsvp || {}, count: prev?.count ?? (g.count || 1), food: prev?.food || g.food || 'veg', note: prev?.note || '', respondedAt: prev?.respondedAt || null };
}
async function syncRsvps(evMap = S.events, w = W) {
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

/* ---------- rendering ---------- */
function toran() {
  let s = '<svg class="toran" viewBox="0 0 400 62" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><path d="M-5 7 Q100 15 200 7 T405 7" stroke="#f4c430" stroke-width="2.2" fill="none"/>';
  for (let i = 0; i < 20; i++) {
    const x = 10 + i * 20;
    if (i % 2) s += `<path d="M${x} 9q7 13 0 25q-7-12 0-25z" fill="#2f7d32"/><path d="M${x} 11v20" stroke="#8bc34a" stroke-width=".8"/>`;
    else { const n = i % 4 === 0 ? 4 : 3; for (let j = 0; j < n; j++) s += `<circle cx="${x}" cy="${14 + j * 10.5}" r="5.6" fill="${j % 2 ? '#ff8f00' : '#ffb300'}"/><circle cx="${x - 1.5}" cy="${12.5 + j * 10.5}" r="1.8" fill="#ffe082" opacity=".8"/>`;
      s += `<circle cx="${x}" cy="${12 + n * 10.5}" r="2.4" fill="#d32f2f"/>`; }
  }
  return s + '</svg>';
}
function hero(title, small, bare) {
  return `<header class="hero ${small ? 'small' : ''}">${toran()}<div class="top"><span class="brand">Shubh Muhurat</span>${bare ? '' : '<button class="iconbtn" data-act="settings">Settings</button>'}</div>${title}</header>`;
}

function vAuth() {
  const up = authMode === 'up';
  return hero('<h1>Plan your shaadi, together</h1><div class="sub">Functions, guests, WhatsApp invites, RSVPs, budget and checklist — shared with your family.</div>', 0, true) +
  `<main>${pendingJoin ? '<div class="card"><b>You’ve been invited to help plan a wedding.</b><p class="note">Sign in or create an account and you’ll join it automatically.</p></div>' : ''}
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
  <label class="tog"><input type="checkbox" name="tpl" checked> Add the usual functions and a 33-task checklist</label>
  <div class="actions"><button class="btn">Create wedding</button></div></form></div>
  <div class="card"><h2>Join your family’s wedding</h2><p class="note">Ask whoever set it up for the 8-letter code (Settings → Family &amp; access).</p><form id="f-join">
  <label class="fld"><span>Invite code</span><input name="code" required autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;letter-spacing:.1em"></label>
  <div class="actions"><button class="btn alt">Join</button></div></form></div>
  <p class="foot"><button class="link" data-act="signout">Sign out</button> · <a href="privacy.html">Privacy</a></p></main>`;
}

/* ---------- HOME ---------- */
function vHome() {
  const c = W || {}; const evs = sortEv(); const gs = arr('guests'); const vs = arr('vendors'); const ts = arr('tasks');
  const ready = SUBS.every(x => loaded.has(x));
  let cd = ''; const wd = pd(c.date);
  if (wd) { const d = Math.round((wd - today()) / 864e5); cd = d > 0 ? `<div class="count"><b>${d}</b><span>day${d == 1 ? '' : 's'} to go</span></div>` : d === 0 ? `<div class="count"><b>Aaj</b><span>is the day! Shubh vivah</span></div>` : `<div class="count"><span>Married ${-d} days ago</span></div>`; }
  else cd = `<div class="count"><button class="btn gold" data-act="settings">Set the wedding date</button></div>`;
  let h = hero(`<h1>${esc(couple())}</h1><div class="sub">${wd ? esc(fmtD(c.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) : 'Wedding planner'}</div>${cd}`) + '<main>';
  if (!ready) h += `<div class="empty">Loading your planner…</div>`;
  else if (!evs.length && !ts.length) h += `<div class="empty"><h3>Start with the Indian wedding template</h3><p>Adds Roka, Tilak, Haldi, Mehendi, Sangeet, Baraat &amp; Phere, Vidaai and Reception, plus a checklist of 33 tasks from muhurat to shagun envelopes.</p><button class="btn" data-act="seed">Add template</button></div>`;
  const people = gs.reduce((a, g) => a + gCount(g), 0);
  const coming = gs.filter(g => Object.values(R(g).rsvp || {}).includes('yes')).reduce((a, g) => a + gCount(g), 0);
  const cost = vs.reduce((a, v) => a + (+v.cost || 0), 0), paid = vs.reduce((a, v) => a + (+v.paid || 0), 0);
  const open = ts.filter(t => !t.done).length;
  h += `<div class="stats sec"><div class="stat"><b>${people}</b><small>guests invited (${gs.length} families)</small></div><div class="stat"><b>${coming}</b><small>confirmed coming</small></div><div class="stat"><b>${money(paid)}</b><small>paid of ${money(c.budget || cost)}</small></div><div class="stat"><b>${open}</b><small>tasks left of ${ts.length}</small></div></div>`;
  const recent = gs.filter(g => R(g).respondedAt).sort((a, b) => (R(b).respondedAt?.seconds || 0) - (R(a).respondedAt?.seconds || 0)).slice(0, 3);
  if (recent.length) h += `<section class="sec"><h2>Latest RSVPs <button class="btn alt sm" data-act="tab" data-v="guests">All guests</button></h2><div class="list">${recent.map(gRow).join('')}</div></section>`;
  const up = evs.filter(e => !e.date || pd(e.date) >= today()).slice(0, 4);
  if (up.length) h += `<section class="sec"><h2>Coming up <button class="btn alt sm" data-act="tab" data-v="events">All events</button></h2><div class="list">${up.map(evRow).join('')}</div></section>`;
  const due = ts.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 5);
  if (due.length) h += `<section class="sec"><h2>Next to do <button class="btn alt sm" data-act="tab" data-v="tasks">All tasks</button></h2><div class="list">${due.map(tRow).join('')}</div></section>`;
  const owed = vs.filter(v => (+v.cost || 0) > (+v.paid || 0)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 3);
  if (owed.length) h += `<section class="sec"><h2>Payments due</h2><div class="list">${owed.map(vRow).join('')}</div></section>`;
  return h + '</main>';
}

/* ---------- EVENTS ---------- */
function evStats(id) {
  let inv = 0, yes = 0; const f = { veg: 0, jain: 0, nonveg: 0 };
  for (const g of arr('guests')) { const n = gCount(g); if ((g.events || []).includes(id)) { inv += n; if ((R(g).rsvp || {})[id] === 'yes') { yes += n; const k = gFood(g); f[k] = (f[k] || 0) + n; } } }
  return { inv, yes, f };
}
function evRow(e) {
  const d = pd(e.date); const s = evStats(e.id);
  return `<button class="row" data-act="edit-event" data-id="${esc(e.id)}"><div class="when"><b>${d ? d.getDate() : '–'}</b><small>${d ? esc(d.toLocaleDateString('en-IN', { month: 'short' })) : 'TBD'}</small></div><div class="main"><div class="t">${esc(e.name)}</div><div class="m">${esc([d ? d.toLocaleDateString('en-IN', { weekday: 'short' }) : '', fmtT(e.time), e.venue].filter(Boolean).join(' · ') || 'Add date, time & venue')}</div><div class="m">${e.dress ? 'Dress: ' + esc(e.dress) + ' · ' : ''}${s.inv ? `${s.yes}/${s.inv} coming` : 'No guests yet'}${s.yes ? ` · ${s.f.veg} veg, ${s.f.jain} Jain, ${s.f.nonveg} non-veg` : ''}</div></div></button>`;
}
function vEvents() {
  const evs = sortEv();
  return hero('<h1>Functions</h1><div class="sub">Every rasam, in order</div>', 1) + `<main>${evs.length ? `<div class="list">${evs.map(evRow).join('')}</div>` : `<div class="empty"><h3>No functions yet</h3><p>Tap + to add one, or use the template on Home.</p></div>`}<p class="note">Headcount and food counts include only guests who replied “Yes” for that function.</p></main><button class="fab" data-act="add-event" aria-label="Add function">+</button>`;
}
function formEvent(id) {
  const e = id ? S.events[id] : {};
  sheet(id ? 'Edit function' : 'New function', `<form id="f-event" data-id="${esc(id || '')}">
  <label class="fld"><span>Name</span><input name="name" required value="${esc(e.name)}" placeholder="e.g. Sangeet"></label>
  <div class="two"><label class="fld"><span>Date</span><input type="date" name="date" value="${esc(e.date)}"></label><label class="fld"><span>Time</span><input type="time" name="time" value="${esc(e.time)}"></label></div>
  <label class="fld"><span>Venue</span><input name="venue" value="${esc(e.venue)}"></label>
  <label class="fld"><span>Dress code / colour</span><input name="dress" value="${esc(e.dress)}"></label>
  <label class="fld"><span>Notes</span><textarea name="notes">${esc(e.notes)}</textarea></label>
  <p class="note">Guests see the name, date, time, venue and dress code on their RSVP page. Notes stay private.</p>
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="events" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}

/* ---------- GUESTS ---------- */
function gStatus(g) {
  const r = R(g).rsvp || {}, ev = g.events || []; const v = ev.map(e => r[e]).filter(Boolean);
  if (v.includes('yes')) return 'yes'; if (ev.length && ev.every(e => r[e] === 'no')) return 'no'; if (v.includes('maybe')) return 'maybe'; return g.sent ? 'sent' : 'new';
}
function inviteMsg(g) {
  const evs = sortEv().filter(e => (g.events || []).includes(e.id));
  const lines = evs.map(e => '• ' + e.name + ' — ' + [e.date ? fmtD(e.date) : '', fmtT(e.time), e.venue].filter(Boolean).join(', ')).join('\n');
  let m = (W?.msg || DEF_MSG);
  if (!m.includes('{link}')) m += '\n\nRSVP: {link}';
  return m.replaceAll('{name}', g.name || '').replaceAll('{couple}', couple()).replaceAll('{date}', W?.date ? fmtD(W.date, { day: 'numeric', month: 'long', year: 'numeric' }) : '').replaceAll('{events}', lines).replaceAll('{link}', g.token ? rsvpUrl(g) : '');
}
const waLink = g => 'https://wa.me/' + String(g.phone || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(inviteMsg(g));
function gRow(g) {
  const s = ST[gStatus(g)]; const r = R(g);
  return `<div class="row"><button class="main" style="all:unset;flex:1;cursor:pointer" data-act="edit-guest" data-id="${esc(g.id)}"><div class="t">${esc(g.name)} <span class="m">×${gCount(g)}</span></div><div class="m">${esc([g.side === 'bride' ? 'Ladkiwale' : 'Ladkewale', g.group].filter(Boolean).join(' · '))}${g.stay ? ' · needs stay' : ''}</div><div style="margin-top:4px"><span class="pill ${s[1]}">${s[0]}</span>${r.respondedAt ? ' <span class="m">replied online</span>' : ''}</div>${r.note ? `<div class="m">“${esc(r.note)}”</div>` : ''}</button><a class="wa" href="${esc(waLink(g))}" target="_blank" rel="noopener" data-act="wa" data-id="${esc(g.id)}">WhatsApp</a></div>`;
}
function gFiltered() {
  const q = gq.trim().toLowerCase();
  return arr('guests').filter(g => (gside === 'all' || g.side === gside) && (gstat === 'all' || gStatus(g) === gstat) && (!q || (g.name + ' ' + (g.group || '') + ' ' + (g.phone || '')).toLowerCase().includes(q))).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}
function guestDyn() {
  const gs = arr('guests'); const n = k => gs.filter(g => gStatus(g) === k).length; const ppl = x => x.reduce((a, g) => a + gCount(g), 0);
  const stats = `<div class="stats"><div class="stat"><b>${ppl(gs)}</b><small>people · ${gs.length} families</small></div><div class="stat"><b>${ppl(gs.filter(g => g.side !== 'bride'))} / ${ppl(gs.filter(g => g.side === 'bride'))}</b><small>ladkewale / ladkiwale</small></div><div class="stat"><b>${n('new')}</b><small>invites not sent</small></div><div class="stat"><b>${n('yes')}</b><small>families coming</small></div></div>`;
  const chip = (k, v, l) => `<button data-act="gf" data-k="${k}" data-v="${v}" class="${(k === 'side' ? gside : gstat) === v ? 'on' : ''}">${l}</button>`;
  const chips = `<div class="chips">${chip('side', 'all', 'Both sides')}${chip('side', 'groom', 'Ladkewale')}${chip('side', 'bride', 'Ladkiwale')}</div><div class="chips" style="margin-top:6px">${chip('st', 'all', 'All')}${Object.entries(ST).map(([k, v]) => chip('st', k, v[0])).join('')}</div>`;
  const list = gFiltered();
  return { stats, chips, list: list.length ? `<div class="list">${list.map(gRow).join('')}</div>` : `<div class="empty">${gs.length ? 'No guests match.' : '<h3>No guests yet</h3><p>Tap + to add one family, or “Add many” to paste your list.</p>'}</div>` };
}
function vGuests() {
  const d = guestDyn();
  return hero('<h1>Guests &amp; RSVP</h1><div class="sub">Invite on WhatsApp — guests reply with one tap</div>', 1) + `<main><div id="gstats">${d.stats}</div><div class="actions" style="margin-top:12px"><button class="btn alt sm" data-act="bulk">Add many</button><button class="btn alt sm" data-act="copy-csv">Copy list</button><button class="btn alt sm" data-act="settings">Invite message</button></div><input class="search" id="gsearch" type="search" placeholder="Search name, group or phone" value="${esc(gq)}"><div id="gchips">${d.chips}</div><div id="glist" class="sec" style="margin-top:12px">${d.list}</div></main><button class="fab" data-act="add-guest" aria-label="Add guest">+</button>`;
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
  <label class="fld"><span>Notes (private)</span><textarea name="notes">${esc(g.notes)}</textarea></label>
  ${id && g.token ? `<div class="actions"><button type="button" class="btn alt sm" data-act="copy-rsvp" data-id="${esc(id)}">Copy RSVP link</button></div>` : ''}
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="guests" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}
function formBulk() {
  sheet('Add many guests', `<form id="f-bulk"><p class="note">One family per line: <b>Name, phone, people</b>. Phone and count are optional.</p>
  <label class="fld"><span>Guest list</span><textarea name="list" required placeholder="Sharma Uncle, +91 9812345678, 4&#10;Neha Didi, , 2"></textarea></label>
  <div class="two"><label class="fld"><span>Side</span><select name="side"><option value="groom">Ladkewale</option><option value="bride">Ladkiwale</option></select></label><label class="fld"><span>Group</span><input name="group"></label></div>
  <div class="fld"><span>Invite to</span>${sortEv().map(e => `<label class="tog"><input type="checkbox" name="ev" value="${esc(e.id)}" checked> ${esc(e.name)}</label>`).join('') || '<p class="note">No functions yet.</p>'}</div>
  <div class="actions"><button class="btn">Add guests</button></div></form>`);
}

/* ---------- BUDGET ---------- */
function vRow(v) {
  const due = (+v.cost || 0) - (+v.paid || 0);
  return `<button class="row" data-act="edit-vendor" data-id="${esc(v.id)}"><div class="main"><div class="t">${esc(v.name)}</div><div class="m">${esc(v.cat || 'Other')}${v.due && due > 0 ? ' · next payment ' + esc(fmtD(v.due)) : ''}</div></div><div class="money"><b>${money(v.cost)}</b><div class="m">${due > 0 ? money(due) + ' due' : 'Paid'}</div></div></button>`;
}
function vBudget() {
  const vs = arr('vendors'); const cost = vs.reduce((a, v) => a + (+v.cost || 0), 0), paid = vs.reduce((a, v) => a + (+v.paid || 0), 0); const B = +W?.budget || 0;
  const cats = {}; vs.forEach(v => { const k = v.cat || 'Other'; cats[k] = cats[k] || { c: 0 }; cats[k].c += +v.cost || 0; });
  let h = hero(`<h1>Budget &amp; vendors</h1><div class="sub">${B ? money(B) + ' total budget' : 'No total budget set'}</div>`, 1) + '<main>';
  h += `<div class="stats"><div class="stat"><b>${money(cost)}</b><small>booked</small></div><div class="stat"><b>${money(paid)}</b><small>paid (advances)</small></div><div class="stat"><b>${money(cost - paid)}</b><small>still to pay</small></div><div class="stat"><b>${B ? money(Math.abs(B - cost)) : '—'}</b><small>${B && B < cost ? 'over budget' : 'left to book'}</small></div></div>`;
  h += B ? `<div class="sec"><div class="meter ${cost > B ? 'over' : ''}"><i style="width:${Math.min(100, cost / B * 100)}%"></i></div><p class="note">${Math.round(cost / B * 100)}% of budget booked</p></div>` : `<div class="sec"><button class="btn alt" data-act="settings">Set total budget</button></div>`;
  const ck = Object.keys(cats).sort((a, b) => cats[b].c - cats[a].c);
  if (ck.length) h += `<section class="sec"><h2>By category</h2>${ck.map(k => `<div class="catrow"><span>${esc(k)}</span><span class="money">${money(cats[k].c)}</span><div class="meter"><i style="width:${cost ? cats[k].c / cost * 100 : 0}%"></i></div></div>`).join('')}</section>`;
  h += `<section class="sec"><h2>Vendors</h2>${vs.length ? `<div class="list">${vs.sort((a, b) => VCATS.indexOf(a.cat) - VCATS.indexOf(b.cat)).map(vRow).join('')}</div>` : `<div class="empty"><h3>No vendors yet</h3><p>Add your caterer, decorator, pandit ji, photographer… with the amount agreed and the advance paid.</p></div>`}</section>`;
  return h + '</main><button class="fab" data-act="add-vendor" aria-label="Add vendor">+</button>';
}
function formVendor(id) {
  const v = id ? S.vendors[id] : { cat: 'Catering' };
  sheet(id ? 'Edit vendor' : 'New vendor', `<form id="f-vendor" data-id="${esc(id || '')}">
  <label class="fld"><span>Name</span><input name="name" required value="${esc(v.name)}" placeholder="e.g. Shree Caterers"></label>
  <div class="two"><label class="fld"><span>Category</span><select name="cat">${VCATS.map(c => `<option ${v.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="fld"><span>Phone</span><input name="phone" inputmode="tel" value="${esc(v.phone)}"></label></div>
  <div class="two"><label class="fld"><span>Total agreed (₹)</span><input name="cost" type="number" min="0" inputmode="numeric" value="${esc(v.cost)}"></label><label class="fld"><span>Paid so far (₹)</span><input name="paid" type="number" min="0" inputmode="numeric" value="${esc(v.paid)}"></label></div>
  <label class="fld"><span>Next payment date</span><input type="date" name="due" value="${esc(v.due)}"></label>
  <label class="fld"><span>Notes (menu, package, terms)</span><textarea name="notes">${esc(v.notes)}</textarea></label>
  ${v.phone ? `<p class="note">Call: <a href="tel:${esc(String(v.phone).replace(/[^\d+]/g, ''))}">${esc(v.phone)}</a></p>` : ''}
  <div class="actions"><button class="btn">Save</button>${id ? `<button type="button" class="btn danger" data-act="del" data-c="vendors" data-id="${esc(id)}">Delete</button>` : ''}</div></form>`);
}

/* ---------- TASKS ---------- */
function tRow(t) {
  const late = !t.done && t.due && pd(t.due) < today();
  return `<div class="row ${t.done ? 'done' : ''}"><button class="check ${t.done ? 'on' : ''}" data-act="tick" data-id="${esc(t.id)}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${t.done ? '✓' : ''}</button><button class="main" style="all:unset;flex:1;cursor:pointer" data-act="edit-task" data-id="${esc(t.id)}"><div class="t">${esc(t.title)}</div><div class="m" style="${late ? 'color:var(--red);font-weight:600' : ''}">${esc(t.cat || '')}${t.who ? ' · ' + esc(t.who) : ''}${t.due ? ' · ' + (late ? 'overdue, ' : '') + esc(fmtD(t.due)) : ''}</div></button></div>`;
}
function vTasks() {
  const ts = arr('tasks'); const done = ts.filter(t => t.done).length;
  let h = hero(`<h1>Checklist</h1><div class="sub">${done} of ${ts.length} done</div>`, 1) + '<main>';
  if (ts.length) h += `<div class="meter"><i style="width:${done / ts.length * 100}%;background:var(--leaf)"></i></div>`;
  h += `<div class="chips sec" style="margin-top:14px"><button data-act="topen" data-v="1" class="${topen ? 'on' : ''}">To do</button><button data-act="topen" data-v="0" class="${topen ? '' : 'on'}">All</button></div>`;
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

/* ---------- SETTINGS ---------- */
function formSettings() {
  const c = W || {}; const mem = Object.entries(c.members || {});
  sheet('Settings', `<form id="f-set">
  <div class="two"><label class="fld"><span>Groom</span><input name="a" value="${esc(c.a)}"></label><label class="fld"><span>Bride</span><input name="b" value="${esc(c.b)}"></label></div>
  <div class="two"><label class="fld"><span>Wedding date</span><input type="date" name="date" value="${esc(c.date)}"></label><label class="fld"><span>Total budget (₹)</span><input type="number" min="0" inputmode="numeric" name="budget" value="${esc(c.budget || '')}"></label></div>
  <label class="fld"><span>WhatsApp invitation message</span><textarea name="msg" style="min-height:220px">${esc(c.msg || DEF_MSG)}</textarea></label>
  <p class="note">{name}, {couple}, {date}, {events} and {link} are filled in for each guest. {link} is that guest’s personal RSVP page.</p>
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

/* ---------- actions ---------- */
async function seedBatch(wedId) {
  const E = [['Roka / Sagai', '', 'Family only'], ['Tilak', 'Traditional', ''], ['Haldi', 'Yellow', 'Morning, at home'], ['Mehendi', 'Green', ''], ['Sangeet', 'Glam / Indo-western', ''], ['Baraat & Phere', 'Traditional', 'Check muhurat with pandit ji'], ['Vidaai', '', ''], ['Reception', 'Formal', '']];
  const T = { 'Planning': ['Fix muhurat with pandit ji', 'Set total budget', 'Book venue(s)', 'Finalise guest list with both families', 'Decide functions and dates'],
    'Invitations': ['Design invitation card', 'Print cards', 'Send e-invites on WhatsApp', 'Hand-deliver cards to elders', 'Follow up for RSVPs'],
    'Vendors': ['Book caterer and do menu tasting', 'Book decorator and mandap', 'Book photographer and videographer', 'Book mehendi artist', 'Book bridal makeup artist', 'Book DJ, dhol and band', 'Book pandit ji', 'Book ghodi / baggi for baraat'],
    'Shopping': ['Bridal lehenga and groom sherwani', 'Jewellery', 'Outfits for each function', 'Gifts and shagun for relatives', 'Return gifts'],
    'Rituals & samagri': ['Get puja samagri list from pandit ji', 'Haldi ubtan and items', 'Varmala', 'Kalash, nariyal and mandap items'],
    'Travel & stay': ['Book rooms for outstation guests', 'Plan station / airport pickups', 'Room allocation list'],
    'Day-of': ['Shagun envelopes ready', 'Assign a family coordinator per function', 'Emergency kit: safety pins, medicines, chargers'] };
  const b = writeBatch(db); let i = 0;
  for (const [name, dress, notes] of E) b.set(doc(db, 'weddings', wedId, 'events', uid()), { name, dress, notes, date: '', time: '', venue: '', order: i++ });
  i = 0; for (const [cat, l] of Object.entries(T)) for (const title of l) b.set(doc(db, 'weddings', wedId, 'tasks', uid()), { title, cat, done: false, due: '', who: '', notes: '', order: i++ });
  await b.commit();
}

async function createWedding(a, b, date, tpl) {
  busy = true;
  try {
    const ref = doc(collection(db, 'weddings')); const code = joinCode();
    await setDoc(ref, { a, b, date, budget: 0, msg: DEF_MSG, ownerId: user.uid, memberIds: [user.uid],
      members: { [user.uid]: { name: user.displayName || '', email: user.email || '', role: 'owner' } }, joinCode: code, createdAt: serverTimestamp() });
    await setDoc(doc(db, 'invites', code), { weddingId: ref.id });
    if (tpl) await seedBatch(ref.id);
    pendingOpen = ref.id; if (weddings.some(w => w.id === ref.id)) { pendingOpen = null; openWedding(ref.id); }
  } catch (e) { fail(e); } finally { busy = false; }
}

async function joinWedding(raw) {
  const code = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) return; busy = true;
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
    for (const c of SUBS) {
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

const authErr = e => ({ 'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.', 'auth/user-not-found': 'No account with that email.',
  'auth/email-already-in-use': 'An account with that email already exists — sign in instead.', 'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/invalid-email': 'That email address doesn’t look right.', 'auth/popup-closed-by-user': 'Google sign-in was closed.', 'auth/popup-blocked': 'Your browser blocked the Google pop-up. Try again or use email.',
  'auth/unauthorized-domain': 'This site isn’t authorised in Firebase yet (Authentication → Settings → Authorized domains).', 'auth/operation-not-allowed': 'This sign-in method isn’t turned on in Firebase yet.',
  'auth/too-many-requests': 'Too many attempts. Please wait a minute.', 'auth/network-request-failed': 'No connection. Check your internet.' }[e?.code] || 'Sign-in failed. Please try again.');

/* ---------- shell ---------- */
function sheet(t, html) { $('#sh-t').textContent = t; $('#sh-b').innerHTML = html; $('#sheet').hidden = false; $('.panel').scrollTop = 0; }
function close() { $('#sheet').hidden = true; $('#sh-b').innerHTML = ''; }
function render() {
  if (!db) return;
  const app = $('#app'); document.body.classList.toggle('in-app', view === 'app');
  if (view !== 'app') { app.dataset.v = view; app.innerHTML = view === 'auth' ? vAuth() : view === 'picker' ? vPicker() : '<main><p class="note" style="padding-top:40vh;text-align:center">Loading…</p></main>'; return; }
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === tab));
  if (tab === 'guests' && app.dataset.v === 'guests' && $('#gsearch')) { const d = guestDyn(); $('#gstats').innerHTML = d.stats; $('#gchips').innerHTML = d.chips; $('#glist').innerHTML = d.list; return; }
  app.dataset.v = tab;
  app.innerHTML = tab === 'events' ? vEvents() : tab === 'guests' ? vGuests() : tab === 'budget' ? vBudget() : tab === 'tasks' ? vTasks() : vHome();
}
async function copy(txt, ok) {
  try { await navigator.clipboard.writeText(txt); toast(ok); }
  catch (e) { sheet('Copy', `<p class="note">Select all and copy:</p><textarea readonly style="min-height:240px">${esc(txt)}</textarea>`); }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act, id = el.dataset.id;
  if (a === 'wa') { const g = S.guests[id]; if (g && !g.sent) updateDoc(wref('guests', id), { sent: true }).catch(fail); return; }
  e.preventDefault();
  if (a === 'tab') { tab = el.dataset.v; $('#app').dataset.v = ''; close(); render(); scrollTo(0, 0); }
  else if (a === 'close') close();
  else if (a === 'google') signInWithPopup(auth, new GoogleAuthProvider()).catch(err => toast(authErr(err)));
  else if (a === 'authmode') { authMode = authMode === 'in' ? 'up' : 'in'; render(); }
  else if (a === 'forgot') { const em = $('#f-auth [name=email]')?.value.trim(); if (!em) { toast('Type your email above first.'); return; } sendPasswordResetEmail(auth, em).then(() => toast('Password reset email sent.')).catch(err => toast(authErr(err))); }
  else if (a === 'signout') { close(); ls.set('sm-wedding', null); signOut(auth); }
  else if (a === 'open') openWedding(id);
  else if (a === 'switch') { close(); ls.set('sm-wedding', null); closeWedding(); view = 'picker'; render(); }
  else if (a === 'settings') formSettings();
  else if (a === 'seed') { el.disabled = true; seedBatch(wid).catch(fail); }
  else if (a === 'add-event') formEvent(); else if (a === 'edit-event') formEvent(id);
  else if (a === 'add-guest') formGuest(); else if (a === 'edit-guest') formGuest(id);
  else if (a === 'bulk') formBulk();
  else if (a === 'add-vendor') formVendor(); else if (a === 'edit-vendor') formVendor(id);
  else if (a === 'add-task') formTask(); else if (a === 'edit-task') formTask(id);
  else if (a === 'tick') { const t = S.tasks[id]; if (t) updateDoc(wref('tasks', id), { done: !t.done }).catch(fail); }
  else if (a === 'topen') { topen = el.dataset.v === '1'; render(); }
  else if (a === 'gf') { if (el.dataset.k === 'side') gside = el.dataset.v; else gstat = el.dataset.v; render(); }
  else if (a === 'copy-rsvp') { const g = S.guests[id]; if (g?.token) copy(rsvpUrl(g), 'RSVP link copied'); }
  else if (a === 'copy-join') copy(joinUrl(), 'Invite link copied');
  else if (a === 'newcode') (async () => { const old = W.joinCode, c = joinCode(); try { await setDoc(doc(db, 'invites', c), { weddingId: wid }); await updateDoc(doc(db, 'weddings', wid), { joinCode: c }); await deleteDoc(doc(db, 'invites', old)).catch(() => {}); toast('New code made — the old one no longer works'); close(); } catch (err) { fail(err); } })();
  else if (a === 'kick') { if (el.dataset.armed) { updateDoc(doc(db, 'weddings', wid), { memberIds: arrayRemove(id), ['members.' + id]: deleteField() }).then(() => { toast('Removed'); close(); }).catch(fail); } else { el.dataset.armed = '1'; el.textContent = 'Tap to confirm'; } }
  else if (a === 'leave') { if (el.dataset.armed) leaveWedding().catch(fail); else { el.dataset.armed = '1'; el.textContent = 'Tap again to leave'; } }
  else if (a === 'delwed') { if (el.dataset.armed) deleteWedding(); else { el.dataset.armed = '1'; el.textContent = 'Tap again — deletes everything'; } }
  else if (a === 'delacct') {
    if (weddings.some(w => w.ownerId === user.uid)) { toast('Delete the weddings you own first (Settings → Delete this wedding).'); return; }
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again to delete account'; return; }
    (async () => { try { for (const w of weddings) await leaveWedding(w.id, true); await deleteUser(user); close(); toast('Account deleted'); }
      catch (err) { toast(err.code === 'auth/requires-recent-login' ? 'For safety, sign out, sign in again, then delete.' : 'Couldn’t delete the account.'); } })();
  }
  else if (a === 'del') {
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Tap again to delete'; return; }
    const c = el.dataset.c; close();
    if (c === 'guests') { const t = S.guests[id]?.token; del('guests', id); if (t) del('rsvp', t); }
    else if (c === 'events') { const m = { ...S.events }; delete m[id]; del('events', id); syncRsvps(m); }
    else del(c, id);
    toast('Deleted');
  }
  else if (a === 'copy-csv') {
    const evs = sortEv(); const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['Name', 'Phone', 'Side', 'Group', 'People', 'Status', 'Food', 'Stay', 'Room', 'Arrival', 'Message', ...evs.map(x => x.name)].map(q).join(',')];
    for (const g of arr('guests')) rows.push([g.name, g.phone, g.side === 'bride' ? 'Ladkiwale' : 'Ladkewale', g.group, gCount(g), ST[gStatus(g)][0], FOOD[gFood(g)] || '', g.stay ? 'Yes' : '', g.room, g.arrival, R(g).note, ...evs.map(x => (g.events || []).includes(x.id) ? ((R(g).rsvp || {})[x.id] || 'invited') : '')].map(q).join(','));
    copy(rows.join('\n'), 'Guest list copied — paste into Sheets or Excel');
  }
});
document.addEventListener('input', e => { if (e.target.id === 'gsearch') { gq = e.target.value; $('#glist').innerHTML = guestDyn().list; } });
document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault(); const d = new FormData(f); const g = k => String(d.get(k) || '').trim(); const id = f.dataset.id || uid();
  const btn = f.querySelector('button:not([type=button])'); if (btn) btn.disabled = true;
  try {
    if (f.id === 'f-auth') {
      if (authMode === 'up') { const c = await createUserWithEmailAndPassword(auth, g('email'), d.get('pw')); await updateProfile(c.user, { displayName: g('name') }); user = c.user; }
      else await signInWithEmailAndPassword(auth, g('email'), d.get('pw'));
      return;
    }
    if (f.id === 'f-new') { await createWedding(g('a'), g('b'), g('date'), d.has('tpl')); return; }
    if (f.id === 'f-join') { await joinWedding(g('code')); return; }
    if (f.id === 'f-event') {
      const obj = { ...(S.events[id] || {}), name: g('name'), date: g('date'), time: g('time'), venue: g('venue'), dress: g('dress'), notes: g('notes'), order: S.events[id]?.order ?? Object.keys(S.events).length };
      put('events', id, obj); syncRsvps({ ...S.events, [id]: obj });
    } else if (f.id === 'f-guest') {
      const ev = d.getAll('ev').map(String); const rsvp = {}; ev.forEach(x => { const r = g('r_' + x); if (r) rsvp[x] = r; });
      const old = S.guests[id] || {}; const tk = old.token || token();
      const obj = { name: g('name'), phone: g('phone'), count: num(g('count')), side: g('side'), group: g('group'), events: ev, sent: d.has('sent') || Object.keys(rsvp).length > 0, food: g('food'), stay: d.has('stay'), room: g('room'), arrival: g('arrival'), notes: g('notes'), token: tk };
      if (!d.get('count') || g('count') === '') obj.count = 1;
      put('guests', id, obj);
      const prev = S.rsvp[tk];
      put('rsvp', tk, { ...rsvpDoc(id, obj, prev), rsvp, count: obj.count, food: obj.food });
    } else if (f.id === 'f-bulk') {
      const ev = d.getAll('ev').map(String); let n = 0; const b = writeBatch(db);
      for (const line of g('list').split('\n')) {
        const p = line.split(',').map(s => s.trim()); if (!p[0] || n >= 240) continue;
        const gid = uid() + n, tk = token(); const obj = { name: p[0], phone: p[1] || '', count: num(p[2]) || 1, side: g('side'), group: g('group'), events: ev, sent: false, food: 'veg', stay: false, room: '', arrival: '', notes: '', token: tk };
        b.set(wref('guests', gid), obj); b.set(wref('rsvp', tk), rsvpDoc(gid, obj, null)); n++;
      }
      b.commit().then(() => toast(n + ' guests added')).catch(fail);
    } else if (f.id === 'f-vendor') put('vendors', id, { name: g('name'), cat: g('cat'), phone: g('phone'), cost: num(g('cost')), paid: num(g('paid')), due: g('due'), notes: g('notes') });
    else if (f.id === 'f-task') put('tasks', id, { ...(S.tasks[id] || { done: false }), title: g('title'), cat: g('cat'), due: g('due'), who: g('who'), notes: g('notes') });
    else if (f.id === 'f-set') {
      const upd = { a: g('a'), b: g('b'), date: g('date'), budget: num(g('budget')), msg: g('msg') || DEF_MSG };
      updateDoc(doc(db, 'weddings', wid), upd).catch(fail); syncRsvps(S.events, { ...W, ...upd });
    }
    close();
  } catch (err) { toast(f.id === 'f-auth' ? authErr(err) : 'Something went wrong.'); console.error(err); }
  finally { if (btn) btn.disabled = false; }
});
