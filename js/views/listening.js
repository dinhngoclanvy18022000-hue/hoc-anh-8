// Phòng Nghe: nghe bản thu sẵn (hoặc giọng đọc của máy khi chưa có bản thu), chỉnh tốc độ, nghe lại từng câu,
// trả lời câu hỏi, chép chính tả, rồi mới xem lời thoại và đọc theo.
// Đường dẫn: #/nghe · #/nghe/U06-LA

import { h, clear, icon } from '../util.js';
import { state, save } from '../store.js';
import { loadUnit } from '../content.js';
import { go } from '../nav.js';
import { renderPaper } from '../paper.js';
import { speak, speakLines, stopSpeaking, ttsSupported, hasRecording, preloadRecordings, recognitionSupported, listen, recognitionErrorText } from '../speech.js';
import { compareDictation, compareSpeech } from '../grading.js';
import { recordAttempt, commitBatch } from '../progress.js';
import { markDone } from '../plan.js';
import { genreVi } from './reading.js';

export async function render(main, params) {
  const unit = await loadUnit(state.settings.currentUnit);
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  const p = params[0] && unit.passageById[params[0]];
  if (p && p.kind === 'listening' && !p.id.endsWith('T')) {
    page.classList.add('page-narrow');
    page.append(h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/nghe' }, icon('back', 16), 'Phòng Nghe')));
    const box = h('div', { class: 'stack lg' });
    page.appendChild(box);
    runPassage(box, unit, p.id, () => go('nghe'));
    return () => stopSpeaking();
  }
  page.append(h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} – ${unit.title}`), h('h1', {}, 'Phòng Nghe')));
  const firstLine = unit.passages.find((x) => x.kind === 'listening')?.lines[0]?.text;
  if (!ttsSupported() && !(await hasRecording(firstLine))) page.appendChild(noVoiceBanner());
  for (const ps of unit.passages.filter((x) => x.kind === 'listening' && !x.id.endsWith('T'))) {
    const done = state.units[unit.unit]?.passages?.[ps.id];
    page.appendChild(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { lang: 'en' }, ps.title), done ? h('span', { class: 'tag-ok' }, icon('check', 14), typeof done === 'object' ? `${done.ok}/${done.total}` : 'Đã làm') : h('span', { class: 'tag-info' }, 'Chưa làm')),
      h('p', { class: 'muted small' }, `Bài ${ps.level} · ${genreVi(ps.genre)} · ${ps.speakers.length} người nói · ${ps.question_ids.length} câu hỏi`),
      h('div', { class: 'row' }, h('a', { class: 'btn soft', href: `#/nghe/${ps.id}` }, done ? 'Nghe lại' : 'Nghe bài này'))));
  }
  return () => stopSpeaking();
}

function noVoiceBanner() {
  return h('div', { class: 'banner warn' }, icon('warn'), h('span', {}, 'Bài này chưa có bản thu và trình duyệt không có giọng đọc tiếng Anh. Hãy mở app bằng Chrome hoặc Edge, hoặc cài thêm giọng tiếng Anh trong cài đặt của máy.'));
}

/** Banner chỉ hiện khi bài chưa có bản thu và máy cũng không có giọng đọc. */
async function addVoiceBannerIfNeeded(box, p) {
  if (ttsSupported() || (await hasRecording(p.lines[0].text))) return;
  box.prepend(noVoiceBanner());
}

/** Khung phát bài nghe dùng chung (Phòng Nghe, đề thi). */
export function audioPlayer(p, { showLine } = {}) {
  let rate = state.settings.rate || 0.9;
  let playing = false;
  let lastLine = 0;
  let plays = 0;
  const count = h('span', { class: 'small muted' }, 'Chưa nghe lần nào');
  const lineInfo = h('span', { class: 'small muted' });
  const playBtn = h('button', { class: 'playbtn', type: 'button', 'aria-label': 'Phát bài nghe' }, icon('play', 24));
  const setPlaying = (v) => {
    playing = v;
    playBtn.replaceChildren(icon(v ? 'stop' : 'play', 24));
    playBtn.setAttribute('aria-label', v ? 'Dừng' : 'Phát bài nghe');
  };
  const onLine = (i) => {
    if (i >= 0) { lastLine = i; lineInfo.textContent = `Câu ${i + 1}/${p.lines.length}`; }
    if (showLine) showLine(i);
  };
  playBtn.addEventListener('click', async () => {
    if (playing) { stopSpeaking(); setPlaying(false); return; }
    setPlaying(true);
    plays++;
    count.textContent = `Đã nghe ${plays} lần`;
    await speakLines(p.lines, p.speakers, { rate, onLine });
    setPlaying(false);
  });
  const rateBtns = [[0.75, '0,75×'], [0.9, '0,9×'], [1, '1×']].map(([r, label]) => {
    const b = h('button', { class: 'btn small', type: 'button', 'aria-pressed': String(r === rate) }, label);
    b.addEventListener('click', () => { rate = r; rateBtns.forEach((x) => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); });
    return b;
  });
  const replay = async () => {
    stopSpeaking();
    setPlaying(true);
    await speakLines(p.lines, p.speakers, { rate, from: lastLine, to: lastLine + 1, onLine });
    setPlaying(false);
  };
  const prev = () => { lastLine = Math.max(0, lastLine - 1); replay(); };
  const next = () => { lastLine = Math.min(p.lines.length - 1, lastLine + 1); replay(); };
  const el = h('div', { class: 'player' },
    h('div', { class: 'row' }, playBtn, h('div', { class: 'stack', style: 'gap:2px' }, h('strong', {}, 'Phát cả bài'), count, lineInfo)),
    h('div', { class: 'row' },
      h('span', { class: 'small muted' }, 'Tốc độ'), h('span', { class: 'seg-btns' }, rateBtns),
      h('button', { class: 'btn small', type: 'button', onclick: prev, 'aria-label': 'Câu trước' }, '‹'),
      h('button', { class: 'btn small', type: 'button', onclick: replay }, icon('replay', 16), 'Nghe lại câu vừa rồi'),
      h('button', { class: 'btn small', type: 'button', onclick: next, 'aria-label': 'Câu sau' }, '›')));
  return { el, getRate: () => rate };
}

