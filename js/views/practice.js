// Luyện tập: ôn đến hạn, luyện theo mã lỗi, luyện theo bộ câu, tổng kết buổi học.
// Đường dẫn: #/luyen/on · #/luyen/ma/G-SVA · #/luyen/bo/WORD_FORM

import { h, icon, shuffle, sample } from '../util.js';
import { state } from '../store.js';
import { loadUnit, getUnit, findWord, findQuestion, errorCode, allPracticeQuestions, loadAllUnits, loadAllExams } from '../content.js';
import { go } from '../nav.js';
import { runPlayer } from '../player.js';
import { dueKeys, srsReview } from '../srs.js';
import { questionsForCode } from '../progress.js';
import { reviewQuestion, meaningQuestion } from '../vocabgen.js';
import { FOCUS_GOAL } from '../config.js';

export async function render(main, params) {
  const page = h('div', { class: 'page page-narrow' });
  main.appendChild(page);
  const box = h('div', { class: 'stack lg' });
  const kind = params[0];
  await loadAllUnits();
  await loadAllExams();
  if (kind === 'on') {
    page.append(head('Ôn đến hạn', 'Từ vựng và câu em từng làm sai, đến hạn ôn hôm nay.'), box);
    const keys = dueKeys(30);
    if (!keys.length) { box.appendChild(h('div', { class: 'empty' }, 'Hôm nay không còn gì đến hạn ôn. Giỏi lắm!')); return; }
    runReview(box, () => go('hom-nay'), keys);
  } else if (kind === 'ma' && params[1]) {
    const code = params[1];
    const info = errorCode(code);
    page.append(head(`Luyện lỗi ${code}: ${info.name_vi}`, info.explain_vi), box);
    if (info.wrong) {
      box.appendChild(h('div', { class: 'card soft tight' },
        h('span', {}, h('span', { class: 'tag-bad' }, 'Sai'), ' ', h('span', { lang: 'en' }, info.wrong)),
        h('span', {}, h('span', { class: 'tag-ok' }, 'Đúng'), ' ', h('span', { lang: 'en' }, info.right))));
    }
    const qs = questionsForCode(code, FOCUS_GOAL.questions);
    const area = h('div', { class: 'stack' });
    box.appendChild(area);
    if (!qs.length) { area.appendChild(h('div', { class: 'empty' }, 'Ngân hàng câu hỏi hiện chưa có câu luyện cho mã lỗi này. Chị có thể nhờ Claude soạn thêm khi làm unit sau.')); return; }
    runPlayer(area, { questions: qs, title: `Mục tiêu: đúng ${FOCUS_GOAL.target}/${qs.length}`, src: 'focus', onFinish: () => go('so-loi') });
  } else if (kind === 'bo' && params[1]) {
    const unit = await loadUnit(state.settings.currentUnit);
    page.append(head(setTitle(params[1]), `Unit ${unit.unit} – ${unit.title}`), box);
    runSet(box, unit, params[1], setTitle(params[1]), () => history.back());
  } else {
    go('cac-phong');
  }
}

function head(title, sub) {
  return h('header', { class: 'page-head' }, h('h1', {}, title), sub ? h('span', { class: 'sub' }, sub) : null);
}

function setTitle(name) {
  return { WORD_FORM: 'Luyện dạng từ', WRITE: 'Viết câu', PRON: 'Luyện phát âm', HABIT: 'Cụm in the habit of' }[name] || name;
}

/** Ôn các mục đến hạn trong hệ thống Leitner. */
export function runReview(box, onDone, keys = dueKeys()) {
  const pool = [...new Set(keys.map((k) => (k.startsWith('w:') ? findWord(k.slice(2)) : null)).filter(Boolean).map((c) => c.unit))]
    .flatMap((u) => allWordsOfUnit(u));
  const items = [];
  const used = new Set(keys.filter((k) => k.startsWith('q:')).map((k) => k.slice(2)));
  for (const key of keys) {
    if (key.startsWith('w:')) {
      const card = findWord(key.slice(2));
      if (card) items.push({ key, q: reviewQuestion(card, pool.length > 4 ? pool : allWordsOfUnit(card.unit)) });
      else delete state.srs[key];
    } else {
      const q = findQuestion(key.slice(2));
      if (q) items.push({ key, q: variantOf(q, used) });
      else delete state.srs[key];
    }
  }
  if (!items.length) { onDone(); return; }
  const byId = new Map(items.map((it) => [it.q.id, it.key]));
  runPlayer(box, {
    questions: items.map((it) => it.q),
    title: 'Ôn đến hạn',
    src: 'review',
    similar: false,
    onAnswer: (q, res) => { const key = byId.get(q.id); if (key) srsReview(key, res.ok ? 'good' : 'again'); },
    onFinish: onDone,
    doneLabel: 'Tiếp tục',
  });
}

function allWordsOfUnit(n) {
  const unit = getUnit(n);
  return unit ? unit.vocab : [];
}

/** Câu ôn lại: ưu tiên một câu khác cùng chủ điểm và dạng bài để em không thuộc lòng đáp án. */
function variantOf(q, used = new Set()) {
  const options = allPracticeQuestions().filter((x) => !used.has(x.id) && x.topic === q.topic && x.type === q.type && !x.passage_id);
  const pick = options.length ? shuffle(options)[0] : q;
  used.add(pick.id);
  return pick;
}

/** Luyện một bộ câu có sẵn trong unit (ví dụ WORD_FORM, WRITE, G-FUT:practice). */
export function runSet(box, unit, setName, title, onDone) {
  const ids = unit.sets[setName] || [];
  const qs = shuffle(ids.map((id) => unit.questionById[id]).filter(Boolean));
  runPlayer(box, { questions: qs, title: title || setName, src: 'practice', onFinish: onDone, doneLabel: 'Tiếp tục' });
}

/** 3 câu tổng kết lấy từ nội dung hôm nay. */
export function runWrapup(box, unit, session, onDone) {
  const pool = [];
  for (const b of session.blocks) {
    if (b.kind === 'vocab_learn') {
      const part = unit.parts.find((p) => p.id === b.part);
      for (const id of sample(part.words, 2)) pool.push(meaningQuestion(unit.vocabById[id], unit.vocab));
    } else if (b.kind === 'grammar') {
      for (const id of sample(unit.sets[`${b.id}:practice`] || [], 2)) pool.push(unit.questionById[id]);
    } else if (b.kind === 'reading' || b.kind === 'listening') {
      for (const id of sample(unit.passageById[b.id].question_ids, 1)) pool.push(unit.questionById[id]);
    } else if (b.kind === 'practice' || b.kind === 'pron') {
      const set = b.kind === 'pron' ? 'PRON' : b.set;
      for (const id of sample(unit.sets[set] || [], 1)) pool.push(unit.questionById[id]);
    }
  }
  const qs = sample(pool.filter((q) => q && !q.test), 3);
  if (!qs.length) { onDone(); return; }
  box.appendChild(h('p', { class: 'muted' }, '3 câu kiểm tra nhanh về bài hôm nay.'));
  const area = h('div', { class: 'stack' });
  box.appendChild(area);
  runPlayer(area, { questions: qs, title: 'Tổng kết', src: 'wrapup', similar: false, onFinish: onDone, doneLabel: 'Hoàn thành buổi học' });
}

export function practiceLink(code) {
  return h('a', { class: 'btn small soft', href: `#/luyen/ma/${code}` }, icon('replay', 16), 'Luyện 10 câu');
}
