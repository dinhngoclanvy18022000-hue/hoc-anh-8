// Ghi lại kết quả làm bài, tính điểm năng lực, Sổ lỗi, chuỗi ngày và điểm kinh nghiệm.

import { state, save } from './store.js';
import { todayStr, addDays, daysBetween, weekStart, shuffle } from './util.js';
import { XP, MASTERY_WEIGHT, PRIORITY, SKILL_ORDER } from './config.js';
import { srsAdd } from './srs.js';
import { errorCode, allPracticeQuestions } from './content.js';

/**
 * Ghi một lượt trả lời.
 * src: nơi làm bài (practice, review, reading, exam, test, cham …) để thống kê.
 */
export function recordAttempt(q, res, src = 'practice') {
  const a = {
    t: Date.now(),
    d: todayStr(),
    qid: q.id,
    ok: Boolean(res.ok),
    skill: q.skill,
    topic: q.topic,
    src,
  };
  if (!res.ok && res.code) a.code = res.code;
  state.attempts.push(a);
  if (res.ok) addXp(XP.correct);
  else if (!q.gen && !q.test && src !== 'exam' && src !== 'test') srsAdd('q:' + q.id, 1);
  save();
  return a;
}

/** Ghi lỗi do chị chấm (bài viết, bài nói) vào Sổ lỗi. */
export function recordGradedErrors(result) {
  const skill = result.kind === 'noi' ? 'speaking' : 'writing';
  for (const e of result.errors) {
    state.attempts.push({ t: Date.now(), d: todayStr(), qid: result.submission, ok: false, skill, topic: 'GRADED', src: 'cham', code: e.code });
  }
  updateMastery([`skill:${skill}`], result.total * 10);
  save();
}

/**
 * Cập nhật điểm năng lực sau một lượt làm bài.
 * items: [{ skill, topic, ok }]. Với mỗi kỹ năng và chủ điểm: K = % câu đúng của lượt này,
 * M_mới = 0,7 × M_cũ + 0,3 × K (lần đầu: M = K).
 */
export function commitBatch(items) {
  const groups = {};
  for (const it of items) {
    for (const key of [`skill:${it.skill}`, `topic:${it.topic}`]) {
      groups[key] = groups[key] || { ok: 0, n: 0 };
      groups[key].n++;
      if (it.ok) groups[key].ok++;
    }
  }
  for (const [key, g] of Object.entries(groups)) updateMastery([key], (g.ok / g.n) * 100);
  save();
}

function updateMastery(keys, k) {
  const week = weekStart(todayStr());
  for (const key of keys) {
    const m = state.mastery[key] || { score: null, n: 0, hist: {} };
    m.score = m.score === null ? k : (1 - MASTERY_WEIGHT) * m.score + MASTERY_WEIGHT * k;
    m.score = Math.round(m.score * 10) / 10;
    m.n++;
    m.hist[week] = m.score;
    state.mastery[key] = m;
  }
}

export function masteryScore(key) {
  const m = state.mastery[key];
  return m && m.score !== null ? Math.round(m.score) : null;
}

/** Điểm năng lực tuần trước, để hiện mũi tên tăng giảm. */
export function masteryLastWeek(key) {
  const m = state.mastery[key];
  if (!m) return null;
  const thisWeek = weekStart(todayStr());
  const weeks = Object.keys(m.hist).filter((w) => w < thisWeek).sort();
  return weeks.length ? Math.round(m.hist[weeks[weeks.length - 1]]) : null;
}

// ---------- Sổ lỗi ----------

/**
 * Bảng lỗi trong cửa sổ 14 ngày, xếp theo mức ưu tiên P = n14 × r × e.
 * r = 1,5 nếu lỗi gặp trong 3 ngày gần nhất; e = trọng số trong đề (1 hoặc 1,5).
 */
