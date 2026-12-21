// Phòng Từ vựng và gốc từ: thẻ từ, học từ mới theo phần, Sổ từ, Bản đồ gốc từ.
// Đường dẫn: #/tu-vung · #/tu-vung/hoc/P1 · #/tu-vung/the/U06-V004 · #/tu-vung/goc · #/tu-vung/so-tu

import { h, clear, icon, toast } from '../util.js';
import { state, save } from '../store.js';
import { loadUnit, loadAllUnits, loadedUnits, findWord } from '../content.js';
import { go } from '../nav.js';
import { speak, recognitionSupported, listen, recognitionErrorText } from '../speech.js';
import { compareSpeech } from '../grading.js';
import { srsAdd, srsGet, srsReview, wordStats, dueCount } from '../srs.js';
import { runPlayer } from '../player.js';
import { practiceSet } from '../vocabgen.js';
import { markDone } from '../plan.js';

export async function render(main, params) {
  const unit = await loadUnit(state.settings.currentUnit);
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  const sub = params[0];
  if (sub === 'hoc' && params[1]) {
    page.classList.add('page-narrow');
    const part = unit.parts.find((p) => p.id === params[1]);
    page.append(h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} · Học từ mới`), h('h1', {}, part ? part.title_vi : 'Học từ')));
    const box = h('div', { class: 'stack lg' });
    page.appendChild(box);
    runLearn(box, unit, params[1], () => { markDone(unit.unit, 'vocab_learn', params[1]); go('tu-vung'); });
  } else if (sub === 'the' && params[1]) {
    await loadAllUnits();
    renderCardPage(page, params[1]);
  } else if (sub === 'goc') {
    await loadAllUnits();
    renderRootMap(page);
  } else if (sub === 'so-tu') {
    await loadAllUnits();
    renderWordbook(page);
  } else {
    renderHub(page, unit);
  }
}

// ---------- Trang chính ----------
function renderHub(page, unit) {
  const due = dueCount();
  page.append(
    h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} – ${unit.title}`), h('h1', {}, 'Từ vựng và gốc từ')),
    h('div', { class: 'row' },
      h('a', { class: 'btn primary', href: '#/luyen/on' }, icon('replay', 18), due ? `Ôn đến hạn (${due})` : 'Ôn đến hạn'),
      h('a', { class: 'btn', href: '#/tu-vung/so-tu' }, icon('book', 18), `Sổ từ của em (${state.wordbook.length})`),
      h('a', { class: 'btn', href: '#/tu-vung/goc' }, icon('tree', 18), 'Bản đồ gốc từ')));
  for (const part of unit.parts) {
    const st = wordStats(part.words);
    page.appendChild(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', {}, `${part.id.replace('P', 'Phần ')}: ${part.title_vi}`),
        h('span', { class: 'muted small' }, `${st.total} từ · ${st.learning + st.mastered} đã học · ${st.mastered} đã thuộc`)),
      h('div', { class: 'wordlist' }, part.words.map((id) => wordLink(unit.vocabById[id]))),
      h('div', { class: 'row' }, h('a', { class: 'btn soft', href: `#/tu-vung/hoc/${part.id}` }, st.fresh ? 'Học phần này' : 'Học lại phần này'))));
  }
}

function boxDots(id) {
  const it = srsGet('w:' + id);
  const box = it ? it.box : 0;
  return h('span', { class: 'box-dots', title: box ? `Hộp ${box}/5` : 'Chưa học', 'aria-label': box ? `Hộp ${box} trên 5` : 'Chưa học' },
    [1, 2, 3, 4, 5].map((i) => h('i', { class: i <= box ? 'on' : '' })));
}

function wordLink(card) {
  return h('a', { class: 'wordlink', href: `#/tu-vung/the/${card.id}` },
    h('span', { class: 'row between', style: 'gap:6px' }, h('strong', { lang: 'en' }, card.word), boxDots(card.id)),
    h('span', { class: 'mean' }, card.meaning_vi[0]),
    card.core ? null : h('span', { class: 'tag-purple', style: 'align-self:flex-start' }, 'mở rộng'));
}

// ---------- Thẻ từ ----------
function stressView(stress) {
  return h('span', { class: 'stress', lang: 'en' }, stress.split('-').map((s, i, arr) => [
    s === s.toUpperCase() ? h('strong', {}, s) : s.toLowerCase(), i < arr.length - 1 ? ' · ' : '']));
}

