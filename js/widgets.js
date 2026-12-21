// Các mảnh giao diện dùng chung cho câu hỏi: đề, ô trả lời, phần nhận xét.

import { h, clear, icon, rich, shuffle } from './util.js';
import { isOptionType, grade } from './grading.js';
import { speak } from './speech.js';
import { findWord, findGrammar, errorCode } from './content.js';
import { reportButton } from './report.js';

/** Đề câu hỏi. Với câu tìm lỗi sai: gạch chân và đánh chữ A–D cho từng phần. */
export function renderPrompt(q, { number, small } = {}) {
  const wrap = h('div', { class: `q-prompt${small ? ' small' : ''}`, lang: q.skill === 'vocab' && q.gen ? 'vi' : 'en' });
  if (number) wrap.appendChild(h('span', { class: 'q-num' }, `${number}.`));
  if (q.type === 'reorder') {
    wrap.setAttribute('lang', 'vi');
    wrap.appendChild(document.createTextNode('Sắp xếp các cụm từ thành câu đúng.'));
  } else if (q.type === 'error_id') {
    let text = q.prompt;
    const parts = [];
    for (const o of q.options) {
      const marker = `(${o.id}) ${o.text}`;
      const i = text.indexOf(marker);
      if (i < 0) continue;
      parts.push({ i, len: marker.length, o });
    }
    parts.sort((a, b) => a.i - b.i);
    let last = 0;
    for (const p of parts) {
      wrap.appendChild(document.createTextNode(text.slice(last, p.i)));
      wrap.appendChild(h('span', { class: 'seg' }, p.o.text, h('sup', {}, p.o.id)));
      last = p.i + p.len;
    }
    wrap.appendChild(document.createTextNode(text.slice(last)));
  } else if (q.type !== 'reorder') {
    const isVi = /[ăâđêôơưàáảãạ]/i.test(q.prompt.split('\n')[0]) || q.gen;
    if (isVi) wrap.setAttribute('lang', 'vi');
    wrap.append(...rich(q.prompt));
  }
  if (q.hint_word) wrap.append(' ', h('span', { class: 'q-hint' }, q.type === 'word_form' ? `(${q.hint_word})` : q.hint_word));
  if (q.audio) {
    wrap.append(' ', h('button', { class: 'btn soft small', type: 'button', onclick: () => speak(q.audio) }, icon('speaker', 18), 'Nghe'));
    setTimeout(() => speak(q.audio), 250);
  }
  return wrap;
}

/**
 * Ô trả lời theo dạng câu. Trả về { el, value(), lock(result), focus() }.
 * onEnter: gọi khi em nhấn Enter (để bấm Kiểm tra nhanh).
 */
export function renderInput(q, { onEnter, onChange } = {}) {
  if (isOptionType(q)) return optionInput(q, onChange);
  if (q.type === 'reorder') return reorderInput(q, onChange);
  return textInput(q, onEnter, onChange);
}

function optionInput(q, onChange) {
  let picked = null;
  const buttons = q.options.map((o) => {
    const b = h('button', { class: 'opt', type: 'button', 'aria-pressed': 'false' },
      h('span', { class: 'letter' }, o.id), h('span', { lang: 'en' }, ...rich(o.text)));
    b.addEventListener('click', () => {
      if (b.disabled) return;
      picked = o.id;
      buttons.forEach((x) => { x.classList.remove('picked'); x.setAttribute('aria-pressed', 'false'); });
      b.classList.add('picked');
      b.setAttribute('aria-pressed', 'true');
      if (onChange) onChange(picked);
    });
    return b;
  });
  const single = q.options.some((o) => o.text.length > 34) || q.type === 'true_false_ng';
  const el = h('div', { class: `opts${single ? ' one' : ''}`, role: 'group' }, buttons);
  return {
    el,
    value: () => picked,
    set(v) { const i = q.options.findIndex((o) => o.id === v); if (i >= 0) buttons[i].click(); },
    lock(result) {
      buttons.forEach((b, i) => {
        b.disabled = true;
        const id = q.options[i].id;
        b.classList.remove('picked');
        if (id === q.answer.option) { b.classList.add('right'); b.querySelector('.letter').textContent = '✓'; }
        else if (id === picked) { b.classList.add('wrong'); b.querySelector('.letter').textContent = '✗'; }
      });
    },
    focus() { buttons[0].focus(); },
  };
}

function textInput(q, onEnter, onChange) {
  const long = ['transform', 'combine', 'short_answer'].includes(q.type) && !q.passage_id;
  const input = long
    ? h('textarea', { class: 'textarea', rows: 2, lang: 'en', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Câu trả lời', style: 'min-height:64px' })
    : h('input', { class: 'input', type: 'text', lang: 'en', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'Câu trả lời' });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (onEnter) onEnter(); }
  });
  input.addEventListener('input', () => { if (onChange) onChange(input.value); });
  const label = { word_form: 'Viết dạng đúng của từ trong ngoặc:', transform: 'Viết lại câu, giữ nguyên nghĩa' + (q.hint_word ? `, dùng từ gợi ý:` : ':'), combine: 'Nối hai câu thành một' + (q.hint_word ? `, dùng từ gợi ý:` : ':') }[q.type];
  const el = h('div', { class: 'field' }, label ? h('span', { class: 'label' }, label) : null, input);
  return {
    el,
    value: () => input.value,
    set(v) { input.value = v; },
    lock(result) {
      input.disabled = true;
      input.classList.add(result.ok ? 'right' : 'wrong');
    },
    focus() { input.focus(); },
  };
}

