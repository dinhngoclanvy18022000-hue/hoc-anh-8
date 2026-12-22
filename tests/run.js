// Kiểm thử tự động cho các phần không cần giao diện: chấm điểm, kiểm tra bài viết,
// ôn tập ngắt quãng, Sổ lỗi, mã kết quả chấm, câu luyện từ vựng tự tạo.
// Cách chạy (trong thư mục app): node tests/run.js

import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

// Giả lập fetch để content.js đọc tệp từ ổ đĩa.
globalThis.fetch = async (path) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(path, 'utf8')) });

const { loadBase, loadUnit, loadExam, examList } = await import('../js/content.js');
const grading = await import('../js/grading.js');
const { checkWriting, RULES } = await import('../js/writecheck.js');
const exchange = await import('../js/exchange.js');
const store = await import('../js/store.js');
const srs = await import('../js/srs.js');
const progress = await import('../js/progress.js');
const vocabgen = await import('../js/vocabgen.js');
const util = await import('../js/util.js');
const report = await import('../js/report.js');
const soundHelp = await import('../js/sound-help.js');
const speech = await import('../js/speech.js');

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failures.push(`${name}: ${e.message}`); }
}

await loadBase();
const unit = await loadUnit(6);
const exams = [];
for (const e of examList()) exams.push(await loadExam(e.id));
const allQuestions = [...unit.questions, ...exams.flatMap((e) => e.questions)];

// ---------- Chấm điểm ----------
test('mọi đáp án chấp nhận đều được chấm đúng', () => {
  for (const q of allQuestions) {
    if (q.answer.option) {
      assert.equal(grading.grade(q, q.answer.option).ok, true, q.id);
      for (const o of q.options.filter((x) => x.id !== q.answer.option)) {
        const r = grading.grade(q, o.id);
        assert.equal(r.ok, false, `${q.id} ${o.id}`);
        assert.equal(r.code, o.error_code, `${q.id} ${o.id} mã lỗi`);
      }
    } else {
      for (const a of q.answer.accepted) assert.equal(grading.grade(q, a).ok, true, `${q.id}: "${a}"`);
      for (const w of q.common_wrong || []) {
        const r = grading.grade(q, w.text);
        assert.equal(r.ok, false, `${q.id}: lỗi hay gặp "${w.text}" bị chấm đúng`);
        assert.equal(r.code, w.error_code, `${q.id}: mã lỗi của "${w.text}"`);
      }
    }
  }
});

test('chuẩn hóa: viết tắt, chữ hoa, dấu câu', () => {
  const q = unit.questionById['U06-Q0034'];
  for (const a of ["will help", "'ll help", "WILL HELP", " will  help. "]) assert.equal(grading.grade(q, a).ok, true, a);
  const q2 = unit.questionById['U06-Q0082'];
  assert.equal(grading.grade(q2, 'unless you hurry you will miss the bus').ok, true);
  assert.equal(grading.grade(q2, "Unless you hurry, you'll miss the bus!").ok, true);
});

test('sai đuôi ngữ pháp không được coi là lỗi gõ', () => {
  const q = { id: 'T', type: 'transform', answer: { accepted: ['He will go to the village.'] }, error_code: 'G-GER' };
  assert.equal(grading.grade(q, 'He will goes to the village.').ok, false);
  const q2 = { id: 'T2', type: 'transform', answer: { accepted: ['Online learning is useful, but students cannot interact face to face.'] }, error_code: 'G-CLAUSE' };
  const r = grading.grade(q2, 'Online learning is usefull, but students cannot interact face to face.');
  assert.equal(r.ok, true);
  assert.equal(r.close, true);
});

test('từ đơn gõ sai 1 chữ → gần đúng, mã V-SPELL', () => {
  const r = grading.grade(unit.questionById['U06-Q0002'], 'independant');
  assert.equal(r.ok, false);
  assert.equal(r.close, true);
  assert.equal(r.code, 'V-SPELL');
});

test('chép chính tả: phân loại lỗi', () => {
  const a = grading.compareDictation('My grandpa looks after the chickens.', 'my grandpa looks after the chicken');
  assert.deepEqual(a.codes, ['L-ENDING']);
  const b = grading.compareDictation('I go there once a month.', 'I go there once a mont');
  assert.deepEqual(b.codes, ['V-SPELL']);
  const c = grading.compareDictation('I go there once a month.', 'I go there once a month');
  assert.equal(c.ok, true);
  const d = grading.compareDictation('They have breakfast at half past five.', 'They breakfast at past five');
  assert.equal(d.words.filter((w) => w.status === 'miss').length, 2);
});

