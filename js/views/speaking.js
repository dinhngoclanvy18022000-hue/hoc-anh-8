// Phòng Nói: phát âm trọng tâm, lặp lại câu, đọc to đoạn văn, trả lời câu hỏi, nói 1 phút theo chủ đề.
// Máy nhận dạng giọng nói chỉ cho biết "máy nghe ra từ gì", không chấm được từng âm,
// nên kết quả là gợi ý; em có thể bấm "Máy nghe nhầm" nếu chắc mình đọc đúng.
// Đường dẫn: #/noi · #/noi/phat-am · #/noi/U06-SP1

import { h, clear, icon, shuffle, countWords, toast } from '../util.js';
import { state, save, saveRecording } from '../store.js';
import { loadUnit } from '../content.js';
import { go } from '../nav.js';
import { speak, stopSpeaking, listen, recognitionSupported, recognitionErrorText, startRecording, recordingSupported, playBlob } from '../speech.js';
import { compareSpeech } from '../grading.js';
import { recordAttempt, commitBatch } from '../progress.js';
import { runPlayer } from '../player.js';
import { markDone } from '../plan.js';
import { addSubmission } from '../exchange.js';

export async function render(main, params) {
  const unit = await loadUnit(state.settings.currentUnit);
  const page = h('div', { class: 'page page-narrow' });
  main.appendChild(page);
  const back = h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/noi' }, icon('back', 16), 'Phòng Nói'));
  const box = h('div', { class: 'stack lg' });
  if (params[0] === 'phat-am') {
    page.append(back, h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit}`), h('h1', {}, `Phát âm ${unit.pronunciation.focus}`)), box);
    runPron(box, unit, () => { markDone(unit.unit, 'pron', 'pron'); go('noi'); });
    return cleanup;
  }
  if (params[0] && unit.speakingById[params[0]]) {
    const t = unit.speakingById[params[0]];
    page.append(back, h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit}`), h('h1', {}, t.title_vi)), box);
    runTask(box, unit, t.id, () => go('noi'));
    return cleanup;
  }
  page.append(h('header', { class: 'page-head' }, h('span', { class: 'sub' }, `Unit ${unit.unit} – ${unit.title}`), h('h1', {}, 'Phòng Nói')));
  if (!recognitionSupported()) page.appendChild(micBanner());
  const prog = state.units[unit.unit]?.speaking || {};
  page.appendChild(taskCard(`Phát âm ${unit.pronunciation.focus}`, 'Nghe phân biệt cặp từ, luyện câu, bài tập phát âm dạng đề.', '#/noi/phat-am', state.units[unit.unit]?.practice?.pron));
  for (const t of unit.speaking) {
    const n = t.items ? t.items.length : 0;
    const desc = { repeat: `${n} câu: nghe mẫu rồi nói theo`, read_aloud: 'Đọc to một đoạn khoảng 70 từ', qa: `${n} câu hỏi, trả lời bằng giọng nói`, topic: 'Chuẩn bị 1 phút, nói 1 phút, rồi nộp cho chị chấm' }[t.type];
    page.appendChild(taskCard(t.title_vi, desc, `#/noi/${t.id}`, prog[t.id], t.submit));
  }
  return cleanup;
}

function cleanup() {
  stopSpeaking();
  if (activeCapture) activeCapture.stop();
}

function taskCard(title, desc, href, done, submit) {
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, title), done ? h('span', { class: 'tag-ok' }, icon('check', 14), 'Đã làm') : submit ? h('span', { class: 'tag-purple' }, 'Nộp cho chị chấm') : null),
    h('p', { class: 'muted small' }, desc),
    h('div', { class: 'row' }, h('a', { class: 'btn soft', href }, done ? 'Làm lại' : 'Bắt đầu')));
}

