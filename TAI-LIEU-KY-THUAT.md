# Tài liệu kỹ thuật – app Học Anh 8

Tài liệu cho người sửa hoặc mở rộng app (chị, hoặc Claude ở các lần cập nhật sau). Phiên bản 1.1, 22/12/2026.

## 1. Nguyên tắc thiết kế

- **Không cần cài gì, không có bước build.** HTML, CSS và JavaScript thuần (ES modules). Mở bằng bất kỳ máy chủ tĩnh nào (GitHub Pages, hoặc `python3 -m http.server` để thử trên máy).
- **Nội dung tách khỏi code.** Toàn bộ từ vựng, câu hỏi, bài đọc, bài nghe nằm trong `content/` dạng JSON. Thêm unit mới không phải sửa code.
- **Không máy chủ, không tài khoản.** Tiến độ lưu trong IndexedDB của trình duyệt (dự phòng localStorage).
- **Không gọi AI.** Bài mở (viết đoạn, nói 1 phút) đi qua vòng chấm của chị trong Project Claude.

## 2. Cấu trúc thư mục

```text
index.html              khung trang
manifest.webmanifest    thông tin để cài app lên máy (PWA)
sw.js                   bộ nhớ đệm offline: luôn lấy bản mới khi có mạng
css/app.css             toàn bộ giao diện; màu khai báo một lần ở :root
icons/                  biểu tượng app
js/
  main.js               khởi động, thanh điều hướng, bảng đường dẫn #/...
  nav.js                chuyển trang, giao diện sáng/tối
  config.js             CÁC CON SỐ ĐIỀU CHỈNH (Leitner, điểm kinh nghiệm, ngưỡng đạt…)
  store.js              lưu và đọc tiến độ; cấu trúc dữ liệu tiến độ ở defaultState()
  content.js            nạp nội dung JSON, tra cứu câu hỏi, thẻ từ, bài đọc
  grading.js            chấm câu trả lời, so chép chính tả, so giọng nói (không đụng giao diện)
  writecheck.js         kiểm tra bài viết: độ dài, cấu trúc, ~45 mẫu lỗi hay gặp (RULES)
  srs.js                ôn tập ngắt quãng Leitner 5 hộp
  progress.js           ghi lượt làm, điểm năng lực, Sổ lỗi, chuỗi ngày, thống kê tuần
  plan.js               lịch buổi học 30 phút, đánh dấu hoạt động đã xong
  exchange.js           khối bài nộp [BAI_NOP], nhập mã kết quả JSON, báo cáo tuần, sao lưu
  report.js             nút "Báo câu này có vấn đề" và danh sách câu em báo
  speech.js             phát bản thu sẵn (ưu tiên), giọng đọc của máy (dự phòng), nhận dạng giọng nói, ghi âm
  sound-help.js         báo khi không phát được tiếng, hướng dẫn khắc phục, nhắc mở bằng Chrome khi ở trong Zalo/Messenger
  vocabgen.js           tự tạo câu luyện từ vựng từ thẻ từ
  widgets.js            vẽ đề, ô trả lời, phần nhận xét của một câu hỏi
  player.js             làm bài từng câu, có nhận xét ngay
  paper.js              làm bài dạng tờ giấy (bài đọc, bài nghe, kiểm tra, đề thi)
  util.js               hàm tiện ích: h() tạo phần tử, ngày tháng, biểu tượng, thông báo
  views/                mỗi trang một tệp (today, session, vocab, grammar, reading,
                        listening, speaking, writing, progress, practice, exams, parent, units, hub)
content/
  manifest.json         danh sách 12 unit (unit nào có "folder" là đã có nội dung), đề thi
  error-codes.json      bảng 35 mã lỗi
  audio/                bản thu sẵn: index.json (câu → gói, vị trí byte) và các gói .mp3
  units/u06/            nội dung Unit 6: unit.json, vocab.json, questions.json, passages.json
  exams/                bài chẩn đoán, đề học kỳ
tools/
  kiem-tra-noi-dung.py  kiểm tra toàn bộ nội dung (chạy trước mỗi lần đưa lên mạng)
  schema/               cấu trúc chuẩn của thẻ từ, câu hỏi, bài đọc, mã kết quả
  nguon-soan/           bản soạn gốc của câu hỏi, bài đọc, đề thi và bộ biên dịch sang JSON
tests/run.js            kiểm thử tự động phần chấm điểm, Sổ lỗi, ôn tập…
```

