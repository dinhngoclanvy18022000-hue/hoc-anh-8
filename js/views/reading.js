// Phòng Đọc: bài đọc chạm-để-tra nghĩa, nghe đọc mẫu, câu hỏi, tô sáng câu bằng chứng sau khi nộp.
// Đường dẫn: #/doc · #/doc/U06-RA

import { h, icon, countWords } from '../util.js';
import { state, save } from '../store.js';
import { loadUnit } from '../content.js';
import { go } from '../nav.js';
import { renderPaper } from '../paper.js';
import { speak, speakLines, stopSpeaking } from '../speech.js';
import { markDone, isDone } from '../plan.js';

export async function render(main, params) {
  const unit = await loadUnit(state.settings.currentUnit);
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  const p = params[0] && unit.passageById[params[0]];
  if (p && p.kind === 'reading' && !p.id.endsWith('T')) {
    page.append(h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/doc' }, icon('back', 16), 'Phòng Đọc')));
    const box = h('div', { class: 'stack lg' });
    page.appendChild(box);
    runPassage(box, unit, p.id, () => go('doc'));
    return () => stopSpeaking();
  }
  page.append(h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} – ${unit.title}`), h('h1', {}, 'Phòng Đọc')));
  for (const ps of unit.passages.filter((x) => x.kind === 'reading' && !x.id.endsWith('T'))) {
    const done = state.units[unit.unit]?.passages?.[ps.id];
    page.appendChild(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { lang: 'en' }, ps.title), done ? h('span', { class: 'tag-ok' }, icon('check', 14), typeof done === 'object' ? `${done.ok}/${done.total}` : 'Đã làm') : h('span', { class: 'tag-info' }, 'Chưa làm')),
      h('p', { class: 'muted small' }, `Bài ${ps.level} · ${genreVi(ps.genre)} · ${ps.word_count} từ · ${ps.question_ids.length} câu hỏi`),
      h('div', { class: 'row' }, h('a', { class: 'btn soft', href: `#/doc/${ps.id}` }, done ? 'Đọc lại' : 'Đọc bài này'))));
  }
  return () => stopSpeaking();
}

export function genreVi(g) {
  return { email: 'thư điện tử', blog: 'bài blog', article: 'bài báo', advert: 'quảng cáo', notice: 'thông báo', dialogue: 'hội thoại', talk: 'bài nói', announcement: 'thông báo', story: 'câu chuyện' }[g] || g;
}

/** Bảng tra nghĩa nhanh: từ trong thẻ từ (kể cả họ từ) và từ chú giải của bài. */
function buildLexicon(unit, passage) {
  const lex = new Map();
  for (const c of unit.vocab) {
    for (const w of [c.word, ...c.family.map((f) => f.word)]) {
      if (!w.includes(' ')) lex.set(w.toLowerCase(), { word: c.word, meaning_vi: c.meaning_vi.join('; '), card: c.id, ipa: c.ipa.uk });
    }
    if (c.word.includes(' ')) {
      const last = c.word.split(' ').pop().toLowerCase();
      if (!lex.has(last) && last.length > 3) lex.set(last, { word: c.word, meaning_vi: c.meaning_vi.join('; '), card: c.id });
    }
  }
  for (const g of passage.glossary || []) lex.set(g.word.toLowerCase().split(' ')[0], { word: g.word, meaning_vi: g.meaning_vi });
  return lex;
}

