"""Kiểm tra toàn bộ nội dung của app trước khi đưa lên mạng.

Cách chạy (trong thư mục app):  python3 tools/kiem-tra-noi-dung.py
Cần cài: pip install jsonschema

Script kiểm tra:
  - mọi tệp JSON đúng cấu trúc (schema trong tools/schema)
  - id không trùng; mọi tham chiếu (câu hỏi, bài đọc, từ vựng, bài học) đều tồn tại
  - câu trắc nghiệm: đáp án nằm trong phương án; phương án sai có mã lỗi và lời giải thích
  - mã lỗi có trong content/error-codes.json
  - câu bằng chứng (evidence) có thật trong bài đọc, bài nghe
  - độ dài bài đọc, bài nghe; định nghĩa tiếng Anh tối đa 12 từ; chuỗi trọng âm khớp với từ
Kết thúc bằng "TẤT CẢ HỢP LỆ" hoặc danh sách vấn đề cần sửa.
"""
import json
import re
import sys
from pathlib import Path

try:
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource
except ImportError:
    sys.exit("Cần cài thư viện: pip install jsonschema")

APP = Path(__file__).resolve().parent.parent
CONTENT = APP / "content"
schemas = {p.name: json.loads(p.read_text(encoding="utf-8")) for p in (APP / "tools" / "schema").glob("*.json")}
registry = Registry().with_resources([(n, Resource.from_contents(s)) for n, s in schemas.items()])
validators = {n: Draft202012Validator(s, registry=registry) for n, s in schemas.items()}
problems = []
codes = {c["code"] for c in json.loads((CONTENT / "error-codes.json").read_text(encoding="utf-8"))["codes"]}
LENGTH = {("reading", "A"): (140, 190), ("reading", "B"): (190, 260), ("reading", "C"): (110, 310),
          ("listening", "A"): (90, 170), ("listening", "B"): (140, 210), ("listening", "C"): (100, 210)}


def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        problems.append(f"{path.relative_to(APP)}: không đọc được JSON ({e})")
        return None


def schema(name, obj, label):
    for e in validators[name].iter_errors(obj):
        problems.append(f"{label}: {'/'.join(map(str, e.path))} {e.message}")


def norm(s):
    return re.sub(r"\s+", " ", s.replace("’", "'").replace("**", "")).strip().lower()


def check_questions(questions, passages, label):
    ids = set()
    for q in questions:
        qid = q.get("id", "?")
        schema("question.schema.json", q, qid)
        if qid in ids:
            problems.append(f"{qid}: trùng id")
        ids.add(qid)
        opts = {o["id"]: o for o in q.get("options", [])}
        if "option" in q.get("answer", {}):
            right = q["answer"]["option"]
            if right not in opts:
                problems.append(f"{qid}: đáp án {right} không có trong phương án")
            for oid, o in opts.items():
                if oid == right and "error_code" in o:
                    problems.append(f"{qid}: phương án đúng không được mang mã lỗi")
                if oid != right and (o.get("error_code") not in codes or not o.get("feedback_vi")):
                    problems.append(f"{qid}: phương án sai {oid} thiếu mã lỗi hợp lệ hoặc lời giải thích")
            texts = [norm(o["text"]) for o in opts.values()]
            if len(set(texts)) != len(texts):
                problems.append(f"{qid}: có hai phương án giống nhau")
        if q.get("error_code") and q["error_code"] not in codes:
            problems.append(f"{qid}: mã lỗi lạ {q['error_code']}")
        accepted = [norm(a) for a in q.get("answer", {}).get("accepted", [])]
        for w in q.get("common_wrong", []):
            if w["error_code"] not in codes:
                problems.append(f"{qid}: common_wrong dùng mã lỗi lạ {w['error_code']}")
            if norm(w["text"]) in accepted:
                problems.append(f"{qid}: '{w['text']}' vừa là đáp án vừa là lỗi hay gặp")
        if q["type"] == "error_id":
            for oid, o in opts.items():
                if f"({oid}) {o['text']}" not in q["prompt"]:
                    problems.append(f"{qid}: không thấy '({oid}) {o['text']}' trong đề")
        if q["type"] == "reorder" and "/" not in q["prompt"]:
            problems.append(f"{qid}: câu sắp xếp cần các cụm ngăn bằng dấu /")
        pid = q.get("passage_id")
        if pid:
            if pid not in passages:
                problems.append(f"{qid}: không có bài {pid}")
            elif q.get("evidence"):
                full = norm(" ".join(l["text"] for l in passages[pid]["lines"]))
                if norm(q["evidence"]) not in full:
                    problems.append(f"{qid}: câu bằng chứng không có trong bài {pid}: '{q['evidence']}'")
    return ids


