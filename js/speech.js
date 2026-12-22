// Giọng đọc (speechSynthesis), nhận dạng giọng nói (SpeechRecognition) và ghi âm (MediaRecorder).
// Cả ba đều là tính năng có sẵn của trình duyệt; app không gửi dữ liệu đi đâu khác.
// Lưu ý: Chrome gửi âm thanh lên máy chủ của Google để nhận dạng, nên phần Nói cần có mạng.

import { state } from './store.js';

// Thứ tự phát một câu:
//  1. Tệp thu sẵn (content/audio/): chạy trên mọi điện thoại, kể cả trình duyệt trong Zalo/Messenger.
//  2. Giọng đọc của máy (speechSynthesis): chỉ khi câu chưa có tệp thu sẵn.
// Khi cả hai đều không phát được, app báo cho người dùng qua onSpeechProblem().

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let speakToken = 0;
let lastCancel = 0;

// ---------- Báo sự cố âm thanh cho giao diện ----------

const problemListeners = new Set();
let lastProblem = null;
/** Đăng ký nhận báo sự cố: cb({ kind: 'blocked' | 'tts-failed' | 'no-audio', detail }). */
export function onSpeechProblem(cb) {
  problemListeners.add(cb);
  return () => problemListeners.delete(cb);
}
function report(kind, detail = '') {
  lastProblem = { kind, detail, at: Date.now() };
  for (const cb of problemListeners) {
    try { cb(lastProblem); } catch { /* bỏ qua */ }
  }
}
export function lastSpeechProblem() {
  return lastProblem;
}

// ---------- Tệp thu sẵn ----------

const AUDIO_BASE = 'content/audio/';
const RECORDED_AT = 0.9; // tốc độ app (rate) tương ứng với bản thu phát ở 1×
let audioIndex = null;
const packs = new Map();
const clipUrls = new Map();
let currentAudio = null;
const misses = new Set();

/** Khóa tra cứu một câu (giống norm() trong tools/nguon-soan/tao-am-thanh.py). */
export function audioKey(text) {
  return String(text ?? '').split(/\s+/).filter(Boolean).join(' ');
}

function loadAudioIndex() {
  if (!audioIndex) {
    audioIndex = fetch(AUDIO_BASE + 'index.json')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return audioIndex;
}

/** Có bản thu cho câu này không (dùng để quyết định có cần báo "máy không có giọng đọc"). */
export async function hasRecording(text) {
  const idx = await loadAudioIndex();
  return Boolean(idx && idx.items && idx.items[audioKey(text)]);
}

function loadPack(name) {
  if (!packs.has(name)) {
    const p = fetch(`${AUDIO_BASE}${name}.mp3`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    });
    p.catch(() => packs.delete(name)); // lỗi mạng: lần sau tải lại
    packs.set(name, p);
  }
  return packs.get(name);
}

async function clipUrl(text) {
  const idx = await loadAudioIndex();
  const item = idx && idx.items && idx.items[audioKey(text)];
  if (!item) return null;
  const [pack, start, length] = item;
  const id = `${pack}:${start}`;
  if (!clipUrls.has(id)) {
    const buf = await loadPack(pack);
    clipUrls.set(id, URL.createObjectURL(new Blob([buf.slice(start, start + length)], { type: 'audio/mpeg' })));
  }
  return clipUrls.get(id);
}

/** Một câu có bản thu (4–10 từ), dùng cho nút "Phát thử bản thu". */
export async function sampleRecording() {
  const idx = await loadAudioIndex();
  if (!idx || !idx.items) return null;
  const keys = Object.keys(idx.items);
  return keys.find((k) => { const n = k.split(' ').length; return n >= 4 && n <= 10; }) || keys[0] || null;
}

/** Tải trước các gói của một nhóm câu (ví dụ cả bài nghe) để bấm là phát ngay. */
export async function preloadRecordings(texts) {
  const idx = await loadAudioIndex();
  if (!idx || !idx.items) return;
  const names = new Set(texts.map((t) => idx.items[audioKey(t)]?.[0]).filter(Boolean));
  await Promise.all([...names].map((n) => loadPack(n).catch(() => null)));
}