## 3. Kiểm tra trước khi đưa lên mạng

```bash
python3 tools/kiem-tra-noi-dung.py   # cần: pip install jsonschema
node tests/run.js                    # cần Node.js 18 trở lên
python3 -m http.server 8000          # rồi mở http://localhost:8000 để thử
```

Cả hai lệnh đầu phải kết thúc bằng "TẤT CẢ HỢP LỆ" và "Đạt …/… bài kiểm thử".

## 4. Sửa nội dung

### Sửa một câu hỏi
Mở `content/units/u06/questions.json`, tìm theo id (ví dụ `U06-Q0034`). Các trường:

| Trường | Ý nghĩa |
| --- | --- |
| `type` | mcq, true_false, true_false_ng, error_id, odd_sound, odd_stress (có phương án); gap_fill, word_form, transform, combine, reorder, short_answer (tự gõ) |
| `prompt` | Đề. Với `error_id`: đánh dấu `(A) phần 1 (B) phần 2…`. Với `odd_sound`: phần gạch chân viết trong ngoặc vuông `br[ea]d`. Với `reorder`: các cụm ngăn bằng ` / ` |
| `options` | Phương án A–D. Phương án sai bắt buộc có `error_code` và `feedback_vi` (vì sao sai) |
| `answer` | `{"option": "B"}` hoặc `{"accepted": ["đáp án 1", "đáp án 2"]}` |
| `error_code` | Mã lỗi khi làm sai câu tự gõ |
| `common_wrong` | Câu trả lời sai hay gặp, kèm mã lỗi và giải thích riêng |
| `explanation_vi` | Giải thích chung, hiện sau khi trả lời |
| `evidence` | Cụm nguyên văn trong bài đọc/nghe làm bằng chứng (app tô vàng) |
| `test` | `true`: chỉ dùng trong bài kiểm tra cuối unit |

Khi chấm câu tự gõ, app tự bỏ qua chữ hoa, dấu câu cuối, dấu phẩy, khoảng trắng thừa và coi `won't` = `will not`. Chỉ cần liệt kê các cách viết khác nhau thật sự.

### Thêm một unit mới (ví dụ Unit 7)
1. Tạo thư mục `content/units/u07/` với 4 tệp giống `u06`:
   - `vocab.json`: thẻ từ (id `U07-V001`…). Gốc từ mức A/B bắt buộc có nguồn (`source_url`); không chắc chắn thì để mức C.
   - `questions.json`: câu hỏi (id `U07-Q0001`…).
   - `passages.json`: bài đọc `U07-RA/RB/RC`, bài nghe `U07-LA/LB/LC` (mỗi lượt lời có `speaker`), bài trong kiểm tra `U07-RT`, `U07-LT`.
   - `unit.json`: phần từ vựng (`parts`), bài ngữ pháp (`grammar`), phát âm (`pronunciation`), bài nói (`speaking`), bài viết (`writing`), lịch 10 buổi (`sessions`), các bộ câu (`sets`, trong đó `UNIT_TEST` đúng 30 câu).
2. Trong `content/manifest.json`, ở dòng Unit 7 đổi `"folder": null` thành `"folder": "u07"`.
3. Chạy hai lệnh kiểm tra ở mục 3.
4. Trong Góc phụ huynh, chọn Unit 7 khi lớp bắt đầu học.

Câu hỏi, bài đọc và đề được soạn ở dạng chữ trong `tools/nguon-soan/` rồi dịch sang JSON bằng `python3 tools/nguon-soan/compile.py u07` (định dạng: `tools/nguon-soan/DINH-DANG-SOAN.md`). Chỉ chọn một nơi để sửa: nếu sửa thẳng JSON thì lần biên dịch sau sẽ ghi đè.

### Thêm đề học kỳ
Thêm tệp vào `content/exams/` (cấu trúc như `hk1-de-1.json`: `sections` mỗi phần có `question_ids`, `halves` chia 2 lần làm), rồi khai báo trong `manifest.json` → `exams`. Id câu hỏi: đề 1 dùng `HK1-Q0001–0045`, đề 2 dùng `HK1-Q0101–0145`, đề 3 dùng `HK1-Q0201–0245`.