function micBanner() {
  return h('div', { class: 'banner warn' }, icon('warn'), h('span', {}, 'Trình duyệt này không nhận dạng được giọng nói. Hãy mở app bằng Chrome hoặc Edge (cần mạng Internet). Em vẫn nghe mẫu được.'));
}

// ---------- Thu giọng: nhận dạng + ghi âm ----------
let activeCapture = null;

/**
 * Bắt đầu nghe em nói. Trả về { stop(), done: Promise<{ text, error, blob }> }.
 * Nếu máy không ghi âm và nhận dạng cùng lúc được, app tự chuyển sang chế độ tách hai lượt.
 */
function capture({ continuous = false, maxMs = 8000, onInterim } = {}) {
  let rec = null;
  let l = null;
  let stopped = false;
  const done = (async () => {
    if (!state.settings.micSeparate && recordingSupported()) rec = await startRecording();
    if (stopped) { const blob = rec ? await rec.stop() : null; return { text: '', error: 'aborted', blob }; }
    l = listen({ continuous, maxMs, onInterim });
    const res = await l.promise;
    const blob = rec ? await rec.stop() : null;
    if (rec && res.error === 'audio-capture') {
      state.settings.micSeparate = true;
      save();
      toast('Máy này không ghi âm và nhận dạng cùng lúc được. Từ giờ app tách thành hai lượt. Em nói lại nhé.');
    }
    activeCapture = null;
    return { ...res, blob };
  })();
  activeCapture = { stop() { stopped = true; if (l) l.stop(); } };
  return { stop: () => activeCapture && activeCapture.stop(), done };
}

/** Nút ghi âm riêng (dùng khi máy phải tách hai lượt, hoặc khi không có nhận dạng). */
function recordOnlyButton(onBlob) {
  if (!recordingSupported()) return null;
  let r = null;
  const b = h('button', { class: 'btn small', type: 'button' }, icon('mic', 14), 'Ghi âm để tự nghe');
  b.addEventListener('click', async () => {
    if (!r) {
      r = await startRecording();
      if (!r) { toast('Không mở được micro.', 'bad'); return; }
      b.classList.add('rec', 'pulse');
      b.lastChild.textContent = 'Dừng ghi';
    } else {
      const blob = await r.stop();
      r = null;
      b.classList.remove('rec', 'pulse');
      b.lastChild.textContent = 'Ghi âm để tự nghe';
      onBlob(blob);
    }
  });
  return b;
}

function tokensView(r) {
  return h('div', { class: 'stack' },
    h('p', { class: 'tokens', lang: 'en' }, r.words.map((w) => h('span', { class: `tok ${w.status}` }, w.word,
      h('span', { 'aria-hidden': 'true', style: 'font-size:15px' }, w.status === 'ok' ? '✓' : w.status === 'close' ? '?' : '✗'),
      h('span', { class: 'sr-only' }, w.status === 'ok' ? '(rõ)' : w.status === 'close' ? '(chưa rõ)' : '(máy không nghe thấy)')))),
    h('div', { class: 'legend' },
      h('span', {}, h('span', { class: 'tok ok' }, '✓'), ' Rõ'),
      h('span', {}, h('span', { class: 'tok close' }, '?'), ' Chưa rõ'),
      h('span', {}, h('span', { class: 'tok miss' }, '✗'), ' Máy không nghe thấy')));
}

const CODE_TIPS = {
  'P-END': 'Âm cuối bị nuốt. Đọc chậm, giữ rõ âm cuối của từ.',
  'P-CLUSTER': 'Thiếu phụ âm đầu trong cụm (ví dụ /pr/ thành /r/). Bật rõ phụ âm đầu rồi nối ngay /r/.',
  'P-TH': 'Âm /θ/ /ð/ bị đọc thành /t/ /d/. Đặt đầu lưỡi giữa hai hàm răng.',
};