/** Phát một đoạn. Trả về true (xong), false (lỗi), 'stopped' hoặc 'blocked'. */
function playClip(url, rate) {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = 'auto';
    a.preservesPitch = true;
    a.src = url;
    a.defaultPlaybackRate = a.playbackRate = Math.min(1.6, Math.max(0.5, rate / RECORDED_AT));
    currentAudio = a;
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      if (currentAudio === a) currentAudio = null;
      resolve(r);
    };
    a.onended = () => finish(true);
    a.onerror = () => finish(false);
    a.onpause = () => { if (!a.ended) finish('stopped'); };
    const p = a.play();
    if (p && p.catch) p.catch((e) => finish(e && e.name === 'NotAllowedError' ? 'blocked' : false));
  });
}

// ---------- Giọng đọc của máy ----------

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let voices = [];
let currentUtterance = null; // giữ tham chiếu: Chrome có lỗi thu hồi câu đang đọc làm mất sự kiện kết thúc

export function ttsSupported() {
  return Boolean(synth && typeof SpeechSynthesisUtterance !== 'undefined');
}

function loadVoices() {
  if (!synth) return [];
  voices = synth.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
  return voices;
}

if (synth) {
  loadVoices();
  synth.addEventListener?.('voiceschanged', loadVoices);
}

/** Chờ danh sách giọng (một số máy trả về chậm). */
export function waitVoices(timeout = 1500) {
  return new Promise((resolve) => {
    if (loadVoices().length || !synth) return resolve(voices);
    const t = setTimeout(() => resolve(loadVoices()), timeout);
    synth.addEventListener?.('voiceschanged', () => { clearTimeout(t); resolve(loadVoices()); }, { once: true });
  });
}

export function englishVoices() {
  return loadVoices();
}

const MALE = /(male|daniel|george|ryan|arthur|thomas|james|oliver|guy|david|mark|alex|fred|aaron|brian|christopher|eric|roger|steffan)/i;
const FEMALE = /(female|libby|sonia|hazel|susan|kate|serena|maisie|emma|jenny|aria|zira|samantha|karen|moira|tessa|victoria|fiona|martha|catherine|natasha)/i;

/** Chọn giọng: ưu tiên giọng chị đã chọn, rồi giọng Anh–Anh (en-GB), rồi Anh–Mỹ. */
export function pickVoice(gender) {
  const list = loadVoices();
  if (!list.length) return null;
  const chosen = state.settings.voiceURI && list.find((v) => v.voiceURI === state.settings.voiceURI);
  const gb = list.filter((v) => /en[-_]GB/i.test(v.lang));
  const pool = gb.length ? gb : list;
  if (gender) {
    const re = gender === 'male' ? MALE : FEMALE;
    const byGender = pool.find((v) => re.test(v.name) && !(gender === 'male' ? FEMALE : MALE).test(v.name));
    if (byGender) return byGender;
  }
  return chosen || pool[0];
}

/** Một lượt đọc bằng giọng máy. Trả về 'ok' | 'stopped' | mã lỗi. */
function utter(text, { voice, lang, rate, pitch }, token) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = lang || 'en-GB';
    u.rate = rate;
    if (pitch) u.pitch = pitch;
    currentUtterance = u;
    let started = false;
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(startTimer);
      clearTimeout(endTimer);
      if (currentUtterance === u) currentUtterance = null;
      resolve(token !== speakToken ? 'stopped' : r);
    };
    u.onstart = () => { started = true; };
    u.onend = () => finish(started || Date.now() - t0 > 300 ? 'ok' : 'silent');
    u.onerror = (e) => finish(e && (e.error === 'interrupted' || e.error === 'canceled') ? 'stopped' : (e && e.error) || 'error');
    // Máy chưa bắt đầu đọc sau 6 giây: coi như không đọc được (Android lần đầu khởi động giọng hơi chậm).
    const startTimer = setTimeout(() => { if (!started) { synth.cancel(); finish('silent'); } }, 6000);
    // Một số máy không gọi onend: tự kết thúc sau thời gian ước lượng.
    const est = 1500 + (text.split(/\s+/).length * 600) / (rate || 1);
    const endTimer = setTimeout(() => finish('ok'), est + 6000);
    const t0 = Date.now();
    if (synth.paused) synth.resume(); // Chrome Android đôi khi kẹt ở trạng thái tạm dừng
    synth.speak(u);
  });
}

