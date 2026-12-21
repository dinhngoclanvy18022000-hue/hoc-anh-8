// Trình làm bài từng câu một, có nhận xét ngay (dùng cho luyện tập, ôn tập).

import { h, clear, icon, pct } from './util.js';
import { renderPrompt, renderInput, renderFeedback, checkAndLock } from './widgets.js';
import { recordAttempt, commitBatch, questionsForCode } from './progress.js';
import { findPassage } from './content.js';
import { speakLines, stopSpeaking } from './speech.js';
import { XP } from './config.js';

/**
 * Chạy một bộ câu hỏi trong container.
 * opts: {
 *   questions, title, src ('practice' | 'review' | …),
 *   similar (true: cho phép "Câu tương tự" khi sai),
 *   onAnswer(q, result) – gọi sau mỗi câu (ví dụ để cập nhật thẻ ôn),
 *   onFinish(results) – gọi khi em bấm Xong ở màn tổng kết,
 *   doneLabel – chữ trên nút cuối
 * }
 */
export function runPlayer(container, opts) {
  const list = opts.questions.slice();
  const results = [];
  let index = 0;
  const src = opts.src || 'practice';

  function finish() {
    stopSpeaking();
    commitBatch(results.map((r) => ({ skill: r.q.skill, topic: r.q.topic, ok: r.res.ok })));
    renderSummary();
  }

  function renderQuestion() {
    clear(container);
    const q = list[index];
    let checked = false;
    const started = Date.now();
    const input = renderInput(q, { onEnter: () => (checked ? next() : check()) });
    const fbBox = h('div', { class: 'stack' });
    const checkBtn = h('button', { class: 'btn primary big', type: 'button', onclick: () => check() }, 'Kiểm tra');
    const actions = h('div', { class: 'row' }, checkBtn);

    function check() {
      if (checked) return;
      const v = input.value();
      if (v === null || v === undefined || String(v).trim() === '') {
        fbBox.replaceChildren(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, 'Em chọn hoặc viết câu trả lời trước nhé.')));
        return;
      }
      checked = true;
      const res = checkAndLock(q, input);
      results.push({ q, res, answer: v, ms: Date.now() - started });
      recordAttempt(q, res, src);
      if (opts.onAnswer) opts.onAnswer(q, res);
      fbBox.replaceChildren(renderFeedback(q, res));
      clear(actions);
      const nextBtn = h('button', { class: 'btn primary big', type: 'button', onclick: next }, index + 1 < list.length ? 'Câu tiếp' : 'Xem kết quả', icon('arrow', 18));
      actions.appendChild(nextBtn);
      if (!res.ok && opts.similar !== false && res.code) {
        const extra = questionsForCode(res.code, 8).find((x) => !list.some((y) => y.id === x.id));
        if (extra) {
          actions.appendChild(h('button', { class: 'btn soft', type: 'button', onclick: () => { list.splice(index + 1, 0, { ...extra, similarOf: q.id }); next(); } }, 'Làm câu tương tự'));
        }
      }
      nextBtn.focus();
    }

    const passage = q.passage_id ? findPassage(q) : null;
    container.append(
      h('div', { class: 'qprogress' }, h('span', {}, opts.title || 'Luyện tập'), h('span', {}, `Câu ${index + 1}/${list.length}`)),
      h('div', { class: 'bar', role: 'img', 'aria-label': `Câu ${index + 1} trên ${list.length}` }, h('span', { style: `width:${pct(index, list.length)}%` })),
      h('section', { class: 'card q' },
        q.similarOf ? h('span', { class: 'tag-info', style: 'align-self:flex-start' }, 'Câu tương tự') : null,
        passage ? passageBox(passage) : null,
        renderPrompt(q),
        input.el,
        fbBox,
        actions));
    input.focus();
  }

  function next() {
    stopSpeaking();
    index++;
    if (index < list.length) renderQuestion();
    else finish();
  }

  function renderSummary() {
    clear(container);
    const ok = results.filter((r) => r.res.ok).length;
    const wrong = results.filter((r) => !r.res.ok);
    const box = h('section', { class: 'card' },
      h('div', { class: 'celebrate' },
        h('div', { class: 'score-big' }, `${ok}/${results.length}`),
        h('h2', {}, ok === results.length ? 'Tuyệt vời, đúng hết!' : ok / Math.max(1, results.length) >= 0.8 ? 'Làm tốt lắm!' : 'Cố lên, xem lại các câu sai nhé.'),
        h('span', { class: 'pill star' }, icon('star', 16), `+${ok * XP.correct} điểm kinh nghiệm`)),
      wrong.length ? h('div', { class: 'stack' },
        h('h3', {}, 'Các câu chưa đúng'),
        h('ul', { class: 'stack small', style: 'margin:0;padding-left:20px' },
          wrong.map((r) => h('li', {}, h('span', { lang: 'en' }, r.q.prompt.split('\n')[0].slice(0, 90)), ' → ', h('strong', { lang: 'en' }, r.res.correct), r.res.code ? h('span', { class: 'code', style: 'margin-left:6px' }, r.res.code) : null)))) : null,
      h('div', { class: 'row' },
        wrong.length ? h('button', { class: 'btn', type: 'button', onclick: () => runPlayer(container, { ...opts, questions: wrong.map((r) => r.q), title: 'Làm lại câu sai' }) }, icon('replay', 18), 'Làm lại câu sai') : null,
        h('button', { class: 'btn primary big', type: 'button', onclick: () => opts.onFinish && opts.onFinish(results) }, opts.doneLabel || 'Xong')));
    container.appendChild(box);
  }

  if (!list.length) {
    container.replaceChildren(h('div', { class: 'empty' }, 'Chưa có câu nào để luyện.'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => opts.onFinish && opts.onFinish([]) }, opts.doneLabel || 'Xong'));
    return;
  }
  renderQuestion();
}

/** Khung nhỏ hiển thị bài đọc hoặc nút nghe khi câu hỏi thuộc một bài. */
function passageBox(p) {
  if (p.kind === 'listening') {
    return h('div', { class: 'row' },
      h('button', { class: 'btn soft', type: 'button', onclick: () => speakLines(p.lines, p.speakers) }, icon('play', 16), `Nghe bài: ${p.title}`),
      h('button', { class: 'btn small', type: 'button', onclick: stopSpeaking }, icon('stop', 14), 'Dừng'));
  }
  return h('details', { class: 'more' }, h('summary', {}, `Bài đọc: ${p.title}`),
    h('div', { class: 'passage small', lang: 'en', style: 'padding-top:8px' }, p.lines.map((l) => h('p', {}, l.text))));
}
