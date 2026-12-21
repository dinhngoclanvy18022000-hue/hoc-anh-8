// Sổ lỗi và Tiến bộ: điểm năng lực theo kỹ năng, bảng lỗi 14 ngày, bài chị đã chấm.
// Đường dẫn: #/so-loi · #/bai-cham/U06-W1

import { h, icon, fmtDate, toast } from '../util.js';
import { save } from '../store.js';
import { loadAllUnits, errorCode } from '../content.js';
import { masteryScore, masteryLastWeek, errorTable, weekSummary } from '../progress.js';
import { gradedSubmissions } from '../exchange.js';
import { SKILLS, SKILL_ORDER, MASTERY_LEVELS } from '../config.js';

export async function render(main, params, ctx) {
  await loadAllUnits();
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  if (ctx.route === 'bai-cham' && params[0]) { renderGraded(page, params[0]); return; }
  const wk = weekSummary(0);
  page.append(
    h('header', { class: 'row between', style: 'align-items:flex-end' },
      h('div', { class: 'page-head' }, h('span', { class: 'sub' }, '14 ngày gần nhất'), h('h1', {}, 'Sổ lỗi và Tiến bộ')),
      h('span', { class: 'small muted' }, `Tuần này: học ${wk.studyDays}/7 ngày · ${wk.minutes} phút`)));
  page.append(masteryTiles(), errorSection(), gradedSection());
}

function levelText(score) {
  if (score === null) return '';
  return score < MASTERY_LEVELS.weak ? 'cần luyện thêm' : score < MASTERY_LEVELS.ok ? 'đang củng cố' : 'vững';
}

function masteryTiles() {
  return h('section', { class: 'stack' },
    h('h2', {}, 'Mức nắm vững theo kỹ năng'),
    h('div', { class: 'grid three' }, SKILL_ORDER.map((s) => {
      const score = masteryScore(`skill:${s}`);
      const prev = masteryLastWeek(`skill:${s}`);
      const diff = score !== null && prev !== null ? score - prev : null;
      return h('div', { class: 'tile' },
        h('div', { class: 'row between' }, h('span', {}, SKILLS[s]), h('strong', {}, score === null ? '—' : `${score}%`)),
        h('div', { class: `bar${score !== null && score >= MASTERY_LEVELS.ok ? ' ok' : ''}`, role: 'img', 'aria-label': score === null ? 'Chưa có dữ liệu' : `${score}%` }, h('span', { style: `width:${score || 0}%` })),
        h('span', { class: 'tiny muted' }, score === null ? 'Chưa có dữ liệu' : diff === null ? levelText(score) : `${diff > 0 ? '↑' : diff < 0 ? '↓' : '→'} ${Math.abs(diff)} điểm so với tuần trước · ${levelText(score)}`));
    })),
    h('p', { class: 'tiny muted' }, 'Điểm năng lực tính theo trung bình trượt: kết quả gần đây nặng ký hơn. Dưới 60 là cần luyện, 60–79 đang củng cố, từ 80 là vững.'));
}

function errorSection() {
  const rows = errorTable();
  const groups = ['Tất cả', 'Từ vựng', 'Ngữ pháp', 'Phát âm', 'Nghe', 'Đọc', 'Viết'];
  let filter = 'Tất cả';
  const body = h('tbody');
  const draw = () => {
    body.replaceChildren(...rows.filter((r) => filter === 'Tất cả' || r.info.group === filter).map((r, i) => h('tr', {},
      h('th', { scope: 'row' }, h('div', { class: 'stack', style: 'gap:4px' }, h('span', { class: 'strong' }, r.code), i < 3 && filter === 'Tất cả' ? h('span', { class: 'tag-info', style: 'align-self:flex-start' }, 'Tuần này') : null)),
      h('td', {}, h('div', { class: 'stack', style: 'gap:2px' }, h('span', {}, r.info.name_vi), h('span', { class: 'tiny muted' }, r.info.explain_vi))),
      h('td', { class: 'num' }, String(r.n)),
      h('td', { class: 'small' }, `${fmtDate(r.last)} · ${srcName(r.lastSrc)}`),
      h('td', { class: 'small', style: `color:var(--${r.trend === 'up' ? 'accent' : r.trend === 'down' ? 'ok' : 'ink-2'})` }, { up: '↑ Tăng', down: '↓ Giảm', same: '→ Như cũ', new: 'Mới' }[r.trend]),
      h('td', {}, h('a', { href: `#/luyen/ma/${r.code}`, class: 'strong small' }, 'Luyện 10 câu')))));
    if (!body.children.length) body.appendChild(h('tr', {}, h('td', { colspan: '6', class: 'muted center' }, 'Chưa có lỗi nào trong nhóm này.')));
  };
  const chips = groups.map((g) => {
    const b = h('button', { class: `btn small ${g === filter ? 'primary' : ''}`, type: 'button', 'aria-pressed': String(g === filter) }, g);
    b.addEventListener('click', () => { filter = g; chips.forEach((c) => { const on = c.textContent === g; c.classList.toggle('primary', on); c.setAttribute('aria-pressed', String(on)); }); draw(); });
    return b;
  });
  draw();
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Sổ lỗi'), h('div', { class: 'row', style: 'gap:6px' }, chips)),
    rows.length ? h('div', { class: 'tablewrap' }, h('table', { class: 't', style: 'min-width:720px' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col', style: 'width:13%' }, 'Mã lỗi'), h('th', { scope: 'col', style: 'width:37%' }, 'Lỗi'), h('th', { scope: 'col', style: 'width:8%', class: 'num' }, 'Số lần'),
        h('th', { scope: 'col', style: 'width:18%' }, 'Gặp gần nhất'), h('th', { scope: 'col', style: 'width:11%' }, 'Xu hướng'), h('th', { scope: 'col', style: 'width:13%' }, ''))),
      body)) : h('div', { class: 'empty' }, 'Chưa có lỗi nào được ghi trong 14 ngày qua. Làm bài để app tìm ra điểm cần luyện.'),
    h('p', { class: 'tiny muted' }, 'Xếp theo mức ưu tiên: số lần sai × độ gần đây × trọng số trong đề (lỗi từ vựng, ngữ pháp, đọc tính 1,5). 3 lỗi đầu là việc cần cải thiện của tuần này.'));
}

