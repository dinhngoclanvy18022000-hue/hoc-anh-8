// Ngữ pháp: mỗi chủ điểm học theo 5 bước (Khám phá, Quy tắc, Lỗi hay gặp, Luyện, Kiểm tra) + Vận dụng.
// Đường dẫn: #/ngu-phap · #/ngu-phap/G-FUT

import { h, clear, icon, rich, shuffle } from '../util.js';
import { state, save } from '../store.js';
import { loadUnit } from '../content.js';
import { go } from '../nav.js';
import { runPlayer } from '../player.js';
import { renderPaper } from '../paper.js';
import { speakLines } from '../speech.js';
import { questionsForCode, addXp } from '../progress.js';
import { markDone } from '../plan.js';
import { GRAMMAR_PASS, XP } from '../config.js';

const FEMALE_NAMES = ['Mai', 'Linh', 'Lan', 'Hoa', 'Anna', 'Lily', 'Mi'];
const STEPS = ['Khám phá', 'Quy tắc', 'Lỗi hay gặp', 'Luyện', 'Kiểm tra', 'Vận dụng'];

export async function render(main, params) {
  const unit = await loadUnit(state.settings.currentUnit);
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  if (params[0] && unit.grammarById[params[0]]) {
    page.classList.add('page-narrow');
    const g = unit.grammarById[params[0]];
    page.append(
      h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/ngu-phap' }, icon('back', 16), 'Ngữ pháp')),
      h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} · ${g.title}`), h('h1', {}, g.title_vi)));
    const box = h('div', { class: 'stack lg' });
    page.appendChild(box);
    runLesson(box, unit, g.id, () => { markDone(unit.unit, 'grammar', g.id); go('ngu-phap'); }, { standalone: true });
    return;
  }
  page.append(h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} – ${unit.title}`), h('h1', {}, 'Ngữ pháp')));
  for (const g of unit.grammar) {
    const st = state.grammar[g.id] || {};
    page.appendChild(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, g.title_vi), st.passed ? h('span', { class: 'tag-ok' }, icon('check', 14), `Đạt ${st.best}%`) : st.best !== undefined ? h('span', { class: 'tag-warn' }, `Lần trước ${st.best}%`) : h('span', { class: 'tag-info' }, 'Chưa học')),
      h('p', { class: 'muted small', lang: 'en' }, g.rules.map((r) => r.form).join('   ·   ')),
      h('div', { class: 'row' }, h('a', { class: 'btn soft', href: `#/ngu-phap/${g.id}` }, st.passed ? 'Ôn lại' : 'Học chủ điểm này'))));
  }
  page.appendChild(h('section', { class: 'card soft' }, h('h2', {}, 'Cụm từ có cấu trúc riêng'),
    h('p', { class: 'small' }, 'be in the habit of + V-ing (có thói quen làm gì), in a hurry, have an impact on…'),
    h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/luyen/bo/HABIT' }, 'Luyện 3 câu'))));
}

/**
 * Chạy một bài ngữ pháp. onDone gọi khi em hoàn tất (sau bước Kiểm tra, hoặc sau Vận dụng nếu em làm).
 */
export function runLesson(box, unit, id, onDone, { standalone = false } = {}) {
  const g = unit.grammarById[id];
  const st = state.grammar[id] || (state.grammar[id] = { step: 0 });
  let step = standalone ? 0 : Math.min(st.step || 0, 3);
  const stepper = h('div', { class: 'stepper' });
  const area = h('div', { class: 'stack lg' });
  box.append(stepper, area);

  function goStep(n) {
    step = n;
    st.step = Math.max(st.step || 0, n);
    save();
    draw();
    window.scrollTo(0, 0);
  }

  function draw() {
    clear(stepper);
    STEPS.forEach((name, i) => stepper.appendChild(h('button', {
      class: `s${i === step ? ' on' : i < (st.step || 0) || (i === 4 && st.passed) ? ' done' : ''}`, type: 'button',
      onclick: () => { if (i <= (st.step || 0) || standalone) goStep(i); },
    }, `${i + 1}. ${name}`)));
    clear(area);
    [discover, rules, errors, practice, check, apply][step]();
  }

  const nextBtn = (label, n) => h('button', { class: 'btn primary big', type: 'button', onclick: () => goStep(n) }, label, icon('arrow', 18));

  function discover() {
    const d = g.discover;
    area.append(
      h('p', { class: 'muted' }, d.intro_vi),
      h('section', { class: 'card' },
        h('div', { class: 'row' }, h('button', { class: 'btn soft small', type: 'button', onclick: () => speakLines(d.dialogue.map((l) => ({ text: l.text.replace(/\*\*/g, ''), speaker: l.speaker })), [...new Set(d.dialogue.map((l) => l.speaker))].map((n) => ({ id: n, voice: FEMALE_NAMES.includes(n) ? 'female' : 'male' }))) }, icon('play', 16), 'Nghe hội thoại')),
        h('div', { class: 'transcript', lang: 'en' }, d.dialogue.map((l) => h('div', { class: 'tline' }, h('span', { class: 'who' }, l.speaker), h('span', {}, ...rich(l.text)))))),
      h('section', { class: 'card' }, h('h3', {}, 'Em tự tìm quy luật'),
        d.questions.map((q, i) => {
          const ans = h('div', { class: 'feedback info', hidden: true }, icon('bulb'), h('span', {}, q.a_vi));
          return h('div', { class: 'stack', style: 'gap:6px' }, h('span', { class: 'strong' }, `${i + 1}. ${q.q_vi}`),
            h('button', { class: 'linkbtn', type: 'button', style: 'align-self:flex-start', onclick: (e) => { ans.hidden = false; e.target.remove(); } }, 'Nghĩ xong rồi, xem đáp án'), ans);
        })),
      nextBtn('Sang bước Quy tắc', 1));
  }

  function rules() {
    area.append(
      h('section', { class: 'card' }, h('h3', {}, 'Công thức'),
        h('div', { class: 'tablewrap' }, h('table', { class: 't' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', style: 'width:22%' }, 'Dạng'), h('th', { scope: 'col', style: 'width:38%' }, 'Công thức'), h('th', { scope: 'col', style: 'width:40%' }, 'Ví dụ'))),
          h('tbody', {}, g.rules.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.name_vi), h('td', { lang: 'en', class: 'strong' }, r.form), h('td', { lang: 'en' }, r.examples.join(' ')))))))),
      h('section', { class: 'card' }, h('h3', {}, 'Khi nào dùng'), h('ul', { class: 'stack', style: 'margin:0;padding-left:20px' }, g.uses_vi.map((u) => h('li', {}, u))),
        h('div', { class: 'row', style: 'gap:8px' }, h('span', { class: 'small strong' }, 'Dấu hiệu:'), g.signals.map((s) => h('span', { class: 'chip', lang: 'en' }, s)))),
      nextBtn('Sang bước Lỗi hay gặp', 2));
  }

  function errors() {
    area.append(h('p', { class: 'muted' }, 'Đọc câu sai, tự tìm chỗ sai trong đầu, rồi bấm để xem câu đúng.'),
      g.errors.map((e) => {
        const reveal = h('div', { class: 'stack', hidden: true, style: 'gap:6px' },
          h('span', {}, h('span', { class: 'tag-ok' }, 'Đúng'), ' ', h('span', { lang: 'en', class: 'strong' }, e.right)),
          h('span', { class: 'small' }, e.why_vi, ' ', h('span', { class: 'code' }, e.code)));
        return h('section', { class: 'card tight' },
          h('span', {}, h('span', { class: 'tag-bad' }, 'Sai'), ' ', h('span', { lang: 'en' }, h('s', {}, e.wrong))),
          h('button', { class: 'linkbtn', type: 'button', style: 'align-self:flex-start', onclick: (ev) => { reveal.hidden = false; ev.target.remove(); } }, 'Xem câu đúng'),
          reveal);
      }),
      nextBtn('Sang bước Luyện', 3));
  }

  function practice() {
    const qs = shuffle((unit.sets[`${id}:practice`] || []).map((q) => unit.questionById[q]));
    const wrap = h('div', { class: 'stack' });
    area.append(h('p', { class: 'muted' }, `${qs.length} câu luyện, có nhận xét ngay sau mỗi câu.`), wrap);
    runPlayer(wrap, { questions: qs, title: `Luyện: ${g.title_vi}`, src: 'grammar', onFinish: () => goStep(4), doneLabel: 'Sang bước Kiểm tra' });
  }

  function check() {
    const qs = shuffle((unit.sets[`${id}:check`] || []).map((q) => unit.questionById[q]));
    const after = h('div', { class: 'stack' });
    const paper = renderPaper({
      sections: [{ title: `Kiểm tra: ${g.title_vi}`, intro: `${qs.length} câu. Cần đúng từ ${Math.round(GRAMMAR_PASS * 100)}% để qua chủ điểm.`, questions: qs }],
      src: 'grammar-check',
      onSubmit: (results, sum) => {
        const passed = sum.ok / sum.total >= (g.pass_score || GRAMMAR_PASS);
        st.best = Math.max(st.best || 0, sum.percent);
        if (passed && !st.passed) addXp(XP.session);
        st.passed = st.passed || passed;
        save();
        const counts = {};
        results.filter((r) => !r.res.ok && r.res.code).forEach((r) => { counts[r.res.code] = (counts[r.res.code] || 0) + 1; });
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        after.append(passed
          ? h('div', { class: 'feedback ok' }, icon('check'), h('span', {}, `Đạt ${sum.percent}%. Em đã qua chủ điểm ${g.title_vi}!`))
          : h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, `Được ${sum.percent}%, chưa đạt ${Math.round(GRAMMAR_PASS * 100)}%. `, top ? `Em sai nhiều nhất ở ${top[0]}. Luyện thêm 10 câu về lỗi này rồi làm lại bài kiểm tra nhé.` : 'Em xem lại quy tắc rồi làm lại nhé.')),
        h('div', { class: 'row' },
          !passed && top ? h('button', { class: 'btn soft', type: 'button', onclick: () => extraPractice(top[0]) }, `Luyện thêm lỗi ${top[0]}`) : null,
          !passed ? h('button', { class: 'btn', type: 'button', onclick: () => goStep(4) }, icon('replay', 16), 'Làm lại bài kiểm tra') : null,
          h('button', { class: 'btn', type: 'button', onclick: () => goStep(5) }, 'Vận dụng: tự viết 3 câu'),
          h('button', { class: 'btn primary', type: 'button', onclick: onDone }, standalone ? 'Xong' : 'Tiếp tục buổi học')));
      },
    });
    area.append(paper.el, after);
  }

  function extraPractice(code) {
    clear(area);
    const wrap = h('div', { class: 'stack' });
    area.append(h('p', { class: 'muted' }, `10 câu tập trung vào lỗi ${code}.`), wrap);
    runPlayer(wrap, { questions: questionsForCode(code, 10), title: `Luyện lỗi ${code}`, src: 'focus', onFinish: () => goStep(4), doneLabel: 'Làm lại bài kiểm tra' });
  }

  function apply() {
    const a = g.apply;
    const ta = h('textarea', { class: 'textarea', lang: 'en', rows: 5, placeholder: a.example, 'aria-label': 'Các câu em viết' });
    ta.value = st.applied || '';
    const out = h('div', { class: 'stack' });
    area.append(
      h('section', { class: 'card' }, h('h3', {}, 'Vận dụng'), h('p', {}, a.prompt_vi), h('p', { class: 'small muted' }, 'Mỗi câu một dòng.'), ta,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => { st.applied = ta.value; save(); out.replaceChildren(...checkApply(a, ta.value)); } }, 'Kiểm tra câu của em'),
          h('button', { class: 'btn', type: 'button', onclick: onDone }, standalone ? 'Xong' : 'Tiếp tục buổi học')),
        out));
  }

  draw();
}

