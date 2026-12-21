// Kiểm tra và đề thi: kiểm tra cuối unit (30 câu), bài chẩn đoán đầu vào, đề ôn học kỳ (45 câu).
// Đường dẫn: #/de-thi · #/de-thi/UNIT6 · #/de-thi/DX · #/de-thi/HK1-D1

import { h, icon, todayStr, fmtDate, pct } from '../util.js';
import { state, save } from '../store.js';
import { loadUnit, examList, loadExam } from '../content.js';
import { go } from '../nav.js';
import { renderPaper } from '../paper.js';
import { stopSpeaking } from '../speech.js';
import { addXp } from '../progress.js';
import { unitProgress, daysToExam } from '../plan.js';
import { audioPlayer } from './listening.js';
import { paragraph } from './reading.js';
import { SKILLS, XP, UNIT_TEST_PASS } from '../config.js';

let tick = null;
const stopTimer = () => { if (tick) clearInterval(tick); tick = null; };

export async function render(main, params) {
  stopTimer();
  const unit = await loadUnit(state.settings.currentUnit);
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  const id = params[0];
  const back = h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/de-thi' }, icon('back', 16), 'Kiểm tra và đề thi'));
  if (id === `UNIT${unit.unit}`) {
    page.classList.add('page-narrow');
    const box = h('div', { class: 'stack lg' });
    page.append(back, h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} – ${unit.title}`), h('h1', {}, unit.unit_test.title_vi)), box);
    runUnitTest(box, unit, () => go('de-thi'));
    return cleanup;
  }
  if (id) {
    const exam = await loadExam(id);
    if (!exam) { page.append(back, h('div', { class: 'empty' }, 'Không tìm thấy đề này.')); return cleanup; }
    page.classList.add('page-narrow');
    page.append(back);
    renderExam(page, exam, params[1]);
    return cleanup;
  }
  renderList(page, unit);
  return cleanup;
}

function cleanup() {
  stopTimer();
  stopSpeaking();
}

function renderList(page, unit) {
  const d = daysToExam();
  const prog = unitProgress(unit.unit);
  page.append(
    h('header', { class: 'page-head' }, h('h1', {}, 'Kiểm tra và đề thi'),
      h('span', { class: 'sub' }, d === null ? 'Chị chưa nhập ngày thi cuối học kỳ 1 (Góc phụ huynh → Cài đặt).' : d >= 0 ? `Còn ${d} ngày nữa là thi cuối học kỳ 1 (${fmtDate(state.settings.examDate)}).` : '')),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, unit.unit_test.title_vi), prog.test ? h('span', { class: prog.test.ten >= UNIT_TEST_PASS * 10 ? 'tag-ok' : 'tag-warn' }, `Lần gần nhất ${String(prog.test.ten).replace('.', ',')}/10`) : h('span', { class: 'tag-info' }, 'Chưa làm')),
      h('p', { class: 'small muted' }, `30 câu · khoảng ${unit.unit_test.minutes} phút · nghe, phát âm, từ vựng – ngữ pháp, đọc điền từ, viết câu. Đạt từ 8/10 được huy hiệu Unit ${unit.unit}.`),
      h('div', { class: 'row' }, h('a', { class: 'btn soft', href: `#/de-thi/UNIT${unit.unit}` }, prog.test ? 'Làm lại' : 'Làm bài kiểm tra'))));
  for (const e of examList()) {
    const rec = e.kind === 'diagnostic' ? state.diagnostic : state.exams[e.id];
    const last = rec && (rec.attempts ? rec.attempts[rec.attempts.length - 1] : rec);
    page.appendChild(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, e.title_vi), last ? h('span', { class: 'tag-ok' }, `${last.part ? 'Phần ' + last.part + ': ' : ''}${String(last.ten).replace('.', ',')}/10 · ${fmtDate(last.date)}`) : h('span', { class: 'tag-info' }, 'Chưa làm')),
      h('p', { class: 'small muted' }, e.kind === 'diagnostic' ? 'Làm một lần để app biết phần nào của Unit 1–5 em còn hổng. Không tính điểm, không có giờ.' : '45 câu theo cấu trúc đề trên lớp. Có thể chia làm 2 lần.'),
      h('div', { class: 'row' }, h('a', { class: 'btn soft', href: `#/de-thi/${e.id}` }, last ? 'Làm lại' : 'Bắt đầu'))));
  }
  if (!examList().length) page.appendChild(h('div', { class: 'empty' }, 'Đề ôn học kỳ sẽ có ở bản cập nhật sau.'));
}