function srcName(src) {
  return { practice: 'Luyện tập', review: 'Ôn tập', reading: 'Phòng Đọc', listening: 'Phòng Nghe', speaking: 'Phòng Nói', pron: 'Phát âm', grammar: 'Ngữ pháp', 'grammar-check': 'Kiểm tra ngữ pháp', learn: 'Học từ', wrapup: 'Tổng kết', focus: 'Luyện lỗi', test: 'Kiểm tra unit', exam: 'Đề thi', diagnostic: 'Chẩn đoán', cham: 'Chị chấm' }[src] || src || '';
}

function gradedSection() {
  const list = gradedSubmissions();
  return h('section', { class: 'card' },
    h('h2', {}, 'Bài chị đã chấm'),
    list.length ? h('div', { class: 'stack' }, list.map((s) => h('div', { class: 'row between', style: 'border-top:1px solid var(--border);padding-top:10px' },
      h('div', { class: 'stack', style: 'gap:2px' }, h('strong', {}, `${s.id} · ${s.kind === 'noi' ? 'Bài nói' : 'Bài viết'}`), h('span', { class: 'tiny muted' }, `Chấm ngày ${fmtDate(s.gradedAt.slice(0, 10))}`)),
      h('div', { class: 'row' }, h('span', { style: 'font-size:22px;font-weight:700;color:var(--primary-ink)' }, `${String(s.result.total).replace('.', ',')}/10`),
        h('a', { class: 'btn small soft', href: `#/bai-cham/${encodeURIComponent(s.id)}` }, s.rewrite2 ? 'Xem lại' : 'Xem và viết lại')))))
      : h('p', { class: 'muted small' }, 'Chưa có bài nào được chấm. Bài viết đoạn và bài nói 1 phút sẽ được chị chấm mỗi chủ nhật.'));
}

