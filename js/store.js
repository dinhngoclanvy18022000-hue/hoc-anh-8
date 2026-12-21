// Lưu tiến độ trên máy của em (IndexedDB). Nếu trình duyệt không cho dùng IndexedDB
// thì dùng localStorage; nếu cả hai đều không được thì chỉ giữ trong bộ nhớ (mất khi tải lại).

import { STORAGE_VERSION, ATTEMPT_LIMIT, RECORDING_DAYS } from './config.js';

const DB_NAME = 'hoc-anh-8';
const KV = 'kv';
const REC = 'recordings';
const LS_KEY = 'hoc-anh-8-state';

let db = null;
let mode = 'memory';
let saveTimer = null;
const listeners = new Set();

/** Toàn bộ dữ liệu của em. Các phần khác của app đọc và sửa trực tiếp object này rồi gọi save(). */
export let state = defaultState();

export function defaultState() {
  return {
    v: STORAGE_VERSION,
    created: new Date().toISOString(),
    settings: {
      currentUnit: 6,
      examDate: null,
      voiceURI: null,
      rate: 0.9,
      advanced: false,
      theme: 'auto',
      pinHash: null,
      micSeparate: false,
    },
    profile: { xp: 0, streak: 0, lastStudyDay: null, freezeWeek: null, badges: [] },
    srs: {},
    attempts: [],
    mastery: {},
    units: {},
    days: {},
    today: null,
    wordbook: [],
    submissions: [],
    drafts: {},
    exams: {},
    diagnostic: null,
    grammar: {},
    notices: {},
    glossNotes: [],
    reports: [],
  };
}

/** Bổ sung các trường mới khi app được nâng cấp, để dữ liệu cũ vẫn dùng được. */
function migrate(saved) {
  const base = defaultState();
  if (!saved || typeof saved !== 'object') return base;
  const out = { ...base, ...saved };
  out.settings = { ...base.settings, ...(saved.settings || {}) };
  out.profile = { ...base.profile, ...(saved.profile || {}) };
  out.v = STORAGE_VERSION;
  return out;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no-idb'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(KV)) d.createObjectStore(KV);
      if (!d.objectStoreNames.contains(REC)) d.createObjectStore(REC, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(store, kind, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, kind);
    const s = t.objectStore(store);
    const req = fn(s);
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function initStore() {
  let saved = null;
  try {
    db = await openDb();
    saved = await tx(KV, 'readonly', (s) => s.get('state'));
    mode = 'idb';
  } catch {
    db = null;
    try {
      const raw = localStorage.getItem(LS_KEY);
      saved = raw ? JSON.parse(raw) : null;
      localStorage.setItem(LS_KEY + '-test', '1');
      localStorage.removeItem(LS_KEY + '-test');
      mode = 'local';
    } catch {
      mode = 'memory';
    }
  }
  state = migrate(saved);
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } catch { /* không sao */ }
  return mode;
}

export function storageMode() {
  return mode;
}

export function onSave(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Ghi dữ liệu (gộp các lần ghi gần nhau thành một). */
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}

export async function flush() {
  clearTimeout(saveTimer);
  if (state.attempts.length > ATTEMPT_LIMIT) state.attempts = state.attempts.slice(-ATTEMPT_LIMIT);
  const snapshot = JSON.parse(JSON.stringify(state));
  try {
    if (mode === 'idb') await tx(KV, 'readwrite', (s) => s.put(snapshot, 'state'));
    else if (mode === 'local') localStorage.setItem(LS_KEY, JSON.stringify(snapshot));
  } catch (e) {
    console.warn('Không lưu được tiến độ', e);
  }
  listeners.forEach((fn) => fn());
}

/** Thay toàn bộ dữ liệu (dùng khi nhập tệp tiến độ). */
export async function replaceState(next) {
  state = migrate(next);
  await flush();
}

export async function resetAll() {
  state = defaultState();
  await flush();
  if (mode === 'idb') {
    try { await tx(REC, 'readwrite', (s) => s.clear()); } catch { /* bỏ qua */ }
  }
}

// ---------- Bản ghi âm (chỉ lưu được khi có IndexedDB) ----------
export async function saveRecording(rec) {
  if (mode !== 'idb') return false;
  try {
    await tx(REC, 'readwrite', (s) => s.put(rec));
    return true;
  } catch {
    return false;
  }
}

export async function listRecordings() {
  if (mode !== 'idb') return [];
  try {
    const all = await tx(REC, 'readonly', (s) => s.getAll());
    return (all || []).sort((a, b) => (a.created < b.created ? 1 : -1));
  } catch {
    return [];
  }
}

export async function deleteRecording(id) {
  if (mode !== 'idb') return;
  try { await tx(REC, 'readwrite', (s) => s.delete(id)); } catch { /* bỏ qua */ }
}

export async function pruneRecordings() {
  const all = await listRecordings();
  const limit = Date.now() - RECORDING_DAYS * 86400000;
  for (const r of all) {
    if (new Date(r.created).getTime() < limit) await deleteRecording(r.id);
  }
}
