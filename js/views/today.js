// Trang "Hôm nay": buổi học 30 phút, tiến độ unit, 3 việc cần cải thiện, lịch ôn thi.

import { h, icon, todayStr, fmtDate, weekdayName, pct } from '../util.js';
import { state } from '../store.js';
import { loadUnit, getManifest } from '../content.js';
import { todayRun, nextSession, unitProgress, daysToExam } from '../plan.js';
import { dueCount, wordStats } from '../srs.js';
import { weeklyFocus, currentStreak } from '../progress.js';
import { gradedSubmissions } from '../exchange.js';
import { FOCUS_GOAL, REVIEW_LIMIT } from '../config.js';

export async function render(main) {
  const unit = await loadUnit(state.settings.currentUnit);
  const run = todayRun(unit);
  const next = nextSession(unit);
  const current = run.finished ? null : unit.sessions.find((s) => s.n === run.n) || next;
  const due = Math.min(dueCount(), REVIEW_LIMIT);
  const prog = unitProgress(unit.unit);
  const today = todayStr();

  const page = h('div', { class: 'page' });
  page.appendChild(h('header', { class: 'row between', style: 'align-items:flex-end' },
    h('div', { class: 'page-head' },
      h('span', { class: 'sub' }, `${weekdayName(today)}, ${fmtDate(today)}`),
      h('h1', {}, current ? `Chào em, hôm nay học tiếp Unit ${unit.unit} nhé` : 'Chào em!')),
    h('div', { class: 'row' },
      h('span', { class: 'pill fire' }, icon('fire', 18), `Chuỗi ${currentStreak()} ngày`),
      h('span', { class: 'pill star' }, icon('star', 18), `${state.profile.xp} điểm kinh nghiệm`))));

  // Thông báo bài đã chấm mà em chưa xem
  const unseen = gradedSubmissions().filter((s) => !s.seen);
  for (const s of unseen.slice(0, 2)) {
    page.appendChild(h('a', { class: 'banner info', href: `#/bai-cham/${encodeURIComponent(s.id)}`, style: 'text-decoration:none' },
      icon('bulb'), h('span', {}, `Chị đã chấm bài ${s.id}: `, h('strong', {}, `${String(s.result.total).replace('.', ',')}/10`), '. Bấm để xem nhận xét và viết lại.')));
  }
  if (!state.diagnostic && getManifest().diagnostic) {
    page.appendChild(h('a', { class: 'banner warn', href: '#/de-thi/DX', style: 'text-decoration:none' },
      icon('exam'), h('span', {}, 'Em chưa làm bài chẩn đoán đầu vào (khoảng 20 phút). Làm một lần để app biết em cần ôn gì ở Unit 1–5.')));
  }

  const left = h('div', { class: 'grow stack lg' });
  const right = h('div', { class: 'side stack lg' });
  page.appendChild(h('div', { class: 'cols' }, left, right));

  // Buổi học hôm nay
  const sessionCard = h('section', { class: 'card', 'aria-labelledby': 'today-title' });
  if (current) {
    const step = run.step;
    const stepClass = (name, order) => {
      const orderNow = { review: 0, main: 1, wrapup: 2, done: 3 }[step];
      return order < orderNow ? 'step done' : order === orderNow ? 'step current' : 'step';
    };
    sessionCard.append(
      h('div', { class: 'card-head' }, h('h2', { id: 'today-title' }, 'Buổi học hôm nay'),
        h('span', { class: 'muted small' }, `Unit ${unit.unit} – ${unit.title} · Buổi ${current.n}/${unit.sessions.length} · 30 phút`)),
      h('ol', { class: 'steps' },
        h('li', { class: stepClass('review', 0) }, h('span', { class: 'dot', 'aria-hidden': 'true' }, '1'),
          h('div', { class: 'body' }, h('div', { class: 'title' }, 'Ôn đến hạn'), h('div', { class: 'desc' }, due ? `${due} lượt ôn từ vựng và câu làm sai` : 'Hôm nay chưa có gì đến hạn, bỏ qua bước này')),
          h('span', { class: 'muted small' }, '5 phút')),
        h('li', { class: stepClass('main', 1) }, h('span', { class: 'dot', 'aria-hidden': 'true' }, '2'),
          h('div', { class: 'body' }, h('div', { class: 'title' }, `Bài chính: ${current.title_vi}`), h('div', { class: 'desc' }, describeBlocks(current, unit))),
          h('span', { class: 'muted small' }, '20 phút')),
        h('li', { class: stepClass('wrapup', 2) }, h('span', { class: 'dot', 'aria-hidden': 'true' }, '3'),
          h('div', { class: 'body' }, h('div', { class: 'title' }, 'Tổng kết'), h('div', { class: 'desc' }, '3 câu kiểm tra nhanh, xem bài ngày mai')),
          h('span', { class: 'muted small' }, '5 phút'))),
      h('div', { class: 'row' },
        h('a', { class: 'btn primary big', href: '#/buoi' }, run.step === 'review' && run.blockIndex === 0 ? 'Bắt đầu buổi học' : 'Học tiếp', icon('arrow', 18))));
  } else if (next) {
    sessionCard.append(
      h('div', { class: 'celebrate' }, h('span', { style: 'color:var(--ok)' }, icon('check', 40, { width: 2.4 })),
        h('h2', { id: 'today-title' }, 'Em đã xong buổi học hôm nay!'),
        h('p', { class: 'muted' }, `Ngày mai: Buổi ${next.n} – ${next.title_vi}.`)),
      h('div', { class: 'row', style: 'justify-content:center' },
        due ? h('a', { class: 'btn soft', href: '#/luyen/on' }, `Ôn thêm ${due} lượt đến hạn`) : null,
        h('a', { class: 'btn', href: '#/buoi/tiep' }, 'Học thêm buổi tiếp theo')));
  } else {
    sessionCard.append(
      h('div', { class: 'celebrate' }, h('span', { style: 'color:var(--ok)' }, icon('star', 40)),
        h('h2', { id: 'today-title' }, `Em đã học xong 10 buổi của Unit ${unit.unit}!`),
        h('p', { class: 'muted' }, 'Hãy ôn đến hạn mỗi ngày và luyện các lỗi trong Sổ lỗi. Unit tiếp theo sẽ có sớm.')),
      h('div', { class: 'row', style: 'justify-content:center' },
        h('a', { class: 'btn primary', href: '#/luyen/on' }, 'Ôn đến hạn'),
        h('a', { class: 'btn', href: '#/de-thi' }, 'Làm đề ôn thi')));
  }
  left.appendChild(sessionCard);

  // Tiến độ unit
  const words = unit.parts.flatMap((p) => p.words);
  const ws = wordStats(words);
  const grammarDone = unit.grammar.filter((g) => state.grammar[g.id]?.passed).length;
  const readings = unit.passages.filter((p) => p.kind === 'reading' && !p.id.endsWith('T'));
  const listenings = unit.passages.filter((p) => p.kind === 'listening' && !p.id.endsWith('T'));
  const doneR = readings.filter((p) => prog.passages[p.id]).length;
  const doneL = listenings.filter((p) => prog.passages[p.id]).length;
  const doneS = prog.sessionsDone.length;
  left.appendChild(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, `Tiến độ Unit ${unit.unit}`), h('span', { class: 'muted small' }, `Xong ${doneS}/${unit.sessions.length} buổi`)),
    h('div', { class: 'bar', role: 'img', 'aria-label': `Đã xong ${doneS} trên ${unit.sessions.length} buổi` }, h('span', { style: `width:${pct(doneS, unit.sessions.length)}%` })),
    h('div', { class: 'grid four small' },
      stat('Từ vựng', `${ws.learning + ws.mastered}/${ws.total} từ`, `${ws.mastered} từ đã thuộc`),
      stat('Ngữ pháp', `${grammarDone}/${unit.grammar.length} chủ điểm`, 'đạt bài kiểm tra'),
      stat('Đọc', `${doneR}/${readings.length} bài`),
      stat('Nghe', `${doneL}/${listenings.length} bài`)),
    prog.test ? h('p', { class: 'small' }, `Kiểm tra cuối unit: ${String(prog.test.ten).replace('.', ',')}/10`, prog.test.ten >= 8 ? h('span', { class: 'tag-ok', style: 'margin-left:8px' }, 'Đạt huy hiệu Unit ' + unit.unit) : null) : null));

  // 3 việc cần cải thiện
  const focus = weeklyFocus();
  right.appendChild(h('section', { class: 'card' },
    h('h2', {}, '3 việc cần cải thiện tuần này'),
    focus.length
      ? h('ul', { class: 'stack', style: 'list-style:none;margin:0;padding:0' }, focus.map((f) => h('li', { class: 'stack', style: 'gap:4px' },
          h('span', { class: 'code', style: 'align-self:flex-start' }, f.code),
          h('span', { class: 'strong' }, f.info.name_vi),
          h('span', { class: 'muted small' }, `Sai ${f.n} lần trong 14 ngày · mục tiêu đúng ${FOCUS_GOAL.target}/${FOCUS_GOAL.questions}`),
          h('a', { class: 'btn small soft', href: `#/luyen/ma/${f.code}`, style: 'align-self:flex-start' }, `Luyện ${FOCUS_GOAL.questions} câu`))))
      : h('p', { class: 'muted small' }, 'Chưa có lỗi nào được ghi. Khi em làm bài, app sẽ tìm ra 3 điểm cần luyện nhất.'),
    h('a', { href: '#/so-loi', class: 'small strong' }, 'Xem Sổ lỗi')));

  // Ôn thi
  const left2 = daysToExam();
  right.appendChild(h('section', { class: 'card accent' },
    h('h2', {}, 'Ôn thi cuối học kỳ 1'),
    h('p', { class: 'small' }, 'Đề 45 câu theo cấu trúc đề trên lớp, phạm vi Unit 1–6.'),
    h('p', { class: 'small strong' }, left2 === null ? 'Ngày thi: chị chưa nhập (Góc phụ huynh → Cài đặt).' : left2 >= 0 ? `Còn ${left2} ngày nữa là thi (${fmtDate(state.settings.examDate)}).` : `Đã thi ngày ${fmtDate(state.settings.examDate)}.`),
    h('a', { class: 'btn small outline', href: '#/de-thi', style: 'align-self:flex-start' }, 'Vào phòng đề thi')));

  main.appendChild(page);
}

function stat(label, value, sub) {
  return h('div', {}, h('div', { class: 'muted' }, label), h('div', { class: 'strong' }, value), sub ? h('div', { class: 'tiny muted' }, sub) : null);
}

export function describeBlocks(session, unit) {
  return session.blocks.map((b) => {
    switch (b.kind) {
      case 'vocab_learn': { const p = unit.parts.find((x) => x.id === b.part); return `${p.words.length} từ mới: ${p.title_vi.toLowerCase()}`; }
      case 'reading': return `Bài đọc: ${unit.passageById[b.id].title}`;
      case 'listening': return `Bài nghe: ${unit.passageById[b.id].title}`;
      case 'grammar': return `${unit.grammarById[b.id].title_vi} (5 bước)`;
      case 'pron': return `Phát âm ${unit.pronunciation.focus}`;
      case 'practice': return b.title_vi;
      case 'speaking': return unit.speakingById[b.id].title_vi;
      case 'writing': return unit.writingById[b.id].title_vi;
      case 'unit_test': return 'Bài kiểm tra 30 câu, 25 phút';
      case 'errors_review': return 'Xem lại Sổ lỗi';
      default: return '';
    }
  }).join(' · ');
}