function hints(r) {
  const out = [];
  for (const w of r.words.filter((x) => x.status !== 'ok')) {
    const tip = w.code ? CODE_TIPS[w.code] : null;
    out.push(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {},
      h('strong', { lang: 'en' }, w.word), w.heard ? ` · máy nghe thành "${w.heard}"` : ' · máy không nghe thấy', w.code ? ` (${w.code})` : '', tip ? '. ' + tip : '. Nghe lại mẫu rồi đọc chậm, rõ từng âm.')));
  }
  return out.slice(0, 4);
}

// ---------- Hoạt động ----------
export function runTask(box, unit, id, onDone) {
  const t = unit.speakingById[id];
  if (!recognitionSupported()) box.appendChild(micBanner());
  const finish = () => { markDone(unit.unit, 'speaking', id); onDone(); };
  if (t.type === 'repeat') return repeatTask(box, t.items, t.id, finish);
  if (t.type === 'read_aloud') return readAloudTask(box, t, finish);
  if (t.type === 'qa') return qaTask(box, t, finish);
  if (t.type === 'topic') return topicTask(box, unit, t, finish);
  return finish();
}

/** Lặp lại từng câu: nghe mẫu → nói → xem từ nào máy nghe rõ. */
function repeatTask(box, items, idBase, onDone) {
  let i = 0;
  const batch = [];
  const area = h('div', { class: 'stack lg' });
  box.appendChild(area);
  function draw() {
    clear(area);
    const text = items[i];
    let tries = 0;
    let lastBlob = null;
    const result = h('div', { class: 'stack' });
    const micBtn = h('button', { class: 'btn primary', type: 'button', disabled: !recognitionSupported() }, icon('mic', 18), 'Ghi âm và đọc');
    const playMine = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => playBlob(lastBlob) }, icon('play', 14), 'Nghe lại giọng em');
    const extraRec = state.settings.micSeparate || !recognitionSupported() ? recordOnlyButton((b) => { lastBlob = b; playMine.hidden = !b; }) : null;
    micBtn.addEventListener('click', async () => {
      stopSpeaking();
      tries++;
      micBtn.disabled = true;
      micBtn.classList.add('rec', 'pulse');
      micBtn.lastChild.textContent = 'Đang nghe… em đọc đi';
      const res = await capture({ maxMs: 9000 }).done;
      micBtn.disabled = false;
      micBtn.classList.remove('rec', 'pulse');
      micBtn.lastChild.textContent = tries >= 3 ? 'Thử thêm lần nữa' : 'Ghi âm lại';
      if (res.blob) { lastBlob = res.blob; playMine.hidden = false; }
      if (res.error && !res.text) { result.replaceChildren(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, recognitionErrorText(res.error)))); return; }
      const r = compareSpeech(text, res.text);
      const ok = r.score >= 0.85;
      const code = (r.words.find((w) => w.code) || {}).code;
      const q = { id: `${idBase}-${i}`, gen: true, skill: 'speaking', topic: 'S-REPEAT', type: 'speak' };
      recordAttempt(q, { ok, code: ok ? null : code }, 'speaking');
      batch.push({ skill: 'speaking', topic: 'S-REPEAT', ok });
      result.replaceChildren(
        h('div', { class: 'row between' }, h('h3', {}, 'Máy nghe được'), h('span', { class: 'strong', style: `color:var(--${ok ? 'ok' : 'warn'})` }, `${r.words.filter((w) => w.status === 'ok').length}/${r.words.length} từ rõ`)),
        tokensView(r),
        ...hints(r),
        ok ? null : h('button', { class: 'linkbtn small', type: 'button', style: 'align-self:flex-start', onclick: (e) => {
          const last = state.attempts[state.attempts.length - 1];
          if (last && last.qid === q.id) { last.ok = true; delete last.code; save(); }
          e.target.replaceWith(h('span', { class: 'small muted' }, 'Đã ghi nhận: em đọc đúng, máy nghe nhầm. Lần này không tính lỗi.'));
        } }, 'Máy nghe nhầm, em đọc đúng'),
        h('p', { class: 'tiny muted' }, 'Máy nhận dạng có thể nghe nhầm khi ồn hoặc khi đoán theo ngữ cảnh. Hãy xem kết quả như gợi ý.'));
    });
    area.append(
      h('div', { class: 'qprogress' }, h('span', {}, 'Nghe mẫu rồi đọc theo'), h('span', {}, `Câu ${i + 1}/${items.length}`)),
      h('section', { class: 'card' },
        h('p', { lang: 'en', style: 'font-size:28px;font-weight:600;line-height:1.4' }, text),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => speak(text) }, icon('speaker', 18), 'Nghe mẫu'),
          h('button', { class: 'btn', type: 'button', onclick: () => speak(text, { rate: 0.65 }) }, 'Nghe chậm'),
          micBtn, playMine, extraRec),
        result),
      h('div', { class: 'row' },
        i > 0 ? h('button', { class: 'btn', type: 'button', onclick: () => { i--; draw(); } }, '‹ Câu trước') : null,
        h('button', { class: 'btn primary big', type: 'button', onclick: () => {
          stopSpeaking();
          if (i + 1 < items.length) { i++; draw(); } else { if (batch.length) commitBatch(batch); onDone(); }
        } }, i + 1 < items.length ? 'Câu tiếp' : 'Hoàn thành', icon('arrow', 18))));
    setTimeout(() => speak(text), 300);
  }
  draw();
}