export function runPassage(box, unit, id, onDone) {
  const p = unit.passageById[id];
  const qs = p.question_ids.map((q) => unit.questionById[q]);
  const dict = p.lines.map((l, i) => ({ ...l, i })).filter((l) => l.dictation);
  const names = Object.fromEntries(p.speakers.map((s) => [s.id, s.name]));
  let stage = 0;
  let qResult = null;
  const stages = ['Trước khi nghe', 'Nghe và trả lời', 'Chép chính tả', 'Lời thoại, đọc theo'];
  const stepper = h('div', { class: 'stepper' });
  const area = h('div', { class: 'stack lg' });
  const player = audioPlayer(p);
  addVoiceBannerIfNeeded(box, p);
  preloadRecordings(p.lines.map((l) => l.text));
  box.append(
    h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Bài nghe ${p.level} · ${genreVi(p.genre)}`), h('h2', { lang: 'en' }, p.title)),
    stepper,
    h('section', { class: 'card' }, player.el),
    area);

  function draw() {
    clear(stepper);
    stages.forEach((s, i) => stepper.appendChild(h('span', { class: `s${i === stage ? ' on' : i < stage ? ' done' : ''}` }, `${i + 1}. ${s}`)));
    clear(area);
    [before, questions, dictation, transcript][stage]();
  }
  const goStage = (n) => { stopSpeaking(); stage = n; draw(); };

  function before() {
    area.append(h('section', { class: 'card' },
      h('h3', {}, 'Chuẩn bị'),
      h('p', {}, `Em sẽ nghe ${p.speakers.length > 1 ? 'một đoạn hội thoại giữa ' + p.speakers.map((s) => s.name).join(' và ') : 'một bài nói của ' + p.speakers[0].name}. Đọc trước câu hỏi và đoán loại thông tin cần nghe (tên, số, thời gian…).`),
      p.glossary && p.glossary.length ? h('div', { class: 'stack', style: 'gap:6px' }, h('span', { class: 'strong small' }, 'Từ có thể gặp:'),
        h('div', { class: 'row', style: 'gap:8px' }, p.glossary.map((g) => h('button', { class: 'chip', type: 'button', onclick: () => speak(g.word) }, h('span', { lang: 'en' }, g.word), h('span', { class: 'muted' }, ` – ${g.meaning_vi}`))))) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => goStage(1) }, 'Bắt đầu nghe và trả lời', icon('arrow', 18)))));
  }

  function questions() {
    const after = h('div', { class: 'stack' });
    const paper = renderPaper({
      sections: [{ title: 'Câu hỏi', intro: 'Bấm nút phát ở trên để nghe. Em được nghe nhiều lần và nghe lại từng câu.', questions: qs }],
      src: 'listening',
      onSubmit: (results, sum) => {
        qResult = sum;
        after.replaceChildren(h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => goStage(dict.length ? 2 : 3) }, dict.length ? 'Sang chép chính tả' : 'Xem lời thoại', icon('arrow', 18))));
      },
    });
    area.append(paper.el, after);
  }

  function dictation() {
    const items = [];
    const rows = dict.map((line, k) => {
      const input = h('input', { class: 'input', type: 'text', lang: 'en', spellcheck: 'false', autocomplete: 'off', 'aria-label': `Câu chép số ${k + 1}` });
      const out = h('div');
      let done = false;
      const check = () => {
        if (done || !input.value.trim()) return;
        done = true;
        const r = compareDictation(line.text, input.value);
        input.disabled = true;
        out.replaceChildren(h('div', { class: 'stack', style: 'gap:6px' },
          h('div', { class: 'tokens small', lang: 'en' }, r.words.map((w) => h('span', { class: `tok ${w.status}` }, w.word, w.typed && w.status !== 'ok' ? h('span', { class: 'typed' }, w.typed) : null))),
          r.ok ? h('span', { class: 'small', style: 'color:var(--ok)' }, 'Chính xác!') : h('span', { class: 'small' }, codeHint(r.codes))));
        const q = { id: `${p.id}-D${line.i}`, gen: true, skill: 'listening', topic: 'L-DICT', type: 'dictation' };
        recordAttempt(q, { ok: r.ok, code: r.codes[0] }, 'listening');
        items.push({ skill: 'listening', topic: 'L-DICT', ok: r.ok });
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
      return h('div', { class: 'card tight' },
        h('div', { class: 'row' },
          h('strong', {}, `Câu ${k + 1}`),
          h('button', { class: 'btn soft small', type: 'button', onclick: () => speakLines(p.lines, p.speakers, { from: line.i, to: line.i + 1, rate: player.getRate() }) }, icon('play', 14), 'Nghe'),
          h('button', { class: 'btn small', type: 'button', onclick: () => speakLines(p.lines, p.speakers, { from: line.i, to: line.i + 1, rate: 0.6 }) }, 'Nghe chậm')),
        input,
        h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: check }, 'Kiểm tra')),
        out);
    });
    area.append(
      h('p', { class: 'muted' }, 'Nghe từng câu rồi gõ lại nguyên văn. Không cần lo chữ hoa và dấu câu.'),
      rows,
      h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => { if (items.length) commitBatch(items); goStage(3); } }, 'Xem lời thoại', icon('arrow', 18))));
  }

  function transcript() {
    const ev = qs.map((q) => q.evidence).filter(Boolean).map((e) => e.toLowerCase());
    const canSay = recognitionSupported();
    const lineEls = p.lines.map((l, i) => {
      const said = h('div');
      const hit = ev.some((e) => l.text.toLowerCase().includes(e));
      const sayBtn = canSay ? h('button', { class: 'btn small', type: 'button', 'aria-label': 'Đọc theo câu này' }, icon('mic', 14)) : null;
      if (sayBtn) {
        sayBtn.addEventListener('click', async () => {
          stopSpeaking();
          sayBtn.disabled = true;
          sayBtn.classList.add('rec', 'pulse');
          const { text, error } = await listen({ maxMs: 9000 }).promise;
          sayBtn.disabled = false;
          sayBtn.classList.remove('rec', 'pulse');
          if (error && !text) { said.replaceChildren(h('span', { class: 'tiny muted' }, recognitionErrorText(error))); return; }
          const r = compareSpeech(l.text, text);
          said.replaceChildren(h('div', { class: 'tokens small', lang: 'en' }, r.words.map((w) => h('span', { class: `tok ${w.status}` }, w.word))),
            h('span', { class: 'tiny muted' }, `Máy nghe rõ ${Math.round(r.score * 100)}% số từ.`));
        });
      }
      return h('div', { class: 'tline' },
        h('span', { class: 'who' }, names[l.speaker] || ''),
        h('div', { class: 'stack', style: 'gap:4px;flex:1' },
          h('span', { lang: 'en' }, hit ? h('mark', { class: 'ev' }, l.text) : l.text),
          said),
        h('div', { class: 'row', style: 'gap:4px;flex:none' },
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'Nghe câu này', onclick: () => speakLines(p.lines, p.speakers, { from: i, to: i + 1, rate: player.getRate() }) }, icon('speaker', 14)),
          sayBtn));
    });
    area.append(
      h('section', { class: 'card' },
        h('h3', {}, 'Lời thoại'),
        h('p', { class: 'small muted' }, 'Câu tô vàng là chỗ có đáp án. Bấm loa để nghe lại từng câu' + (canSay ? ', bấm micro để đọc theo (shadowing).' : '.')),
        h('div', { class: 'transcript' }, lineEls),
        p.glossary && p.glossary.length ? h('details', { class: 'more' }, h('summary', {}, 'Từ khó trong bài'),
          h('ul', { class: 'small', style: 'margin:8px 0 0;padding-left:20px' }, p.glossary.map((g) => h('li', {}, h('strong', { lang: 'en' }, g.word), ` – ${g.meaning_vi}`)))) : null),
      h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => {
        stopSpeaking();
        const prev = state.units[unit.unit]?.passages?.[p.id];
        markDone(unit.unit, 'listening', p.id, { ok: Math.max(qResult ? qResult.ok : 0, prev?.ok || 0), total: qs.length });
        save();
        onDone();
      } }, 'Hoàn thành bài nghe', icon('check', 18))));
  }

  draw();
}

function codeHint(codes) {
  const tips = {
    'L-ENDING': 'Có từ thiếu hoặc thừa đuôi -s, -ed: chú ý nghe âm cuối.',
    'V-SPELL': 'Có từ nghe đúng nhưng viết sai chính tả.',
    'L-DETAIL': 'Có từ nghe sót hoặc nghe nhầm. Nghe chậm lại câu đó nhé.',
  };
  return codes.map((c) => tips[c]).filter(Boolean).join(' ');
}
