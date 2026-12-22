// Góc phụ huynh (khóa bằng mã PIN): vòng chấm bài, báo cáo tuần, kết quả chẩn đoán,
// bản ghi âm, cài đặt, sao lưu dữ liệu.
// Mã PIN chỉ để em không vô tình vào, không phải bảo mật thật (dữ liệu vẫn nằm trên máy).

import { h, clear, icon, copyText, toast, downloadFile, readFileText, todayStr, fmtDate } from '../util.js';
import { state, save, listRecordings, deleteRecording, resetAll, flush, storageMode } from '../store.js';
import { availableUnits, loadUnit } from '../content.js';
import { go, applyTheme } from '../nav.js';
import { englishVoices, waitVoices, speak, ttsSupported } from '../speech.js';
import { pendingSubmissions, submissionBlock, allPendingBlocks, importResults, weeklyReport, exportProgress, importProgress, gradedSubmissions } from '../exchange.js';
import { weekSummary, currentStreak } from '../progress.js';
import { SKILLS, SKILL_ORDER, APP_VERSION } from '../config.js';
import { openReports, markReportDone, REPORT_REASONS } from '../report.js';
import { soundCheck } from '../sound-help.js';

let unlocked = false;

async function hashPin(pin) {
  try {
    const data = new TextEncoder().encode('hoc-anh-8:' + pin);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return 'plain:' + pin;
  }
}

export async function render(main) {
  const page = h('div', { class: 'page' });
  main.appendChild(page);
  if (!unlocked) { renderLock(page); return; }
  await renderUnlocked(page);
}

function renderLock(page) {
  const isNew = !state.settings.pinHash;
  const pin = h('input', { class: 'input', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '8', 'aria-label': 'Mã PIN', style: 'max-width:220px;font-size:24px;letter-spacing:6px' });
  const pin2 = isNew ? h('input', { class: 'input', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '8', 'aria-label': 'Nhập lại mã PIN', style: 'max-width:220px;font-size:24px;letter-spacing:6px' }) : null;
  const msg = h('p', { class: 'small', role: 'status' });
  const submit = async () => {
    const v = pin.value.trim();
    if (!/^\d{4,8}$/.test(v)) { msg.textContent = 'Mã PIN gồm 4 đến 8 chữ số.'; return; }
    if (isNew) {
      if (v !== pin2.value.trim()) { msg.textContent = 'Hai lần nhập chưa khớp.'; return; }
      state.settings.pinHash = await hashPin(v);
      save();
      unlocked = true;
      toast('Đã tạo mã PIN.', 'ok');
      go('phu-huynh');
      return;
    }
    if ((await hashPin(v)) === state.settings.pinHash) { unlocked = true; go('phu-huynh'); }
    else { msg.textContent = 'Mã PIN chưa đúng.'; pin.value = ''; pin.focus(); }
  };
  [pin, pin2].filter(Boolean).forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); }));
  page.append(
    h('header', { class: 'page-head' }, h('h1', {}, 'Góc phụ huynh')),
    h('section', { class: 'card', style: 'max-width:480px' },
      h('span', { style: 'color:var(--primary)' }, icon('lock', 32)),
      h('h2', {}, isNew ? 'Tạo mã PIN cho chị' : 'Nhập mã PIN'),
      h('p', { class: 'small muted' }, isNew ? 'Mã PIN giúp em không vô tình vào phần chấm bài và cài đặt. Chị nhớ mã này nhé.' : 'Phần này dành cho chị.'),
      h('label', { class: 'label' }, 'Mã PIN (4–8 chữ số)'), pin,
      isNew ? h('label', { class: 'label' }, 'Nhập lại') : null, pin2,
      msg,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: submit }, isNew ? 'Tạo mã và vào' : 'Mở khóa'))));
  pin.focus();
}