/** Đọc to cả đoạn: đo % từ khớp, từ bỏ sót, tốc độ đọc. */
function readAloudTask(box, t, onDone) {
  const result = h('div', { class: 'stack' });
  const live = h('p', { class: 'small muted', lang: 'en' });
  const micBtn = h('button', { class: 'btn primary', type: 'button', disabled: !recognitionSupported() }, icon('mic', 18), 'Bắt đầu đọc');
  let cap = null;
  let started = 0;
  let lastBlob = null;
  const playMine = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => playBlob(lastBlob) }, icon('play', 14), 'Nghe lại giọng em');
  micBtn.addEventListener('click', async () => {
    if (cap) { cap.stop(); return; }
    stopSpeaking();
    started = Date.now();
    micBtn.classList.add('rec', 'pulse');
    micBtn.lastChild.textContent = 'Đọc xong, bấm để dừng';
    cap = capture({ continuous: true, maxMs: 90000, onInterim: (s) => { live.textContent = s; } });
    const res = await cap.done;
    cap = null;
    micBtn.classList.remove('rec', 'pulse');
    micBtn.lastChild.textContent = 'Đọc lại';
    live.textContent = '';
    if (res.blob) { lastBlob = res.blob; playMine.hidden = false; }
    if (!res.text) { result.replaceChildren(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, recognitionErrorText(res.error || 'no-speech')))); return; }
    const r = compareSpeech(t.text, res.text);
    const secs = Math.max(1, Math.round((Date.now() - started) / 1000));
    const wpm = Math.round((countWords(res.text) / secs) * 60);
    const missed = r.words.filter((w) => w.status === 'miss').map((w) => w.word);
    const ok = r.score >= 0.85;
    recordAttempt({ id: `${t.id}`, gen: true, skill: 'speaking', topic: 'S-READ', type: 'speak' }, { ok, code: ok ? null : (r.words.find((w) => w.code) || {}).code }, 'speaking');
    commitBatch([{ skill: 'speaking', topic: 'S-READ', ok }]);
    result.replaceChildren(
      h('div', { class: 'grid three small' },
        h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Máy nghe rõ'), h('span', { class: 'num' }, `${Math.round(r.score * 100)}%`)),
        h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Tốc độ'), h('span', { class: 'num' }, `${wpm}`), h('span', { class: 'tiny muted' }, 'từ/phút')),
        h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Từ bỏ sót'), h('span', { class: 'num' }, `${missed.length}`))),
      tokensView(r),
      h('p', { class: 'small muted' }, 'Mục tiêu: máy nghe rõ từ 85% trở lên. Tốc độ chỉ để theo dõi tiến bộ.'));
  });
  box.append(
    h('section', { class: 'card' },
      h('p', { lang: 'en', style: 'font-size:19px;line-height:1.8' }, t.text),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: () => speak(t.text) }, icon('speaker', 18), 'Nghe mẫu'),
        h('button', { class: 'btn small', type: 'button', onclick: stopSpeaking }, icon('stop', 14), 'Dừng'),
        micBtn, playMine),
      live, result),
    h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => { stopSpeaking(); if (cap) cap.stop(); onDone(); } }, 'Hoàn thành', icon('arrow', 18))));
}

