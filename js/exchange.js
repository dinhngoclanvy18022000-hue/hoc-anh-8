// Trao đổi dữ liệu với chị: khối bài nộp [BAI_NOP], mã kết quả chấm (JSON),
// khối báo cáo tuần [BAO_CAO_TUAN], và tệp sao lưu tiến độ.
// Định dạng khớp với tài liệu huong-dan-cham.md trong Project.

import { state, save, replaceState } from './store.js';
import { todayStr, fmtDate, countWords, addDays } from './util.js';
import { SKILLS, SKILL_ORDER, STORAGE_VERSION, XP } from './config.js';
import { allErrorCodes, getUnit } from './content.js';
import { recordGradedErrors, weekSummary, errorTable, currentStreak, addXp } from './progress.js';
import { reportLines } from './report.js';

// ---------- Bài nộp ----------

/** Lưu (hoặc thay) một bài nộp đang chờ chấm. */
export function addSubmission(sub) {
  const i = state.submissions.findIndex((s) => s.id === sub.id && s.status === 'pending');
  const item = { ...sub, created: new Date().toISOString(), status: 'pending' };
  if (i >= 0) state.submissions[i] = item;
  else {
    state.submissions.push(item);
    addXp(XP.submit);
  }
  save();
  return item;
}

export function pendingSubmissions() {
  return state.submissions.filter((s) => s.status === 'pending');
}

export function gradedSubmissions() {
  return state.submissions.filter((s) => s.status === 'graded').sort((a, b) => (a.gradedAt < b.gradedAt ? 1 : -1));
}

export function submissionBlock(sub) {
  const unit = getUnit(sub.unit);
  const lines = [
    '[BAI_NOP v1]',
    `ma_bai: ${sub.id}`,
    `loai: ${sub.kind}`,
    `unit: ${sub.unit}${unit ? ' – ' + unit.title : ''}`,
    `de_bai: ${sub.prompt}`,
    `yeu_cau: ${sub.requirement}`,
  ];
  if (sub.kind === 'viet') lines.push(`so_tu: ${countWords(sub.text)}`);
  if (sub.kind === 'noi' && sub.metrics) {
    const m = sub.metrics;
    lines.push(`chi_so: thời lượng ${m.seconds} giây; ${m.words} từ; ${m.wpm} từ/phút; từ chủ đề dùng được: ${m.topicWords.join(', ') || 'chưa có'}`);
  }
  lines.push('bai_lam:', sub.text.trim(), '[/BAI_NOP]');
  return lines.join('\n');
}

export function allPendingBlocks() {
  return pendingSubmissions().map(submissionBlock).join('\n\n');
}

// ---------- Mã kết quả chấm ----------

const BAND = [0, 0.5, 1, 1.5, 2, 2.5];
const SUB_ID = /^U(0[1-9]|1[0-2])-(W|S)[0-9]$/;

/** Tìm khối JSON kết quả trong đoạn chữ chị dán (có thể dán cả câu trả lời của Claude). */
export function extractJsonBlocks(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) { out.push(text.slice(start, i + 1)); start = -1; }
    }
  }
  return out;
}

/** Kiểm tra một mã kết quả. Trả về danh sách vấn đề (rỗng nếu hợp lệ). */
export function validateResult(r) {
  const p = [];
  const codes = new Set(allErrorCodes().map((c) => c.code));
  if (!r || typeof r !== 'object') return ['Không phải mã kết quả.'];
  if (r.v !== 1) p.push('Thiếu "v": 1.');
  if (!SUB_ID.test(r.submission || '')) p.push('Mã bài (submission) không đúng dạng, ví dụ U06-W1.');
  if (!['viet', 'noi'].includes(r.kind)) p.push('kind phải là viet hoặc noi.');
  const s = r.scores || {};
  let sum = 0;
  for (const k of ['task', 'org', 'vocab', 'grammar']) {
    if (!BAND.includes(s[k])) p.push(`Điểm ${k} phải là 0–2,5, bước 0,5.`);
    else sum += s[k];
  }
  if (typeof r.total !== 'number' || Math.abs(r.total - sum) > 1e-9) p.push(`total phải bằng tổng 4 tiêu chí (${sum}).`);
  if (!Array.isArray(r.errors) || r.errors.length > 12) p.push('errors phải là danh sách tối đa 12 lỗi.');
  else {
    r.errors.forEach((e, i) => {
      if (!codes.has(e.code)) p.push(`Lỗi ${i + 1}: mã ${e.code} không có trong bảng 35 mã.`);
      if (!e.quote || !e.fix || !e.note_vi) p.push(`Lỗi ${i + 1}: thiếu quote, fix hoặc note_vi.`);
      if (!['nang', 'nhe'].includes(e.severity)) p.push(`Lỗi ${i + 1}: severity phải là nang hoặc nhe.`);
    });
  }
  for (const k of ['strengths', 'next']) {
    if (!Array.isArray(r[k]) || r[k].length < 1 || r[k].length > 3) p.push(`${k} cần 1–3 ý.`);
  }
  if (!Array.isArray(r.focus_codes) || r.focus_codes.length > 3 || r.focus_codes.some((c) => !codes.has(c))) p.push('focus_codes cần tối đa 3 mã hợp lệ.');
  if (typeof r.rewrite !== 'string' || !r.rewrite.trim()) p.push('Thiếu bản sửa mẫu (rewrite).');
  return p;
}