/** Vẽ một thẻ từ đầy đủ. */
export function cardView(card) {
  const o = card.origin;
  const showStory = o.confidence === 'A' || o.confidence === 'B';
  const sayBtn = recognitionSupported() ? h('button', { class: 'btn', type: 'button' }, icon('mic', 18), 'Đọc theo') : null;
  const sayResult = h('div');
  if (sayBtn) {
    sayBtn.addEventListener('click', async () => {
      sayBtn.disabled = true;
      sayBtn.classList.add('rec', 'pulse');
      sayResult.replaceChildren(h('span', { class: 'muted small' }, 'Em nói đi…'));
      const { text, error } = await listen({ maxMs: 5000 }).promise;
      sayBtn.disabled = false;
      sayBtn.classList.remove('rec', 'pulse');
      if (error && !text) { sayResult.replaceChildren(h('span', { class: 'small muted' }, recognitionErrorText(error))); return; }
      const r = compareSpeech(card.word, text);
      sayResult.replaceChildren(h('div', { class: `feedback ${r.score === 1 ? 'ok' : 'warn'}` }, icon(r.score === 1 ? 'check' : 'warn'),
        h('span', {}, r.score === 1 ? 'Máy nghe rõ: ' : 'Máy nghe thành: ', h('strong', { lang: 'en' }, text || '(không nghe thấy)'),
          r.score === 1 ? '' : '. Nghe lại mẫu rồi thử lần nữa nhé.')));
    });
  }
  return h('article', { class: 'card', style: 'gap:22px' },
    h('div', { class: 'row between', style: 'align-items:flex-start' },
      h('div', { class: 'stack', style: 'gap:6px' },
        h('div', { class: 'row', style: 'gap:12px;align-items:baseline' }, h('h2', { class: 'word', lang: 'en' }, card.word), h('span', { class: 'muted', style: 'font-style:italic' }, card.pos.join(', ') + '.')),
        h('div', { class: 'row', style: 'gap:14px' }, h('span', { class: 'ipa', lang: 'en' }, card.ipa.uk), card.ipa.us ? h('span', { class: 'small muted' }, `Mỹ: ${card.ipa.us}`) : null, stressView(card.stress))),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: () => speak(card.word) }, icon('speaker', 18), 'Nghe'),
        h('button', { class: 'btn', type: 'button', onclick: () => speak(card.word, { rate: 0.6 }) }, 'Nghe chậm'),
        sayBtn)),
    sayResult,
    h('div', { class: 'cols' },
      h('div', { class: 'grow stack', style: 'gap:6px' }, h('span', { class: 'eyebrow' }, 'Nghĩa'),
        h('div', { style: 'font-size:24px;font-weight:600' }, card.meaning_vi.join('; ')),
        h('div', { style: 'color:var(--ink-2)', lang: 'en' }, card.definition_en)),
      h('div', { class: 'side stack', style: 'gap:8px' }, h('span', { class: 'eyebrow' }, 'Họ từ'),
        h('div', { class: 'row', style: 'gap:8px' }, card.family.map((f) => h('span', { class: 'chip' }, h('span', { lang: 'en' }, f.word), h('span', { class: 'muted' }, ` (${f.pos}) ${f.meaning_vi}`)))))),
    o.parts || showStory ? h('section', { class: 'origin' },
      h('div', { class: 'row between' }, h('h3', {}, 'Gốc từ'),
        o.confidence === 'A' ? h('span', { class: 'tag-ok' }, icon('check', 14), 'Mức A · đã đối chiếu')
          : o.confidence === 'B' ? h('span', { class: 'tag-warn' }, 'Mức B · đã giản lược')
            : h('span', { class: 'tag-info' }, 'Chỉ hiện phần cấu tạo chắc chắn')),
      o.parts ? h('div', { class: 'parts' }, o.parts.map((p) => h('div', { class: `part ${p.type === 'root' ? 'root' : ''}` },
        h('div', { class: 'f', lang: 'en' }, p.form), h('div', { class: 't' }, { prefix: 'tiền tố', root: 'gốc', suffix: 'hậu tố' }[p.type]), h('div', { class: 'm' }, p.meaning_vi)))) : null,
      showStory ? h('p', { style: 'font-size:16px;line-height:1.6' }, o.story_vi) : null,
      showStory && o.related && o.related.length ? h('div', { class: 'row small', style: 'gap:8px' }, h('span', {}, 'Cùng gốc:'),
        o.related.map((r) => guessChip(r))) : null,
      showStory ? h('a', { href: o.source_url, target: '_blank', rel: 'noopener', class: 'tiny' }, 'Nguồn: Etymonline') : null) : null,
    h('div', { class: 'cols' },
      h('div', { class: 'grow stack', style: 'gap:10px' }, h('span', { class: 'eyebrow' }, 'Ví dụ'),
        card.examples.map((ex) => h('div', {}, h('div', { lang: 'en' }, ...highlightWord(ex.en, card.word), ' ',
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'Nghe câu ví dụ', onclick: () => speak(ex.en) }, icon('speaker', 14))),
          h('div', { class: 'muted small' }, ex.vi)))),
      h('div', { class: 'side stack', style: 'gap:10px' }, h('span', { class: 'eyebrow' }, 'Hay đi cùng'),
        h('div', { lang: 'en' }, card.collocations.join(' · ')),
        card.common_error ? h('div', { class: 'errorbox' }, icon('warn', 18), h('span', {}, h('strong', {}, `Lỗi hay gặp (${card.common_error.code}): `), card.common_error.vi)) : null)));
}

