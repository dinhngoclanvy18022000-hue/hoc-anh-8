// Phòng Viết: viết câu (tự chấm) và viết đoạn (app kiểm tra sơ bộ, rồi nộp cho chị chấm).
// Đường dẫn: #/viet · #/viet/cau · #/viet/U06-W1

import { h, icon, copyText, toast } from '../util.js';
import { state, save } from '../store.js';
import { loadUnit } from '../content.js';
import { go } from '../nav.js';
import { checkWriting } from '../writecheck.js';
import { addSubmission, submissionBlock, pendingSubmissions } from '../exchange.js';
import { markDone } from '../plan.js';
import { runSet } from './practice.js';

export async function render(main, params) {
  const unit = await loadUnit(state.settings.currentUnit);
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  const back = h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/viet' }, icon('back', 16), 'Phòng Viết'));
  if (params[0] === 'cau') {
    page.classList.add('page-narrow');
    const box = h('div', { class: 'stack lg' });
    page.append(back, h('header', { class: 'page-head' }, h('h1', {}, 'Viết câu')), box);
    runSet(box, unit, 'WRITE', 'Viết câu', () => { markDone(unit.unit, 'practice', 'WRITE'); go('viet'); });
    return;
  }
  if (params[0] && unit.writingById[params[0]]) {
    const t = unit.writingById[params[0]];
    const box = h('div', { class: 'stack lg' });
    page.append(back, h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} · Mã bài ${t.id}`), h('h1', {}, t.title_vi)), box);
    runTask(box, unit, t.id, () => go('viet'));
    return;
  }
  page.append(h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} – ${unit.title}`), h('h1', {}, 'Phòng Viết')));
  page.appendChild(h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Viết câu'), h('span', { class: 'tag-info' }, 'Tự chấm')),
    h('p', { class: 'muted small' }, 'Sắp xếp từ, nối câu, viết lại câu, dịch câu ngắn.'),
    h('div', { class: 'row' }, h('a', { class: 'btn soft', href: '#/viet/cau' }, 'Luyện viết câu'))));
  for (const t of unit.writing) {
    const sub = [...state.submissions].reverse().find((s) => s.id === t.id);
    const status = !sub ? h('span', { class: 'tag-info' }, 'Chưa viết')
      : sub.status === 'pending' ? h('span', { class: 'tag-purple' }, 'Chờ chị chấm')
        : h('span', { class: 'tag-ok' }, `Đã chấm ${String(sub.result.total).replace('.', ',')}/10`);
    page.appendChild(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, t.title_vi), status),
      h('p', { class: 'small', lang: 'en' }, t.prompt),
      h('div', { class: 'row' },
        h('a', { class: 'btn soft', href: `#/viet/${t.id}` }, state.drafts[t.id] ? 'Viết tiếp' : 'Bắt đầu viết'),
        sub && sub.status === 'graded' ? h('a', { class: 'btn', href: `#/bai-cham/${t.id}` }, 'Xem nhận xét') : null)));
  }
}