def check_passages(passages, qids, label):
    for pid, p in passages.items():
        schema("passage.schema.json", p, pid)
        for q in p["question_ids"]:
            if q not in qids:
                problems.append(f"{pid}: câu {q} không tồn tại")
        rng = LENGTH.get((p["kind"], p["level"]))
        if rng and not pid.startswith(("HK", "DX")) and not (rng[0] <= p["word_count"] <= rng[1]):
            problems.append(f"{pid}: {p['word_count']} từ, ngoài khoảng {rng}")
        speakers = {s["id"] for s in p.get("speakers", [])}
        for line in p["lines"]:
            if p["kind"] == "listening" and line.get("speaker") not in speakers:
                problems.append(f"{pid}: lượt lời thiếu người nói hợp lệ: {line['text'][:30]}")


def check_unit(folder):
    label = folder.name
    unit = load(folder / "unit.json")
    vocab = load(folder / "vocab.json") or []
    questions = load(folder / "questions.json") or []
    passages = {p["id"]: p for p in (load(folder / "passages.json") or [])}
    if unit is None:
        return 0, 0
    words = {}
    for c in vocab:
        schema("vocab-card.schema.json", c, c.get("id", "?"))
        if c["id"] in words:
            problems.append(f"{c['id']}: trùng id")
        words[c["id"]] = c
        if len(c["definition_en"].split()) > 12:
            problems.append(f"{c['id']}: định nghĩa tiếng Anh quá 12 từ")
        if c["word"].lower().replace(" ", "").replace("'", "") != c["stress"].lower().replace("-", ""):
            problems.append(f"{c['id']}: trọng âm '{c['stress']}' không khớp với '{c['word']}'")
        ce = c.get("common_error")
        if ce and ce["code"] not in codes:
            problems.append(f"{c['id']}: mã lỗi lạ {ce['code']}")
    qids = check_questions(questions, passages, label)
    check_passages(passages, qids, label)
    in_parts = [w for p in unit["parts"] for w in p["words"]]
    for w in in_parts:
        if w not in words:
            problems.append(f"{label}: phần từ vựng có {w} nhưng không có thẻ từ")
    for w in words:
        if w not in in_parts:
            problems.append(f"{label}: thẻ {w} chưa thuộc phần nào")
    for name, ids in unit.get("sets", {}).items():
        for q in ids:
            if q not in qids:
                problems.append(f"{label}: bộ {name} có câu lạ {q}")
    lessons = {g["id"] for g in unit["grammar"]}
    speaking = {s["id"] for s in unit["speaking"]}
    writing = {w["id"] for w in unit["writing"]}
    for g in unit["grammar"]:
        for part in ("practice", "check"):
            if f"{g['id']}:{part}" not in unit["sets"]:
                problems.append(f"{label}: bài {g['id']} thiếu bộ câu {part}")
        for pat in [g["apply"]["must_match"]] + [w["pattern"] for w in g["apply"].get("warn_patterns", [])]:
            re.compile(pat)
    for s in unit["sessions"]:
        for b in s["blocks"]:
            k = b["kind"]
            ok = {"vocab_learn": lambda: b["part"] in {p["id"] for p in unit["parts"]},
                  "reading": lambda: b["id"] in passages, "listening": lambda: b["id"] in passages,
                  "grammar": lambda: b["id"] in lessons, "speaking": lambda: b["id"] in speaking,
                  "writing": lambda: b["id"] in writing, "practice": lambda: b["set"] in unit["sets"]}.get(k, lambda: True)()
            if not ok:
                problems.append(f"{label}: buổi {s['n']} có khối {b} tham chiếu không tồn tại")
    for q in questions:
        ref = q.get("lesson_ref")
        if ref and not (ref in words or ref in lessons or ref == "PRON"):
            problems.append(f"{q['id']}: lesson_ref lạ {ref}")
    if len(unit["sets"].get("UNIT_TEST", [])) != 30:
        problems.append(f"{label}: bài kiểm tra cuối unit cần 30 câu")
    return len(vocab), len(questions)


def check_exam(path):
    exam = load(path)
    if exam is None:
        return 0
    passages = {p["id"]: p for p in exam.get("passages", [])}
    qids = check_questions(exam["questions"], passages, path.name)
    check_passages(passages, qids, path.name)
    listed = [q for s in exam["sections"] for q in s["question_ids"]]
    if sorted(listed) != sorted(qids):
        problems.append(f"{path.name}: danh sách câu trong các phần không khớp với câu hỏi")
    return len(qids)


def main():
    manifest = load(CONTENT / "manifest.json")
    total_w = total_q = total_e = 0
    for u in manifest["units"]:
        if u.get("folder"):
            w, q = check_unit(CONTENT / "units" / u["folder"])
            total_w += w
            total_q += q
    for e in manifest.get("exams", []):
        total_e += check_exam(CONTENT / e["file"])
    if manifest.get("diagnostic"):
        total_e += check_exam(CONTENT / manifest["diagnostic"])
    print(f"Thẻ từ: {total_w} | Câu hỏi theo unit: {total_q} | Câu trong đề: {total_e} | Mã lỗi: {len(codes)}")
    if problems:
        print(f"CÓ {len(problems)} VẤN ĐỀ:")
        for p in problems:
            print(" -", p)
        sys.exit(1)
    print("TẤT CẢ HỢP LỆ")


if __name__ == "__main__":
    main()