function guessChip(r) {
  const btn = h('button', { class: 'chip', type: 'button', style: 'cursor:pointer' }, h('span', { lang: 'en' }, r.word), h('span', { class: 'muted' }, ' – đoán nghĩa?'));
  btn.addEventListener('click', () => { btn.replaceChildren(h('span', { lang: 'en' }, r.word), ` – ${r.meaning_vi}`); });
  return btn;
}

function highlightWord(text, word) {
  const i = text.toLowerCase().indexOf(word.toLowerCase());
  if (i < 0) return [text];
  return [text.slice(0, i), h('strong', {}, text.slice(i, i + word.length)), text.slice(i + word.length)];
}

function renderCardPage(page, id) {
  const card = findWord(id);
  if (!card) { page.appendChild(h('div', { class: 'empty' }, 'Không tìm thấy từ này.')); return; }
  const unit = loadedUnits().find((u) => u.vocabById[id]);
  const ids = unit.parts.flatMap((p) => p.words);
  const i = ids.indexOf(id);
  const inBook = state.wordbook.includes(id);
  const it = srsGet('w:' + id);
  const rate = (grade, label) => h('button', { class: 'btn', type: 'button', onclick: () => { srsReview('w:' + id, grade); toast(`Đã ghi: ${label}`); go(`tu-vung/the/${id}`); } }, label);
  page.append(
    h('div', { class: 'row between' },
      h('a', { class: 'btn small', href: '#/tu-vung' }, icon('back', 16), 'Từ vựng'),
      h('div', { class: 'row' },
        i > 0 ? h('a', { class: 'btn small', href: `#/tu-vung/the/${ids[i - 1]}` }, '‹ Từ trước') : null,
        i < ids.length - 1 ? h('a', { class: 'btn small', href: `#/tu-vung/the/${ids[i + 1]}` }, 'Từ sau ›') : null)),
    cardView(card),
    h('section', { class: 'card tight' },
      h('div', { class: 'row between' },
        h('span', { class: 'small' }, it ? `Hộp ôn ${it.box}/5 · lần ôn tới: ${it.due.split('-').reverse().join('/')}` : 'Em chưa học từ này trong phần học mới.'),
        h('button', { class: `btn small ${inBook ? 'soft' : ''}`, type: 'button', onclick: () => { toggleWordbook(id); go(`tu-vung/the/${id}`); } }, inBook ? 'Bỏ khỏi Sổ từ' : 'Thêm vào Sổ từ')),
      h('span', { class: 'strong small' }, 'Em nhớ từ này đến mức nào?'),
      h('div', { class: 'grid three' }, rate('again', 'Chưa nhớ'), rate('hard', 'Hơi nhớ'), rate('good', 'Nhớ rồi'))));
}

export function toggleWordbook(id) {
  const i = state.wordbook.indexOf(id);
  if (i >= 0) state.wordbook.splice(i, 1);
  else state.wordbook.push(id);
  save();
}

// ---------- Học từ mới theo phần ----------
/** Học một phần từ vựng: xem từng thẻ, rồi luyện, rồi đưa vào hàng ôn. */
export function runLearn(box, unit, partId, onDone) {
  const part = unit.parts.find((p) => p.id === partId);
  const cards = part.words.map((id) => unit.vocabById[id]);
  let i = 0;

  function showCard() {
    clear(box);
    const card = cards[i];
    const sentence = h('input', { class: 'input', type: 'text', lang: 'en', placeholder: `Ví dụ: ${card.examples[1].en}`, value: state.drafts['sent:' + card.id] || '' });
    const sentMsg = h('span', { class: 'small' });
    sentence.addEventListener('change', () => {
      const v = sentence.value.trim();
      state.drafts['sent:' + card.id] = v;
      save();
      if (!v) { sentMsg.textContent = ''; return; }
      const forms = [card.word, ...card.family.map((f) => f.word)].map((w) => w.toLowerCase());
      sentMsg.textContent = forms.some((w) => v.toLowerCase().includes(w)) ? 'Đã lưu câu của em.' : 'Câu của em chưa có từ này. Em thử dùng từ vừa học nhé.';
    });
    box.append(
      h('div', { class: 'qprogress' }, h('span', {}, `${part.title_vi}`), h('span', {}, `Thẻ ${i + 1}/${cards.length}`)),
      h('div', { class: 'bar' }, h('span', { style: `width:${Math.round((i / cards.length) * 100)}%` })),
      cardView(card),
      h('section', { class: 'card tight' },
        h('label', { class: 'label' }, 'Tự đặt 1 câu với từ này (không bắt buộc)'), sentence, sentMsg),
      h('div', { class: 'row' },
        i > 0 ? h('button', { class: 'btn', type: 'button', onclick: () => { i--; showCard(); } }, '‹ Thẻ trước') : null,
        h('button', { class: 'btn primary big', type: 'button', onclick: () => { i++; if (i < cards.length) showCard(); else practice(); } },
          i + 1 < cards.length ? 'Thẻ tiếp' : 'Luyện các từ vừa học', icon('arrow', 18))));
    setTimeout(() => speak(card.word), 300);
    window.scrollTo(0, 0);
  }

  function practice() {
    clear(box);
    box.appendChild(h('p', { class: 'muted' }, 'Luyện nhanh các từ vừa học: chọn nghĩa, nghe, gõ từ, điền vào câu.'));
    const area = h('div', { class: 'stack' });
    box.appendChild(area);
    const qs = practiceSet(cards, unit.vocab, 1);
    runPlayer(area, {
      questions: qs,
      title: 'Luyện từ mới',
      src: 'learn',
      similar: false,
      onAnswer: (q) => { srsAdd('w:' + q.word_id, 1); },
      onFinish: () => {
        for (const c of cards) srsAdd('w:' + c.id, 1);
        onDone();
      },
      doneLabel: 'Tiếp tục',
    });
  }

  showCard();
}