/** Trả lời câu hỏi: app đọc câu hỏi, em trả lời bằng giọng nói (hoặc gõ nếu không có micro). */
function qaTask(box, t, onDone) {
  let i = 0;
  const batch = [];
  const area = h('div', { class: 'stack lg' });
  box.appendChild(area);
  function draw() {
    clear(area);
    const it = t.items[i];
    const answer = h('textarea', { class: 'textarea', rows: 2, lang: 'en', placeholder: recognitionSupported() ? 'Bấm micro và trả lời; câu em nói sẽ hiện ở đây.' : 'Gõ câu trả lời của em.', style: 'min-height:70px' });
    const result = h('div', { class: 'stack' });
    const micBtn = recognitionSupported() ? h('button', { class: 'btn primary', type: 'button' }, icon('mic', 18), 'Trả lời bằng giọng nói') : null;
    if (micBtn) {
      micBtn.addEventListener('click', async () => {
        stopSpeaking();
        micBtn.disabled = true;
        micBtn.classList.add('rec', 'pulse');
        const res = await capture({ maxMs: 15000 }).done;
        micBtn.disabled = false;
        micBtn.classList.remove('rec', 'pulse');
        if (res.text) answer.value = res.text;
        else result.replaceChildren(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, recognitionErrorText(res.error || 'no-speech'))));
      });
    }
    const checkBtn = h('button', { class: 'btn', type: 'button' }, 'Kiểm tra câu trả lời');
    checkBtn.addEventListener('click', () => {
      const text = answer.value.trim();
      if (!text) return;
      const issues = [];
      const words = countWords(text);
      if (words < (it.min_words || 5)) issues.push(`Câu trả lời hơi ngắn (${words} từ). Em nói thêm ý, ít nhất ${it.min_words} từ.`);
      if (it.keywords && !it.keywords.some((k) => text.toLowerCase().includes(k))) issues.push(`Hãy dùng từ liên quan: ${it.keywords.slice(0, 4).join(', ')}.`);
      if (it.must_match && !new RegExp(it.must_match, 'i').test(text)) issues.push(it.must_match_vi);
      const ok = !issues.length;
      recordAttempt({ id: `${t.id}-${i}`, gen: true, skill: 'speaking', topic: 'S-QA', type: 'speak' }, { ok }, 'speaking');
      batch.push({ skill: 'speaking', topic: 'S-QA', ok });
      result.replaceChildren(h('div', { class: `feedback ${ok ? 'ok' : 'warn'}` }, icon(ok ? 'check' : 'warn'),
        h('div', { class: 'fb-body' }, ok ? h('span', {}, 'Tốt lắm! Câu trả lời đủ ý và đúng yêu cầu.') : issues.map((x) => h('span', {}, x)))));
    });
    area.append(
      h('div', { class: 'qprogress' }, h('span', {}, 'Trả lời câu hỏi'), h('span', {}, `Câu ${i + 1}/${t.items.length}`)),
      h('section', { class: 'card' },
        h('div', { class: 'row' }, h('button', { class: 'btn soft', type: 'button', onclick: () => speak(it.question) }, icon('speaker', 18), 'Nghe câu hỏi')),
        h('p', { lang: 'en', style: 'font-size:22px;font-weight:600' }, it.question),
        h('p', { class: 'small muted' }, it.hint_vi),
        h('div', { class: 'row' }, micBtn, checkBtn),
        answer, result),
      h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => {
        stopSpeaking();
        if (i + 1 < t.items.length) { i++; draw(); } else { if (batch.length) commitBatch(batch); onDone(); }
      } }, i + 1 < t.items.length ? 'Câu tiếp' : 'Hoàn thành', icon('arrow', 18))));
    setTimeout(() => speak(it.question), 300);
  }
  draw();
}

