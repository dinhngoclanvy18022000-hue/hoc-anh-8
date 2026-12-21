// Giọng đọc (speechSynthesis), nhận dạng giọng nói (SpeechRecognition) và ghi âm (MediaRecorder).
// Cả ba đều là tính năng có sẵn của trình duyệt; app không gửi dữ liệu đi đâu khác.
// Lưu ý: Chrome gửi âm thanh lên máy chủ của Google để nhận dạng, nên phần Nói cần có mạng.

import { state } from './store.js';

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let voices = [];
let speakToken = 0;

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

/**
 * Đọc một câu. Trả về Promise kết thúc khi đọc xong (hoặc bị dừng).
 * opts: { rate, gender, voice }
 */
export function speak(text, opts = {}) {
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve(false);
    const u = new SpeechSynthesisUtterance(text);
    const voice = opts.voice || pickVoice(opts.gender);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-GB';
    u.rate = opts.rate || state.settings.rate || 0.9;
    // Máy chỉ có một giọng: đổi cao độ để phân biệt nam, nữ.
    if (opts.gender && loadVoices().length <= 1) u.pitch = opts.gender === 'male' ? 0.75 : 1.2;
    let done = false;
    const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    // Một số máy không gọi onend: tự kết thúc sau thời gian ước lượng.
    const est = 1500 + (text.split(/\s+/).length * 600) / (u.rate || 1);
    setTimeout(() => finish(true), est + 4000);
    synth.speak(u);
  });
}

export function stopSpeaking() {
  speakToken++;
  if (synth) synth.cancel();
}

/**
 * Đọc lần lượt nhiều lượt lời (bài nghe). onLine(i) được gọi trước mỗi lượt.
 * Trả về Promise; gọi stopSpeaking() để dừng giữa chừng.
 */
export async function speakLines(lines, speakers, { rate, from = 0, to = lines.length, onLine } = {}) {
  stopSpeaking();
  const token = ++speakToken;
  const gender = Object.fromEntries((speakers || []).map((s) => [s.id, s.voice]));
  for (let i = from; i < to; i++) {
    if (token !== speakToken) return false;
    if (onLine) onLine(i);
    await speak(lines[i].text, { rate, gender: gender[lines[i].speaker] });
    if (token !== speakToken) return false;
    await new Promise((r) => setTimeout(r, 350));
  }
  if (onLine) onLine(-1);
  return true;
}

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
