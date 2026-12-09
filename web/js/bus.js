// Connection to the local Trener server: live events (SSE) and playing notes.

const listeners = new Set();
// On another device (iPhone) the address carries the key: pass it on to every request.
import { toTrainerCh } from './outch.js';

const KEY = new URLSearchParams(location.search).get('k');
export function api(url) { return KEY ? `${url}${url.includes('?') ? '&' : '?'}k=${encodeURIComponent(KEY)}` : url; }
export const remote = !['127.0.0.1', 'localhost', '[::1]', ''].includes(location.hostname);
// 2.9.5: this window's id: the server drops what a closed window scheduled
export const CID = (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
let offset = 0;          // server time - local time (s)
let offsetKnown = false;
let source = null;
export const link = { server: false, router: false };

function local() { return Date.now() / 1000; }
export function now() { return local() + offset; }

function noteClock(serverNow) {
  if (typeof serverNow !== 'number') return;
  const est = serverNow - local();
  // events arrive late, never early: the largest estimate is the closest one
  if (!offsetKnown || est > offset || Math.abs(est - offset) > 2) offset = est;
  offsetKnown = true;
}

export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(e) { for (const fn of [...listeners]) { try { fn(e); } catch (err) { console.error(err); } } }

export function connect() {
  if (source) source.close();
  source = new EventSource(api(`/api/events?cid=${CID}`));
  source.onopen = () => { link.server = true; emit({ t: 'server', up: true }); };
  source.onerror = () => {
    link.server = false; link.router = false;
    emit({ t: 'server', up: false });
  };
  source.onmessage = (msg) => {
    let e;
    try { e = JSON.parse(msg.data); } catch { return; }
    noteClock(e.now);
    if (e.t === 'link') link.router = !!e.router;
    if (e.t === 'state' || e.t === 'note' || e.t === 'welcome') link.router = true;
    emit(e);
  };
  fetch(api('/api/now')).then((r) => r.json()).then((j) => noteClock(j.now)).catch(() => {});
}

async function post(url, body) {
  const r = await fetch(api(url), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

// 2.9.5: what this window has playing (server time when the last scheduled sound ends), for the Stop button.
// Short sounds (a chord click) do not count; a long piece or a band lap does.
let until = 0;
let stopGen = 0;
const LONG = 2;
const timers = new Set();
export function playing() { return until - now() > 0; }
export function playingFor() { return Math.max(0, until - now()); }

// 2.9.6: what is playing, for the line next to Stop. One "run" = from the first long sound until silence.
// Sounds added in the first seconds belong to the same piece (a long piece goes out in parts); later ones
// mean it keeps going (a band lap, a loop), so the line shows only the time played, without the total.
const SAME_PIECE = 1.5;
let run = null;            // { label, start, end, open }
let fallbackLabel = '';
/** The name shown when a play comes without its own label (app.js sets the current place). */
export function setPlaceLabel(name) { fallbackLabel = name || ''; }
/** { label, elapsed, total (null while it keeps going) } or null. */
export function nowPlaying() {
  if (!run || !playing()) { run = null; return null; }
  const t = now();
  return { label: run.label, elapsed: Math.max(0, t - run.start), total: run.open ? null : Math.max(0, run.end - run.start) };
}

/** Play events [{t, m}] starting `lead` seconds from now (or at server time `at`). Returns t0. */
export async function play(events, { lead = 0.35, at = null, label = '', ongoing = false } = {}) {
  events = toTrainerCh(events);   // Trener's piano never plays on your channel 1
  const gen = stopGen;
  const res = await post('/api/play', at ? { at, events, cid: CID } : { lead, events, cid: CID });
  noteClock(res.now);
  if (gen !== stopGen) {
    // a hard Stop came while this was on its way: the server has it now, take it back
    post('/api/stop', { cid: CID, only: true }).catch(() => {});
    return res.t0;
  }
  let span = 0;
  for (const e of events) if (e.t > span) span = e.t;
  const end = res.t0 + span;
  if (end - now() > LONG || playing()) {
    const wasPlaying = playing();
    until = Math.max(until, end);
    if (!wasPlaying || !run) run = { label: label || fallbackLabel, start: res.t0, end, open: !!ongoing };
    else {
      if (label && !run.label) run.label = label;
      if (ongoing) run.open = true;
      if (end > run.end + 0.05) { if (now() - run.start > SAME_PIECE) run.open = true; run.end = end; }
    }
  }
  emit({ t: 'playing', until });
  return res.t0;
}

/**
 * Stop everything the server plays. `hard`: also cancel every timer set with at(), so no mode schedules
 * its next lap after the Stop (the global Stop button and Esc use it).
 */
export function stop({ hard = false } = {}) {
  until = 0;
  run = null;
  if (hard) {
    stopGen++;
    for (const c of [...timers]) c();
    timers.clear();
  }
  emit({ t: 'stopped', hard });
  return post('/api/stop', {}).catch(() => {});
}

/** Run fn at server time t (setTimeout based; fine for the UI). Returns a cancel function. */
export function at(t, fn) {
  const cancel = () => { clearTimeout(id); timers.delete(cancel); };
  const id = setTimeout(() => { timers.delete(cancel); fn(); }, Math.max(0, (t - now()) * 1000));
  timers.add(cancel);
  return cancel;
}

// 2.9.5: a closed or reloaded window stops its own sound at once (the server also notices the lost stream)
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', () => {
    try {
      const body = new Blob([JSON.stringify({ cid: CID, only: true })], { type: 'text/plain' });
      if (!(navigator.sendBeacon && navigator.sendBeacon(api('/api/stop'), body))) post('/api/stop', { cid: CID, only: true }).catch(() => {});
    } catch { /* closing anyway */ }
  });
}

export async function getJSON(url) {
  const r = await fetch(api(url));
  return r.json();
}

export function saveData(obj) { return post('/api/data', obj); }
/** 2.1: POST to the API and read the JSON answer (fragments, capture). */
export function postJSON(url, body) { return post(url, body); }
