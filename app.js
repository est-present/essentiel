/* Essentiel : launcher minimaliste + pause d'intention + journal de bord.
   Toutes les données restent dans le stockage local de l'appareil (aucun serveur). */
(() => {
'use strict';

const KEY = 'essentiel.v1';
const VERSION = '1.0.0';
const TEST = !!window.__ESS_TEST__;
const DAY_MS = 86400000;

/* ---------------- Utilitaires ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const root = $('#root');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const pad = (n) => String(n).padStart(2, '0');
const now = () => Date.now();
const dayKey = (d = new Date()) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };
const diffDays = (a, b) => Math.round((parseDay(a) - parseDay(b)) / DAY_MS);
const DOW = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const fmtDayShort = (k) => { const d = parseDay(k); return `${DOW[d.getDay()]} ${d.getDate()}/${pad(d.getMonth() + 1)}`; };
const fmtMin = (m) => {
  if (m == null || isNaN(m)) return '-';
  m = Math.round(m); const h = Math.floor(m / 60);
  return h ? `${h} h ${pad(m % 60)}` : `${m} min`;
};
const avg = (a) => { const v = a.filter((x) => x != null && !isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const sum = (a) => a.filter((x) => x != null && !isNaN(x)).reduce((s, x) => s + x, 0);
const f1 = (x) => (x == null ? '-' : (Math.round(x * 10) / 10).toString().replace('.', ','));
const pct = (a, b) => (a == null || !b ? '' : ` (${a >= b ? '+' : ''}${Math.round(((a - b) / b) * 100)} %)`);
const longDate = () => new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ---------------- Catalogue d'apps ----------------
   method "shortcut" : ouvre un raccourci iOS (fonctionne pour TOUTES les apps, y compris Appareil photo et banques).
   method "scheme"   : lien direct (plus rapide), seulement pour les apps qui en publient un. */
const PRESETS = [
  { name: 'Appareil photo', method: 'shortcut' },
  { name: 'Photos', method: 'scheme', url: 'photos-redirect://' },
  { name: 'Téléphone', method: 'shortcut' },
  { name: 'Messages', method: 'shortcut' },
  { name: 'WhatsApp', method: 'scheme', url: 'whatsapp://', tempting: true },
  { name: 'Musique', method: 'scheme', url: 'music://' },
  { name: 'Spotify', method: 'scheme', url: 'spotify://' },
  { name: 'Deezer', method: 'scheme', url: 'deezer://' },
  { name: 'Banque', method: 'shortcut' },
  { name: 'Wallet', method: 'shortcut' },
  { name: 'Plans', method: 'scheme', url: 'maps://' },
  { name: 'Google Maps', method: 'scheme', url: 'comgooglemaps://' },
  { name: 'Waze', method: 'scheme', url: 'waze://' },
  { name: 'Notes', method: 'scheme', url: 'mobilenotes://' },
  { name: 'Calendrier', method: 'scheme', url: 'calshow://' },
  { name: 'Horloge', method: 'shortcut' },
  { name: 'Mail', method: 'scheme', url: 'message://', tempting: true },
  { name: 'Safari', method: 'shortcut', tempting: true },
];
const INTENTS = ['Message précis', 'Info précise', 'Ennui', 'Habitude', 'Stress', 'Autre'];
const SCALES = [
  { f: 'mood', label: 'Humeur', lo: 'très mauvaise', hi: 'excellente' },
  { f: 'focus', label: 'Concentration', lo: 'dispersé', hi: 'très concentré' },
  { f: 'urge', label: 'Envie de prendre le téléphone', lo: 'aucune', hi: 'constante' },
  { f: 'sleep', label: 'Sommeil (nuit précédente)', lo: 'très mauvais', hi: 'excellent' },
];
/* Smartphone Addiction Scale, version courte (Kwon et al., 2013, PLoS ONE, licence CC BY). Traduction libre. */
const SAS = [
  "J'ai manqué un travail ou une tâche prévue à cause de mon smartphone.",
  "J'ai eu du mal à me concentrer (cours, devoirs, travail) à cause de mon smartphone.",
  "J'ai ressenti des douleurs aux poignets ou à la nuque en utilisant mon smartphone.",
  "Je ne supporterais pas de ne pas avoir de smartphone.",
  "Je me sens impatient et agité quand je n'ai pas mon smartphone en main.",
  "Je pense à mon smartphone même quand je ne l'utilise pas.",
  "Je n'arrêterais jamais d'utiliser mon smartphone, même si ma vie quotidienne en était déjà fortement affectée.",
  "Je consulte sans cesse mon smartphone pour ne rien manquer des conversations (réseaux sociaux, messageries).",
  "J'utilise mon smartphone plus longtemps que prévu.",
  "Les gens autour de moi me disent que j'utilise trop mon smartphone.",
];

/* ---------------- État ---------------- */
function defaults() {
  return {
    version: 1, created: now(), onboarded: false,
    settings: {
      pause: 8, lockSec: 0,
      weather: { on: true, label: '', lat: null, lon: null },
      test: { start: null, days: 7, baseScreen: null, basePickups: null },
    },
    apps: [], events: [], journal: {}, sas: { start: null, end: null },
    cache: { weather: null }, ui: { installDismissed: false },
  };
}
function merge(base, src) {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return src ?? base;
  const out = Array.isArray(base) ? [] : { ...base };
  for (const k of Object.keys(src)) {
    out[k] = base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k]) ? merge(base[k], src[k]) : src[k];
  }
  return out;
}
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && raw.version === 1) return merge(defaults(), raw);
  } catch (e) { /* données illisibles : on repart de zéro */ }
  return defaults();
}
let S = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Stockage plein : exporte une sauvegarde.'); }
}
function log(ev) {
  ev.t = now();
  S.events.push(ev);
  const limit = now() - 120 * DAY_MS;
  if (S.events.length > 200 && S.events[0].t < limit) S.events = S.events.filter((e) => e.t >= limit);
  save();
}

/* ---------------- Calculs ---------------- */
const today = () => dayKey();
const eventsOn = (k) => S.events.filter((e) => dayKey(e.t) === k);
const opensToday = (id) => eventsOn(today()).filter((e) => e.k === 'open' && e.a === id).length;
const overQuota = (a) => a.quota > 0 && opensToday(a.id) >= a.quota;
const J = (k) => S.journal[k] || {};
const filled = (k) => { const j = J(k); return j.screenMin != null || j.mood != null || j.pickups != null; };
function testDays() {
  const t = S.settings.test;
  return t.start ? Array.from({ length: t.days }, (_, i) => addDays(t.start, i)) : [];
}
function testDayIndex() {
  const t = S.settings.test;
  return t.start ? diffDays(today(), t.start) + 1 : 0;
}
function testLabel() {
  const i = testDayIndex(); const n = S.settings.test.days;
  if (!i) return '';
  if (i < 1) return 'test dans ' + (1 - i) + ' j';
  if (i <= n) return `jour ${i}/${n}`;
  return 'test terminé';
}
function needsJournal() {
  const days = testDays(); if (!days.length) return false;
  const h = new Date().getHours(); const t = today(); const y = addDays(t, -1);
  if (h >= 20 && days.includes(t) && !filled(t)) return true;
  if (h < 14 && days.includes(y) && !filled(y)) return true;
  return false;
}
function dayStats(k) {
  const ev = eventsOn(k);
  const opens = ev.filter((e) => e.k === 'open');
  const byApp = {}; opens.forEach((e) => { byApp[e.n] = (byApp[e.n] || 0) + 1; });
  const intents = {}; ev.filter((e) => e.i).forEach((e) => { intents[e.i] = (intents[e.i] || 0) + 1; });
  return {
    opens: opens.length,
    viaPause: opens.filter((e) => e.v === 'pause').length,
    skips: ev.filter((e) => e.k === 'skip').length,
    leaves: ev.filter((e) => e.k === 'leave').length,
    homes: ev.filter((e) => e.k === 'home').length,
    byApp, intents,
  };
}
const sasScore = (r) => (r && r.answers && r.answers.every((x) => x) ? r.answers.reduce((s, x) => s + x, 0) : null);