/** Trang xem bài đã chấm: điểm 4 tiêu chí, lỗi đánh dấu trong bài, viết lại bản 2 rồi mới xem bản sửa mẫu. */
function renderGraded(page, id) {
  const sub = gradedSubmissions().find((s) => s.id === id);
  page.append(h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/so-loi' }, icon('back', 16), 'Sổ lỗi')));
  if (!sub) { page.appendChild(h('div', { class: 'empty' }, 'Không tìm thấy bài này.')); return; }
  sub.seen = true;
  save();
  const r = sub.result;
  const crit = [['task', 'Yêu cầu, nội dung'], ['org', 'Bố cục, liên kết'], ['vocab', 'Từ vựng'], ['grammar', 'Ngữ pháp, chính tả']];
  page.append(
    h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `${sub.id} · ${sub.kind === 'noi' ? 'Bài nói' : 'Bài viết'}`), h('h1', {}, 'Nhận xét của chị')),
    h('section', { class: 'card' },
      h('div', { class: 'row between' }, h('div', { class: 'score-big' }, `${String(r.total).replace('.', ',')}/10`),
        h('div', { class: 'grid four small', style: 'flex:1;min-width:280px' }, crit.map(([k, label]) => h('div', { class: 'tile', style: r.scores[k] <= 1 ? 'background:var(--bad-soft)' : '' }, h('span', { class: 'muted' }, label), h('strong', {}, `${String(r.scores[k]).replace('.', ',')}/2,5`))))),
      h('div', { class: 'cols' },
        h('div', { class: 'grow stack', style: 'gap:6px' }, h('h3', {}, 'Điểm làm tốt'), h('ul', { class: 'small', style: 'margin:0;padding-left:20px' }, r.strengths.map((x) => h('li', {}, x)))),
        h('div', { class: 'side stack', style: 'gap:6px' }, h('h3', {}, 'Việc cần cải thiện'), h('ul', { class: 'small', style: 'margin:0;padding-left:20px' }, r.next.map((x) => h('li', {}, x))))),
      r.focus_codes.length ? h('div', { class: 'row', style: 'gap:8px' }, h('span', { class: 'small strong' }, 'Luyện thêm:'), r.focus_codes.map((c) => h('a', { class: 'btn small soft', href: `#/luyen/ma/${c}` }, `${c} · ${errorCode(c).name_vi}`))) : null));

  // Bài làm với lỗi được tô
  if (sub.text) {
    const p = h('p', { lang: 'en', style: 'line-height:1.9;font-size:17px' });
    const marks = r.errors.map((e, i) => ({ ...e, i })).filter((e) => sub.text.includes(e.quote));
    let used = 0;
    const order = marks.map((e) => ({ e, pos: sub.text.indexOf(e.quote) })).sort((a, b) => a.pos - b.pos);
    for (const { e, pos } of order) {
      if (pos < used) continue;
      p.append(sub.text.slice(used, pos), h('mark', { class: 'ev', title: e.code }, e.quote, h('sup', { style: 'font-weight:700;color:var(--bad)' }, String(e.i + 1))));
      used = pos + e.quote.length;
    }
    p.append(sub.text.slice(used));
    page.appendChild(h('section', { class: 'card' }, h('h3', {}, sub.kind === 'noi' ? 'Bài nói (chữ máy chép)' : 'Bài làm của em'), p));
  }

  const showFix = Boolean(sub.rewrite2);
  const errList = h('section', { class: 'card' },
    h('h3', {}, `Các lỗi (${r.errors.length})`),
    h('p', { class: 'small muted' }, showFix ? 'Cách sửa của từng lỗi:' : 'Em đọc lỗi và lời giải thích, tự viết lại bài (bản 2) ở dưới, rồi mới xem cách sửa và bản sửa mẫu.'),
    h('ol', { class: 'stack', style: 'margin:0;padding-left:22px' }, r.errors.map((e) => h('li', { class: 'stack', style: 'gap:2px' },
      h('span', {}, h('strong', { lang: 'en' }, `"${e.quote}"`), ' ', h('span', { class: 'code' }, e.code), ' ', e.severity === 'nang' ? h('span', { class: 'tag-bad' }, 'lỗi nặng') : h('span', { class: 'tag-warn' }, 'lỗi nhẹ'), e.maybe_asr ? h('span', { class: 'tag-info', style: 'margin-left:4px' }, 'có thể do máy nghe nhầm') : null),
      h('span', { class: 'small' }, e.note_vi),
      showFix ? h('span', { class: 'small' }, '→ ', h('strong', { lang: 'en', style: 'color:var(--ok)' }, e.fix)) : null))));
  page.appendChild(errList);

  const ta = h('textarea', { class: 'textarea', lang: 'en', rows: 8, 'aria-label': 'Bài viết lại (bản 2)' });
  ta.value = sub.rewrite2 || sub.text || '';
  page.appendChild(h('section', { class: 'card' },
    h('h3', {}, 'Bản 2 của em'),
    h('p', { class: 'small muted' }, 'Sửa các chỗ bị đánh dấu ngay trong bài của em.'),
    ta,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => {
      if (!ta.value.trim() || ta.value.trim() === (sub.text || '').trim()) { toast('Em sửa ít nhất một lỗi trước khi lưu bản 2 nhé.'); return; }
      sub.rewrite2 = ta.value;
      save();
      page.replaceChildren();
      renderGraded(page, id);
      toast('Đã lưu bản 2. Giờ em xem bản sửa mẫu nhé.', 'ok');
    } }, sub.rewrite2 ? 'Lưu lại bản 2' : 'Lưu bản 2 và xem bản sửa mẫu'))));
  if (showFix) {
    page.appendChild(h('section', { class: 'card soft' }, h('h3', {}, 'Bản sửa mẫu'), h('p', { lang: 'en', style: 'line-height:1.8' }, r.rewrite),
      h('p', { class: 'small muted' }, 'So sánh với bản 2 của em: chỗ nào em đã sửa đúng, chỗ nào còn sót?')));
  }
}

/** Khối cuối buổi 10: xem nhanh 3 lỗi cần luyện. */
export function runReviewBlock(box, onDone) {
  const top = errorTable().slice(0, 3);
  box.append(h('section', { class: 'card' },
    h('h2', {}, 'Xem lại Sổ lỗi'),
    top.length ? h('ul', { class: 'stack', style: 'margin:0;padding-left:20px' }, top.map((r) => h('li', {}, h('strong', {}, `${r.code} · ${r.info.name_vi}`), `: sai ${r.n} lần. `, h('a', { href: `#/luyen/ma/${r.code}` }, 'Luyện 10 câu'))))
      : h('p', { class: 'muted' }, 'Chưa có lỗi nào. Giỏi lắm!'),
    h('p', { class: 'small muted' }, 'Tuần sau, app sẽ đưa bài luyện cho các lỗi này vào phần ôn đầu buổi.'),
    h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: onDone }, 'Tiếp tục', icon('arrow', 18)))));
}