/** Kiểm tra câu vận dụng: có dùng cấu trúc không, có lỗi hay gặp không. */
export function checkApply(a, text) {
  const sentences = text.split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 3);
  const out = [];
  if (sentences.length < a.min_sentences) out.push(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, `Em mới viết ${sentences.length} câu, cần ${a.min_sentences} câu.`)));
  sentences.forEach((s, i) => {
    const issues = [];
    if (!new RegExp(a.must_match, 'i').test(s)) issues.push(a.must_match_vi);
    if (a.need_one_of && !new RegExp(a.need_one_of, 'i').test(s)) issues.push(a.need_one_of_vi);
    for (const w of a.warn_patterns || []) if (new RegExp(w.pattern, 'i').test(s)) issues.push(`${w.message_vi} (${w.code})`);
    if (!/^[A-Z]/.test(s)) issues.push('Viết hoa chữ cái đầu câu.');
    if (!/[.!?]$/.test(s)) issues.push('Thêm dấu chấm cuối câu.');
    out.push(h('div', { class: `feedback ${issues.length ? 'warn' : 'ok'}` }, icon(issues.length ? 'warn' : 'check'),
      h('div', { class: 'fb-body' }, h('span', { lang: 'en', class: 'strong' }, `${i + 1}. ${s}`), issues.length ? issues.map((x) => h('span', {}, x)) : h('span', {}, 'Câu này dùng đúng cấu trúc.'))));
  });
  out.push(h('p', { class: 'small muted' }, 'App chỉ kiểm tra cấu trúc. Nếu muốn chị chấm kỹ, em chép các câu này vào bài viết đoạn ở Phòng Viết.'));
  return out;
}