/* ---------------- Lancement des apps ---------------- */
function appURL(a) {
  if (a.method === 'scheme') return (a.url || '').trim();
  return 'shortcuts://run-shortcut?name=' + encodeURIComponent((a.shortcut || a.name).trim());
}
function openURL(url) {
  if (TEST) { (window.__launched = window.__launched || []).push(url); return; }
  window.location.href = url;
}
let failTimer = null;
function launch(a, via, intent) {
  const ev = { k: 'open', a: a.id, n: a.name, v: via };
  if (intent) ev.i = intent;
  log(ev);
  go('home');
  openURL(appURL(a));
  clearTimeout(failTimer);
  failTimer = setTimeout(() => {
    if (document.visibilityState === 'visible' && view.name === 'home') {
      toast(`« ${a.name} » ne s'est pas ouverte ? Vérifie-la dans réglages.`, 5000);
    }
  }, 5000);
}
function tapApp(id) {
  const a = S.apps.find((x) => x.id === id); if (!a) return;
  if (a.tempting || overQuota(a)) go('pause', a);
  else launch(a, 'direct');
}

/* ---------------- Météo (Open-Meteo, sans clé, ville choisie : pas de GPS) ---------------- */
const SVG = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const CLOUD = 'M6.5 17.5h11a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.5A3.25 3.25 0 0 0 6.5 17.5z';
const CLOUD_UP = '<g transform="translate(0 -3.5)"><path d="' + CLOUD + '"/></g>';
const ICONS = {
  sun: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
  moon: SVG('<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>'),
  partly: SVG('<path d="M8 3v1.3M3.3 8H2M4.6 4.6l.9.9M11.4 4.6l-.9.9"/><path d="M5.2 10.2A3 3 0 0 1 10.6 6.9"/><path d="' + CLOUD + '"/>'),
  cloud: SVG('<path d="' + CLOUD + '"/>'),
  fog: SVG('<path d="M4 9h16M3 13h18M5 17h14"/>'),
  rain: SVG(CLOUD_UP + '<path d="M8.5 17l-1 2.5M12.5 17l-1 2.5M16.5 17l-1 2.5"/>'),
  snow: SVG(CLOUD_UP + '<path d="M8.5 18h.01M12 20h.01M15.5 18h.01M10.2 21.5h.01M13.8 21.5h.01" stroke-width="2"/>'),
  storm: SVG(CLOUD_UP + '<path d="M12.5 15l-2 3.5h3l-2 3.5"/>'),
};
function iconFor(code, isDay) {
  if (code === 0) return isDay ? ICONS.sun : ICONS.moon;
  if (code <= 2) return ICONS.partly;
  if (code === 3) return ICONS.cloud;
  if (code === 45 || code === 48) return ICONS.fog;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return ICONS.rain;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ICONS.snow;
  if (code >= 95) return ICONS.storm;
  return ICONS.cloud;
}
function weatherHTML() {
  const w = S.settings.weather; const c = S.cache.weather;
  if (!w.on || w.lat == null || !c) return '<div class="wx"></div>';
  return `<div class="wx">${iconFor(c.code, c.day)}<span class="t">${Math.round(c.temp)}°</span></div>`;
}
let wxBusy = false;
async function refreshWeather(force) {
  const w = S.settings.weather; const c = S.cache.weather;
  if (!w.on || w.lat == null || wxBusy || TEST) return;
  if (!force && c && now() - c.t < 30 * 60000) return;
  if (navigator.onLine === false) return;
  wxBusy = true;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${w.lat}&longitude=${w.lon}&current=temperature_2m,weather_code,is_day&timezone=auto`);
    const j = await r.json();
    if (j && j.current) {
      S.cache.weather = { t: now(), temp: j.current.temperature_2m, code: j.current.weather_code, day: j.current.is_day };
      save();
      if (view.name === 'home') render();
    }
  } catch (e) { /* hors ligne : on garde la dernière valeur */ }
  wxBusy = false;
}
async function geocode(q) {
  if (TEST && window.__geocode) return window.__geocode(q);
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=fr&format=json`);
  const j = await r.json();
  return (j.results || []).map((x) => ({ name: x.name, admin: x.admin1 || '', country: x.country || '', lat: x.latitude, lon: x.longitude }));
}

/* ---------------- Toast / indicateur ---------------- */
let toastTimer = null;
function toast(msg, ms = 2200) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
let savedTimer = null;
function flashSaved() {
  const el = $('#saved'); if (!el) return;
  el.classList.add('show'); clearTimeout(savedTimer); savedTimer = setTimeout(() => el.classList.remove('show'), 1200);
}

/* ---------------- Navigation ---------------- */
let view = { name: 'home', arg: null };
let unlockedUntil = 0;
function go(name, arg = null) {
  if (name === 'settings' && S.settings.lockSec > 0 && now() > unlockedUntil) { view = { name: 'lock', arg: null }; }
  else view = { name, arg };
  render();
  window.scrollTo(0, 0);
}
function render() {
  clearInterval(pauseTimer); clearInterval(lockTimer);
  const fn = VIEWS[view.name] || VIEWS.home;
  root.innerHTML = fn(view.arg);
  const after = AFTER[view.name]; if (after) after(view.arg);
}

/* ---------------- Vues ---------------- */
const bar = (title, back = 'home', backLabel = 'Accueil') =>
  `<header class="bar"><button class="back" data-act="go" data-v="${back}">‹ ${backLabel}</button><h1>${esc(title)}</h1></header><div id="saved" class="saved">Enregistré ✓</div>`;
const sw = (on, act, extra = '') => `<button class="sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-act="${act}" ${extra}></button>`;
const seg = (opts, cur, act) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;

const VIEWS = {};
const AFTER = {};

VIEWS.home = () => {
  const apps = S.apps;
  const dot = needsJournal() ? '<span class="dot" aria-label="journal à remplir"></span>' : '';
  const banner = !isStandalone() && !S.ui.installDismissed
    ? `<div class="banner"><span>Pour l'utiliser comme une app : Safari › Partager › « Sur l'écran d'accueil ».</span><button data-act="dismissInstall">OK</button></div>` : '';
  const list = apps.length
    ? apps.map((a) => `<button class="h-app${overQuota(a) ? ' dim' : ''}" data-act="tap" data-id="${a.id}">${esc(a.name)}</button>`).join('')
    : '<p class="muted">Aucune app. Ouvre les réglages.</p>';
  return `<section class="home">
    <header class="h-top">${weatherHTML()}<div class="h-date">${esc(longDate())}</div>${banner}</header>
    <nav class="h-list${apps.length > 10 ? ' lots' : apps.length > 6 ? ' many' : ''}">${list}</nav>
    <footer class="h-foot"><button data-act="go" data-v="journal">journal${dot}</button><span class="small">${esc(testLabel())}</span><button data-act="go" data-v="settings">réglages</button></footer>
  </section>`;
};