async function renderUnlocked(page) {
  page.append(h('header', { class: 'row between', style: 'align-items:flex-end' },
    h('div', { class: 'page-head' }, h('span', { class: 'sub' }, 'Dành cho chị · đã mở bằng mã PIN'), h('h1', {}, 'Góc phụ huynh')),
    h('button', { class: 'btn', type: 'button', onclick: () => { unlocked = false; go('phu-huynh'); } }, icon('lock', 18), 'Khóa lại')));
  const left = h('div', { class: 'grow stack lg' });
  const right = h('div', { class: 'side stack lg' });
  page.appendChild(h('div', { class: 'cols' }, left, right));
  left.append(overviewCard(), gradingCard(), reportCard(), problemsCard(), diagnosticCard());
  right.append(await settingsCard(), dataCard());
  left.appendChild(await recordingsCard());
}

function overviewCard() {
  const w = weekSummary(0);
  return h('section', { class: 'card' },
    h('h2', {}, 'Tuần này'),
    h('div', { class: 'grid four small' },
      h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Số ngày học'), h('span', { class: 'num' }, `${w.studyDays}/7`)),
      h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Số phút'), h('span', { class: 'num' }, String(w.minutes))),
      h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Số buổi'), h('span', { class: 'num' }, String(w.sessions))),
      h('div', { class: 'tile' }, h('span', { class: 'muted' }, 'Chuỗi ngày'), h('span', { class: 'num' }, String(currentStreak())))),
    h('div', { class: 'small' }, SKILL_ORDER.filter((s) => w.bySkill[s].n).map((s) => h('span', { class: 'chip', style: 'margin:0 6px 6px 0' }, `${SKILLS[s]}: ${Math.round((w.bySkill[s].ok / w.bySkill[s].n) * 100)}% (${w.bySkill[s].n} câu)`))));
}

function gradingCard() {
  const pending = pendingSubmissions();
  const input = h('textarea', { class: 'textarea', rows: 5, placeholder: 'Dán câu trả lời của Claude (hoặc chỉ khối JSON) vào đây', style: 'font-family:var(--mono);font-size:13px', 'aria-label': 'Mã kết quả' });
  const msg = h('div', { class: 'stack' });
  const doImport = () => {
    const { imported, problems } = importResults(input.value);
    msg.replaceChildren(
      ...imported.map((r) => h('div', { class: 'feedback ok' }, icon('check'), h('span', {}, `Mã hợp lệ: ${r.submission} · ${String(r.total).replace('.', ',')}/10 · ${r.errors.length} lỗi đã vào Sổ lỗi.`))),
      ...problems.map((p) => h('div', { class: 'feedback bad' }, icon('x'), h('span', {}, p))));
    if (imported.length) { input.value = ''; setTimeout(() => go('phu-huynh'), 1800); }
  };
  return h('section', { class: 'card' },
    h('h2', {}, 'Vòng chấm bài'),
    h('ol', { class: 'small', style: 'margin:0;padding-left:20px' },
      h('li', {}, 'Bấm "Sao chép" ở bài chờ chấm (hoặc "Sao chép tất cả").'),
      h('li', {}, 'Mở một cuộc trò chuyện mới trong Project "App học tiếng Anh" trên Claude, dán vào và gửi.'),
      h('li', {}, 'Sao chép khối JSON ở cuối câu trả lời của Claude, dán vào ô bên dưới, bấm "Nhập kết quả".')),
    h('h3', {}, `Bài đang chờ chấm (${pending.length})`),
    pending.length ? h('div', { class: 'stack' }, pending.map((s) => h('div', { class: 'row between', style: 'border:1px solid var(--border);border-radius:10px;padding:10px 12px' },
      h('div', { class: 'row', style: 'gap:8px' }, h('span', { class: s.kind === 'noi' ? 'tag-purple' : 'tag-info' }, s.kind === 'noi' ? 'Nói' : 'Viết'), h('span', {}, `${s.id} · ${fmtDate(s.created.slice(0, 10))}`)),
      h('div', { class: 'row', style: 'gap:6px' },
        h('button', { class: 'btn small', type: 'button', onclick: () => { const pre = h('pre', { class: 'block' }, submissionBlock(s)); const m = msg; m.replaceChildren(pre); } }, 'Xem'),
        h('button', { class: 'btn small soft', type: 'button', onclick: async () => toast((await copyText(submissionBlock(s))) ? 'Đã sao chép bài ' + s.id : 'Không sao chép được.') }, icon('copy', 14), 'Sao chép')))),
      pending.length > 1 ? h('button', { class: 'btn small', type: 'button', style: 'align-self:flex-start', onclick: async () => toast((await copyText(allPendingBlocks())) ? 'Đã sao chép tất cả bài chờ chấm.' : 'Không sao chép được.') }, icon('copy', 14), 'Sao chép tất cả') : null)
      : h('p', { class: 'small muted' }, 'Chưa có bài nào chờ chấm.'),
    h('label', { class: 'label' }, 'Dán mã kết quả'), input,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: doImport }, 'Nhập kết quả')),
    msg,
    gradedSubmissions().length ? h('p', { class: 'tiny muted' }, `Đã chấm: ${gradedSubmissions().map((s) => `${s.id} (${String(s.result.total).replace('.', ',')})`).join(', ')}`) : null);
}

