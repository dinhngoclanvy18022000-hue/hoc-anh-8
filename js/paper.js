// Bài làm dạng "tờ giấy": hiện tất cả câu, em làm xong rồi bấm Nộp bài.
// Dùng cho câu hỏi bài đọc, bài nghe, kiểm tra cuối unit, đề thi, bài chẩn đoán.

import { h, icon, pct } from './util.js';
import { renderPrompt, renderInput, renderFeedback, checkAndLock } from './widgets.js';
import { recordAttempt, commitBatch } from './progress.js';
import { toTen } from './grading.js';

/**
 * opts: {
 *   sections: [{ title, intro, before (phần tử hiện trước các câu, ví dụ bài đọc), questions }],
 *   src: 'reading' | 'listening' | 'test' | 'exam' | 'diagnostic',
 *   submitLabel, onSubmit(results, summary), record (mặc định true)
 * }
 * Trả về { el }.
 */
export function renderPaper(opts) {
  const items = [];
  let n = 0;
  const root = h('div', { class: 'stack lg' });
  const summaryBox = h('div');
  root.appendChild(summaryBox);

  for (const sec of opts.sections) {
    const secEl = h('section', { class: 'stack' });
    if (sec.title) secEl.appendChild(h('h2', {}, sec.title));
    if (sec.intro) secEl.appendChild(h('p', { class: 'muted small' }, sec.intro));
    if (sec.before) secEl.appendChild(sec.before);
    for (const q of sec.questions) {
      n++;
      const input = renderInput(q, {});
      const fb = h('div');
      const card = h('div', { class: 'card tight q', id: `q-${q.id}` }, renderPrompt(q, { number: n, small: true }), input.el, fb);
      items.push({ q, input, fb, card, number: n });
      secEl.appendChild(card);
    }
    root.appendChild(secEl);
  }

  const submitBtn = h('button', { class: 'btn primary big', type: 'button' }, icon('check', 18), opts.submitLabel || 'Nộp bài');
  const note = h('span', { class: 'muted small' });
  root.appendChild(h('div', { class: 'row' }, submitBtn, note));

  let submitted = false;
  submitBtn.addEventListener('click', () => {
    if (submitted) return;
    const empty = items.filter((it) => { const v = it.input.value(); return v === null || String(v).trim() === ''; });
    if (empty.length && !submitBtn.dataset.confirm) {
      submitBtn.dataset.confirm = '1';
      note.textContent = `Còn ${empty.length} câu chưa làm (câu ${empty.slice(0, 6).map((e) => e.number).join(', ')}${empty.length > 6 ? '…' : ''}). Bấm Nộp bài lần nữa nếu em vẫn muốn nộp.`;
      empty[0].card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    submitted = true;
    submitBtn.disabled = true;
    note.textContent = '';
    const results = items.map((it) => {
      const res = checkAndLock(it.q, it.input);
      it.fb.replaceChildren(renderFeedback(it.q, res));
      if (opts.record !== false) recordAttempt(it.q, res, opts.src || 'practice');
      return { q: it.q, res, answer: it.input.value() };
    });
    if (opts.record !== false) commitBatch(results.map((r) => ({ skill: r.q.skill, topic: r.q.topic, ok: r.res.ok })));
    const ok = results.filter((r) => r.res.ok).length;
    const summary = { ok, total: results.length, ten: toTen(ok, results.length), percent: pct(ok, results.length) };
    summaryBox.replaceChildren(h('div', { class: 'card primary' },
      h('div', { class: 'row between' },
        h('div', { class: 'stack', style: 'gap:4px' }, h('span', { class: 'eyebrow' }, 'Kết quả'), h('div', { class: 'score-big' }, `${ok}/${results.length}`)),
        h('div', { class: 'stack', style: 'gap:4px;text-align:right' }, h('span', { class: 'muted small' }, 'Điểm thang 10'), h('strong', { style: 'font-size:24px' }, String(summary.ten).replace('.', ',')))),
      h('p', { class: 'small muted' }, 'Kéo xuống để xem nhận xét từng câu. Câu sai đã được ghi vào Sổ lỗi để ôn lại.')));
    summaryBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (opts.onSubmit) opts.onSubmit(results, summary);
  });

  return { el: root };
}