let pauseTimer = null; let pauseIntent = null;
VIEWS.pause = (a) => {
  const n = opensToday(a.id); const q = a.quota || 0; const over = q > 0 && n >= q;
  const secs = S.settings.pause * (over ? 2 : 1);
  pauseIntent = null;
  return `<section class="pause">
    <div class="p-breath"></div>
    <p class="p-title">Respire.</p>
    <p class="p-sub">${esc(a.name)} · ${n} ouverture${n > 1 ? 's' : ''} aujourd'hui${q ? ` sur ${q}` : ''}</p>
    ${over ? '<p class="p-warn">Limite du jour atteinte</p>' : ''}
    <p class="p-q">Pourquoi maintenant ?</p>
    <div class="chips">${INTENTS.map((i) => `<button class="chip" data-act="intent" data-v="${esc(i)}">${esc(i)}</button>`).join('')}</div>
    <div class="p-actions">
      <button class="btn primary" data-act="skip" data-id="${a.id}">Je n'en ai pas besoin</button>
      <button class="btn ghost" id="openBtn" data-act="openAfter" data-id="${a.id}" data-secs="${secs}" disabled>Ouvrir dans <span id="cd">${secs}</span> s</button>
    </div>
  </section>`;
};
AFTER.pause = (a) => {
  const btn = $('#openBtn'); const secs = +btn.dataset.secs; const end = now() + secs * 1000;
  pauseTimer = setInterval(() => {
    const left = Math.ceil((end - now()) / 1000);
    if (left <= 0) { clearInterval(pauseTimer); btn.disabled = false; btn.textContent = `Ouvrir ${a.name}`; }
    else { const cd = $('#cd'); if (cd) cd.textContent = left; }
  }, 200);
};