/** Nói 1 phút theo chủ đề, rồi nộp cho chị chấm. */
function topicTask(box, unit, t, onDone) {
  const area = h('div', { class: 'stack lg' });
  box.appendChild(area);
  let timer = null;
  const clearTimer = () => { if (timer) clearInterval(timer); timer = null; };

  function intro() {
    clearTimer();
    clear(area);
    area.append(h('section', { class: 'card' },
      h('span', { class: 'tag-purple', style: 'align-self:flex-start' }, 'Nói tự do · chị chấm vào chủ nhật'),
      h('h2', { lang: 'en' }, t.prompt),
      h('p', {}, t.prompt_vi),
      h('ul', { class: 'stack small', style: 'margin:0;padding-left:20px' }, t.ideas_vi.map((x) => h('li', {}, x))),
      h('div', { class: 'row', style: 'gap:6px' }, h('span', { class: 'small strong' }, 'Từ nên dùng:'), t.keywords.map((k) => h('span', { class: 'chip', lang: 'en' }, k))),
      recognitionSupported() ? null : micBanner(),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', type: 'button', onclick: prep, disabled: !recognitionSupported() }, 'Chuẩn bị 1 phút'),
        h('button', { class: 'btn', type: 'button', onclick: speakNow, disabled: !recognitionSupported() }, 'Nói luôn'),
        h('button', { class: 'btn', type: 'button', onclick: onDone }, 'Để sau'))));
  }

  function prep() {
    clear(area);
    let left = t.prep_seconds;
    const clock = h('span', { class: 'timer' }, `${left}s`);
    const notes = h('textarea', { class: 'textarea', rows: 4, lang: 'en', placeholder: 'Ghi nhanh vài từ khóa (không bắt buộc)…' });
    area.append(h('section', { class: 'card' },
      h('div', { class: 'row between' }, h('h2', {}, 'Chuẩn bị'), clock),
      h('p', { lang: 'en', class: 'strong' }, t.prompt),
      h('ul', { class: 'stack small', style: 'margin:0;padding-left:20px' }, t.ideas_vi.map((x) => h('li', {}, x))),
      notes,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: speakNow }, 'Bắt đầu nói ngay'))));
    timer = setInterval(() => { left--; clock.textContent = `${left}s`; if (left <= 0) speakNow(); }, 1000);
  }

  function speakNow() {
    clearTimer();
    clear(area);
    let left = t.speak_seconds;
    const clock = h('span', { class: 'timer' }, `${left}s`);
    const live = h('p', { lang: 'en', style: 'font-size:18px;line-height:1.7;min-height:80px' });
    const stopBtn = h('button', { class: 'btn rec big pulse', type: 'button' }, icon('stop', 18), 'Nói xong');
    area.append(h('section', { class: 'card' },
      h('div', { class: 'row between' }, h('h2', {}, 'Em nói đi'), clock),
      h('p', { class: 'small muted' }, 'Chữ máy nghe được sẽ hiện dưới đây.'),
      live, h('div', { class: 'row' }, stopBtn)));
    const started = Date.now();
    const cap = capture({ continuous: true, maxMs: (t.speak_seconds + 2) * 1000, onInterim: (s) => { live.textContent = s; } });
    stopBtn.addEventListener('click', () => cap.stop());
    timer = setInterval(() => { left--; clock.textContent = `${Math.max(0, left)}s`; if (left <= 0) { clearTimer(); cap.stop(); } }, 1000);
    cap.done.then((res) => { clearTimer(); review(res, Math.round((Date.now() - started) / 1000)); });
  }

  function review(res, seconds) {
    clear(area);
    const text = (res.text || '').trim();
    if (!text) {
      area.append(h('div', { class: 'feedback warn' }, icon('warn'), h('span', {}, recognitionErrorText(res.error || 'no-speech'))),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: intro }, 'Thử lại')));
      return;
    }
    const words = countWords(text);
    const wpm = Math.round((words / Math.max(1, seconds)) * 60);
    const used = t.keywords.filter((k) => text.toLowerCase().includes(k.toLowerCase()));
    const metrics = { seconds, words, wpm, topicWords: used };
    const sentences = text.split(/[.!?]+/).filter((s) => s.trim());
    const avg = sentences.length ? Math.round(words / sentences.length) : words;
    const recId = `${t.id}-${Date.now()}`;
    if (res.blob) saveRecording({ id: recId, created: new Date().toISOString(), label: `${t.id} – ${t.title_vi}`, blob: res.blob });
    area.append(h('section', { class: 'card' },
      h('h2', {}, 'Bài nói của em'),
      h('div', { class: 'grid four small' },
        h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Thời lượng'), h('span', { class: 'num' }, `${seconds}s`)),
        h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Số từ'), h('span', { class: 'num' }, String(words))),
        h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Từ/phút'), h('span', { class: 'num' }, String(wpm))),
        h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Từ chủ đề'), h('span', { class: 'num' }, `${used.length}/${t.keywords.length}`))),
      h('p', { lang: 'en', style: 'line-height:1.7' }, text),
      h('p', { class: 'small muted' }, `Trung bình ${avg} từ mỗi câu. Đây là chữ máy chép lại nên có thể có chỗ nhầm; chị sẽ chấm theo nội dung.`),
      res.blob ? h('button', { class: 'btn small', type: 'button', style: 'align-self:flex-start', onclick: () => playBlob(res.blob) }, icon('play', 14), 'Nghe lại giọng em') : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary big', type: 'button', onclick: () => {
          addSubmission({ id: t.id, kind: 'noi', unit: unit.unit, prompt: t.prompt, requirement: `nói khoảng 1 phút; từ chủ đề gợi ý: ${t.keywords.join(', ')}`, text, metrics, recordingId: res.blob ? recId : null });
          toast('Đã nộp. Chị sẽ chấm trong Góc phụ huynh.', 'ok');
          onDone();
        } }, icon('send', 18), 'Nộp cho chị chấm'),
        h('button', { class: 'btn', type: 'button', onclick: intro }, icon('replay', 16), 'Nói lại'))));
  }

  intro();
  return () => clearTimer();
}