/** Đồng hồ đếm giờ (chỉ hiển thị, không khóa bài). */
function clock(minutes) {
  const el = h('span', { class: 'timer', 'aria-live': 'off' });
  let left = minutes * 60;
  const draw = () => { const m = Math.floor(Math.abs(left) / 60); const s = String(Math.abs(left) % 60).padStart(2, '0'); el.textContent = left >= 0 ? `${m}:${s}` : `Quá giờ ${m}:${s}`; el.style.color = left < 0 ? 'var(--bad)' : ''; };
  draw();
  stopTimer();
  tick = setInterval(() => { left--; draw(); }, 1000);
  return el;
}

function passageBefore(p) {
  if (!p) return null;
  if (p.kind === 'listening') {
    return h('div', { class: 'card soft' }, h('strong', { lang: 'en' }, p.title), audioPlayer(p).el,
      h('p', { class: 'tiny muted' }, 'Trong đề thi thật, bài nghe phát 2 lần. Em nên tự giới hạn nghe 2 lần.'));
  }
  return h('div', { class: 'card soft' }, h('strong', { lang: 'en' }, p.title),
    h('div', { class: 'passage', lang: 'en' }, p.lines.map((l) => paragraph(l.text, null, []))));
}

// ---------- Kiểm tra cuối unit ----------
export function runUnitTest(box, unit, onDone) {
  const ids = unit.sets.UNIT_TEST || [];
  const qs = ids.map((id) => unit.questionById[id]);
  const groups = [
    { title: 'I. Listening', skills: ['listening'] },
    { title: 'II. Pronunciation', skills: ['pron'] },
    { title: 'III. Vocabulary and grammar', skills: ['vocab', 'grammar'], noPassage: true },
    { title: 'IV. Reading', skills: ['reading'] },
    { title: 'V. Writing', skills: ['writing'] },
  ];
  const sections = groups.map((g) => {
    const list = qs.filter((q) => g.skills.includes(q.skill) && !(g.noPassage && q.passage_id));
    const pid = list.find((q) => q.passage_id)?.passage_id;
    return { title: g.title, questions: list, before: pid ? passageBefore(unit.passageById[pid]) : null };
  }).filter((s) => s.questions.length);
  const area = h('div', { class: 'stack lg' });
  box.append(
    h('div', { class: 'row between' }, h('p', { class: 'muted' }, `${qs.length} câu · nên làm trong ${unit.unit_test.minutes} phút. Làm xong mới xem đáp án.`), clock(unit.unit_test.minutes)),
    area);
  const after = h('div');
  const paper = renderPaper({
    sections,
    src: 'test',
    submitLabel: 'Nộp bài kiểm tra',
    onSubmit: (results, sum) => {
      stopTimer();
      stopSpeaking();
      const prog = unitProgress(unit.unit);
      const first = !prog.test || prog.test.ten < UNIT_TEST_PASS * 10;
      prog.test = { ten: sum.ten, ok: sum.ok, total: sum.total, date: todayStr() };
      if (sum.ten >= UNIT_TEST_PASS * 10 && first) {
        addXp(XP.unitTestPass);
        if (!state.profile.badges.includes(`U${unit.unit}`)) state.profile.badges.push(`U${unit.unit}`);
      }
      save();
      after.replaceChildren(h('section', { class: 'card' },
        sum.ten >= UNIT_TEST_PASS * 10
          ? h('div', { class: 'feedback ok' }, icon('star'), h('span', {}, `Em đạt ${String(sum.ten).replace('.', ',')}/10 và nhận huy hiệu Unit ${unit.unit}!`))
          : h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, `Em được ${String(sum.ten).replace('.', ',')}/10. Xem lại các câu sai và luyện trong Sổ lỗi, rồi làm lại sau vài ngày nhé.`)),
        bySectionTable(results, sections),
        h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: onDone }, 'Tiếp tục', icon('arrow', 18)))));
    },
  });
  area.append(paper.el, after);
}