function lookup(lex, raw) {
  const w = raw.toLowerCase().replace(/[’']s$/, '');
  const cands = [w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ies$/, 'y'), w.replace(/ed$/, ''), w.replace(/d$/, ''), w.replace(/ing$/, ''), w.replace(/ing$/, 'e')];
  for (const c of cands) if (lex.has(c)) return lex.get(c);
  return null;
}

let popEl = null;
function closePop() { if (popEl) { popEl.remove(); popEl = null; } }

function showGloss(target, entry, raw, passageId) {
  closePop();
  const r = target.getBoundingClientRect();
  const added = entry && (entry.card ? state.wordbook.includes(entry.card) : (state.glossNotes || []).some((g) => g.word === entry.word));
  if (entry) {
    if (entry.card && !state.wordbook.includes(entry.card)) state.wordbook.push(entry.card);
    else if (!entry.card && !added) { state.glossNotes = state.glossNotes || []; state.glossNotes.push({ word: entry.word, meaning_vi: entry.meaning_vi, from: passageId }); }
    save();
  }
  popEl = h('div', { class: 'gloss-pop', role: 'dialog' },
    h('div', { class: 'row between' }, h('strong', { lang: 'en' }, entry ? entry.word : raw), h('button', { class: 'btn small', type: 'button', 'aria-label': 'Nghe', onclick: () => speak(entry ? entry.word : raw) }, icon('speaker', 14))),
    entry && entry.ipa ? h('span', { class: 'muted small' }, entry.ipa) : null,
    h('span', {}, entry ? entry.meaning_vi : 'Từ này chưa có trong từ điển của app.'),
    entry ? h('span', { class: 'tiny muted' }, 'Đã thêm vào Sổ từ.') : null,
    entry && entry.card ? h('a', { class: 'small', href: `#/tu-vung/the/${entry.card}` }, 'Mở thẻ từ') : null,
    h('button', { class: 'btn small', type: 'button', onclick: closePop }, 'Đóng'));
  document.body.appendChild(popEl);
  const top = Math.min(window.innerHeight - popEl.offsetHeight - 8, r.bottom + 6);
  const left = Math.min(window.innerWidth - popEl.offsetWidth - 8, Math.max(8, r.left));
  popEl.style.top = `${top}px`;
  popEl.style.left = `${left}px`;
}

/** Vẽ một đoạn văn: mỗi từ bấm được; các đoạn trùng câu bằng chứng được tô sáng. */
export function paragraph(text, lex, marks, passageId) {
  const p = h('p', {});
  const lower = text.toLowerCase();
  const ranges = [];
  for (const m of marks) {
    const i = lower.indexOf(m.toLowerCase());
    if (i >= 0) ranges.push([i, i + m.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let pos = 0;
  const pushWords = (container, s) => {
    for (const part of s.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { container.appendChild(document.createTextNode(part)); continue; }
      const m = part.match(/^([^A-Za-zÀ-ỹ]*)([A-Za-zÀ-ỹ'’-]+)([^A-Za-zÀ-ỹ]*)$/);
      if (!m || !lex) { container.appendChild(document.createTextNode(part)); continue; }
      const entry = lookup(lex, m[2]);
      const span = h('span', { class: `w${entry ? ' known' : ''}`, tabindex: '0', role: 'button' }, m[2]);
      const open = (e) => { e.stopPropagation(); showGloss(span, entry, m[2], passageId); };
      span.addEventListener('click', open);
      span.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
      container.append(m[1], span, m[3]);
    }
  };
  for (const [a, b] of ranges) {
    if (a < pos) continue;
    pushWords(p, text.slice(pos, a));
    const mark = h('mark', { class: 'ev' });
    pushWords(mark, text.slice(a, b));
    p.appendChild(mark);
    pos = b;
  }
  pushWords(p, text.slice(pos));
  return p;
}

/** Một bài đọc đầy đủ. onDone gọi khi em bấm Tiếp tục sau khi nộp bài. */
export function runPassage(box, unit, id, onDone) {
  const p = unit.passageById[id];
  const lex = buildLexicon(unit, p);
  const started = Date.now();
  let readSeconds = null;
  const body = h('div', { class: 'passage', lang: 'en' });
  const drawText = (marks = []) => body.replaceChildren(...p.lines.map((l) => paragraph(l.text, lex, marks, p.id)));
  drawText();
  document.addEventListener('click', closePop);

  const doneReading = h('button', { class: 'btn small', type: 'button' }, icon('clock', 16), 'Em đọc xong');
  const speedNote = h('span', { class: 'small muted' });
  doneReading.addEventListener('click', () => {
    readSeconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    const wpm = Math.round((countWords(p.lines.map((l) => l.text).join(' ')) / readSeconds) * 60);
    speedNote.textContent = `Tốc độ đọc: khoảng ${wpm} từ/phút (chỉ để theo dõi, không tính điểm).`;
    doneReading.remove();
  });

  const textCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', { lang: 'en' }, p.title), h('span', { class: 'muted small' }, `${genreVi(p.genre)} · ${p.word_count} từ`)),
    h('div', { class: 'row' },
      h('button', { class: 'btn soft small', type: 'button', onclick: () => readAll(p) }, icon('play', 14), 'Nghe cả bài'),
      h('button', { class: 'btn small', type: 'button', onclick: stopSpeaking }, icon('stop', 14), 'Dừng'),
      doneReading),
    speedNote,
    h('p', { class: 'tiny muted' }, 'Chạm vào một từ để xem nghĩa. Từ gạch chấm có trong bài học của unit.'),
    body,
    p.glossary && p.glossary.length ? h('details', { class: 'more' }, h('summary', {}, 'Chú giải từ khó'),
      h('ul', { class: 'small', style: 'margin:8px 0 0;padding-left:20px' }, p.glossary.map((g) => h('li', {}, h('strong', { lang: 'en' }, g.word), ` – ${g.meaning_vi}`)))) : null);

  const qs = p.question_ids.map((q) => unit.questionById[q]);
  const after = h('div', { class: 'stack' });
  const paper = renderPaper({
    sections: [{ title: 'Câu hỏi', intro: 'Đọc bài rồi trả lời. Em có thể đọc lại bài bất cứ lúc nào.', questions: qs }],
    src: 'reading',
    onSubmit: (results, sum) => {
      drawText(qs.map((q) => q.evidence).filter(Boolean));
      const prev = state.units[unit.unit]?.passages?.[p.id];
      markDone(unit.unit, 'reading', p.id, { ok: Math.max(sum.ok, prev?.ok || 0), total: sum.total, seconds: readSeconds });
      after.replaceChildren(
        h('div', { class: 'feedback info' }, icon('bulb'), h('span', {}, 'Các câu bằng chứng cho đáp án đã được tô vàng trong bài.')),
        h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => { closePop(); document.removeEventListener('click', closePop); onDone(); } }, 'Tiếp tục', icon('arrow', 18))));
      textCard.scrollIntoView({ behavior: 'smooth' });
    },
  });
  box.append(h('div', { class: 'cols read' }, h('div', { class: 'grow' }, h('div', { class: 'sticky' }, textCard)), h('div', { class: 'side stack narrow' }, paper.el, after)));
  if (isDone(unit.unit, 'reading', p.id)) box.prepend(h('p', { class: 'small muted' }, 'Em đã làm bài này rồi. Làm lại để luyện thêm nhé.'));
}

function readAll(p) {
  speakLines(p.lines.map((l) => ({ text: l.text.replace(/\(\d\)\s*_+/g, 'blank') })), []);
}