export function errorTable(days = PRIORITY.windowDays) {
  const today = todayStr();
  const from = addDays(today, -(days - 1));
  const mid = addDays(today, -6);
  const prevFrom = addDays(today, -13);
  const rows = {};
  for (const a of state.attempts) {
    if (a.ok || !a.code) continue;
    const r = rows[a.code] || { code: a.code, n: 0, last: null, lastSrc: null, week: 0, prevWeek: 0, older: 0 };
    if (a.d >= from) {
      r.n++;
      if (!r.last || a.d >= r.last) { r.last = a.d; r.lastSrc = a.src; }
    }
    if (a.d >= mid) r.week++;
    else if (a.d >= prevFrom) r.prevWeek++;
    else r.older++;
    rows[a.code] = r;
  }
  return Object.values(rows)
    .filter((r) => r.n > 0)
    .map((r) => {
      const info = errorCode(r.code);
      const recent = r.last && daysBetween(r.last, today) < PRIORITY.recentDays ? PRIORITY.recentFactor : 1;
      const e = info.exam_weight || 1;
      let trend = 'same';
      if (r.prevWeek === 0 && r.older === 0) trend = 'new';
      else if (r.week > r.prevWeek) trend = 'up';
      else if (r.week < r.prevWeek) trend = 'down';
      return { ...r, info, priority: r.n * recent * e, trend };
    })
    .sort((a, b) => b.priority - a.priority || b.n - a.n);
}

export function weeklyFocus() {
  return errorTable().slice(0, 3);
}

/** Chọn câu luyện cho một mã lỗi: câu có phương án sai hoặc lỗi hay gặp mang mã đó. */
export function questionsForCode(code, n = 10) {
  const recentOk = new Set(state.attempts.filter((a) => a.ok && daysBetween(a.d, todayStr()) < 7).map((a) => a.qid));
  const pool = allPracticeQuestions().filter((q) => {
    if (q.error_code === code) return true;
    if ((q.options || []).some((o) => o.error_code === code)) return true;
    return (q.common_wrong || []).some((w) => w.error_code === code);
  });
  const fresh = shuffle(pool.filter((q) => !recentOk.has(q.id)));
  const seen = shuffle(pool.filter((q) => recentOk.has(q.id)));
  return [...fresh, ...seen].slice(0, n);
}

// ---------- Điểm kinh nghiệm, chuỗi ngày, thời gian học ----------

export function addXp(n) {
  state.profile.xp += n;
  save();
}

/** Gọi khi em hoàn thành một buổi học. Mỗi tuần có 1 ngày "đóng băng" chuỗi. */
export function markStudyDay() {
  const today = todayStr();
  const p = state.profile;
  if (p.lastStudyDay === today) return p.streak;
  if (!p.lastStudyDay) p.streak = 1;
  else {
    const gap = daysBetween(p.lastStudyDay, today);
    const week = weekStart(today);
    if (gap === 1) p.streak++;
    else if (gap === 2 && p.freezeWeek !== week) { p.streak++; p.freezeWeek = week; }
    else p.streak = 1;
  }
  p.lastStudyDay = today;
  save();
  return p.streak;
}

/** Chuỗi ngày hiển thị: nếu đã lỡ quá 1 ngày (và không còn ngày đóng băng) thì về 0. */
export function currentStreak() {
  const p = state.profile;
  if (!p.lastStudyDay) return 0;
  const gap = daysBetween(p.lastStudyDay, todayStr());
  if (gap <= 1) return p.streak;
  if (gap === 2 && p.freezeWeek !== weekStart(todayStr())) return p.streak;
  return 0;
}

export function addMinutes(min) {
  const d = todayStr();
  state.days[d] = state.days[d] || { minutes: 0, sessions: 0 };
  state.days[d].minutes = Math.round((state.days[d].minutes + min) * 10) / 10;
  save();
}

export function minutesToday() {
  const d = state.days[todayStr()];
  return d ? d.minutes : 0;
}

// ---------- Thống kê theo tuần ----------

/** Tóm tắt tuần: offset 0 = tuần này (từ thứ Hai), 1 = tuần trước. */
export function weekSummary(offset = 0) {
  const start = addDays(weekStart(todayStr()), -7 * offset);
  const end = addDays(start, 6);
  let minutes = 0;
  let sessions = 0;
  let studyDays = 0;
  for (const [d, v] of Object.entries(state.days)) {
    if (d >= start && d <= end) {
      minutes += v.minutes || 0;
      sessions += v.sessions || 0;
      if ((v.minutes || 0) > 0 || (v.sessions || 0) > 0) studyDays++;
    }
  }
  const bySkill = {};
  for (const s of SKILL_ORDER) bySkill[s] = { ok: 0, n: 0 };
  for (const a of state.attempts) {
    if (a.d < start || a.d > end || a.src === 'cham') continue;
    if (!bySkill[a.skill]) continue;
    bySkill[a.skill].n++;
    if (a.ok) bySkill[a.skill].ok++;
  }
  return { start, end, minutes: Math.round(minutes), sessions, studyDays, bySkill };
}