## 5. Bản thu sẵn (content/audio)

- Mọi câu app đọc (từ vựng, câu ví dụ, bài nghe, bài đọc, hội thoại ngữ pháp, câu mẫu luyện nói và phát âm) có bản thu giọng Anh–Anh tạo bằng Kokoro v1.0 (giấy phép Apache 2.0). Hội thoại dùng giọng nam/nữ theo trường `voice` của người nói.
- `speech.js` tra câu theo khóa `audioKey(text)` (gộp khoảng trắng). Có bản thu thì phát bản thu với tốc độ người dùng chọn; không có thì dùng giọng đọc của máy; cả hai lỗi thì `sound-help.js` hiện hướng dẫn.
- Mỗi gói là các tệp MP3 nối liền; `index.json` ghi vị trí byte của từng câu. Gói theo nhóm (từ vựng, từng bài nghe, phần nói…) để số tệp ít, dễ tải lên GitHub.
- Thêm hoặc sửa câu: chạy `python3 tools/nguon-soan/tao-am-thanh.py --mo-hinh <thư mục Kokoro> --cache <thư mục tạm>` (cần `pip install kokoro-onnx soundfile` và ffmpeg). Câu không đổi được lấy lại từ cache. Tên riêng hoặc từ đọc sai: thêm vào `TEXT_SUBS` / `PHONEME_SUBS` đầu tệp đó.
- Kiểm thử `node tests/run.js` báo lỗi nếu có câu nghe nào chưa có bản thu.

## 6. Các con số điều chỉnh được (js/config.js)

| Hằng số | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `LEITNER_DAYS` | 1, 3, 7, 14, 30 | Số ngày chờ của 5 hộp ôn tập |
| `REVIEW_LIMIT` | 15 | Số lượt ôn tối đa đầu buổi |
| `DAILY_MINUTES` | 30 | Nhắc nghỉ khi đủ số phút |
| `MASTERY_WEIGHT` | 0,3 | M_mới = 0,7 × M_cũ + 0,3 × K |
| `PRIORITY` | 14 ngày, ×1,5 nếu sai trong 3 ngày | Chọn 3 việc cần cải thiện: P = n × r × e |
| `GRAMMAR_PASS` | 0,85 | Ngưỡng qua chủ điểm ngữ pháp |
| `UNIT_TEST_PASS` | 0,8 | Ngưỡng nhận huy hiệu unit |

## 7. Dữ liệu tiến độ và trao đổi

- Cấu trúc tiến độ: `defaultState()` trong `js/store.js`. Khi thêm trường mới, thêm vào đó; hàm `migrate()` tự bổ sung cho dữ liệu cũ.
- Câu em báo có vấn đề lưu ở `state.reports`, hiện trong Góc phụ huynh và mục `cau_em_bao_co_van_de` của báo cáo tuần.
- Khối bài nộp `[BAI_NOP v1]`, mã kết quả JSON và khối `[BAO_CAO_TUAN v1]` khớp với tài liệu `huong-dan-cham.md` trong Project. Mã kết quả được kiểm tra bằng `validateResult()` trong `js/exchange.js` (cùng quy tắc với `tools/schema/grading-result.schema.json`).
- Tệp sao lưu: `{"app": "hoc-anh-8", "version": 1, "state": {...}}`.

## 8. Giới hạn đã biết

- Nhận dạng giọng nói chỉ có trên Chrome, Edge (laptop) và Chrome Android, cần mạng; không chạy trong trình duyệt của Zalo/Messenger. Kết quả là gợi ý về độ dễ hiểu, không chấm được từng âm.
- Câu chưa có bản thu (từ chạm trong bài đọc, câu thử giọng) dùng giọng đọc của máy; chất lượng phụ thuộc máy.
- Một số máy Android không ghi âm và nhận dạng cùng lúc: app tự chuyển sang tách hai lượt (có công tắc trong Góc phụ huynh).
- Tiến độ không tự đồng bộ giữa các máy; dùng Xuất/Nhập tệp.
