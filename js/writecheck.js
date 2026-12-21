// Bộ kiểm tra bài viết chạy ngay trong app (không cần AI).
// Kiểm tra độ dài, cấu trúc mục tiêu, từ vựng gợi ý, viết hoa và dấu câu,
// và khoảng 40 lỗi hay gặp của người Việt nhận ra bằng mẫu.
// Kết quả là GỢI Ý để em tự sửa trước khi nộp; phần chấm kỹ do chị (qua Claude) làm.

/** Danh sách mẫu lỗi. Thêm mẫu mới: { re, msg, code }. */
export const RULES = [
  { re: /\bvery (like|love|enjoy|want)\b/i, msg: 'Không nói "very like". Dùng "really like" hoặc "like … very much".', code: 'W-L1' },
  { re: /\b(i|we|they|you) (am|are) agree\b/i, msg: 'agree là động từ: viết "I agree", không có am/are.', code: 'W-L1' },
  { re: /\bdiscuss about\b/i, msg: 'discuss không đi với about: "discuss the problem".', code: 'V-PREP' },
  { re: /\balthough\b[^.!?]*\bbut\b/i, msg: 'Although và but không dùng chung trong một câu.', code: 'G-CLAUSE' },
  { re: /\bbecause\b[^.!?]*,\s*so\b/i, msg: 'Because và so không dùng chung trong một câu.', code: 'G-CLAUSE' },
  { re: /(?<!\b(?:does|did|doesn't|didn't|can|could|will|would|should|must|may|might|to|let|make|makes|help|helps)\s)\b(he|she) (go|do|have|want|like|live|play|study|watch|make|get|need|help|use|love|think|feel)\b/i, msg: 'Chủ ngữ he/she: động từ ở hiện tại đơn thêm -s/-es (he goes, she has).', code: 'G-SVA' },
  { re: /\b(we|they|you) (has|is|was|does|goes)\b/i, msg: 'Chủ ngữ we/they/you đi với have, are, were, do, go.', code: 'G-SVA' },
  { re: /\bI (has|is|does|goes)\b/, msg: 'Chủ ngữ I đi với have, am, do, go.', code: 'G-SVA' },
  { re: /\b(by|for) (ourself|themself)\b/i, msg: 'Kiểm tra đại từ phản thân: we → ourselves, they → themselves.', code: 'G-PRON' },
  { re: /\bpeople is\b/i, msg: 'people là số nhiều: "people are".', code: 'G-SVA' },
  { re: /\b(online learning|technology|information|homework|advice|money|lifestyle|street food|everyone|everybody)\s+(have|are|were|help|make|give|do)\b/i, msg: 'Danh từ không đếm được (hoặc everyone) đi với động từ số ít: has, is, helps, makes…', code: 'G-SVA' },
  { re: /\b(informations|advices|homeworks|equipments|furnitures|knowledges|luggages)\b/i, msg: 'Danh từ này không đếm được, không thêm -s.', code: 'G-NOUN' },
  { re: /\b(a|an) (advice|information|homework|news|furniture|equipment|knowledge)\b/i, msg: 'Danh từ không đếm được không đi với a/an. Dùng "some" hoặc "a piece of".', code: 'G-NOUN' },
  { re: /\b(must|can|should|will|may|might|could|would|won't|can't|shouldn't)\s+to\s+[a-z]+/i, msg: 'Sau must, can, should, will… dùng động từ nguyên thể không có to.', code: 'G-GER' },
  { re: /\b(must|can|should|will|may|might|could|would)\s+(goes|does|has|is|was|were|studies|wants|likes|makes|plays|gets|went|did|had)\b/i, msg: 'Sau must, can, should, will… dùng động từ nguyên thể.', code: 'G-GER' },
  { re: /\bin the habit of\s+(?![a-z]+ing\b)[a-z]+/i, msg: 'in the habit of + V-ing.', code: 'G-GER' },
  { re: /\b(enjoy|enjoys|avoid|avoids|finish|finishes|mind|practise|practice|suggest|keep|spend time)\s+to\s+[a-z]+/i, msg: 'Sau enjoy, avoid, finish, mind, practise, suggest, keep dùng V-ing.', code: 'G-GER' },
  { re: /\b(make|makes|made|let|lets) (me|him|her|us|them|you|people|students) to\b/i, msg: 'make/let + người + động từ nguyên thể (không to).', code: 'G-GER' },
  { re: /\bif\s+[^,.!?]*\b(will|won't|'ll)\b[^,.!?]*,/i, msg: 'Mệnh đề if của câu điều kiện loại 1 không dùng will.', code: 'G-COND' },
  { re: /\bunless\s+[^,.!?]*\b(don't|doesn't|do not|does not)\b/i, msg: 'unless đã mang nghĩa "nếu không", bỏ don\'t/doesn\'t.', code: 'G-COND' },
  { re: /\bmore (easier|better|bigger|faster|cheaper|healthier|happier|busier|longer|shorter|younger|older|harder|larger|smaller|higher|lower|nicer|safer|cleaner|quieter|richer|stronger|worse)\b/i, msg: 'Không dùng more trước tính từ đã có -er.', code: 'G-COMP' },
  { re: /\bthe most [a-z]+est\b/i, msg: 'Không dùng most cùng với -est.', code: 'G-COMP' },
  { re: /\ba\s+(?!uni|use|usu|eur|one\b|once\b|u\b)[aeiou][a-z]*/i, msg: 'Trước từ bắt đầu bằng nguyên âm dùng "an".', code: 'G-ART' },
  { re: /\ban\s+(?!hour|honest|honour|honor|heir)[b-df-hj-np-tv-z][a-z]*/i, msg: 'Trước từ bắt đầu bằng phụ âm dùng "a".', code: 'G-ART' },
  { re: /\ban\s+(uni|use|usu|eur)[a-z]*/i, msg: 'Từ bắt đầu bằng âm /j/ như university, useful dùng "a".', code: 'G-ART' },
  { re: /\bthe nature\b/i, msg: 'nature (thiên nhiên) không dùng the.', code: 'G-ART' },
  { re: /\bgo to home\b/i, msg: 'Nói "go home", không có to.', code: 'V-PREP' },
  { re: /\barrive to\b/i, msg: 'arrive in (thành phố, nước) / arrive at (nơi nhỏ).', code: 'V-PREP' },
  { re: /\blisten (?!to\b)(music|the|my|your|him|her|them|me|us|it)\b/i, msg: 'listen to + tân ngữ.', code: 'V-PREP' },
  { re: /\binterested (on|about|with)\b/i, msg: 'interested in.', code: 'V-PREP' },
  { re: /\bdepend(s|ed)? (in|of|from)\b/i, msg: 'depend on.', code: 'V-PREP' },
  { re: /\bimpact (to|in|with)\b/i, msg: 'have an impact on.', code: 'V-PREP' },
  { re: /\binteract (my|our|your|his|her|their|the|friends|people|teachers|classmates|others)\b/i, msg: 'interact with + người.', code: 'V-PREP' },
  { re: /\bindependent on\b/i, msg: 'independent of (nhưng dependent on).', code: 'V-PREP' },
  { re: /\bmarried with\b/i, msg: 'married to.', code: 'V-PREP' },
  { re: /\bcan able to\b/i, msg: 'Dùng "can" hoặc "be able to", không dùng cả hai.', code: 'W-L1' },
  { re: /\bthere (have|has)\b/i, msg: '"Có" (tồn tại) dùng there is / there are, không dùng there have.', code: 'W-L1' },
  { re: /\bspend\s+(?:a lot of |much |more |less )?(?:time|money|\w+ hours?|\w+ minutes?)\s+(?:to)\s+[a-z]+/i, msg: 'spend time + V-ing (spend time reading).', code: 'G-GER' },
  { re: /\bhow to say\b/i, msg: 'Kiểm tra lại: câu hỏi "nói thế nào" là "How do you say…?"', code: 'W-L1' },
  { re: /\bi think that is\b/i, msg: 'Kiểm tra lại: "I think it is…" thường tự nhiên hơn.', code: 'W-L1' },
  { re: /\b([a-z]{3,}) \1\b/i, msg: 'Có một từ bị lặp liền nhau.', code: 'V-SPELL' },
  { re: /\blife style\b/i, msg: 'lifestyle viết liền.', code: 'V-SPELL' },
  { re: /\bstreetfood\b/i, msg: 'street food viết tách hai từ.', code: 'V-SPELL' },
  { re: /\bmaintainance\b/i, msg: 'Viết đúng: maintenance.', code: 'V-SPELL' },
];

const STOP = new Set('the a an and or but to of in on at for with is are was were be it this that i you we they he she my our your their can will not do does did have has had so because if as by from very more most also'.split(' '));

export function splitSentences(text) {
  return text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).filter(Boolean);
}

export function wordCount(text) {
  return (text.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g) || []).length;
}