function reportCard() {
  const w = weekSummary(0);
  return h('section', { class: 'card' },
    h('h2', {}, 'Báo cáo tuần'),
    h('p', { class: 'small muted' }, `Tuần ${fmtDate(w.start)} – ${fmtDate(w.end)}. Dán khối báo cáo vào Project để Claude tóm tắt tuần, chọn 3 ưu tiên và gợi ý lịch 5 buổi tới.`),
    h('div', { class: 'row' },
      h('button', { class: 'btn outline', type: 'button', onclick: async () => toast((await copyText(weeklyReport())) ? 'Đã sao chép báo cáo tuần.' : 'Không sao chép được.') }, icon('copy', 16), 'Sao chép báo cáo tuần'),
      h('details', { class: 'more' }, h('summary', {}, 'Xem trước'), h('pre', { class: 'block' }, weeklyReport()))));
}

// Câu em báo có vấn đề (nút dưới phần nhận xét của mỗi câu).
function problemsCard() {
  const box = h('div', { class: 'stack' });
  const draw = () => {
    const list = openReports();
    clear(box);
    if (!list.length) {
      box.appendChild(h('p', { class: 'small muted' }, 'Chưa có câu nào. Khi em bấm "Báo câu này có vấn đề", câu đó hiện ở đây và trong báo cáo tuần.'));
      return;
    }
    box.appendChild(h('p', { class: 'small muted' }, `${list.length} câu chờ xem. Các câu này đã nằm trong báo cáo tuần; Claude sẽ xem khi chị dán báo cáo vào Project.`));
    for (const r of list) {
      box.appendChild(h('div', { class: 'card tight' },
        h('div', { class: 'small' }, h('strong', {}, r.qid), ` · ${REPORT_REASONS[r.reason] || r.reason} · ${fmtDate(r.d)}`),
        h('div', { class: 'small', lang: 'en' }, r.prompt),
        h('div', { class: 'small muted' }, `Em trả lời: ${r.given || '(trống)'} · Đáp án app: ${r.correct}`),
        r.note ? h('div', { class: 'small' }, `Ghi chú của em: ${r.note}`) : null,
        h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: () => { markReportDone(r.qid); draw(); toast('Đã đánh dấu xử lý.'); } }, icon('check', 16), 'Đã xử lý'))));
    }
  };
  draw();
  return h('section', { class: 'card' }, h('h2', {}, 'Câu em báo có vấn đề'), box);
}

function diagnosticCard() {
  const d = state.diagnostic;
  return h('section', { class: 'card' },
    h('h2', {}, 'Bài chẩn đoán đầu vào'),
    d ? h('div', { class: 'stack small' }, h('span', {}, `Làm ngày ${fmtDate(d.date)}: ${d.ok}/${d.total} câu đúng.`),
      h('div', {}, Object.entries(d.bySkill).map(([s, v]) => h('span', { class: 'chip', style: 'margin:0 6px 6px 0' }, `${SKILLS[s] || s}: ${v.ok}/${v.n}`))))
      : h('p', { class: 'small muted' }, 'Em chưa làm bài chẩn đoán. Bài nằm ở mục Kiểm tra và đề thi.'));
}