function reorderInput(q, onChange) {
  const pieces = q.prompt.split('/').map((s) => s.trim()).filter(Boolean);
  const order = [];
  const pool = h('div', { class: 'chips-pool' });
  const answer = h('div', { class: 'chips-answer', 'aria-label': 'Câu em sắp xếp' });
  const chips = shuffle(pieces.map((p, i) => ({ p, i })));
  const render = () => {
    clear(pool);
    clear(answer);
    for (const c of chips) {
      const used = order.includes(c.i);
      pool.appendChild(h('button', { class: `chipbtn${used ? ' used' : ''}`, type: 'button', lang: 'en', disabled: used, onclick: () => { order.push(c.i); render(); if (onChange) onChange(); } }, c.p));
    }
    if (!order.length) answer.appendChild(h('span', { class: 'muted small', style: 'padding:10px' }, 'Bấm các cụm từ theo đúng thứ tự.'));
    order.forEach((i, k) => {
      answer.appendChild(h('button', { class: 'chipbtn', type: 'button', lang: 'en', title: 'Bấm để bỏ ra', onclick: () => { order.splice(k, 1); render(); if (onChange) onChange(); } }, pieces[i]));
    });
  };
  render();
  const el = h('div', { class: 'stack' }, answer, pool);
  return {
    el,
    value: () => order.map((i) => pieces[i]).join(' '),
    lock(result) {
      el.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      answer.style.borderColor = result.ok ? 'var(--ok)' : 'var(--bad)';
    },
    focus() { const b = pool.querySelector('button'); if (b) b.focus(); },
  };
}

/**
 * Nhận xét 3 lớp: đúng hay sai và đáp án; vì sao đáp án đúng; vì sao lựa chọn của em sai.
 */
export function renderFeedback(q, result) {
  const kind = result.ok ? (result.close ? 'warn' : 'ok') : (result.close ? 'warn' : 'bad');
  const body = h('div', { class: 'fb-body' });
  if (result.ok) {
    body.appendChild(h('strong', {}, result.close ? 'Đúng (chú ý chính tả).' : 'Đúng rồi!'));
  } else {
    body.appendChild(h('strong', {}, result.close ? 'Gần đúng.' : 'Chưa đúng.', result.code ? ` (${result.code} · ${errorCode(result.code).name_vi})` : ''));
    body.appendChild(h('span', {}, 'Đáp án: ', h('strong', { lang: 'en' }, ...rich(result.correct))));
  }
  if (result.feedback_vi) body.appendChild(h('span', {}, result.feedback_vi));
  if (q.explanation_vi) body.appendChild(h('span', { class: 'why' }, ...rich(q.explanation_vi)));
  const lesson = lessonLink(q);
  if (lesson && !result.ok) body.appendChild(lesson);
  body.appendChild(reportButton(q, result));
  return h('div', { class: `feedback ${kind}`, role: 'status' }, icon(result.ok ? 'check' : 'x', 20, { width: 2.4 }), body);
}

/** Nút mở nhanh bài học liên quan (thẻ từ hoặc quy tắc ngữ pháp) ngay tại chỗ. */
function lessonLink(q) {
  const ref = q.lesson_ref;
  if (!ref) return null;
  const word = findWord(ref);
  if (word) {
    return h('details', { class: 'more' }, h('summary', {}, `Xem lại thẻ từ: ${word.word}`),
      h('div', { class: 'stack small', style: 'padding-top:8px' },
        h('span', {}, h('strong', { lang: 'en' }, word.word), ` ${word.ipa.uk} – ${word.meaning_vi.join('; ')}`),
        h('span', { lang: 'en' }, word.examples[0].en),
        word.collocations.length ? h('span', { class: 'muted' }, 'Hay đi cùng: ', word.collocations.join(' · ')) : null));
  }
  const g = findGrammar(ref);
  if (g) {
    return h('details', { class: 'more' }, h('summary', {}, `Xem lại quy tắc: ${g.lesson.title_vi}`),
      h('div', { class: 'stack small', style: 'padding-top:8px' },
        g.lesson.rules.map((r) => h('span', {}, h('strong', {}, r.name_vi + ': '), h('span', { lang: 'en' }, r.form)))));
  }
  return null;
}

/** Chấm và khóa một câu đã hiển thị. */
export function checkAndLock(q, input) {
  const given = input.value();
  const result = grade(q, given);
  result.given = given;
  input.lock(result);
  return result;
}