/**
 * Kiểm tra bài viết theo đề.
 * task: { min_words, max_words, target_pattern, target_vi, suggested_words }
 * Trả về { words, sentences, items: [{ level: 'ok'|'warn', msg, code, excerpt }] }
 */
export function checkWriting(text, task = {}) {
  const items = [];
  const words = wordCount(text);
  const sentences = splitSentences(text);
  if (task.min_words) {
    if (words < task.min_words) items.push({ level: 'warn', msg: `Bài có ${words} từ, cần từ ${task.min_words} đến ${task.max_words} từ.`, code: 'W-TASK' });
    else if (task.max_words && words > task.max_words) items.push({ level: 'warn', msg: `Bài có ${words} từ, dài hơn yêu cầu (${task.max_words} từ). Em lược bớt nhé.`, code: 'W-TASK' });
    else items.push({ level: 'ok', msg: `Độ dài ${words} từ, trong khoảng ${task.min_words}–${task.max_words}.` });
  }
  if (task.target_pattern) {
    const ok = new RegExp(task.target_pattern, 'i').test(text);
    items.push(ok ? { level: 'ok', msg: `Có dùng ${task.target_vi}.` } : { level: 'warn', msg: `Chưa thấy ${task.target_vi}. Đề yêu cầu dùng cấu trúc này.`, code: 'W-TASK' });
  }
  if (task.suggested_words && task.suggested_words.length) {
    const lower = text.toLowerCase();
    const used = task.suggested_words.filter((w) => lower.includes(w.toLowerCase()));
    const missing = task.suggested_words.filter((w) => !used.includes(w));
    if (used.length) items.push({ level: 'ok', msg: `Đã dùng: ${used.join(', ')}.` });
    if (missing.length) items.push({ level: 'warn', msg: `Chưa dùng: ${missing.join(', ')}. Không bắt buộc, nhưng nên dùng ít nhất 3 từ của unit.` });
  }
  // Viết hoa, dấu câu
  sentences.forEach((s) => {
    if (/^[a-z]/.test(s)) items.push({ level: 'warn', msg: 'Viết hoa chữ cái đầu câu.', code: 'W-PUNCT', excerpt: s.slice(0, 40) });
    if (wordCount(s) > 30) items.push({ level: 'warn', msg: 'Câu dài hơn 30 từ, có thể thiếu dấu chấm. Em tách thành câu ngắn hơn.', code: 'W-PUNCT', excerpt: s.slice(0, 50) + '…' });
  });
  if (text.trim() && !/[.!?]["')]?\s*$/.test(text.trim())) items.push({ level: 'warn', msg: 'Thêm dấu chấm ở cuối bài.', code: 'W-PUNCT' });
  if (/(^|[\s(])i([\s,.']|$)/.test(text)) items.push({ level: 'warn', msg: 'Đại từ "I" luôn viết hoa.', code: 'W-PUNCT' });
  if (/\s[,.!?]/.test(text)) items.push({ level: 'warn', msg: 'Không để khoảng trắng trước dấu phẩy, dấu chấm.', code: 'W-PUNCT' });
  if (/[,.][A-Za-z]/.test(text.replace(/\b(e\.g|i\.e|a\.m|p\.m|Mr|Mrs|Ms|Dr)\./gi, ''))) items.push({ level: 'warn', msg: 'Thêm khoảng trắng sau dấu phẩy, dấu chấm.', code: 'W-PUNCT' });
  // Mẫu lỗi hay gặp
  for (const r of RULES) {
    const re = new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g');
    const found = [...new Set([...text.matchAll(re)].map((m) => m[0]))].slice(0, 3);
    if (found.length) items.push({ level: 'warn', msg: r.msg, code: r.code, excerpt: found.join('", "') });
  }
  // Lặp từ
  const freq = {};
  for (const w of (text.toLowerCase().match(/[a-z']+/g) || [])) if (!STOP.has(w) && w.length > 3) freq[w] = (freq[w] || 0) + 1;
  const rep = Object.entries(freq).filter(([, n]) => n > 3).map(([w]) => w);
  if (rep.length) items.push({ level: 'warn', msg: `Lặp từ nhiều lần: ${rep.join(', ')}. Thử thay bằng từ khác hoặc đại từ.` });
  return { words, sentences: sentences.length, items };
}
