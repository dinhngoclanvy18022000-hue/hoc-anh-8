// Chạy buổi học 30 phút: Ôn đến hạn → các hoạt động của buổi → Tổng kết → Hoàn thành.

import { h, clear, icon } from '../util.js';
import { state, save } from '../store.js';
import { loadUnit, loadAllUnits, loadAllExams } from '../content.js';
import { go } from '../nav.js';
import { todayRun, nextSession, completeSession, markDone } from '../plan.js';
import { dueKeys } from '../srs.js';
import { currentStreak } from '../progress.js';
import { describeBlocks } from './today.js';
import * as vocab from './vocab.js';
import * as reading from './reading.js';
import * as listening from './listening.js';
import * as grammar from './grammar.js';
import * as speaking from './speaking.js';
import * as writing from './writing.js';
import * as practice from './practice.js';
import * as exams from './exams.js';
import * as progress from './progress.js';

const BLOCK_NAMES = {
  vocab_learn: 'Từ vựng', reading: 'Bài đọc', listening: 'Bài nghe', grammar: 'Ngữ pháp', pron: 'Phát âm',
  practice: 'Luyện tập', speaking: 'Nói', writing: 'Viết', unit_test: 'Kiểm tra', errors_review: 'Sổ lỗi',
};

export async function render(main, params) {
  const unit = await loadUnit(state.settings.currentUnit);
  await loadAllUnits();
  await loadAllExams();
  let run = todayRun(unit);
  if (params[0] === 'tiep' && run.finished) {
    const s = nextSession(unit);
    if (!s) { go('hom-nay'); return; }
    state.today = { ...run, n: s.n, step: 'main', blockIndex: 0, finished: false, started: Date.now() };
    run = state.today;
    save();
    history.replaceState(null, '', '#/buoi');
  }
  const session = unit.sessions.find((s) => s.n === run.n);
  if (!session) { go('hom-nay'); return; }

  const page = h('div', { class: 'page' });
  const stepper = h('div', { class: 'stepper', 'aria-label': 'Các bước của buổi học' });
  const area = h('div', { class: 'stack lg' });
  const skip = h('div', { class: 'row' });
  page.append(
    h('header', { class: 'row between' },
      h('div', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} · Buổi ${session.n}/${unit.sessions.length}`), h('h1', {}, session.title_vi)),
      h('a', { class: 'btn small', href: '#/hom-nay' }, icon('back', 16), 'Về Hôm nay')),
    stepper, area, skip);
  main.appendChild(page);

  function drawStepper() {
    clear(stepper);
    const items = [['review', 'Ôn đến hạn'], ...session.blocks.map((b, i) => [`main${i}`, BLOCK_NAMES[b.kind]]), ['wrapup', 'Tổng kết']];
    const pos = run.step === 'review' ? 0 : run.step === 'main' ? 1 + run.blockIndex : run.step === 'wrapup' ? items.length - 1 : items.length;
    items.forEach(([, label], i) => stepper.appendChild(h('span', { class: `s${i < pos ? ' done' : i === pos ? ' on' : ''}` }, `${i + 1}. ${label}`)));
  }

  function advance(mutate) {
    mutate();
    save();
    window.scrollTo(0, 0);
    step();
  }

  function step() {
    drawStepper();
    clear(area);
    clear(skip);
    if (run.step === 'review') {
      const keys = dueKeys();
      if (!keys.length) { run.step = 'main'; save(); step(); return; }
      area.appendChild(h('p', { class: 'muted' }, `Ôn ${keys.length} lượt đến hạn: từ vựng đã học và câu em từng làm sai.`));
      const box = h('div', { class: 'stack' });
      area.appendChild(box);
      practice.runReview(box, () => advance(() => { run.step = 'main'; }), keys);
      skipLink(() => { run.step = 'main'; });
    } else if (run.step === 'main') {
      const block = session.blocks[run.blockIndex];
      if (!block) { run.step = 'wrapup'; save(); step(); return; }
      const box = h('div', { class: 'stack lg' });
      area.appendChild(box);
      const done = () => advance(() => {
        markDone(unit.unit, block.kind, block.id || block.part || block.set);
        run.blockIndex++;
        if (run.blockIndex >= session.blocks.length) run.step = 'wrapup';
      });
      runBlock(box, unit, block, done);
      skipLink(() => { run.blockIndex++; if (run.blockIndex >= session.blocks.length) run.step = 'wrapup'; });
    } else if (run.step === 'wrapup') {
      const box = h('div', { class: 'stack' });
      area.appendChild(box);
      practice.runWrapup(box, unit, session, () => advance(() => {
        completeSession(unit.unit, session.n);
        run.step = 'done';
      }));
    } else {
      const next = nextSession(unit);
      area.appendChild(h('section', { class: 'card' },
        h('div', { class: 'celebrate' },
          h('span', { style: 'color:var(--ok)' }, icon('check', 48, { width: 2.4 })),
          h('h2', {}, 'Hoàn thành buổi học!'),
          h('div', { class: 'row', style: 'justify-content:center' },
            h('span', { class: 'pill fire' }, icon('fire', 18), `Chuỗi ${currentStreak()} ngày`),
            h('span', { class: 'pill star' }, icon('star', 18), `${state.profile.xp} điểm kinh nghiệm`)),
          next ? h('p', { class: 'muted' }, `Buổi tới: ${next.title_vi} – ${describeBlocks(next, unit)}.`) : h('p', { class: 'muted' }, `Em đã học xong cả 10 buổi của Unit ${unit.unit}!`)),
        h('div', { class: 'row', style: 'justify-content:center' }, h('a', { class: 'btn primary big', href: '#/hom-nay' }, 'Về trang Hôm nay'))));
    }
  }

  function skipLink(mutate) {
    skip.appendChild(h('button', { class: 'linkbtn small', type: 'button', onclick: () => {
      if (skip.dataset.confirm) { delete skip.dataset.confirm; advance(mutate); return; }
      skip.dataset.confirm = '1';
      skip.lastChild.textContent = 'Bấm lần nữa để bỏ qua phần này (không được tính là đã học).';
    } }, 'Bỏ qua phần này'));
  }

  step();
}

/** Chạy một hoạt động của buổi học trong khung box, gọi onDone khi xong. */
export function runBlock(box, unit, block, onDone) {
  switch (block.kind) {
    case 'vocab_learn': return vocab.runLearn(box, unit, block.part, onDone);
    case 'reading': return reading.runPassage(box, unit, block.id, onDone);
    case 'listening': return listening.runPassage(box, unit, block.id, onDone);
    case 'grammar': return grammar.runLesson(box, unit, block.id, onDone);
    case 'pron': return speaking.runPron(box, unit, onDone);
    case 'practice': return practice.runSet(box, unit, block.set, block.title_vi, onDone);
    case 'speaking': return speaking.runTask(box, unit, block.id, onDone);
    case 'writing': return writing.runTask(box, unit, block.id, onDone);
    case 'unit_test': return exams.runUnitTest(box, unit, onDone);
    case 'errors_review': return progress.runReviewBlock(box, onDone);
    default: onDone();
  }
  return null;
}