async function settingsCard() {
  const s = state.settings;
  const unitSel = h('select', { class: 'select', id: 'set-unit' }, availableUnits().map((u) => h('option', { value: u.unit, selected: u.unit === s.currentUnit }, `Unit ${u.unit} – ${u.title}`)));
  unitSel.addEventListener('change', async () => { s.currentUnit = Number(unitSel.value); await loadUnit(s.currentUnit); state.today = null; save(); toast('Đã đổi unit.'); });
  const exam = h('input', { class: 'input', type: 'date', id: 'set-exam', value: s.examDate || '' });
  exam.addEventListener('change', () => { s.examDate = exam.value || null; save(); toast(exam.value ? `Ngày thi: ${fmtDate(exam.value)}` : 'Đã xóa ngày thi.'); });
  await waitVoices();
  const voices = englishVoices();
  const voiceSel = h('select', { class: 'select', id: 'set-voice' },
    h('option', { value: '' }, 'Tự chọn (ưu tiên Anh–Anh)'),
    voices.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === s.voiceURI }, `${v.name} (${v.lang})`)));
  voiceSel.addEventListener('change', () => { s.voiceURI = voiceSel.value || null; save(); speak('Hello! This is the voice for listening practice.', { tts: true }); });
  const rate = h('select', { class: 'select', id: 'set-rate' }, [[0.75, 'Chậm (0,75)'], [0.9, 'Vừa (0,9) – nên dùng'], [1, 'Bình thường (1)']].map(([v, l]) => h('option', { value: v, selected: v === s.rate }, l)));
  rate.addEventListener('change', () => { s.rate = Number(rate.value); save(); });
  const theme = h('select', { class: 'select', id: 'set-theme' }, [['auto', 'Theo máy'], ['light', 'Sáng'], ['dark', 'Tối']].map(([v, l]) => h('option', { value: v, selected: v === s.theme }, l)));
  theme.addEventListener('change', () => { s.theme = theme.value; save(); applyTheme(); });
  const adv = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(Boolean(s.advanced)), 'aria-labelledby': 'adv-label' }, h('span'));
  const advNote = h('div', { class: 'tiny muted' });
  const drawAdv = () => { adv.setAttribute('aria-checked', String(Boolean(s.advanced))); advNote.textContent = s.advanced ? 'Đang bật. Nội dung nâng cao sẽ hiện ở các unit khi có.' : 'Đang tắt. Bật khi em cần ôn thi vào 10.'; };
  adv.addEventListener('click', () => { s.advanced = !s.advanced; save(); drawAdv(); });
  drawAdv();
  const micSep = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(Boolean(s.micSeparate)), 'aria-labelledby': 'mic-label' }, h('span'));
  micSep.addEventListener('click', () => { s.micSeparate = !s.micSeparate; save(); micSep.setAttribute('aria-checked', String(s.micSeparate)); });
  const field = (label, el, help) => h('div', { class: 'field' }, h('label', { class: 'label', for: el.id }, label), el, help ? h('span', { class: 'tiny muted' }, help) : null);
  return h('section', { class: 'card' },
    h('h2', {}, 'Cài đặt học'),
    field('Unit đang học trên lớp', unitSel, 'Chỉ hiện các unit đã có nội dung trong app.'),
    field('Ngày thi cuối học kỳ 1', exam, 'Có ngày thi, trang Hôm nay sẽ đếm ngược và nhắc làm đề ôn.'),
    ttsSupported() ? field('Giọng đọc', voiceSel, voices.length ? `Máy này có ${voices.length} giọng tiếng Anh. Chọn xong app đọc thử một câu.` : 'Máy chưa có giọng tiếng Anh.') : h('p', { class: 'small muted' }, 'Trình duyệt này không có giọng đọc.'),
    field('Tốc độ đọc mặc định', rate),
    h('div', { class: 'field' }, h('span', { class: 'label' }, 'Kiểm tra âm thanh'), soundCheck()),
    field('Giao diện', theme),
    h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:flex-start' }, h('div', { style: 'flex:1' }, h('div', { id: 'adv-label', class: 'label' }, 'Phần nâng cao (hướng thi vào 10)'), advNote), adv),
    h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:flex-start' }, h('div', { style: 'flex:1' }, h('div', { id: 'mic-label', class: 'label' }, 'Tách ghi âm và nhận dạng'), h('div', { class: 'tiny muted' }, 'Bật nếu máy Android báo lỗi micro khi luyện nói.')), micSep),
    h('hr', { class: 'sep' }),
    h('button', { class: 'btn small', type: 'button', style: 'align-self:flex-start', onclick: () => { state.settings.pinHash = null; save(); unlocked = false; toast('Đã xóa mã PIN. Lần sau vào sẽ tạo mã mới.'); go('phu-huynh'); } }, 'Đổi mã PIN'));
}