export function runTask(box, unit, id, onDone) {
  const t = unit.writingById[id];
  const pending = pendingSubmissions().find((s) => s.id === id);
  const ta = h('textarea', { class: 'textarea', lang: 'en', spellcheck: 'true', rows: 10, 'aria-label': 'Bài làm của em', style: 'min-height:260px' });
  ta.value = state.drafts[id] || '';
  const count = h('span', { class: 'small muted' });
  const checkBox = h('div', { class: 'stack' });
  const submitBox = h('div', { class: 'stack' });
  const updateCount = () => {
    const n = (ta.value.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g) || []).length;
    count.textContent = `${n} từ · yêu cầu ${t.min_words}–${t.max_words} từ · đã lưu nháp`;
    return n;
  };
  let saveTimer;
  ta.addEventListener('input', () => {
    updateCount();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { state.drafts[id] = ta.value; save(); }, 500);
  });
  updateCount();

  const insert = (text) => {
    const start = ta.selectionStart ?? ta.value.length;
    const before = ta.value.slice(0, start);
    const sep = before && !/\s$/.test(before) ? ' ' : '';
    ta.value = before + sep + text + ' ' + ta.value.slice(ta.selectionEnd ?? start);
    ta.focus();
    ta.dispatchEvent(new Event('input'));
  };

  const runCheck = () => {
    const r = checkWriting(ta.value, t);
    const oks = r.items.filter((x) => x.level === 'ok');
    const warns = r.items.filter((x) => x.level === 'warn');
    checkBox.replaceChildren(h('section', { class: 'card' },
      h('h3', {}, 'Kiểm tra nhanh của app'),
      h('ul', { class: 'stack small', style: 'list-style:none;margin:0;padding:0' },
        oks.map((x) => h('li', { class: 'row', style: 'gap:8px;align-items:flex-start;flex-wrap:nowrap' }, h('span', { style: 'color:var(--ok)' }, icon('check', 18)), h('span', {}, x.msg)))),
      warns.length ? h('div', { class: 'stack' }, h('h3', {}, `App thấy ${warns.length} chỗ nên xem lại`),
        warns.map((x) => h('div', { class: 'feedback warn' }, icon('warn', 18), h('div', { class: 'fb-body' },
          x.excerpt ? h('strong', { lang: 'en' }, `"${x.excerpt}"`, x.code ? ` · ${x.code}` : '') : x.code ? h('strong', {}, x.code) : null,
          h('span', {}, x.msg))))) : h('div', { class: 'feedback ok' }, icon('check'), h('span', {}, 'App không thấy lỗi nào trong danh sách lỗi hay gặp.')),
      h('p', { class: 'tiny muted' }, 'App chỉ bắt được một số lỗi theo mẫu. Lỗi còn lại chị sẽ chấm kỹ theo rubric 10 điểm.')));
    return r;
  };

  const submit = () => {
    const r = checkWriting(ta.value, t);
    if (r.words < Math.round(t.min_words * 0.6) && !submitBox.dataset.confirm) {
      submitBox.dataset.confirm = '1';
      submitBox.replaceChildren(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, `Bài mới có ${r.words} từ, ngắn hơn nhiều so với yêu cầu. Bấm "Nộp cho chị chấm" lần nữa nếu em vẫn muốn nộp.`)));
      return;
    }
    state.drafts[id] = ta.value;
    const sub = addSubmission({
      id, kind: 'viet', unit: unit.unit, prompt: t.prompt,
      requirement: `${t.min_words}–${t.max_words} từ; cấu trúc mục tiêu: ${t.target_vi}; từ vựng gợi ý: ${t.suggested_words.join(', ')}`,
      text: ta.value.trim(),
    });
    markDone(unit.unit, 'writing', id);
    const block = submissionBlock(sub);
    submitBox.replaceChildren(h('section', { class: 'card primary' },
      h('div', { class: 'row between' }, h('h3', {}, 'Đã nộp. Bài đang chờ chị chấm.'),
        h('button', { class: 'btn soft small', type: 'button', onclick: async () => toast((await copyText(block)) ? 'Đã sao chép.' : 'Không sao chép được, chị bôi đen rồi sao chép nhé.') }, icon('copy', 16), 'Sao chép')),
      h('pre', { class: 'block' }, block),
      h('p', { class: 'small muted' }, 'Chị sẽ dán khối này vào Project để Claude chấm, rồi nhập mã kết quả ở Góc phụ huynh. Kết quả sẽ hiện ở Sổ lỗi và trang Hôm nay.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: onDone }, 'Xong'))));
    submitBox.scrollIntoView({ behavior: 'smooth' });
  };

  box.append(
    h('section', { class: 'card' },
      h('h2', { lang: 'en', style: 'font-size:18px' }, t.prompt),
      h('div', { class: 'row', style: 'gap:8px' },
        h('span', { class: 'chip' }, `${t.min_words}–${t.max_words} từ`),
        h('span', { class: 'chip' }, `Dùng ${t.target_vi}`),
        h('span', { class: 'chip' }, `Từ gợi ý: ${t.suggested_words.join(', ')}`)),
      h('details', { class: 'more' }, h('summary', {}, 'Dàn ý gợi ý'), h('ol', { class: 'small', style: 'margin:8px 0 0' }, t.outline_vi.map((o) => h('li', {}, o)))),
      h('div', { class: 'row', style: 'gap:6px' }, h('span', { class: 'small strong' }, 'Từ nối (bấm để chèn):'),
        t.linkers.map((l) => h('button', { class: 'chipbtn', type: 'button', lang: 'en', onclick: () => insert(l) }, l)))),
    pending ? h('div', { class: 'banner info' }, icon('bulb'), h('span', {}, 'Bài này đang chờ chị chấm. Nếu em sửa và nộp lại, bản mới sẽ thay bản cũ.')) : null,
    h('div', { class: 'cols' },
      h('div', { class: 'grow stack' }, h('label', { class: 'label' }, 'Bài làm của em'), ta,
        h('div', { class: 'row' }, count),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: runCheck }, 'Kiểm tra'),
          h('button', { class: 'btn primary', type: 'button', onclick: submit }, icon('send', 18), 'Nộp cho chị chấm'),
          h('button', { class: 'btn', type: 'button', onclick: () => { state.drafts[id] = ta.value; save(); onDone(); } }, 'Lưu nháp, làm sau'))),
      h('div', { class: 'side' }, checkBox)),
    submitBox);
  if (ta.value.trim()) runCheck();
  else checkBox.appendChild(h('div', { class: 'card soft tight small' }, 'Viết xong, bấm "Kiểm tra" để app soát nhanh độ dài, cấu trúc, dấu câu và các lỗi hay gặp.'));
  return () => { clearTimeout(saveTimer); state.drafts[id] = ta.value; save(); };
}