test('so giọng nói: gợi ý mã lỗi phát âm', () => {
  const r = grading.compareSpeech('Brian prefers brown bread for breakfast.', 'Brian refers brown bread for breakfas');
  const pre = r.words.find((w) => w.word === 'prefers');
  const bre = r.words.find((w) => w.word === 'breakfast');
  assert.equal(pre.code, 'P-CLUSTER');
  assert.equal(bre.code, 'P-END');
  assert.equal(r.words.filter((w) => w.status === 'ok').length, 4);
});

test('điểm thang 10 làm tròn 0,25', () => {
  assert.equal(grading.toTen(23, 30), 7.75);
  assert.equal(grading.toTen(45, 45), 10);
  assert.equal(grading.toTen(0, 30), 0);
});

// ---------- Kiểm tra bài viết ----------
const sampleEssay = 'I think online learning have many advantages. First, students can learn at anytime and anywhere. If we has a computer and internet, we can join the class. Second, online learning help us become more independence. We must to plan our time and find information by ourself. In addition, we can review the lessons many times because teachers often record them. However, I very like learning offline because I can interact with my friends. In conclusion, online learning is useful but we should not use it all the time.';

test('bài mẫu: bắt được các lỗi hay gặp', () => {
  const r = checkWriting(sampleEssay, unit.writingById['U06-W1']);
  const codes = r.items.filter((x) => x.level === 'warn').map((x) => x.code);
  for (const c of ['G-SVA', 'G-GER', 'W-L1', 'G-PRON']) assert.ok(codes.includes(c), `thiếu ${c}: ${codes.join(',')}`);
  assert.equal(r.words, 88);
});

test('văn bản đúng không bị báo lỗi nhầm (bài đọc, bài nghe, ví dụ)', () => {
  const texts = [
    ...unit.passages.filter((p) => !p.id.endsWith('T')).flatMap((p) => p.lines.map((l) => l.text)),
    ...unit.vocab.flatMap((c) => c.examples.map((e) => e.en)),
    ...exams.flatMap((e) => (e.passages || []).flatMap((p) => p.lines.map((l) => l.text))).filter((t) => !/\(\d+\)/.test(t)),
    'I think online learning has many advantages. First, students can learn at any time and anywhere. If we have a computer and the Internet, we can join the class.',
  ];
  for (const t of texts) {
    const hits = RULES.filter((r) => r.re.test(t));
    assert.equal(hits.length, 0, `"${t}" bị báo: ${hits.map((h) => h.msg).join(' | ')}`);
  }
});

test('bộ kiểm tra: độ dài, cấu trúc mục tiêu, dấu câu', () => {
  const t = unit.writingById['U06-W1'];
  const r = checkWriting('online learning is good', t);
  const msgs = r.items.map((x) => x.msg).join(' ');
  assert.match(msgs, /cần từ 80/);
  assert.match(msgs, /Chưa thấy câu điều kiện/);
  assert.match(msgs, /Viết hoa chữ cái đầu câu/);
  assert.match(msgs, /dấu chấm ở cuối/);
});

// ---------- Mã kết quả chấm ----------
const sample = JSON.parse(readFileSync('tests/fixtures/sample-grading-result.json', 'utf8'));

test('mã kết quả mẫu hợp lệ', () => {
  assert.deepEqual(exchange.validateResult(sample), []);
});

test('tìm được khối JSON trong câu trả lời dài', () => {
  const text = `1. Nhận xét cho chị: ...\n\n\`\`\`json\n${JSON.stringify(sample, null, 2)}\n\`\`\`\nHết.`;
  const blocks = exchange.extractJsonBlocks(text);
  assert.equal(blocks.length, 1);
  assert.equal(JSON.parse(blocks[0]).submission, 'U06-W1');
});

test('mã kết quả sai bị từ chối với lý do rõ ràng', () => {
  const bad = { ...sample, total: 9, scores: { ...sample.scores, org: 3 }, errors: [{ code: 'X-1', quote: '', fix: '', note_vi: '', severity: 'big' }] };
  const p = exchange.validateResult(bad).join(' ');
  assert.match(p, /org/);
  assert.match(p, /total/);
  assert.match(p, /X-1/);
  assert.match(p, /severity/);
});