VIEWS.journal = () => {
  const t = S.settings.test; const days = testDays(); const td = today();
  const idx = testDayIndex();
  let status;
  if (!t.start) {
    status = `<div class="card"><p>La semaine de test n'a pas commencé.</p><p class="muted small">Tu relèveras ton temps d'écran de la semaine dernière comme point de départ, puis tu rempliras le journal chaque soir (1 min).</p><button class="btn primary" data-act="go" data-v="testSetup">Préparer la semaine de test</button></div>`;
  } else if (idx < 1) {
    status = `<div class="card"><p>Début du test : ${esc(fmtDayShort(t.start))}.</p></div>`;
  } else if (idx <= t.days) {
    status = `<div class="card"><p class="big">Jour ${idx} / ${t.days}</p><p class="muted">${filled(td) ? "Journal d'aujourd'hui rempli. Merci." : 'Pense à remplir le journal ce soir.'}</p></div>`;
  } else {
    status = `<div class="card"><p class="big">Test terminé</p><p class="muted">${S.sas.end ? 'Ton rapport est prêt.' : 'Dernière étape : le questionnaire de fin, puis le rapport.'}</p>${S.sas.end ? '' : '<button class="btn primary" data-act="sas" data-v="end">Questionnaire de fin</button>'}<button class="btn ${S.sas.end ? 'primary' : 'ghost'}" data-act="go" data-v="report">Voir le rapport</button></div>`;
  }
  const range = days.length ? days : Array.from({ length: 7 }, (_, i) => addDays(td, i - 6));
  const chips = range.map((k) => {
    const fut = k > td;
    return `<button class="day${filled(k) ? ' ok' : ''}${k === td ? ' today' : ''}" data-act="day" data-v="${k}" ${fut ? 'disabled' : ''}>${DOW[parseDay(k).getDay()]}<b>${parseDay(k).getDate()}</b>${filled(k) ? '✓' : '&nbsp;'}</button>`;
  }).join('');
  const st = dayStats(td);
  const rows = range.filter((k) => k <= td).map((k) => {
    const j = J(k); const s = dayStats(k);
    return `<tr><td>${esc(fmtDayShort(k))}</td><td>${fmtMin(j.screenMin)}</td><td>${j.pickups ?? '-'}</td><td>${s.opens}</td><td>${j.mood ?? '-'}</td></tr>`;
  }).join('');
  const sasStart = sasScore(S.sas.start); const sasEnd = sasScore(S.sas.end);
  return `<div class="page">${bar('Journal')}
    ${status}
    <h2>Jours</h2><div class="days">${chips}</div>
    <button class="btn primary" data-act="day" data-v="${td}">${filled(td) ? "Modifier aujourd'hui" : "Remplir aujourd'hui"}</button>
    <h2>Aujourd'hui (automatique)</h2>
    <div class="card"><div class="stats">
      <div><b>${st.opens}</b><span>apps ouvertes</span></div>
      <div><b>${st.skips}</b><span>renoncements</span></div>
      <div><b>${st.homes}</b><span>retours accueil</span></div>
    </div>${Object.keys(st.byApp).length ? `<p class="muted small" style="margin-top:10px">${Object.entries(st.byApp).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${esc(n)} ${c}`).join(' · ')}</p>` : ''}</div>
    <h2>Semaine</h2>
    <div class="card"><table class="week"><tr><th>Jour</th><th>Écran</th><th>Prises</th><th>Apps</th><th>Humeur</th></tr>${rows}</table></div>
    <h2>Questionnaire (dépendance perçue)</h2>
    <div class="card">
      <div class="row"><span class="name">Début ${sasStart != null ? `<span class="tag">${sasStart}/60</span>` : ''}</span><button class="link" data-act="sas" data-v="start">${sasStart != null ? 'Refaire' : 'Remplir'}</button></div>
      <div class="row"><span class="name">Fin ${sasEnd != null ? `<span class="tag">${sasEnd}/60</span>` : ''}</span><button class="link" data-act="sas" data-v="end">${sasEnd != null ? 'Refaire' : 'Remplir'}</button></div>
      <p class="help">À remplir le jour 1 et le dernier jour, en pensant aux 7 derniers jours.</p>
    </div>
    <button class="btn ghost" data-act="go" data-v="report">Rapport (à m'envoyer)</button>
  </div>`;
};

VIEWS.day = (k) => {
  const j = J(k);
  const h = j.screenMin != null ? Math.floor(j.screenMin / 60) : '';
  const m = j.screenMin != null ? j.screenMin % 60 : '';
  const num = (f, ph) => `<input type="number" inputmode="numeric" min="0" data-jf="${f}" value="${j[f] ?? ''}" placeholder="${ph}">`;
  const scale = (s) => `<div class="field"><span class="lbl">${s.label}</span><div class="scale">${[1, 2, 3, 4, 5].map((v) => `<button class="${j[s.f] === v ? 'on' : ''}" data-act="scale" data-f="${s.f}" data-v="${v}">${v}</button>`).join('')}</div><div class="scale-l"><span>${s.lo}</span><span>${s.hi}</span></div></div>`;
  return `<div class="page">${bar(fmtDayShort(k), 'journal', 'Journal')}
    <div class="card">
      <div class="field"><label>Temps d'écran total</label>
        <div class="two"><input type="number" inputmode="numeric" min="0" max="24" data-jf="screenH" value="${h}" placeholder="0"><span>h</span><input type="number" inputmode="numeric" min="0" max="59" data-jf="screenM" value="${m}" placeholder="0"><span>min</span></div>
        <p class="help">Réglages › Temps d'écran › Voir toute l'activité › Jour. Relève-le le soir, ou le lendemain matin pour la veille.</p></div>
      <div class="field"><label>Prises en main</label>${num('pickups', 'ex. 60')}<p class="help">Même écran, rubrique « Prises en main ».</p></div>
      <div class="field"><label>Notifications reçues (facultatif)</label>${num('notifs', 'ex. 120')}</div>
    </div>
    <div class="card">${SCALES.map(scale).join('')}</div>
    <div class="card">
      <div class="field"><label>Contournements</label>${num('bypass', '0')}<p class="help">Fois où tu as ouvert une app hors liste (bibliothèque d'apps, recherche, lien…).</p></div>
      <div class="field"><label>Une app t'a manqué ? Laquelle, pourquoi ?</label><input type="text" data-jf="missing" value="${esc(j.missing || '')}" placeholder="facultatif"></div>
      <div class="field"><label>Note du jour</label><textarea data-jf="note" placeholder="Ce que tu as remarqué : moments difficiles, ce que tu as fait à la place…">${esc(j.note || '')}</textarea></div>
    </div>
    <p class="help" style="text-align:center">Enregistrement automatique.</p>
    <button class="btn primary" data-act="go" data-v="journal">Terminé</button>
  </div>`;
};

VIEWS.testSetup = () => {
  const t = S.settings.test;
  const h = t.baseScreen != null ? Math.floor(t.baseScreen / 60) : '';
  const m = t.baseScreen != null ? t.baseScreen % 60 : '';
  return `<div class="page">${bar('Semaine de test', 'journal', 'Journal')}
    <div class="card"><p><b>1. Ton point de départ</b></p>
      <p class="help">Réglages › Temps d'écran › Voir toute l'activité › onglet Semaine. Fais glisser vers la <b>semaine précédente</b> et relève la moyenne quotidienne.</p>
      <div class="field"><label>Temps d'écran moyen par jour</label><div class="two"><input type="number" inputmode="numeric" min="0" data-tf="baseH" value="${h}" placeholder="0"><span>h</span><input type="number" inputmode="numeric" min="0" max="59" data-tf="baseM" value="${m}" placeholder="0"><span>min</span></div></div>
      <div class="field"><label>Prises en main par jour (moyenne)</label><input type="number" inputmode="numeric" min="0" data-tf="basePickups" value="${t.basePickups ?? ''}" placeholder="si non affiché : total de la semaine ÷ 7"></div>
    </div>
    <div class="card"><p><b>2. Questionnaire de départ</b> (2 min)</p><p class="help">${sasScore(S.sas.start) != null ? 'Fait : ' + sasScore(S.sas.start) + '/60.' : 'Pas encore fait.'}</p><button class="btn ghost" data-act="sas" data-v="start">${sasScore(S.sas.start) != null ? 'Refaire' : 'Remplir le questionnaire'}</button></div>
    <div class="card"><p><b>3. Date de début</b></p><div class="field"><input type="date" data-tf="start" value="${t.start || today()}"></div>
      <p class="help">7 jours. Chaque soir : journal (1 min). Le dernier jour : questionnaire de fin, puis rapport.</p></div>
    <button class="btn primary" data-act="startTest">${t.start ? 'Enregistrer' : 'Démarrer la semaine de test'}</button>
    ${t.start ? '<button class="btn danger" data-act="stopTest">Annuler la semaine de test</button>' : ''}
  </div>`;
};

VIEWS.sas = (which) => {
  const r = S.sas[which] || { answers: Array(10).fill(null) };
  sasDraft = { which, answers: (r.answers || Array(10).fill(null)).slice() };
  return `<div class="page">${bar(which === 'start' ? 'Questionnaire de départ' : 'Questionnaire de fin', 'journal', 'Journal')}
    <p class="help">Pense aux 7 derniers jours. 1 = pas du tout d'accord, 6 = tout à fait d'accord.</p>
    ${SAS.map((q, i) => `<div class="sas-item"><p>${i + 1}. ${esc(q)}</p><div class="scale">${[1, 2, 3, 4, 5, 6].map((v) => `<button class="${sasDraft.answers[i] === v ? 'on' : ''}" data-act="sasAns" data-i="${i}" data-v="${v}">${v}</button>`).join('')}</div></div>`).join('')}
    <button class="btn primary" id="sasSave" data-act="sasSave" ${sasDraft.answers.every((x) => x) ? '' : 'disabled'}>Enregistrer</button>
    <p class="help">Smartphone Addiction Scale, version courte (Kwon et al., 2013). Score de 10 à 60. Sert à comparer début et fin, pas à poser un diagnostic.</p>
  </div>`;
};
let sasDraft = null;

VIEWS.report = () => {
  const txt = buildReport();
  return `<div class="page">${bar('Rapport', 'journal', 'Journal')}
    <p class="help">Envoie-moi ce texte tel quel. Il ne contient que tes chiffres et tes notes.</p>
    <button class="btn primary" data-act="shareReport">Partager…</button>
    <button class="btn ghost" data-act="copyReport">Copier le texte</button>
    <pre class="report" id="reportText">${esc(txt)}</pre>
  </div>`;
};

VIEWS.lock = () => `<section class="lock">
    <p class="p-title">Réglages verrouillés</p>
    <p class="muted">Modifier ta liste maintenant est-il vraiment nécessaire ?</p>
    <p class="big" id="lockcd">${S.settings.lockSec}</p>
    <button class="btn primary" data-act="go" data-v="home">Non, retour</button>
    <button class="btn ghost" id="lockGo" data-act="unlock" disabled>Continuer</button>
  </section>`;
let lockTimer = null;
AFTER.lock = () => {
  const end = now() + S.settings.lockSec * 1000;
  lockTimer = setInterval(() => {
    const left = Math.ceil((end - now()) / 1000);
    const el = $('#lockcd'); if (el) el.textContent = Math.max(0, left);
    if (left <= 0) { clearInterval(lockTimer); $('#lockGo').disabled = false; }
  }, 200);
};

VIEWS.settings = () => {
  const s = S.settings;
  const apps = S.apps.map((a, i) => `<div class="row"><span class="name">${esc(a.name)}<span class="sub">${[a.method === 'scheme' ? 'lien direct' : 'raccourci', a.tempting ? 'pause' : '', a.quota ? `max ${a.quota}/jour` : ''].filter(Boolean).join(' · ')}</span></span>
      <button class="icon-btn" data-act="up" data-id="${a.id}" ${i === 0 ? 'disabled' : ''} aria-label="monter">↑</button>
      <button class="icon-btn" data-act="down" data-id="${a.id}" ${i === S.apps.length - 1 ? 'disabled' : ''} aria-label="descendre">↓</button>
      <button class="link" data-act="edit" data-id="${a.id}">Modifier</button></div>`).join('');
  const w = s.weather;
  return `<div class="page">${bar('Réglages')}
    <h2>Mes apps</h2>
    <div class="card">${apps || '<p class="muted">Aucune app.</p>'}<button class="btn ghost" data-act="edit" data-id="new">+ Ajouter une app</button></div>
    <p class="help">« pause » : respiration avant d'ouvrir. « raccourci » : nécessite un raccourci iOS du même nom (voir le guide).</p>
    <h2>Pause avant les apps tentantes</h2>
    <div class="card">${seg([[5, '5 s'], [8, '8 s'], [10, '10 s'], [15, '15 s']], s.pause, 'setPause')}<p class="help">Doublée quand la limite du jour d'une app est atteinte.</p></div>
    <h2>Météo</h2>
    <div class="card">
      <div class="toggle"><span>Afficher la météo</span>${sw(w.on, 'toggleWeather')}</div>
      <div class="field"><label>Ville ${w.label ? `<span class="muted">· ${esc(w.label)}</span>` : ''}</label><div class="two"><input type="text" id="cityQ" placeholder="ex. Lyon" enterkeyhint="search"><button class="link" data-act="citySearch">Chercher</button></div></div>
      <div id="cityRes" class="pick"></div>
      <p class="help">Seules les coordonnées de la ville sont envoyées à Open-Meteo (service public, sans compte). Pas de GPS.</p>
    </div>
    <h2>Verrou des réglages</h2>
    <div class="card">${seg([[0, 'Aucun'], [30, '30 s'], [60, '60 s'], [120, '2 min']], s.lockSec, 'setLock')}<p class="help">Attente imposée avant de pouvoir modifier tes réglages, pour éviter de rajouter une app sur un coup de tête.</p></div>
    <h2>Semaine de test</h2>
    <div class="card"><p>${s.test.start ? `Début : ${esc(fmtDayShort(s.test.start))} · ${esc(testLabel())}` : 'Non démarrée.'}</p><button class="btn ghost" data-act="go" data-v="testSetup">Configurer</button></div>
    <h2>Aide</h2>
    <div class="card"><button class="btn ghost" data-act="go" data-v="guide">Guide de configuration de l'iPhone</button></div>
    <h2>Sauvegarde</h2>
    <div class="card">
      <button class="btn ghost" data-act="exportData">Exporter une sauvegarde</button>
      <button class="btn ghost" data-act="importData">Importer une sauvegarde</button>
      <input type="file" id="importFile" accept="application/json,.json" class="hidden">
      <p class="help">Tes données sont stockées uniquement sur cet iPhone, dans l'app Essentiel. Exporte une sauvegarde avant de changer de téléphone.</p>
    </div>
    <button class="btn danger" data-act="resetAll">Tout réinitialiser</button>
    <p class="help" style="text-align:center;margin-top:16px">Essentiel ${VERSION}</p>
  </div>`;
};

let draft = null;
VIEWS.appEdit = (id) => {
  if (!draft) {
    const a = S.apps.find((x) => x.id === id);
    draft = a ? { ...a } : { id: 'new', name: '', method: 'shortcut', shortcut: '', url: '', tempting: false, quota: 0 };
  }
  const d = draft; const isNew = id === 'new';
  return `<div class="page">${bar(isNew ? 'Ajouter une app' : 'Modifier', 'settings', 'Réglages')}
    ${isNew ? `<div class="field"><label>Modèle</label><select data-df="preset"><option value="">Choisir (facultatif)…</option>${PRESETS.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}</select></div>` : ''}
    <div class="card">
      <div class="field"><label>Nom affiché</label><input type="text" data-df="name" value="${esc(d.name)}" placeholder="ex. Ma banque"></div>
      <div class="field"><span class="lbl">Ouverture</span>${seg([['shortcut', 'Raccourci iOS'], ['scheme', 'Lien direct']], d.method, 'setMethod')}</div>
      ${d.method === 'shortcut'
        ? `<div class="field"><label>Nom du raccourci</label><input type="text" data-df="shortcut" value="${esc(d.shortcut)}" placeholder="${esc(d.name || 'identique au nom affiché')}"><p class="help">App Raccourcis › + › Ajouter une action › « Ouvrir l'app » › choisis l'app › renomme le raccourci exactement ainsi. Marche pour toutes les apps.</p></div>`
        : `<div class="field"><label>Lien</label><input type="text" data-df="url" value="${esc(d.url)}" placeholder="ex. whatsapp://" autocapitalize="off" autocorrect="off"><p class="help">Lien publié par l'app. Si « Tester » n'ouvre rien, passe en « Raccourci iOS ».</p></div>`}
    </div>
    <div class="card">
      <div class="toggle"><span>Pause avant d'ouvrir<br><span class="muted small">pour les apps tentantes</span></span>${sw(d.tempting, 'toggleTempt')}</div>
      <div class="field"><label>Limite d'ouvertures par jour</label><input type="number" inputmode="numeric" min="0" data-df="quota" value="${d.quota || ''}" placeholder="aucune"><p class="help">Au-delà : nom grisé et pause doublée (l'app reste accessible).</p></div>
    </div>
    <button class="btn ghost" data-act="testApp">Tester l'ouverture</button>
    <button class="btn primary" data-act="saveApp">Enregistrer</button>
    ${isNew ? '' : '<button class="btn danger" data-act="delApp">Retirer de la liste</button>'}
  </div>`;
};

VIEWS.guide = () => `<div class="page guide">${bar('Guide iPhone', 'settings', 'Réglages')}
  <p class="help">Essentiel ne peut pas bloquer techniquement les autres apps : iOS réserve cela aux apps de l'App Store. Ces réglages iOS (10 min, une seule fois) font le travail.</p>
  <h2>1. Installer</h2><div class="card"><ol>
    <li>Ouvre le lien d'Essentiel dans <b>Safari</b>.</li>
    <li>Bouton Partager › <b>Sur l'écran d'accueil</b> › Ajouter.</li>
    <li>Ouvre toujours Essentiel depuis cette icône (pas depuis Safari) : c'est là que tes données sont stockées.</li></ol></div>
  <h2>2. Un raccourci par app « raccourci »</h2><div class="card"><ol>
    <li>App <b>Raccourcis</b> › <b>+</b> › Ajouter une action › cherche <b>Ouvrir l'app</b>.</li>
    <li>Touche « App » et choisis l'app (ex. Appareil photo).</li>
    <li>Renomme le raccourci <b>exactement</b> comme dans Essentiel (ex. « Appareil photo »).</li>
    <li>Dans Essentiel › réglages › Modifier › <b>Tester l'ouverture</b>. iOS peut demander une confirmation la première fois.</li></ol></div>
  <h2>3. Écran d'accueil réduit à Essentiel</h2><div class="card"><ol>
    <li>Crée une page d'accueil vide (glisse les icônes hors d'une page) et place-y seulement l'icône Essentiel, en haut à gauche. Vide aussi le Dock (ou garde Téléphone).</li>
    <li>Réglages › <b>Concentration</b> › + › Personnalisé › nom « Essentiel ».</li>
    <li>Personnaliser les écrans › <b>Écran d'accueil</b> › ne coche que la page Essentiel.</li>
    <li>Active ce mode en permanence (ou planifie-le). Les autres apps restent dans la Bibliothèque d'apps, mais hors de vue.</li>
    <li>Réglages › Écran d'accueil et bibliothèque d'apps › désactive <b>Recherche</b> sur l'écran d'accueil.</li></ol></div>
  <h2>4. Niveaux de gris (recommandé)</h2><div class="card"><ol>
    <li>Réglages › Accessibilité › Affichage et taille du texte › <b>Filtres de couleur</b> › Niveaux de gris.</li>
    <li>Réglages › Accessibilité › <b>Raccourci d'accessibilité</b> › Filtres de couleur : triple clic sur le bouton latéral pour basculer (photos, plans).</li></ol>
    <p class="help">Études : 20 à 40 min d'écran en moins par jour en moyenne.</p></div>
  <h2>5. Notifications groupées</h2><div class="card"><ol>
    <li>Réglages › Notifications › <b>Résumé programmé</b> › 3 horaires (ex. 8 h, 13 h, 19 h).</li>
    <li>Mets-y toutes les apps non urgentes. Désactive les notifications des réseaux sociaux.</li></ol>
    <p class="help">Fitz et al. (2019) : 3 livraisons par jour = moins de stress, plus de sentiment de contrôle.</p></div>
  <h2>6. Verrou des apps à risque (optionnel)</h2><div class="card"><ol>
    <li>Raccourcis › <b>Automatisation</b> › + › <b>App</b> › choisis Instagram, TikTok, etc. › « Est ouverte » › <b>Exécuter immédiatement</b>.</li>
    <li>Action : <b>Aller à l'écran d'accueil</b>. L'app se referme dès qu'elle s'ouvre.</li>
    <li>Ou : Réglages › Temps d'écran › <b>Limites d'app</b> › Réseaux sociaux 30 min/jour, avec un code confié à un proche.</li></ol></div>
  <h2>7. Rappel du journal</h2><div class="card"><ol>
    <li>App <b>Rappels</b> › nouveau rappel « Journal Essentiel » › tous les jours à 21 h 30.</li></ol></div>
  <button class="btn primary" data-act="go" data-v="home">Retour à l'accueil</button>
</div>`;

/* ----- Premier lancement ----- */
let ob = null;
function obInit() {
  if (!ob) ob = { sel: new Set(['Appareil photo', 'Téléphone', 'Messages', 'WhatsApp', 'Musique', 'Banque', 'Plans']), custom: [], tempt: new Set(['WhatsApp', 'Safari', 'Mail']), city: null };
}
VIEWS.ob1 = () => `<div class="ob"><p class="steps">1 / 4</p>
  <h1>Essentiel</h1>
  <p>Un écran d'accueil noir, sans icônes ni couleurs : seulement les apps dont tu as vraiment besoin, en texte.</p>
  <p>Les apps tentantes passent par une courte pause de respiration. Un journal de bord mesure l'effet sur ta semaine.</p>
  <p class="muted">Tes données restent sur cet iPhone. Rien n'est envoyé nulle part.</p>
  ${isIOS() && !isStandalone() ? '<div class="card"><p><b>Avant de commencer :</b> installe-la. Bouton Partager de Safari › « Sur l\'écran d\'accueil », puis ouvre Essentiel depuis la nouvelle icône.</p><p class="help">Les données d\'une app installée sont séparées de celles de Safari : configure-la depuis l\'icône.</p></div>' : ''}
  <button class="btn primary" data-act="ob" data-v="ob2">Commencer</button>
  <button class="btn ghost" data-act="importData">Restaurer une sauvegarde</button>
  <input type="file" id="importFile" accept="application/json,.json" class="hidden"></div>`;
VIEWS.ob2 = () => {
  obInit();
  const names = PRESETS.map((p) => p.name).concat(ob.custom);
  return `<div class="ob"><p class="steps">2 / 4</p><h1>Tes apps essentielles</h1>
    <p class="muted">Garde le minimum. Tu pourras changer plus tard.</p>
    <div class="card pick">${names.map((n) => `<button class="${ob.sel.has(n) ? 'on' : ''}" data-act="obPick" data-v="${esc(n)}"><span>${esc(n)}</span><span class="check">${ob.sel.has(n) ? '✓' : ''}</span></button>`).join('')}</div>
    <div class="two"><input type="text" id="obCustom" placeholder="Autre app (ex. nom de ta banque)"><button class="link" data-act="obAdd">Ajouter</button></div>
    <button class="btn primary" data-act="ob" data-v="ob3" ${ob.sel.size ? '' : 'disabled'}>Continuer (${ob.sel.size})</button></div>`;
};
VIEWS.ob3 = () => {
  obInit();
  const names = obOrder();
  return `<div class="ob"><p class="steps">3 / 4</p><h1>Apps tentantes</h1>
    <p class="muted">Celles-ci passeront par une pause de ${S.settings.pause} s avec la possibilité de renoncer. C'est ce qui réduit le plus les ouvertures impulsives.</p>
    <div class="card pick">${names.map((n) => `<button class="${ob.tempt.has(n) ? 'on' : ''}" data-act="obTempt" data-v="${esc(n)}"><span>${esc(n)}</span><span class="check">${ob.tempt.has(n) ? '✓' : ''}</span></button>`).join('')}</div>
    <h2>Météo (facultatif)</h2>
    <div class="two"><input type="text" id="cityQ" placeholder="Ta ville" enterkeyhint="search"><button class="link" data-act="citySearch">Chercher</button></div>
    <div id="cityRes" class="pick"></div>
    <p class="help">${S.settings.weather.label ? 'Ville : ' + esc(S.settings.weather.label) : 'Aucune ville : la météo ne s\'affichera pas.'}</p>
    <button class="btn primary" data-act="ob" data-v="ob4">Continuer</button></div>`;
};
VIEWS.ob4 = () => {
  const need = obOrder().filter((n) => (PRESETS.find((p) => p.name === n) || { method: 'shortcut' }).method === 'shortcut');
  return `<div class="ob"><p class="steps">4 / 4</p><h1>Derniers réglages</h1>
    ${need.length ? `<p>Ces apps s'ouvrent via un raccourci iOS (iOS ne fournit pas de lien direct) :</p>
    <div class="card"><p><b>${need.map(esc).join(', ')}</b></p></div>
    <p>Pour chacune : app <b>Raccourcis</b> › <b>+</b> › action <b>Ouvrir l'app</b> › choisis l'app › renomme le raccourci avec le même nom. 30 secondes par app.</p>` : '<p>Toutes tes apps ont un lien direct. Rien à configurer.</p>'}
    <p class="muted">Ensuite, suis le guide (réglages › Guide iPhone) pour masquer les autres apps avec un mode Concentration.</p>
    <button class="btn primary" data-act="obFinish">Terminer</button></div>`;
};
function obOrder() {
  return PRESETS.map((p) => p.name).filter((n) => ob.sel.has(n)).concat(ob.custom.filter((n) => ob.sel.has(n)));
}

/* ---------------- Rapport ---------------- */
function buildReport() {
  const t = S.settings.test; const td = today();
  const days = testDays();
  const range = days.length ? days : Array.from({ length: 7 }, (_, i) => addDays(td, i - 6));
  const past = range.filter((k) => k <= td);
  const L = [];
  L.push('RAPPORT ESSENTIEL : semaine de test');
  if (!days.length) L.push('(semaine de test non démarrée : 7 derniers jours)');
  L.push(`Période : ${fmtDayShort(range[0])} au ${fmtDayShort(range[range.length - 1])} · ${past.length} jour(s) écoulé(s), ${past.filter(filled).length} rempli(s)`);
  L.push(`Généré le ${new Date().toLocaleString('fr-FR')} · Essentiel ${VERSION}`, '');

  const scr = past.map((k) => J(k).screenMin);
  const avgScr = avg(scr);
  L.push("1. TEMPS D'ÉCRAN (relevé iOS)");
  L.push(`- Avant (moyenne/jour semaine précédente) : ${fmtMin(t.baseScreen)}`);
  L.push(`- Pendant (moyenne des jours saisis) : ${fmtMin(avgScr)}${pct(avgScr, t.baseScreen)}`);
  L.push(`- Détail : ${past.map((k) => `${fmtDayShort(k)} ${fmtMin(J(k).screenMin)}`).join(' | ')}`, '');

  const pk = avg(past.map((k) => J(k).pickups));
  L.push('2. PRISES EN MAIN');
  L.push(`- Avant : ${t.basePickups ?? '-'} /jour · Pendant : ${pk == null ? '-' : Math.round(pk)} /jour${pct(pk, t.basePickups)}`);
  const nt = avg(past.map((k) => J(k).notifs));
  if (nt != null) L.push(`- Notifications reçues : ${Math.round(nt)} /jour en moyenne`);
  L.push(`- Détail : ${past.map((k) => `${fmtDayShort(k)} ${J(k).pickups ?? '-'}`).join(' | ')}`, '');

  L.push('3. RESSENTI (moyenne sur 5 · 3 premiers jours → 3 derniers jours)');
  const first = past.slice(0, 3); const last = past.length > 3 ? past.slice(-3) : [];
  SCALES.forEach((s) => {
    const all = avg(past.map((k) => J(k)[s.f]));
    L.push(`- ${s.label} : ${f1(all)}/5 · ${f1(avg(first.map((k) => J(k)[s.f])))} → ${f1(avg(last.map((k) => J(k)[s.f])))}`);
  });
  L.push('');

  const st = past.map(dayStats);
  const opens = sum(st.map((s) => s.opens)); const viaP = sum(st.map((s) => s.viaPause));
  const skips = sum(st.map((s) => s.skips)); const leaves = sum(st.map((s) => s.leaves));
  const pauses = viaP + skips + leaves;
  const byApp = {}; const intents = {};
  st.forEach((s) => {
    Object.entries(s.byApp).forEach(([n, c]) => { byApp[n] = (byApp[n] || 0) + c; });
    Object.entries(s.intents).forEach(([n, c]) => { intents[n] = (intents[n] || 0) + c; });
  });
  L.push('4. USAGE DU LAUNCHER (automatique)');
  L.push(`- Apps ouvertes : ${opens} (${past.length ? f1(opens / past.length) : '-'} /jour) · retours à l'accueil : ${sum(st.map((s) => s.homes))}`);
  L.push(`- Par app : ${Object.entries(byApp).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(', ') || '-'}`);
  L.push(`- Pauses : ${pauses} · renoncements : ${skips}${pauses ? ` (${Math.round((skips / pauses) * 100)} %)` : ''} · sorties pendant la pause : ${leaves} · ouvertures après pause : ${viaP}`);
  L.push(`- Raisons déclarées : ${Object.entries(intents).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(', ') || '-'}`);
  L.push(`- Par jour : ${past.map((k, i) => `${fmtDayShort(k)} ${st[i].opens}`).join(' | ')}`, '');

  L.push('5. CONTOURNEMENTS (apps hors liste)');
  L.push(`- Total : ${sum(past.map((k) => J(k).bypass))} · détail : ${past.map((k) => `${fmtDayShort(k)} ${J(k).bypass ?? '-'}`).join(' | ')}`, '');

  const miss = past.filter((k) => J(k).missing).map((k) => `- ${fmtDayShort(k)} : ${J(k).missing}`);
  L.push('6. APPS QUI ONT MANQUÉ'); L.push(...(miss.length ? miss : ['- aucune']), '');

  const a = sasScore(S.sas.start); const b = sasScore(S.sas.end);
  L.push('7. QUESTIONNAIRE SAS-SV (10 à 60, plus bas = moins de dépendance perçue)');
  L.push(`- Début : ${a ?? '-'} · Fin : ${b ?? '-'}${a != null && b != null ? ` · écart : ${b - a >= 0 ? '+' : ''}${b - a}` : ''}`);
  if (S.sas.start && S.sas.end && a != null && b != null) L.push(`- Par question (début→fin) : ${S.sas.start.answers.map((x, i) => `Q${i + 1} ${x}→${S.sas.end.answers[i]}`).join(', ')}`);
  L.push('');

  const notes = past.filter((k) => J(k).note).map((k) => `- ${fmtDayShort(k)} : ${J(k).note.replace(/\s+/g, ' ').trim()}`);
  L.push('8. NOTES'); L.push(...(notes.length ? notes : ['- aucune']), '');

  L.push('9. CONFIGURATION');
  L.push(`- Apps : ${S.apps.map((x) => x.name + (x.tempting ? ' [pause]' : '') + (x.quota ? ` [max ${x.quota}/j]` : '')).join(', ') || '-'}`);
  L.push(`- Pause : ${S.settings.pause} s · verrou réglages : ${S.settings.lockSec ? S.settings.lockSec + ' s' : 'aucun'} · météo : ${S.settings.weather.on && S.settings.weather.label ? 'oui' : 'non'}`);
  return L.join('\n');
}