function bySectionTable(results, sections) {
  const rows = sections.map((s) => {
    const ids = new Set(s.questions.map((q) => q.id));
    const rs = results.filter((r) => ids.has(r.q.id));
    return [s.title, rs.filter((r) => r.res.ok).length, rs.length];
  });
  return h('div', { class: 'tablewrap' }, h('table', { class: 't' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', style: 'width:60%' }, 'Phần'), h('th', { scope: 'col', class: 'num', style: 'width:20%' }, 'Đúng'), h('th', { scope: 'col', class: 'num', style: 'width:20%' }, 'Tỉ lệ'))),
    h('tbody', {}, rows.map(([t, ok, n]) => h('tr', {}, h('th', { scope: 'row' }, t), h('td', { class: 'num' }, `${ok}/${n}`), h('td', { class: 'num' }, `${pct(ok, n)}%`))))));
}

// ---------- Đề học kỳ và bài chẩn đoán ----------
function renderExam(page, exam, part) {
  const isDx = exam.id === 'DX';
  const halves = exam.halves || [exam.sections.map((_, i) => i)];
  const head = h('header', { class: 'page-head' }, h('span', { class: 'sub' }, isDx ? 'Không tính điểm · không giới hạn giờ' : `${exam.questions.length} câu · ${exam.minutes} phút`), h('h1', {}, exam.title_vi));
  const box = h('div', { class: 'stack lg' });
  page.append(head, box);
  if (!part && halves.length > 1) {
    box.append(h('section', { class: 'card' },
      h('p', {}, exam.intro_vi || 'Em có thể làm cả đề một lần (45 phút) hoặc chia làm 2 lần.'),
      h('div', { class: 'row' },
        h('a', { class: 'btn primary', href: `#/de-thi/${exam.id}/ca` }, `Làm cả đề (${exam.minutes} phút)`),
        halves.map((hv, i) => h('a', { class: 'btn', href: `#/de-thi/${exam.id}/${i + 1}` }, `Phần ${i + 1}: ${hv.map((k) => exam.sections[k].title.split('. ')[0]).join(', ')}`)))));
    return;
  }
  const idx = part && part !== 'ca' ? halves[Number(part) - 1] || halves[0] : exam.sections.map((_, i) => i);
  const sections = idx.map((k) => {
    const s = exam.sections[k];
    return { title: s.title, intro: s.intro_vi, questions: s.question_ids.map((q) => exam.questionById[q]), before: s.passage_id ? passageBefore(exam.passageById[s.passage_id]) : null };
  });
  const total = sections.reduce((a, s) => a + s.questions.length, 0);
  const minutes = isDx ? 0 : Math.round((exam.minutes * total) / exam.questions.length);
  if (!isDx) box.appendChild(h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${total} câu`), clock(minutes)));
  const after = h('div');
  const paper = renderPaper({
    sections,
    src: isDx ? 'diagnostic' : 'exam',
    submitLabel: 'Nộp bài',
    onSubmit: (results, sum) => {
      stopTimer();
      stopSpeaking();
      const bySkill = {};
      for (const r of results) {
        bySkill[r.q.skill] = bySkill[r.q.skill] || { ok: 0, n: 0 };
        bySkill[r.q.skill].n++;
        if (r.res.ok) bySkill[r.q.skill].ok++;
      }
      const rec = { date: todayStr(), ten: sum.ten, ok: sum.ok, total: sum.total, part: part && part !== 'ca' ? Number(part) : null, bySkill };
      if (isDx) state.diagnostic = rec;
      else {
        state.exams[exam.id] = state.exams[exam.id] || { attempts: [] };
        state.exams[exam.id].attempts.push(rec);
        addXp(XP.examPart);
      }
      save();
      after.replaceChildren(h('section', { class: 'card' },
        h('h2', {}, isDx ? 'Kết quả chẩn đoán' : 'Kết quả theo phần'),
        isDx ? diagnosticSummary(bySkill) : bySectionTable(results, sections),
        h('div', { class: 'row' }, h('a', { class: 'btn primary big', href: '#/de-thi' }, 'Xong'))));
    },
  });
  box.append(paper.el, after);
}

function diagnosticSummary(bySkill) {
  const rows = Object.entries(bySkill).map(([s, v]) => [SKILLS[s] || s, v.ok, v.n]);
  const weak = rows.filter(([, ok, n]) => n && ok / n < 0.7).map(([s]) => s);
  return h('div', { class: 'stack' },
    h('div', { class: 'tablewrap' }, h('table', { class: 't' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kỹ năng'), h('th', { scope: 'col', class: 'num' }, 'Đúng'), h('th', { scope: 'col', class: 'num' }, 'Tỉ lệ'))),
      h('tbody', {}, rows.map(([s, ok, n]) => h('tr', {}, h('th', { scope: 'row' }, s), h('td', { class: 'num' }, `${ok}/${n}`), h('td', { class: 'num' }, `${pct(ok, n)}%`)))))),
    h('p', { class: 'small' }, weak.length ? `Cần ôn thêm: ${weak.join(', ')}. Các câu sai đã vào Sổ lỗi; app sẽ đưa bài luyện vào phần ôn đầu buổi.` : 'Nền tảng Unit 1–5 của em khá vững.'));
}