async function ttsSpeak(text, opts, token) {
  if (!ttsSupported()) { report('no-audio', 'Trình duyệt không có giọng đọc'); return false; }
  // Chrome Android bỏ mất câu nếu speak() được gọi ngay sau cancel(): chờ một chút.
  const wait = 250 - (Date.now() - lastCancel);
  if (wait > 0) await sleep(wait);
  if (token !== speakToken) return false;
  if (!loadVoices().length) await waitVoices(1200);
  const rate = opts.rate || state.settings.rate || 0.9;
  const voice = opts.voice || pickVoice(opts.gender);
  let pitch = null;
  if (opts.gender) {
    // Hai người nói nhưng máy chỉ có một giọng phù hợp: đổi cao độ để phân biệt nam, nữ.
    const other = pickVoice(opts.gender === 'male' ? 'female' : 'male');
    if (!voice || !other || other.voiceURI === voice.voiceURI) pitch = opts.gender === 'male' ? 0.8 : 1.2;
  }
  let r = await utter(text, { voice, rate, pitch }, token);
  // Giọng đã chọn lỗi (thường do chưa tải về máy): thử lại bằng giọng mặc định của máy.
  if (r !== 'ok' && r !== 'stopped' && r !== 'not-allowed' && voice) {
    r = await utter(text, { voice: null, lang: 'en-GB', rate, pitch }, token);
    if (r !== 'ok' && r !== 'stopped' && r !== 'not-allowed') r = await utter(text, { voice: null, lang: 'en-US', rate, pitch }, token);
  }
  if (r === 'ok') return true;
  if (r === 'stopped') return false;
  report(r === 'not-allowed' ? 'blocked' : 'tts-failed', r);
  return false;
}

// ---------- Dùng chung ----------

async function speakOne(text, opts, token) {
  if (!opts.tts) {
    let url = null;
    try { url = await clipUrl(text); } catch { url = null; }
    if (token !== speakToken) return false;
    if (url) {
      const r = await playClip(url, opts.rate || state.settings.rate || 0.9);
      if (r === true) return true;
      if (r === 'stopped' || token !== speakToken) return false;
      if (r === 'blocked') { report('blocked', 'audio'); return false; }
      // Không phát được tệp (hiếm): thử giọng máy.
    } else {
      misses.add(audioKey(text));
    }
  }
  return ttsSpeak(text, opts, token);
}

/**
 * Đọc một câu. Dừng câu đang đọc (nếu có) trước khi đọc.
 * opts: { rate, gender, voice, tts } — tts: true để bắt buộc dùng giọng máy (thử giọng trong Cài đặt).
 * Trả về Promise<boolean>: true nếu đọc xong.
 */
export function speak(text, opts = {}) {
  stopSpeaking();
  return speakOne(text, opts, speakToken);
}

export function stopSpeaking() {
  speakToken++;
  if (currentAudio) {
    const a = currentAudio;
    currentAudio = null;
    try { a.pause(); } catch { /* đã dừng */ }
  }
  if (synth && (synth.speaking || synth.pending)) {
    synth.cancel();
    lastCancel = Date.now();
  }
}

/**
 * Đọc lần lượt nhiều lượt lời (bài nghe). onLine(i) được gọi trước mỗi lượt.
 * Trả về Promise<boolean>; gọi stopSpeaking() để dừng giữa chừng.
 */
export async function speakLines(lines, speakers, { rate, from = 0, to = lines.length, onLine } = {}) {
  stopSpeaking();
  const token = speakToken;
  const gender = Object.fromEntries((speakers || []).map((s) => [s.id, s.voice]));
  preloadRecordings(lines.slice(from, to).map((l) => l.text));
  for (let i = from; i < to; i++) {
    if (token !== speakToken) return false;
    if (onLine) onLine(i);
    const ok = await speakOne(lines[i].text, { rate, gender: gender[lines[i].speaker] }, token);
    if (token !== speakToken) return false;
    if (!ok) { if (onLine) onLine(-1); return false; } // lỗi đã được báo; không đọc tiếp các câu sau trong im lặng
    await sleep(350);
  }
  if (onLine) onLine(-1);
  return true;
}

