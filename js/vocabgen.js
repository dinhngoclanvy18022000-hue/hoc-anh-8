// Tự tạo câu luyện từ vựng từ thẻ từ (không cần soạn tay):
// chọn nghĩa, chọn từ theo nghĩa, nghe rồi chọn, gõ từ theo nghĩa, điền từ vào câu ví dụ.

import { shuffle, sample, escapeRegExp } from './util.js';

const LETTERS = ['A', 'B', 'C', 'D'];

function optionsFrom(correctText, distractors, feedbackFor, code) {
  const items = shuffle([{ text: correctText, right: true }, ...distractors.map((d) => ({ text: d.text, word: d.word }))]);
  const options = items.map((it, i) => (it.right
    ? { id: LETTERS[i], text: it.text }
    : { id: LETTERS[i], text: it.text, error_code: code, feedback_vi: feedbackFor(it) }));
  return { options, answer: { option: LETTERS[items.findIndex((x) => x.right)] } };
}

function others(card, pool, n) {
  const words = new Set([card.word.toLowerCase()]);
  const meanings = new Set([card.meaning_vi[0]]);
  const out = [];
  for (const c of shuffle(pool)) {
    if (c.id === card.id || words.has(c.word.toLowerCase()) || meanings.has(c.meaning_vi[0])) continue;
    words.add(c.word.toLowerCase());
    meanings.add(c.meaning_vi[0]);
    out.push(c);
    if (out.length === n) break;
  }
  return out;
}

function base(card, kind) {
  return { id: `GEN-${kind}-${card.id}`, gen: true, word_id: card.id, unit: card.unit, skill: 'vocab', topic: `V-U${String(card.unit).padStart(2, '0')}`, difficulty: 1, lesson_ref: card.id };
}

export function meaningQuestion(card, pool) {
  const ds = others(card, pool, 3);
  return {
    ...base(card, 'MEAN'),
    type: 'mcq',
    prompt: `Chọn nghĩa đúng của: **${card.word}**`,
    ...optionsFrom(card.meaning_vi[0], ds.map((d) => ({ text: d.meaning_vi[0], word: d.word })), (it) => `"${it.text}" là nghĩa của ${it.word}.`, 'V-MEAN'),
    explanation_vi: `${card.word} (${card.pos.join(', ')}) = ${card.meaning_vi.join('; ')}.`,
  };
}

export function wordQuestion(card, pool) {
  const ds = others(card, pool, 3);
  return {
    ...base(card, 'WORD'),
    type: 'mcq',
    prompt: `Từ nào có nghĩa "${card.meaning_vi[0]}"?`,
    ...optionsFrom(card.word, ds.map((d) => ({ text: d.word, word: d.meaning_vi[0] })), (it) => `${it.text} nghĩa là "${it.word}".`, 'V-MEAN'),
    explanation_vi: `${card.word} = ${card.meaning_vi.join('; ')}.`,
  };
}

export function listenQuestion(card, pool) {
  const ds = others(card, pool, 3);
  return {
    ...base(card, 'LISTEN'),
    type: 'mcq',
    audio: card.word,
    prompt: 'Nghe rồi chọn từ em nghe được.',
    ...optionsFrom(card.word, ds.map((d) => ({ text: d.word, word: d.meaning_vi[0] })), (it) => `Em chọn ${it.text} (${it.word}). Từ vừa đọc là ${card.word}.`, 'L-DETAIL'),
    explanation_vi: `Từ vừa đọc: ${card.word} ${card.ipa.uk} – ${card.meaning_vi[0]}.`,
  };
}

export function spellQuestion(card) {
  return {
    ...base(card, 'SPELL'),
    type: 'gap_fill',
    prompt: `Gõ từ tiếng Anh có nghĩa: "${card.meaning_vi[0]}" (${card.pos.join(', ')}). Từ bắt đầu bằng "${card.word[0]}".`,
    answer: { accepted: [card.word] },
    error_code: 'V-SPELL',
    explanation_vi: `${card.word} ${card.ipa.uk}.`,
  };
}

/** Điền từ vào câu ví dụ: chỉ tạo được khi câu chứa đúng nguyên dạng từ. */
export function gapQuestion(card) {
  for (const ex of shuffle(card.examples)) {
    const re = new RegExp(`\\b${escapeRegExp(card.word)}\\b`, 'i');
    const m = ex.en.match(re);
    if (m) {
      return {
        ...base(card, 'GAP'),
        type: 'gap_fill',
        prompt: `${ex.en.replace(new RegExp(re.source, 'gi'), '______')}\n(${ex.vi})`,
        answer: { accepted: [m[0]] },
        error_code: 'V-MEAN',
        explanation_vi: `${ex.en}`,
      };
    }
  }
  return null;
}

/** Bộ câu luyện cho một nhóm từ: mỗi từ 1–2 câu, đủ các dạng. */
export function practiceSet(cards, pool, perWord = 2) {
  const makers = [meaningQuestion, wordQuestion, listenQuestion, (c) => gapQuestion(c) || spellQuestion(c), spellQuestion];
  const out = [];
  cards.forEach((card, i) => {
    const kinds = sample([0, 1, 2, 3, 4], perWord).sort();
    if (!kinds.includes(3) && i % 2 === 0) kinds[kinds.length - 1] = 3;
    for (const k of kinds) {
      const q = makers[k](card, pool);
      if (q && !out.some((x) => x.id === q.id)) out.push(q);
    }
  });
  return shuffle(out);
}

/** Một câu ôn cho từ đến hạn (ngẫu nhiên giữa chọn nghĩa, nghe, gõ từ, điền câu). */
export function reviewQuestion(card, pool) {
  const makers = [meaningQuestion, listenQuestion, spellQuestion, (c) => gapQuestion(c) || wordQuestion(c, pool), wordQuestion];
  return makers[Math.floor(Math.random() * makers.length)](card, pool);
}
