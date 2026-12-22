// Các con số điều chỉnh cách app hoạt động. Muốn đổi, chỉ cần sửa ở đây.

export const APP_VERSION = '1.1.0';
export const STORAGE_VERSION = 1;

// Ôn tập ngắt quãng (Leitner 5 hộp): số ngày chờ trước lần ôn tiếp theo của mỗi hộp.
export const LEITNER_DAYS = [1, 3, 7, 14, 30];
// Từ lên hộp này thì tính là "đã thuộc".
export const MASTERED_BOX = 4;
// Câu làm sai ôn lại sau 1, 3, 7 ngày rồi thôi (tức là khi lên hộp 4).
export const QUESTION_RETIRE_BOX = 4;
// Số lượt ôn tối đa đầu mỗi buổi.
export const REVIEW_LIMIT = 15;

// Buổi học
export const DAILY_MINUTES = 30;
export const WRAPUP_COUNT = 3;

// Điểm kinh nghiệm
export const XP = { correct: 2, session: 20, unitTestPass: 100, submit: 15, examPart: 30 };

// Điểm năng lực: M_mới = (1 - MASTERY_WEIGHT) × M_cũ + MASTERY_WEIGHT × K
export const MASTERY_WEIGHT = 0.3;
export const MASTERY_LEVELS = { weak: 60, ok: 80 };

// Chọn 3 việc cần cải thiện: P = n14 × r × e
export const PRIORITY = { windowDays: 14, recentDays: 3, recentFactor: 1.5 };
export const FOCUS_GOAL = { questions: 10, target: 8 };

// Lưu trữ
export const ATTEMPT_LIMIT = 5000;
export const RECORDING_DAYS = 30;

// Ngưỡng
export const UNIT_TEST_PASS = 0.8;
export const GRAMMAR_PASS = 0.85;

export const SKILLS = {
  vocab: 'Từ vựng',
  grammar: 'Ngữ pháp',
  pron: 'Phát âm',
  reading: 'Đọc',
  listening: 'Nghe',
  speaking: 'Nói',
  writing: 'Viết',
};

export const SKILL_ORDER = ['vocab', 'grammar', 'pron', 'reading', 'listening', 'speaking', 'writing'];
