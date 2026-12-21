// Chấm tự động. Các hàm ở đây không đụng tới giao diện để có thể kiểm thử riêng (tests/).

const OPTION_TYPES = new Set(['mcq', 'error_id', 'true_false', 'true_false_ng', 'odd_sound', 'odd_stress']);

export function isOptionType(q) {
  return OPTION_TYPES.has(q.type);
}

const CONTRACTIONS = [
  [/\bwon't\b/g, 'will not'],
  [/\bcan't\b/g, 'cannot'],
  [/\bcan not\b/g, 'cannot'],
  [/\bshan't\b/g, 'shall not'],
  [/\b(\w+)n't\b/g, '$1 not'],
  [/\bi'm\b/g, 'i am'],
  [/\b(you|we|they)'re\b/g, '$1 are'],
  [/\b(he|she|it|that|there|what|here)'s\b/g, '$1 is'],
  [/\b(\w+)'ll\b/g, '$1 will'],
  [/(^|\s)'ll\b/g, '$1will'],
  [/\b(i|you|we|they)'ve\b/g, '$1 have'],
  [/\b(i|you|he|she|we|they)'d\b/g, '$1 would'],
];

/** Chuẩn hóa câu trả lời trước khi so: chữ thường, bỏ dấu câu cuối, dấu phẩy, khoảng trắng thừa, viết tắt. */
export function normalize(s) {
  let t = String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”"]/g, '')
    .replace(/[–—]/g, '-')
    .trim();
  for (const [re, rep] of CONTRACTIONS) t = t.replace(re, rep);
  t = t
    .replace(/\s*-\s*/g, ' ')
    .replace(/[,;:!?]/g, ' ')
    .replace(/\.(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

const SUFFIXES = ['s', 'es', 'ed', 'd', 'ing', 'er', 'est', 'ly'];

/** Hai từ chỉ khác nhau ở đuôi ngữ pháp (go/goes, walk/walked): đó là lỗi ngữ pháp, không phải lỗi gõ. */
export function differsBySuffix(a, b) {
  for (const s of SUFFIXES) {
    if (a + s === b || b + s === a) return true;
  }
  return false;
}

/** Từ gõ gần đúng (sai 1 chữ cái) mà không phải khác đuôi ngữ pháp. */
export function isTypo(typed, expected) {
  if (expected.length < 5 || differsBySuffix(typed, expected)) return false;
  return levenshtein(typed, expected) === 1;
}

/**
 * Câu sai đúng một từ, và từ đó chỉ sai chính tả nhẹ (không phải khác đuôi ngữ pháp, không phải từ khác).
 * Trả về { typed, expected } hoặc null.
 */
export function sentenceTypo(typed, expected) {
  const a = typed.split(' ');
  const b = expected.split(' ');
  if (a.length !== b.length || b.length < 3) return null;
  let diff = null;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      if (diff) return null;
      diff = { typed: a[i], expected: b[i] };
    }
  }
  if (!diff) return null;
  return isTypo(diff.typed, diff.expected) && diff.expected.length >= 6 ? diff : null;
}

/** Đáp án đúng để hiển thị cho em. */
export function correctText(q) {
  if (q.answer.option) {
    const o = q.options.find((x) => x.id === q.answer.option);
    return o ? o.text : q.answer.option;
  }
  return q.answer.accepted[0];
}

/**
 * Chấm một câu.
 * answer: mã phương án (A–D) với câu trắc nghiệm; chuỗi với câu tự luận ngắn.
 * Kết quả: { ok, close, code, feedback_vi, correct, picked }
 *   ok: đúng hay sai; close: gần đúng (sai chính tả nhẹ);
 *   code: mã lỗi khi sai; feedback_vi: giải thích riêng cho câu trả lời của em (nếu có).
 */
export function grade(q, answer) {
  const correct = correctText(q);
  if (isOptionType(q)) {
    const picked = q.options.find((o) => o.id === answer);
    if (!picked) return { ok: false, empty: true, code: null, feedback_vi: 'Em chưa chọn đáp án.', correct };
    if (answer === q.answer.option) return { ok: true, correct, picked: picked.text };
    return { ok: false, code: picked.error_code || null, feedback_vi: picked.feedback_vi || '', correct, picked: picked.text };
  }
  const typed = normalize(answer);
  if (!typed) return { ok: false, empty: true, code: null, feedback_vi: 'Em chưa trả lời.', correct };
  const accepted = q.answer.accepted.map(normalize);
  if (accepted.includes(typed)) return { ok: true, correct };
  for (const w of q.common_wrong || []) {
    if (normalize(w.text) === typed) return { ok: false, code: w.error_code, feedback_vi: w.feedback_vi, correct };
  }
  const singleWord = accepted.every((a) => !a.includes(' '));
  if (singleWord) {
    for (const a of accepted) {
      if (isTypo(typed, a)) {
        return { ok: false, close: true, code: 'V-SPELL', feedback_vi: `Gần đúng rồi, nhưng sai chính tả: đúng là "${a}".`, correct };
      }
    }
  } else {
    for (const a of accepted) {
      const t = sentenceTypo(typed, a);
      if (t) {
        return { ok: true, close: true, feedback_vi: `Đúng, nhưng chú ý chính tả: "${t.expected}" (em viết "${t.typed}").`, correct };
      }
    }
  }
  return { ok: false, code: q.error_code || null, feedback_vi: '', correct };
}

// ---------- So sánh từng từ (chép chính tả, luyện nói) ----------

export function tokens(text) {
  return normalize(text)
    .replace(/[^a-z0-9' ]/g, ' ')
    .split(' ')
    .filter(Boolean);
}

/** Các từ của câu gốc, giữ chữ hoa để hiển thị (nếu số từ khớp với bản đã chuẩn hóa). */
function displayWords(text, count) {
  const words = String(text).replace(/[–—-]/g, ' ').replace(/[^A-Za-zÀ-ỹ0-9'’\s]/g, ' ').split(/\s+/).filter(Boolean);
  return words.length === count ? words : null;
}

/** Bảng LCS để căn hai dãy từ. */
function align(target, heard) {
  const m = target.length;
  const n = heard.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = target[i] === heard[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < m) {
    if (j < n && target[i] === heard[j]) {
      pairs.push({ word: target[i], status: 'ok' });
      i++; j++;
    } else if (j < n && dp[i][j + 1] >= dp[i + 1][j]) {
      // từ thừa trong bản nghe được; nếu ngay sau là từ đích bị thiếu thì gắn vào đó
      if (dp[i][j + 1] === dp[i + 1][j] && i < m) {
        pairs.push({ word: target[i], status: 'sub', heard: heard[j] });
        i++; j++;
      } else {
        j++;
      }
    } else {
      pairs.push({ word: target[i], status: 'miss' });
      i++;
    }
  }
  return pairs;
}

/**
 * Chấm chép chính tả: trả về từng từ với trạng thái ok / close / miss và mã lỗi.
 * L-ENDING: thiếu hoặc thừa đuôi -s, -ed; V-SPELL: sai 1 chữ cái; L-DETAIL: nghe sai hoặc bỏ sót.
 */
export function compareDictation(target, typed) {
  const pairs = align(tokens(target), tokens(typed));
  const shown = displayWords(target, pairs.length);
  pairs.forEach((p, i) => { p.word = shown ? shown[i] : p.word; p.key = tokens(p.word)[0] || p.word; });
  const codes = new Set();
  let okCount = 0;
  const out = pairs.map((p) => {
    if (p.status === 'ok') { okCount++; return { word: p.word, status: 'ok' }; }
    if (p.status === 'sub') {
      if (differsBySuffix(p.heard, p.key)) { codes.add('L-ENDING'); return { word: p.word, status: 'close', typed: p.heard, code: 'L-ENDING' }; }
      if (levenshtein(p.heard, p.key) <= 1 && p.key.length > 3) { codes.add('V-SPELL'); return { word: p.word, status: 'close', typed: p.heard, code: 'V-SPELL' }; }
      codes.add('L-DETAIL');
      return { word: p.word, status: 'miss', typed: p.heard, code: 'L-DETAIL' };
    }
    codes.add('L-DETAIL');
    return { word: p.word, status: 'miss', code: 'L-DETAIL' };
  });
  return { words: out, score: pairs.length ? okCount / pairs.length : 0, ok: okCount === pairs.length, codes: [...codes] };
}

const CLUSTERS = ['br', 'pr', 'bl', 'pl', 'cr', 'gr', 'tr', 'dr', 'fr', 'str', 'spr', 'st', 'sp', 'sk', 'sl', 'sn', 'cl', 'gl', 'fl'];

/**
 * So câu mẫu với văn bản máy nhận dạng được khi em nói.
 * Mỗi từ: ok (máy nghe đúng), close (máy nghe ra từ gần giống), miss (không nghe ra).
 * Khi đoán được nguyên nhân thì gắn mã gợi ý: P-END (mất âm cuối), P-CLUSTER (mất phụ âm đầu cụm), P-TH.
 */
export function compareSpeech(target, heardText) {
  const pairs = align(tokens(target), tokens(heardText));
  const shown = displayWords(target, pairs.length);
  let okCount = 0;
  const words = pairs.map((p, i) => {
    const show = shown ? shown[i] : p.word;
    if (p.status === 'ok') { okCount++; return { word: show, status: 'ok' }; }
    const w = p.word;
    const heard = p.heard || '';
    let code = null;
    if (heard) {
      if (differsBySuffix(heard, w) || (w.endsWith('t') && heard === w.slice(0, -1)) || (w.endsWith('st') && heard === w.slice(0, -2))) code = 'P-END';
      else if (CLUSTERS.some((c) => w.startsWith(c) && heard === w.slice(1))) code = 'P-CLUSTER';
      else if (w.includes('th') && (heard === w.replace('th', 't') || heard === w.replace('th', 'd'))) code = 'P-TH';
      const close = code || levenshtein(heard, w) <= Math.max(1, Math.floor(w.length / 3));
      return { word: show, status: close ? 'close' : 'miss', heard, code };
    }
    return { word: show, status: 'miss', code: null };
  });
  return { words, score: pairs.length ? okCount / pairs.length : 0 };
}

/** Điểm thang 10, làm tròn 0,25 như cách chấm trên lớp. */
export function toTen(correct, total) {
  if (!total) return 0;
  return Math.round((correct / total) * 40) / 4;
}