test('nhập kết quả: ghi lỗi vào Sổ lỗi, đánh dấu bài đã chấm', () => {
  exchange.addSubmission({ id: 'U06-W1', kind: 'viet', unit: 6, prompt: 'p', requirement: 'r', text: sampleEssay });
  const before = store.state.attempts.length;
  const { imported, problems } = exchange.importResults('Mã đây: ' + JSON.stringify(sample));
  assert.equal(problems.length, 0, problems.join());
  assert.equal(imported.length, 1);
  assert.equal(store.state.attempts.length - before, sample.errors.length);
  assert.equal(exchange.pendingSubmissions().length, 0);
  assert.equal(exchange.gradedSubmissions()[0].result.total, 7);
  const block = exchange.submissionBlock({ id: 'U06-W1', kind: 'viet', unit: 6, prompt: 'Write…', requirement: 'r', text: sampleEssay });
  assert.match(block, /^\[BAI_NOP v1\]\nma_bai: U06-W1\nloai: viet\nunit: 6 – Lifestyles/);
  assert.match(block, /so_tu: 88/);
});

test('báo cáo tuần có đủ các mục', () => {
  const r = exchange.weeklyReport();
  for (const k of ['[BAO_CAO_TUAN v1]', 'tuan:', 'unit_dang_hoc:', 'so_phut:', 'do_chinh_xac', 'ma_loi_nhieu_nhat', 'bai_da_cham:', 'bai_cho_cham:', '[/BAO_CAO_TUAN]']) assert.ok(r.includes(k), k);
});

test('câu em báo có vấn đề: vào báo cáo tuần, báo lại không trùng, xử lý xong thì biến mất', () => {
  const q = unit.questions.find((x) => x.type === 'mcq');
  const res = grading.grade(q, q.options.find((o) => o.id !== q.answer.option).id);
  report.addReport(q, res, 'two', 'Em nghĩ đáp án kia cũng đúng');
  report.addReport(q, res, 'answer', '');
  assert.equal(report.openReports().filter((r) => r.qid === q.id).length, 1);
  const r = exchange.weeklyReport();
  assert.ok(r.includes('cau_em_bao_co_van_de:') && r.includes(q.id) && r.includes('Đáp án có vẻ sai'));
  assert.ok(r.indexOf(q.id) < r.indexOf('[/BAO_CAO_TUAN]'));
  report.markReportDone(q.id);
  assert.equal(report.openReports().length, 0);
  assert.ok(exchange.weeklyReport().includes('cau_em_bao_co_van_de:\n- không có'));
});

test('nhận ra trình duyệt trong Zalo, Messenger; Chrome thường thì không', () => {
  const zalo = 'Mozilla/5.0 (Linux; Android 13; SM-A536E Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36 Zalo android/12100734 ZaloTheme/light ZaloLanguage/vi';
  const messenger = 'Mozilla/5.0 (Linux; Android 12; Redmi Note 11 Build/SKQ1.211103.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/440.0.0.31.110;]';
  const webview = 'Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36';
  const chrome = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
  const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
  assert.equal(soundHelp.inAppBrowser(zalo), 'Zalo');
  assert.equal(soundHelp.inAppBrowser(messenger), 'Facebook/Messenger');
  assert.equal(soundHelp.inAppBrowser(webview), 'ứng dụng khác');
  assert.equal(soundHelp.inAppBrowser(chrome), null);
  assert.equal(soundHelp.inAppBrowser(desktop), null);
});

test('bản thu: mọi câu app đọc đều có trong danh mục, khóa tra cứu ổn định', () => {
  assert.equal(speech.audioKey('  Hello,\n  world  '), 'Hello, world');
  const index = JSON.parse(readFileSync('content/audio/index.json', 'utf8'));
  const has = (t) => Boolean(index.items[speech.audioKey(t)]);
  const missing = [];
  for (const c of unit.vocab) {
    if (!has(c.word)) missing.push(c.word);
    for (const ex of c.examples) if (!has(ex.en)) missing.push(ex.en);
  }
  for (const p of [...unit.passages, ...exams.flatMap((e) => e.passages || [])].filter((x) => x.kind === 'listening')) {
    for (const l of p.lines) if (!has(l.text)) missing.push(`${p.id}: ${l.text.slice(0, 40)}`);
  }
  for (const t of unit.speaking) {
    for (const it of t.items || []) if (!has(typeof it === 'string' ? it : it.question)) missing.push(t.id);
    if (t.text && !has(t.text)) missing.push(t.id);
  }
  for (const s of unit.pronunciation.sentences) if (!has(s)) missing.push(s);
  for (const pair of unit.pronunciation.pairs) for (const w of pair) if (!has(w)) missing.push(w);
  assert.deepEqual(missing, []);
  for (const [pack, size] of Object.entries(index.packs)) {
    assert.equal(readFileSync(`content/audio/${pack}.mp3`).length, size, pack);
  }
});