/* ---------------- Partage / fichiers ---------------- */
async function shareText(text, filename) {
  try {
    if (navigator.share) {
      const file = filename && window.File ? new File([text], filename, { type: 'text/plain' }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: filename });
      else await navigator.share({ text });
      return true;
    }
  } catch (e) { if (e && e.name === 'AbortError') return true; }
  return false;
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copié'); return; } catch (e) { /* repli */ }
  const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('Copié'); } catch (e) { toast('Copie impossible : sélectionne le texte.'); }
  ta.remove();
}
function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function validState(o) {
  return o && o.version === 1 && Array.isArray(o.apps) && Array.isArray(o.events) && typeof o.journal === 'object' && o.settings;
}

/* ---------------- Actions ---------------- */
const ACT = {
  go: (el) => { draft = null; go(el.dataset.v); },
  tap: (el) => tapApp(el.dataset.id),
  dismissInstall: () => { S.ui.installDismissed = true; save(); render(); },
  intent: (el) => {
    const v = el.dataset.v; pauseIntent = pauseIntent === v ? null : v;
    $$('.chip').forEach((c) => c.classList.toggle('on', c.dataset.v === pauseIntent));
  },
  skip: (el) => {
    const a = S.apps.find((x) => x.id === el.dataset.id);
    const ev = { k: 'skip', a: a.id, n: a.name }; if (pauseIntent) ev.i = pauseIntent;
    log(ev); go('home'); toast('Bien joué.');
  },
  openAfter: (el) => { const a = S.apps.find((x) => x.id === el.dataset.id); if (a) launch(a, 'pause', pauseIntent); },
  day: (el) => go('day', el.dataset.v),
  scale: (el) => {
    const k = view.arg; const j = (S.journal[k] = S.journal[k] || {});
    j[el.dataset.f] = +el.dataset.v; j.updated = now(); save(); flashSaved();
    $$(`[data-act=scale][data-f=${el.dataset.f}]`).forEach((b) => b.classList.toggle('on', b === el));
  },
  startTest: () => {
    const t = S.settings.test; const start = $('[data-tf=start]').value || today();
    readTestFields(); t.start = start; save(); toast('Semaine de test enregistrée'); go('journal');
  },
  stopTest: () => { if (confirm('Annuler la semaine de test ? Le journal déjà rempli est conservé.')) { S.settings.test.start = null; save(); go('journal'); } },
  sas: (el) => go('sas', el.dataset.v),
  sasAns: (el) => {
    const i = +el.dataset.i; sasDraft.answers[i] = +el.dataset.v;
    $$(`[data-act=sasAns][data-i="${i}"]`).forEach((b) => b.classList.toggle('on', b === el));
    $('#sasSave').disabled = !sasDraft.answers.every((x) => x);
  },
  sasSave: () => {
    S.sas[sasDraft.which] = { answers: sasDraft.answers.slice(), date: today() }; save();
    toast(`Score : ${sasScore(S.sas[sasDraft.which])}/60`); go('journal');
  },
  shareReport: async () => { const t = buildReport(); if (!(await shareText(t, `rapport-essentiel-${today()}.txt`))) copyText(t); },
  copyReport: () => copyText(buildReport()),
  unlock: () => { unlockedUntil = now() + 10 * 60000; view = { name: 'settings', arg: null }; render(); },
  setPause: (el) => { S.settings.pause = +el.dataset.v; save(); render(); },
  setLock: (el) => { S.settings.lockSec = +el.dataset.v; unlockedUntil = now() + 10 * 60000; save(); render(); },
  toggleWeather: () => { S.settings.weather.on = !S.settings.weather.on; save(); render(); refreshWeather(true); },
  citySearch: async () => {
    const q = ($('#cityQ').value || '').trim(); const box = $('#cityRes'); if (!q) return;
    box.innerHTML = '<p class="muted small">Recherche…</p>';
    try {
      const res = await geocode(q);
      box.innerHTML = res.length ? res.map((r, i) => `<button data-act="cityPick" data-i="${i}"><span>${esc(r.name)}<br><span class="muted small">${esc([r.admin, r.country].filter(Boolean).join(', '))}</span></span><span>›</span></button>`).join('') : '<p class="muted small">Aucun résultat.</p>';
      box._res = res;
    } catch (e) { box.innerHTML = '<p class="muted small">Pas de connexion.</p>'; }
  },
  cityPick: (el) => {
    const r = $('#cityRes')._res[+el.dataset.i];
    Object.assign(S.settings.weather, { on: true, label: [r.name, r.country].filter(Boolean).join(', '), lat: r.lat, lon: r.lon });
    S.cache.weather = null; save(); render(); refreshWeather(true);
  },
  up: (el) => moveApp(el.dataset.id, -1),
  down: (el) => moveApp(el.dataset.id, 1),
  edit: (el) => { draft = null; go('appEdit', el.dataset.id); },
  setMethod: (el) => { readDraft(); draft.method = el.dataset.v; render(); },
  toggleTempt: () => { readDraft(); draft.tempting = !draft.tempting; render(); },
  testApp: () => {
    readDraft(); const d = { ...draft, name: draft.name.trim() || 'App' };
    if (d.method === 'scheme' && !d.url.trim()) { toast('Indique un lien.'); return; }
    openURL(appURL(d));
  },
  saveApp: () => {
    readDraft(); const d = draft;
    d.name = d.name.trim(); d.shortcut = (d.shortcut || '').trim(); d.url = (d.url || '').trim();
    if (!d.name) { toast('Donne un nom à l\'app.'); return; }
    if (d.method === 'scheme' && !/^[a-z][a-z0-9+.-]*:/i.test(d.url)) { toast('Lien invalide (ex. whatsapp://).'); return; }
    if (d.id === 'new') { d.id = uid(); S.apps.push(d); }
    else { const i = S.apps.findIndex((x) => x.id === d.id); if (i >= 0) S.apps[i] = d; }
    save(); draft = null; unlockedUntil = Math.max(unlockedUntil, now() + 60000); go('settings'); toast('Enregistré');
  },
  delApp: () => {
    if (!confirm(`Retirer « ${draft.name} » de la liste ?`)) return;
    S.apps = S.apps.filter((x) => x.id !== draft.id); save(); draft = null; unlockedUntil = Math.max(unlockedUntil, now() + 60000); go('settings');
  },
  exportData: async () => {
    const txt = JSON.stringify(S); const fn = `essentiel-sauvegarde-${today()}.json`;
    if (!(await shareText(txt, fn))) download(txt, fn, 'application/json');
  },
  importData: () => $('#importFile').click(),
  resetAll: () => {
    if (!confirm('Tout effacer (apps, journal, réglages) ? Exporte une sauvegarde avant si besoin.')) return;
    if (!confirm('Confirmer : effacement définitif.')) return;
    localStorage.removeItem(KEY); S = defaults(); ob = null; view = { name: 'ob1', arg: null }; render();
  },
  ob: (el) => { if (el.dataset.v === 'ob3') obInit(); go(el.dataset.v); },
  obPick: (el) => { const n = el.dataset.v; ob.sel.has(n) ? ob.sel.delete(n) : ob.sel.add(n); render(); },
  obAdd: () => {
    const n = ($('#obCustom').value || '').trim(); if (!n) return;
    if (!ob.custom.includes(n) && !PRESETS.some((p) => p.name === n)) ob.custom.push(n);
    ob.sel.add(n); render();
  },
  obTempt: (el) => { const n = el.dataset.v; ob.tempt.has(n) ? ob.tempt.delete(n) : ob.tempt.add(n); render(); },
  obFinish: () => {
    S.apps = obOrder().map((n) => {
      const p = PRESETS.find((x) => x.name === n) || { name: n, method: 'shortcut' };
      return { id: uid(), name: n, method: p.method, url: p.url || '', shortcut: '', tempting: ob.tempt.has(n), quota: 0 };
    });
    S.onboarded = true; save(); ob = null; go('home'); refreshWeather(true);
  },
};
function moveApp(id, dir) {
  const i = S.apps.findIndex((x) => x.id === id); const j = i + dir;
  if (i < 0 || j < 0 || j >= S.apps.length) return;
  [S.apps[i], S.apps[j]] = [S.apps[j], S.apps[i]]; save(); render();
}
function readDraft() {
  if (!draft) return;
  $$('[data-df]').forEach((el) => {
    const f = el.dataset.df; if (f === 'preset') return;
    draft[f] = f === 'quota' ? Math.max(0, parseInt(el.value, 10) || 0) : el.value;
  });
}
function readTestFields() {
  const t = S.settings.test;
  const h = $('[data-tf=baseH]'); const m = $('[data-tf=baseM]'); const p = $('[data-tf=basePickups]');
  if (!h) return;
  t.baseScreen = h.value === '' && m.value === '' ? null : (parseInt(h.value, 10) || 0) * 60 + (parseInt(m.value, 10) || 0);
  t.basePickups = p.value === '' ? null : Math.max(0, parseInt(p.value, 10) || 0);
}

