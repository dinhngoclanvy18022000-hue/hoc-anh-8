// Ôn tập ngắt quãng theo hệ thống Leitner 5 hộp.
// Khóa: 'w:<id thẻ từ>' cho từ vựng, 'q:<id câu hỏi>' cho câu làm sai.

import { state, save } from './store.js';
import { todayStr, addDays } from './util.js';
import { LEITNER_DAYS, MASTERED_BOX, QUESTION_RETIRE_BOX, REVIEW_LIMIT } from './config.js';

export function srsGet(key) {
  return state.srs[key] || null;
}

/** Thêm mục vào hộp 1. dueInDays = 0 nghĩa là ôn ngay hôm nay. */
export function srsAdd(key, dueInDays = 1) {
  const today = todayStr();
  if (!state.srs[key]) {
    state.srs[key] = { box: 1, due: addDays(today, dueInDays), added: today, reviews: 0, lapses: 0 };
    save();
  }
  return state.srs[key];
}

/**
 * Ghi kết quả một lượt ôn.
 * grade: 'again' (chưa nhớ / sai) → về hộp 1, ôn lại ngày mai
 *        'hard'  (hơi nhớ)        → giữ hộp, ôn lại theo khoảng của hộp hiện tại
 *        'good'  (nhớ / đúng)     → lên một hộp
 * Câu hỏi làm sai (khóa q:) lên đến hộp QUESTION_RETIRE_BOX thì được bỏ khỏi hàng ôn.
 */
export function srsReview(key, grade) {
  const today = todayStr();
  const item = state.srs[key] || srsAdd(key, 0);
  item.reviews++;
  item.last = today;
  if (grade === 'again') {
    item.box = 1;
    item.lapses++;
    item.due = addDays(today, 1);
  } else if (grade === 'hard') {
    item.due = addDays(today, LEITNER_DAYS[item.box - 1]);
  } else {
    item.box = Math.min(5, item.box + 1);
    item.due = addDays(today, LEITNER_DAYS[item.box - 1]);
  }
  if (key.startsWith('q:') && item.box >= QUESTION_RETIRE_BOX) delete state.srs[key];
  save();
  return item;
}

export function dueKeys(limit = REVIEW_LIMIT) {
  const today = todayStr();
  return Object.entries(state.srs)
    .filter(([, v]) => v.due <= today)
    .sort((a, b) => (a[1].due === b[1].due ? a[1].box - b[1].box : a[1].due < b[1].due ? -1 : 1))
    .slice(0, limit)
    .map(([k]) => k);
}

export function dueCount() {
  const today = todayStr();
  return Object.values(state.srs).filter((v) => v.due <= today).length;
}

export function isMastered(wordId) {
  const item = state.srs['w:' + wordId];
  return Boolean(item && item.box >= MASTERED_BOX);
}

/** Đếm số từ theo trạng thái: chưa học, đang học, đã thuộc. */
export function wordStats(wordIds) {
  let learning = 0;
  let mastered = 0;
  for (const id of wordIds) {
    const it = state.srs['w:' + id];
    if (!it) continue;
    if (it.box >= MASTERED_BOX) mastered++;
    else learning++;
  }
  return { total: wordIds.length, fresh: wordIds.length - learning - mastered, learning, mastered };
}
