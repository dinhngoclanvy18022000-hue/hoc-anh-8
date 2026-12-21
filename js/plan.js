// Lập kế hoạch buổi học 30 phút: ôn đến hạn → bài chính (theo lịch 10 buổi của unit) → tổng kết.

import { state, save } from './store.js';
import { todayStr, daysBetween } from './util.js';
import { XP } from './config.js';
import { dueCount } from './srs.js';
import { addXp, markStudyDay } from './progress.js';

export function unitProgress(n) {
  n = Number(n);
  if (!state.units[n]) {
    state.units[n] = { sessionsDone: [], parts: {}, passages: {}, grammar: {}, speaking: {}, writing: {}, practice: {}, test: null };
  }
  return state.units[n];
}

export function nextSession(unit) {
  const done = unitProgress(unit.unit).sessionsDone;
  return unit.sessions.find((s) => !done.includes(s.n)) || null;
}

/** Trạng thái buổi học hôm nay (lưu lại để em có thể học tiếp nếu tắt app giữa chừng). */
export function todayRun(unit) {
  const today = todayStr();
  if (state.today && state.today.date === today && state.today.unit === unit.unit) return state.today;
  const s = nextSession(unit);
  state.today = {
    date: today,
    unit: unit.unit,
    n: s ? s.n : null,
    step: 'review',
    blockIndex: 0,
    finished: false,
    started: Date.now(),
  };
  save();
  return state.today;
}

export function blockKey(block) {
  return [block.kind, block.id || block.part || block.set || ''].join(':');
}

/** Đánh dấu xong một hoạt động (dùng chung cho cả khi học trong buổi và khi em tự vào phòng). */
export function markDone(unitNo, kind, id, data = true) {
  const p = unitProgress(unitNo);
  const map = { vocab_learn: 'parts', reading: 'passages', listening: 'passages', grammar: 'grammar', speaking: 'speaking', writing: 'writing', practice: 'practice', pron: 'practice' };
  const bucket = map[kind];
  if (bucket) {
    p[bucket][id || kind] = data;
    save();
  }
}

export function isDone(unitNo, kind, id) {
  const p = unitProgress(unitNo);
  const map = { vocab_learn: 'parts', reading: 'passages', listening: 'passages', grammar: 'grammar', speaking: 'speaking', writing: 'writing', practice: 'practice', pron: 'practice' };
  return Boolean(map[kind] && p[map[kind]][id || kind]);
}

export function completeSession(unitNo, n) {
  const p = unitProgress(unitNo);
  if (n && !p.sessionsDone.includes(n)) p.sessionsDone.push(n);
  const d = todayStr();
  state.days[d] = state.days[d] || { minutes: 0, sessions: 0 };
  state.days[d].sessions++;
  addXp(XP.session);
  const streak = markStudyDay();
  if (state.today) state.today.finished = true;
  save();
  return streak;
}

/** Số ngày còn lại tới ngày thi (null nếu chị chưa nhập ngày thi). */
export function daysToExam() {
  if (!state.settings.examDate) return null;
  return daysBetween(todayStr(), state.settings.examDate);
}

export function reviewCountToday() {
  return dueCount();
}