// ---------- Bài phát âm trọng tâm của unit ----------
export function runPron(box, unit, onDone) {
  const pr = unit.pronunciation;
  const area = h('div', { class: 'stack lg' });
  box.appendChild(area);
  const stages = ['Nghe và học', 'Phân biệt cặp từ', 'Bài tập dạng đề', 'Đọc câu'];
  let stage = 0;
  const stepper = h('div', { class: 'stepper' });
  box.prepend(stepper);
  function draw() {
    clear(stepper);
    stages.forEach((s, i) => stepper.appendChild(h('span', { class: `s${i === stage ? ' on' : i < stage ? ' done' : ''}` }, `${i + 1}. ${s}`)));
    clear(area);
    [learn, pairs, drills, sentences][stage]();
    window.scrollTo(0, 0);
  }
  const next = () => { stopSpeaking(); stage++; if (stage < stages.length) draw(); else { markDone(unit.unit, 'pron', 'pron'); onDone(); } };

  function learn() {
    area.append(
      h('p', {}, pr.intro_vi),
      pr.sounds.map((s) => h('section', { class: 'card' },
        h('h2', { lang: 'en' }, s.ipa),
        h('p', { class: 'small' }, s.mouth_vi),
        h('div', { class: 'row', style: 'gap:8px' }, s.words.map((w) => h('button', { class: 'chipbtn', type: 'button', lang: 'en', onclick: () => speak(w, { rate: 0.75 }) }, icon('speaker', 14), ' ', w))))),
      h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: next }, 'Sang phân biệt cặp từ', icon('arrow', 18))));
  }

  function pairs() {
    const rounds = shuffle(pr.pairs.flatMap((p) => [{ pair: p, say: p[0] }, { pair: p, say: p[1] }]));
    let k = 0;
    let score = 0;
    const box2 = h('div', { class: 'stack' });
    area.append(h('p', { class: 'muted' }, 'App đọc một trong hai từ. Em chọn từ em nghe được.'), box2);
    function round() {
      clear(box2);
      if (k >= rounds.length) {
        box2.append(h('div', { class: `feedback ${score >= rounds.length - 1 ? 'ok' : 'warn'}` }, icon('check'), h('span', {}, `Em nghe đúng ${score}/${rounds.length} lần.`)),
          h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: next }, 'Sang bài tập dạng đề', icon('arrow', 18))));
        return;
      }
      const r = rounds[k];
      const fb = h('div');
      box2.append(h('div', { class: 'qprogress' }, h('span', {}, 'Nghe và chọn'), h('span', {}, `${k + 1}/${rounds.length}`)),
        h('section', { class: 'card' },
          h('div', { class: 'row' }, h('button', { class: 'btn soft', type: 'button', onclick: () => speak(r.say, { rate: 0.8 }) }, icon('speaker', 18), 'Nghe lại')),
          h('div', { class: 'opts' }, r.pair.map((w) => h('button', { class: 'opt', type: 'button', lang: 'en', onclick: (e) => {
            if (fb.dataset.done) return;
            fb.dataset.done = '1';
            const ok = w === r.say;
            if (ok) score++;
            e.currentTarget.classList.add(ok ? 'right' : 'wrong');
            recordAttempt({ id: `PAIR-${r.say}`, gen: true, skill: 'pron', topic: 'P-PAIR', type: 'pair' }, { ok, code: ok ? null : 'P-CLUSTER' }, 'pron');
            fb.replaceChildren(h('div', { class: `feedback ${ok ? 'ok' : 'bad'}` }, icon(ok ? 'check' : 'x'), h('span', {}, ok ? 'Đúng!' : `Từ vừa đọc là "${r.say}".`)),
              h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { k++; round(); } }, 'Tiếp')));
          } }, h('span', { class: 'letter' }, '•'), w))),
          fb));
      setTimeout(() => speak(r.say, { rate: 0.8 }), 300);
    }
    round();
  }

  function drills() {
    const qs = shuffle((unit.sets[pr.practice_set] || []).map((id) => unit.questionById[id]));
    const wrap = h('div', { class: 'stack' });
    area.append(h('p', { class: 'muted' }, 'Bài phát âm dạng đề: chọn từ có phần gạch chân phát âm khác, chọn từ có trọng âm khác.'), wrap);
    runPlayer(wrap, { questions: qs, title: 'Phát âm dạng đề', src: 'pron', onFinish: next, doneLabel: 'Sang đọc câu' });
  }

  function sentences() {
    if (!recognitionSupported()) {
      area.append(micBanner(), h('div', { class: 'stack' }, pr.sentences.map((s) => h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: () => speak(s) }, icon('speaker', 14)), h('span', { lang: 'en' }, s)))),
        h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: next }, 'Hoàn thành')));
      return;
    }
    repeatTask(area, pr.sentences, 'PRON-S', next);
  }

  draw();
}