// ---------- Ôn tập ngắt quãng ----------
test('Leitner: lên hộp khi nhớ, về hộp 1 khi quên, câu sai được bỏ sau hộp 4', () => {
  const today = util.todayStr();
  srs.srsAdd('w:TEST', 0);
  assert.equal(srs.srsGet('w:TEST').due, today);
  srs.srsReview('w:TEST', 'good');
  assert.equal(srs.srsGet('w:TEST').box, 2);
  assert.equal(srs.srsGet('w:TEST').due, util.addDays(today, 3));
  srs.srsReview('w:TEST', 'hard');
  assert.equal(srs.srsGet('w:TEST').box, 2);
  srs.srsReview('w:TEST', 'again');
  assert.equal(srs.srsGet('w:TEST').box, 1);
  assert.equal(srs.srsGet('w:TEST').due, util.addDays(today, 1));
  srs.srsAdd('q:TEST', 0);
  srs.srsReview('q:TEST', 'good');
  srs.srsReview('q:TEST', 'good');
  srs.srsReview('q:TEST', 'good');
  assert.equal(srs.srsGet('q:TEST'), null);
});

// ---------- Sổ lỗi ----------
test('bảng lỗi xếp theo ưu tiên P = n × r × e', () => {
  store.state.attempts = [];
  const d = util.todayStr();
  const old = util.addDays(d, -10);
  const push = (code, day, n) => { for (let i = 0; i < n; i++) store.state.attempts.push({ t: 0, d: day, qid: 'x', ok: false, code, skill: 'grammar', topic: 't', src: 'practice' }); };
  push('P-END', d, 4);       // 4 × 1,5 × 1 = 6
  push('G-SVA', d, 3);       // 3 × 1,5 × 1,5 = 6,75
  push('L-NUM', old, 5);     // 5 × 1 × 1 = 5
  const rows = progress.errorTable();
  assert.deepEqual(rows.map((r) => r.code), ['G-SVA', 'P-END', 'L-NUM']);
  assert.equal(rows[0].trend, 'new');
});

test('chuỗi ngày có 1 ngày đóng băng mỗi tuần', () => {
  const p = store.state.profile;
  p.lastStudyDay = util.addDays(util.todayStr(), -2);
  p.streak = 5;
  p.freezeWeek = null;
  assert.equal(progress.markStudyDay(), 6);
  p.lastStudyDay = util.addDays(util.todayStr(), -3);
  p.streak = 5;
  assert.equal(progress.markStudyDay(), 1);
});

// ---------- Câu luyện từ vựng tự tạo ----------
test('câu luyện từ vựng tự tạo hợp lệ', () => {
  for (const part of unit.parts) {
    const cards = part.words.map((id) => unit.vocabById[id]);
    for (let k = 0; k < 5; k++) {
      const qs = vocabgen.practiceSet(cards, unit.vocab, 2);
      assert.ok(qs.length >= cards.length, part.id);
      for (const q of qs) {
        if (q.options) {
          assert.equal(q.options.length, 4, q.id);
          assert.ok(q.options.some((o) => o.id === q.answer.option), q.id);
          assert.equal(new Set(q.options.map((o) => o.text)).size, 4, `${q.id} trùng phương án`);
          assert.equal(grading.grade(q, q.answer.option).ok, true);
        } else {
          assert.equal(grading.grade(q, q.answer.accepted[0]).ok, true, q.id);
          assert.ok(!q.prompt.toLowerCase().includes(`${q.answer.accepted[0].toLowerCase()} `) || q.type !== 'gap_fill' || q.id.startsWith('GEN-SPELL'), `${q.id} lộ đáp án`);
        }
      }
    }
  }
});

// ---------- Nội dung ----------
test('mọi câu trong bộ bài học tồn tại và không phải câu kiểm tra', () => {
  for (const [name, ids] of Object.entries(unit.sets)) {
    for (const id of ids) {
      const q = unit.questionById[id];
      assert.ok(q, `${name}: ${id}`);
      if (name !== 'UNIT_TEST') assert.ok(!q.test, `${name}: ${id} là câu kiểm tra`);
    }
  }
});

test('tệp JSON trong content đọc được', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]));
  for (const f of walk('content').filter((x) => x.endsWith('.json'))) JSON.parse(readFileSync(f, 'utf8'));
});

console.log(`Đạt ${passed}/${passed + failures.length} bài kiểm thử.`);
if (failures.length) {
  for (const f of failures) console.log(' ✗', f);
  process.exit(1);
}