// ---------- Bản đồ gốc từ ----------
function renderRootMap(page) {
  const groups = {};
  for (const u of loadedUnits()) {
    for (const c of u.vocab) {
      const o = c.origin;
      for (const p of o.parts || []) {
        if (o.confidence === 'C' && p.type === 'root') continue;
        const key = p.form.toLowerCase();
        groups[key] = groups[key] || { form: p.form, type: p.type, meaning: p.meaning_vi, words: [] };
        groups[key].words.push(c);
      }
    }
  }
  const list = Object.values(groups).sort((a, b) => b.words.length - a.words.length || a.form.localeCompare(b.form));
  const order = { prefix: 0, root: 1, suffix: 2 };
  page.append(
    h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/tu-vung' }, icon('back', 16), 'Từ vựng')),
    h('header', { class: 'page-head' }, h('h1', {}, 'Bản đồ gốc từ'), h('span', { class: 'sub' }, 'Các tiền tố, gốc và hậu tố xuất hiện trong những từ em học. Bấm vào một từ để mở thẻ.')));
  for (const type of ['prefix', 'root', 'suffix']) {
    const items = list.filter((g) => g.type === type);
    if (!items.length) continue;
    page.appendChild(h('section', { class: 'card' },
      h('h2', {}, { prefix: 'Tiền tố (đứng đầu từ)', root: 'Gốc từ', suffix: 'Hậu tố (đứng cuối từ)' }[type]),
      h('div', { class: 'grid' }, items.sort((a, b) => order[a.type] - order[b.type]).map((g) => h('div', { class: 'tile' },
        h('div', { class: 'row between' }, h('strong', { lang: 'en', style: 'font-size:18px' }, g.form), h('span', { class: 'muted tiny' }, `${g.words.length} từ`)),
        h('span', { class: 'small' }, g.meaning),
        h('div', { class: 'row', style: 'gap:6px' }, g.words.map((w) => h('a', { class: 'chip', href: `#/tu-vung/the/${w.id}`, lang: 'en' }, w.word))))))));
  }
}

// ---------- Sổ từ ----------
function renderWordbook(page) {
  page.append(
    h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/tu-vung' }, icon('back', 16), 'Từ vựng')),
    h('header', { class: 'page-head' }, h('h1', {}, 'Sổ từ của em'), h('span', { class: 'sub' }, 'Từ em tự thêm, và từ em chạm vào khi đọc bài.')));
  const cards = state.wordbook.map(findWord).filter(Boolean);
  const extra = (state.glossNotes || []);
  if (!cards.length && !extra.length) {
    page.appendChild(h('div', { class: 'empty' }, 'Sổ từ còn trống. Trên thẻ từ, bấm "Thêm vào Sổ từ"; khi đọc bài, chạm vào từ rồi bấm "Thêm vào Sổ từ".'));
    return;
  }
  if (cards.length) page.appendChild(h('div', { class: 'wordlist' }, cards.map(wordLink)));
  if (extra.length) {
    page.appendChild(h('section', { class: 'card' }, h('h2', {}, 'Từ trong bài đọc'),
      h('ul', { class: 'stack small', style: 'margin:0;padding-left:20px' }, extra.map((g) => h('li', {}, h('strong', { lang: 'en' }, g.word), ` – ${g.meaning_vi}`, g.from ? h('span', { class: 'muted' }, ` (${g.from})`) : null)))));
  }
}