function dataCard() {
  const file = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    const err = await importProgress(await readFileText(f));
    if (err) toast(err, 'bad');
    else { toast('Đã nhập tiến độ.', 'ok'); setTimeout(() => location.reload(), 800); }
  });
  let resetStep = 0;
  const resetBtn = h('button', { class: 'btn small danger', type: 'button' }, icon('trash', 14), 'Xóa toàn bộ dữ liệu');
  resetBtn.addEventListener('click', async () => {
    resetStep++;
    if (resetStep === 1) { resetBtn.lastChild.textContent = 'Bấm lần nữa: xóa hết tiến độ, không khôi phục được'; return; }
    await resetAll();
    toast('Đã xóa toàn bộ dữ liệu.');
    setTimeout(() => location.reload(), 800);
  });
  return h('section', { class: 'card' },
    h('h2', {}, 'Dữ liệu tiến độ'),
    h('p', { class: 'small muted' }, `Tiến độ lưu trên máy này${storageMode() === 'idb' ? '' : ' (chế độ đơn giản)'}. Nên sao lưu mỗi tuần. Muốn học trên điện thoại: xuất tệp ở laptop, rồi nhập tệp trên điện thoại (và ngược lại).`),
    state.notices.lastBackup ? h('p', { class: 'tiny' }, `Sao lưu lần cuối: ${fmtDate(state.notices.lastBackup)}`) : h('p', { class: 'tiny', style: 'color:var(--warn)' }, 'Chưa sao lưu lần nào.'),
    h('div', { class: 'grid two' },
      h('button', { class: 'btn', type: 'button', onclick: async () => { state.notices.lastBackup = todayStr(); await flush(); downloadFile(`hoc-anh-8-tien-do-${todayStr()}.json`, exportProgress()); } }, icon('download', 16), 'Xuất ra tệp'),
      h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, icon('upload', 16), 'Nhập từ tệp')),
    file,
    h('p', { class: 'tiny muted' }, 'Nhập tệp sẽ thay toàn bộ tiến độ hiện có trên máy này bằng tiến độ trong tệp.'),
    h('hr', { class: 'sep' }),
    resetBtn,
    h('p', { class: 'tiny muted' }, `Phiên bản app ${APP_VERSION}.`));
}

async function recordingsCard() {
  const recs = await listRecordings();
  const list = h('div', { class: 'stack' });
  const draw = (items) => {
    clear(list);
    if (!items.length) { list.appendChild(h('p', { class: 'small muted' }, 'Chưa có bản ghi nào. Bài nói 1 phút được lưu lại 30 ngày.')); return; }
    for (const r of items) {
      const url = URL.createObjectURL(r.blob);
      list.appendChild(h('div', { class: 'stack', style: 'gap:6px;border-top:1px solid var(--border);padding-top:10px' },
        h('div', { class: 'row between' }, h('span', { class: 'small strong' }, `${r.label} · ${fmtDate(r.created.slice(0, 10))}`),
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'Xóa bản ghi', onclick: async () => { await deleteRecording(r.id); draw(await listRecordings()); } }, icon('trash', 14))),
        h('audio', { controls: true, src: url, style: 'width:100%' })));
    }
  };
  draw(recs);
  return h('section', { class: 'card' }, h('h2', {}, 'Bản ghi bài nói'), list);
}
