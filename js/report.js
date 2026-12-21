// Báo câu hỏi có vấn đề: em đánh dấu ngay dưới phần nhận xét của câu;
// chị thấy danh sách trong Góc phụ huynh và trong báo cáo tuần, rồi gửi vào Project để sửa ở bản sau.
import { state, save } from './store.js';
import { h, icon, modal, toast, todayStr, fmtDate } from './util.js';

export const REPORT_REASONS = {
  answer: 'Đáp án có vẻ sai',
  two: 'Có hơn một đáp án đúng',
  unclear: 'Đề khó hiểu hoặc có lỗi chính tả',
  other: 'Lý do khác',
};

const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

/** Ghi một báo cáo. Một câu chỉ giữ một báo cáo chưa xử lý (báo lại thì cập nhật). */
export function addReport(q, result, reason, note) {
  const entry = {
    qid: q.id,
    ref: q.gen ? q.lesson_ref || null : null,
    prompt: clip(q.prompt, 160),
    given: clip(result.picked ?? result.given ?? '', 80),
    correct: clip(result.correct, 80),
    reason,
    note: clip(note, 300),
    d: todayStr(),
    done: false,
  };
  const old = state.reports.findIndex((r) => r.qid === q.id && !r.done);
  if (old >= 0) state.reports[old] = entry;
  else state.reports.push(entry);
  save();
}

export function openReports() {
  return state.reports.filter((r) => !r.done);
}

export function markReportDone(qid) {
  for (const r of state.reports) if (r.qid === qid) r.done = true;
  // Chỉ giữ 100 báo cáo đã xử lý gần nhất.
  const done = state.reports.filter((r) => r.done);
  if (done.length > 100) state.reports = state.reports.filter((r) => !r.done || done.indexOf(r) >= done.length - 100);
  save();
}

/** Các dòng đưa vào báo cáo tuần. */
export function reportLines() {
  const list = openReports();
  if (!list.length) return ['- không có'];
  return list.map((r) => `- ${r.qid}${r.ref ? ` (thẻ ${r.ref})` : ''} | ${REPORT_REASONS[r.reason] || r.reason} | đề: ${r.prompt} | em trả lời: ${r.given || '(trống)'} | đáp án app: ${r.correct}${r.note ? ` | ghi chú: ${r.note}` : ''} | ngày ${fmtDate(r.d)}`);
}

/** Nút nhỏ dưới phần nhận xét. */
export function reportButton(q, result) {
  const already = state.reports.some((r) => r.qid === q.id && !r.done);
  const btn = h('button', { class: 'report-link', type: 'button' }, icon('warn', 15), already ? 'Đã báo câu này (bấm để sửa)' : 'Báo câu này có vấn đề');
  btn.addEventListener('click', () => openForm(q, result, btn));
  return btn;
}

function openForm(q, result, btn) {
  let reason = 'answer';
  const radios = Object.entries(REPORT_REASONS).map(([k, label]) =>
    h('label', { class: 'radio-line' },
      h('input', { type: 'radio', name: 'report-reason', value: k, checked: k === reason, onchange: () => { reason = k; } }),
      h('span', {}, label)));
  const note = h('textarea', { id: 'report-note', class: 'textarea', rows: 3, maxlength: 300, placeholder: 'Ví dụ: em nghĩ đáp án B cũng đúng vì…' });
  let close = () => {};
  const send = h('button', { class: 'btn primary', type: 'button' }, icon('send', 18), 'Gửi cho chị');
  send.addEventListener('click', () => {
    addReport(q, result, reason, note.value);
    close();
    btn.replaceChildren(icon('check', 15), 'Đã báo, cảm ơn em');
    toast('Đã ghi lại. Chị sẽ xem trong báo cáo tuần.', 'ok');
  });
  const body = h('div', { class: 'stack' },
    h('p', { class: 'muted small' }, `Câu ${q.id}. Em thấy câu này có vấn đề gì?`),
    h('fieldset', { class: 'reasons' }, h('legend', { class: 'sr-only' }, 'Lý do'), radios),
    h('div', { class: 'field' }, h('label', { for: 'report-note' }, 'Ghi chú (không bắt buộc)'), note),
    h('div', { class: 'row' }, send));
  close = modal('Báo câu có vấn đề', body);
}