/* ---------------- Événements globaux ---------------- */
root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act]; if (fn) fn(el, e);
});
root.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.jf) {
    const k = view.arg; const j = (S.journal[k] = S.journal[k] || {}); const f = el.dataset.jf;
    if (f === 'screenH' || f === 'screenM') {
      const h = $('[data-jf=screenH]').value; const m = $('[data-jf=screenM]').value;
      j.screenMin = h === '' && m === '' ? null : (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0);
    } else if (el.type === 'number') j[f] = el.value === '' ? null : Math.max(0, parseInt(el.value, 10) || 0);
    else j[f] = el.value;
    j.updated = now(); save(); flashSaved();
  } else if (el.dataset.tf && el.dataset.tf !== 'start') {
    readTestFields(); save();
  }
});
root.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.df === 'preset' && el.value !== '') {
    readDraft(); const p = PRESETS[+el.value];
    Object.assign(draft, { name: p.name, method: p.method, url: p.url || '', tempting: !!p.tempting });
    render();
  } else if (el.id === 'importFile' && el.files && el.files[0]) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const o = JSON.parse(fr.result);
        if (!validState(o)) throw new Error('format');
        if (!confirm('Remplacer toutes les données actuelles par cette sauvegarde ?')) return;
        S = merge(defaults(), o); save(); toast('Sauvegarde importée'); go('home');
      } catch (err) { toast('Fichier invalide.'); }
    };
    fr.readAsText(el.files[0]);
  }
});
root.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'cityQ') { e.preventDefault(); ACT.citySearch(); }
  if (e.key === 'Enter' && e.target.id === 'obCustom') { e.preventDefault(); ACT.obAdd(); }
});

let lastHome = 0;
function noteHome() {
  if (view.name !== 'home' || document.visibilityState !== 'visible') return;
  if (now() - lastHome < 15000) return;
  lastHome = now(); log({ k: 'home' });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  clearTimeout(failTimer);
  if (view.name === 'pause' && view.arg) { log({ k: 'leave', a: view.arg.id, n: view.arg.name }); view = { name: 'home', arg: null }; }
  if (view.name === 'home') render();
  noteHome(); refreshWeather();
});
setInterval(() => { if (view.name === 'home' && document.visibilityState === 'visible') render(); }, 60000);

/* ---------------- Démarrage ---------------- */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && !TEST && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
view = S.onboarded ? { name: 'home', arg: null } : { name: 'ob1', arg: null };
render();
noteHome();
refreshWeather();

if (TEST) window.__ess = { get state() { return S; }, buildReport, go, dayKey, addDays, save };
})();