/** Danh sách câu đã phải dùng giọng máy vì chưa có bản thu (dùng khi kiểm thử). */
export function missingRecordings() {
  return [...misses];
}
if (typeof window !== 'undefined') window.__hocAnh8Audio = { missingRecordings };

// ---------- Nhận dạng giọng nói ----------

const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export function recognitionSupported() {
  return Boolean(Recognition);
}

/**
 * Nghe em nói và trả về văn bản.
 * opts.continuous: nói dài (1 phút); opts.maxMs: tự dừng sau thời gian này.
 * Trả về controller { stop(), promise } ; promise trả { text, alternatives, error }.
 */
export function listen({ continuous = false, maxMs = 12000, lang = 'en-GB', onInterim } = {}) {
  if (!Recognition) return { stop() {}, promise: Promise.resolve({ text: '', error: 'unsupported' }) };
  const rec = new Recognition();
  rec.lang = lang;
  rec.interimResults = Boolean(onInterim);
  rec.continuous = continuous;
  rec.maxAlternatives = 3;
  let finalText = '';
  let alternatives = [];
  let error = null;
  let stopped = false;
  const promise = new Promise((resolve) => {
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          finalText += (finalText ? ' ' : '') + r[0].transcript.trim();
          alternatives = Array.from(r).map((x) => x.transcript);
        } else interim += r[0].transcript;
      }
      if (onInterim) onInterim((finalText + ' ' + interim).trim());
    };
    rec.onerror = (e) => { error = e.error; };
    rec.onend = () => {
      // Chế độ nói dài: trình duyệt có thể tự ngắt khi em dừng lâu; nối lại cho đến khi hết giờ.
      if (continuous && !stopped && !error) {
        try { rec.start(); return; } catch { /* kết thúc */ }
      }
      clearTimeout(timer);
      resolve({ text: finalText.trim(), alternatives, error });
    };
    try { rec.start(); } catch { error = 'start-failed'; resolve({ text: '', error }); }
  });
  const timer = setTimeout(() => { stopped = true; try { rec.stop(); } catch { /* đã dừng */ } }, maxMs);
  return {
    stop() { stopped = true; try { rec.stop(); } catch { /* đã dừng */ } },
    promise,
  };
}

export function recognitionErrorText(code) {
  return {
    'not-allowed': 'Trình duyệt chưa được phép dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang và cho phép micro.',
    'service-not-allowed': 'Trình duyệt chưa được phép dùng micro hoặc dịch vụ nhận dạng.',
    'no-speech': 'Máy không nghe thấy tiếng nói. Em nói to hơn và gần micro hơn nhé.',
    'audio-capture': 'Không tìm thấy micro, hoặc micro đang bận.',
    network: 'Nhận dạng giọng nói cần có mạng Internet.',
    unsupported: 'Trình duyệt này không hỗ trợ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge.',
    aborted: 'Đã dừng.',
  }[code] || 'Có lỗi khi nhận dạng giọng nói. Em thử lại nhé.';
}

// ---------- Ghi âm ----------

export function recordingSupported() {
  return Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined');
}

/** Bắt đầu ghi âm. Trả về { stop() → Promise<Blob|null> } hoặc null nếu không ghi được. */
export async function startRecording() {
  if (!recordingSupported()) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const mr = new MediaRecorder(stream);
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.start();
    return {
      stop() {
        return new Promise((resolve) => {
          mr.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            resolve(chunks.length ? new Blob(chunks, { type: mr.mimeType || 'audio/webm' }) : null);
          };
          try { mr.stop(); } catch { resolve(null); }
        });
      },
    };
  } catch {
    return null;
  }
}

/** Phát một bản ghi. */
export function playBlob(blob) {
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.onended = () => URL.revokeObjectURL(url);
  audio.play().catch(() => {});
  return audio;
}
