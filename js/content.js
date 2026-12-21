// Nạp nội dung học (thư mục content/). Nội dung là các tệp JSON; thêm unit mới chỉ cần
// thêm thư mục content/units/uXX và khai báo "folder" trong content/manifest.json.

let manifest = null;
let errorCodes = {};
const units = {};
const exams = {};
const questionIndex = {};

async function getJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Không tải được ${path} (${res.status})`);
  return res.json();
}

export async function loadBase() {
  manifest = await getJson('content/manifest.json');
  const codes = await getJson('content/error-codes.json');
  errorCodes = Object.fromEntries(codes.codes.map((c) => [c.code, c]));
  return manifest;
}

export function getManifest() {
  return manifest;
}

export function unitInfo(n) {
  return manifest.units.find((u) => u.unit === Number(n));
}

export function availableUnits() {
  return manifest.units.filter((u) => u.folder);
}

/** Nạp một unit và tạo các chỉ mục tra cứu nhanh. */
export async function loadUnit(n) {
  n = Number(n);
  if (units[n]) return units[n];
  const info = unitInfo(n);
  if (!info || !info.folder) return null;
  const base = `content/units/${info.folder}/`;
  const [meta, vocab, questions, passages] = await Promise.all([
    getJson(base + 'unit.json'),
    getJson(base + 'vocab.json'),
    getJson(base + 'questions.json'),
    getJson(base + 'passages.json'),
  ]);
  const unit = {
    ...meta,
    info,
    vocab,
    questions,
    passages,
    vocabById: Object.fromEntries(vocab.map((w) => [w.id, w])),
    questionById: Object.fromEntries(questions.map((q) => [q.id, q])),
    passageById: Object.fromEntries(passages.map((p) => [p.id, p])),
    grammarById: Object.fromEntries(meta.grammar.map((g) => [g.id, g])),
    speakingById: Object.fromEntries(meta.speaking.map((s) => [s.id, s])),
    writingById: Object.fromEntries(meta.writing.map((w) => [w.id, w])),
  };
  for (const q of questions) questionIndex[q.id] = { q, unit: n };
  units[n] = unit;
  return unit;
}

export function getUnit(n) {
  return units[Number(n)] || null;
}

export function loadedUnits() {
  return Object.values(units);
}

/** Nạp tất cả unit đã có, để dùng offline và để tìm câu luyện theo mã lỗi. */
export async function loadAllUnits() {
  for (const u of availableUnits()) {
    try { await loadUnit(u.unit); } catch (e) { console.warn(e); }
  }
}

export function examList() {
  const list = (manifest.exams || []).map((e) => ({ ...e, kind: 'exam' }));
  if (manifest.diagnostic) list.unshift({ id: 'DX', file: manifest.diagnostic, title_vi: 'Bài chẩn đoán đầu vào (Unit 1–5)', kind: 'diagnostic' });
  return list;
}

export async function loadExam(id) {
  if (exams[id]) return exams[id];
  const entry = examList().find((e) => e.id === id);
  if (!entry) return null;
  const data = await getJson('content/' + entry.file);
  data.questionById = Object.fromEntries(data.questions.map((q) => [q.id, q]));
  data.passageById = Object.fromEntries((data.passages || []).map((p) => [p.id, p]));
  for (const q of data.questions) questionIndex[q.id] = { q, exam: id };
  exams[id] = data;
  return data;
}

/** Nạp tất cả đề (để câu làm sai trong bài chẩn đoán có thể ôn lại). */
export async function loadAllExams() {
  if (!manifest) return;
  for (const e of examList()) {
    try { await loadExam(e.id); } catch (err) { console.warn(err); }
  }
}

export function findQuestion(id) {
  return questionIndex[id] ? questionIndex[id].q : null;
}

/** Bài đọc/nghe của một câu hỏi (tìm trong unit hoặc đề đã nạp). */
export function findPassage(q) {
  if (!q || !q.passage_id) return null;
  for (const u of Object.values(units)) if (u.passageById[q.passage_id]) return u.passageById[q.passage_id];
  for (const e of Object.values(exams)) if (e.passageById[q.passage_id]) return e.passageById[q.passage_id];
  return null;
}

export function allPracticeQuestions() {
  return Object.values(units).flatMap((u) => u.questions.filter((q) => !q.test));
}

export function errorCode(code) {
  return errorCodes[code] || { code, name_vi: code, explain_vi: '', group: '', exam_weight: 1 };
}

export function allErrorCodes() {
  return Object.values(errorCodes);
}

export function findWord(id) {
  for (const u of Object.values(units)) if (u.vocabById[id]) return u.vocabById[id];
  return null;
}

export function findGrammar(id) {
  for (const u of Object.values(units)) if (u.grammarById[id]) return { lesson: u.grammarById[id], unit: u };
  return null;
}
