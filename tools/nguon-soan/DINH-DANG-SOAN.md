# Định dạng soạn câu hỏi

Thư mục này chứa bản soạn gốc của nội dung. App không đọc thư mục này; app chỉ đọc JSON trong `content/`. Sửa ở đây thì phải chạy lại `compile.py` để cập nhật JSON. Sửa thẳng JSON cũng được, nhưng lần biên dịch sau sẽ ghi đè, nên chỉ chọn một nơi để sửa.

```text
u06/            Unit 6: q-vocab, q-grammar, q-pron, q-reading, q-listening, q-writing (.txt),
                passages.json (bài đọc, bài nghe), unit-meta.json (phần từ, bài ngữ pháp, lịch buổi…)
exams/dx/       bài chẩn đoán đầu vào
exams/hk1-d1/   đề ôn học kỳ 1 số 1 (meta.json: các phần, thời gian, chia 2 lần làm)
compile.py      bộ biên dịch
```

Thẻ từ (`content/units/<unit>/vocab.json`) soạn thẳng bằng JSON, không qua bước này.

## Một câu hỏi

```text
@ U06-Q0032 | grammar | mcq | G-FUT | 1 | lesson=G-FUT | set=G-FUT:practice
My grandparents ______ to the city next year. They love their village too much.
* won't move
- don't move | G-TENSE | next year là tương lai; phủ định của tương lai đơn là won't + V.
- won't moving | G-GER | Sau won't dùng động từ nguyên thể: won't move.
# Phủ định tương lai đơn: S + won't (will not) + V nguyên thể.
```

Dòng đầu: `@ id | kỹ năng | dạng câu | chủ điểm | độ khó 1–3 | khóa=giá trị …`

| Khóa | Ý nghĩa |
| --- | --- |
| `lesson=G-FUT` | Gắn với bài ngữ pháp (nút "Xem lại bài") |
| `set=TÊN` | Đưa vào một bộ câu (ví dụ `G-FUT:practice`, `G-FUT:check`, `HABIT`, `WRITE`) |
| `passage=U06-RA` | Câu thuộc bài đọc/nghe |
| `hint=word` | Từ gợi ý trong ngoặc (câu word_form) |
| `test=1` | Chỉ dùng trong bài kiểm tra cuối unit |
| `u=3` | Unit của câu (dùng trong đề tổng hợp) |
| `sec=V` | Phần của đề thi (chỉ dùng trong `exams/`) |

Các dòng sau:

| Bắt đầu bằng | Ý nghĩa |
| --- | --- |
| `* ` | Phương án đúng |
| `- sai \| MÃ \| giải thích` | Phương án sai, mã lỗi, vì sao sai |
| `= đáp án 1 \|\| đáp án 2` | Các đáp án chấp nhận (câu tự gõ) |
| `! MÃ` | Mã lỗi mặc định khi làm sai câu tự gõ |
| `~ câu sai \| MÃ \| giải thích` | Câu trả lời sai hay gặp, có giải thích riêng |
| `# ` | Giải thích chung |
| `ev: ` | Cụm nguyên văn trong bài làm bằng chứng |
| (còn lại) | Đề bài, có thể nhiều dòng |

Phương án được xáo trộn cố định theo id (trừ error_id, true_false, true_false_ng: giữ thứ tự soạn).

## Quy ước id

- Câu hỏi theo unit: `U07-Q0001` trở đi.
- Đề học kỳ: đề 1 `HK1-Q0001–0045`, đề 2 `HK1-Q0101–0145`, đề 3 `HK1-Q0201–0245`; học kỳ 2 dùng `HK2-…`.
- Bài đọc `U07-RA/RB/RC`, bài nghe `U07-LA/LB/LC`, bài trong kiểm tra `U07-RT`, `U07-LT`; trong đề: `HK1D2-L1`, `HK1D2-R1`…

## Sau khi soạn

```bash
python3 tools/nguon-soan/compile.py u07
python3 tools/kiem-tra-noi-dung.py
node tests/run.js
```