/**
 * Nhập một hoặc nhiều mã kết quả từ đoạn chữ chị dán.
 * Trả về { imported: [...], problems: [...] }.
 */
export function importResults(text) {
  const blocks = extractJsonBlocks(text);
  const imported = [];
  const problems = [];
  if (!blocks.length) return { imported, problems: ['Không tìm thấy mã kết quả (khối bắt đầu bằng { và kết thúc bằng }).'] };
  for (const b of blocks) {
    let r;
    try { r = JSON.parse(b); } catch { problems.push('Có một khối không đọc được (JSON bị thiếu hoặc thừa ký tự).'); continue; }
    if (!r || !('submission' in r)) continue;
    const p = validateResult(r);
    if (p.length) { problems.push(`${r.submission || 'Mã kết quả'}: ${p.join(' ')}`); continue; }
    applyResult(r);
    imported.push(r);
  }
  if (!imported.length && !problems.length) problems.push('Không tìm thấy mã kết quả có trường "submission".');
  return { imported, problems };
}

function applyResult(r) {
  let sub = state.submissions.find((s) => s.id === r.submission && s.status === 'pending');
  if (!sub) sub = [...state.submissions].reverse().find((s) => s.id === r.submission);
  if (!sub) {
    sub = { id: r.submission, kind: r.kind, unit: Number(r.submission.slice(1, 3)), text: '', prompt: '', created: new Date().toISOString() };
    state.submissions.push(sub);
  }
  if (sub.status === 'graded' && sub.result && JSON.stringify(sub.result) === JSON.stringify(r)) return;
  sub.status = 'graded';
  sub.gradedAt = new Date().toISOString();
  sub.result = r;
  sub.rewrite2 = sub.rewrite2 || '';
  recordGradedErrors(r);
  save();
}

// ---------- Báo cáo tuần ----------

export function weeklyReport() {
  const now = weekSummary(0);
  const prev = weekSummary(1);
  const unitNo = state.settings.currentUnit;
  const unit = getUnit(unitNo);
  const done = (state.units[unitNo]?.sessionsDone || []).length;
  const lines = ['[BAO_CAO_TUAN v1]', `tuan: ${fmtDate(now.start)} – ${fmtDate(now.end)} (ngày lập: ${fmtDate(todayStr())})`];
  lines.push(`unit_dang_hoc: ${unitNo}${unit ? ' – ' + unit.title : ''} (xong ${done}/10 buổi)`);
  lines.push(`so_ngay_hoc: ${now.studyDays} | so_buoi: ${now.sessions} | so_phut: ${now.minutes} | chuoi_ngay: ${currentStreak()}`);
  lines.push('do_chinh_xac (tuần này / tuần trước, số câu tuần này):');
  for (const s of SKILL_ORDER) {
    const a = now.bySkill[s];
    const b = prev.bySkill[s];
    const fa = a.n ? `${Math.round((a.ok / a.n) * 100)}%` : 'chưa làm';
    const fb = b.n ? `${Math.round((b.ok / b.n) * 100)}%` : 'chưa làm';
    lines.push(`- ${SKILLS[s]}: ${fa} / ${fb} (${a.n} câu)`);
  }
  const top = errorTable().slice(0, 5);
  lines.push('ma_loi_nhieu_nhat (14 ngày):');
  if (!top.length) lines.push('- chưa có lỗi nào được ghi');
  for (const r of top) lines.push(`- ${r.code} ${r.info.name_vi}: ${r.n} lần (lần gần nhất ${fmtDate(r.last)})`);
  const graded = state.submissions.filter((s) => s.status === 'graded' && s.gradedAt && s.gradedAt.slice(0, 10) >= addDays(now.start, -7));
  lines.push(`bai_da_cham: ${graded.map((s) => `${s.id} ${s.result.total}/10`).join('; ') || 'không có'}`);
  lines.push(`bai_cho_cham: ${pendingSubmissions().map((s) => s.id).join(', ') || 'không có'}`);
  lines.push(`ngay_thi_hk1: ${state.settings.examDate ? fmtDate(state.settings.examDate) : 'chưa nhập'}`);
  lines.push('cau_em_bao_co_van_de:');
  lines.push(...reportLines());
  lines.push('[/BAO_CAO_TUAN]');
  return lines.join('\n');
}

// ---------- Sao lưu tiến độ ----------

export function exportProgress() {
  return JSON.stringify({ app: 'hoc-anh-8', version: STORAGE_VERSION, exported: new Date().toISOString(), state }, null, 1);
}

export async function importProgress(text) {
  let data;
  try { data = JSON.parse(text); } catch { return 'Tệp không đọc được.'; }
  if (!data || data.app !== 'hoc-anh-8' || !data.state) return 'Đây không phải tệp tiến độ của app Học Anh 8.';
  if ((data.version || 1) > STORAGE_VERSION) return 'Tệp được tạo từ phiên bản app mới hơn. Hãy cập nhật app trước.';
  await replaceState(data.state);
  return null;
}
