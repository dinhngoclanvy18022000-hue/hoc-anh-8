"""Biên dịch tệp soạn câu hỏi dạng chữ thành JSON cho app.

Cách chạy (đứng ở thư mục gốc của app):
  python3 tools/nguon-soan/compile.py u06            -> content/units/u06/ (questions, passages, unit)
  python3 tools/nguon-soan/compile.py exam hk1-d1    -> content/exams/<file trong meta.json>
Định dạng soạn: xem tools/nguon-soan/DINH-DANG-SOAN.md
"""
import json
import random
import re
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent          # tools/nguon-soan
APP = SRC.parent.parent                         # thư mục gốc của app
NO_SHUFFLE = {"error_id", "true_false", "true_false_ng"}
LETTERS = "ABCD"


def parse_dsl(text, unit_no):
    questions, sets = [], {}
    blocks = [b for b in re.split(r"\n(?=@ )", "\n" + text.strip()) if b.strip()]
    for block in blocks:
        lines = [l.rstrip() for l in block.strip().splitlines() if l.strip()]
        head = [p.strip() for p in lines[0][1:].split("|")]
        qid, skill, qtype, topic, diff = head[:5]
        keys = dict(p.split("=", 1) for p in head[5:])
        unit = int(keys.pop("u")) if "u" in keys else unit_no
        q = {"id": qid, "unit": unit, "skill": skill, "type": qtype, "topic": topic, "difficulty": int(diff)}
        if "sec" in keys:
            sets.setdefault("SEC:" + keys.pop("sec"), []).append(qid)
        prompt, options, accepted, common = [], [], None, []
        explanation = evidence = error_code = None
        for l in lines[1:]:
            if l.startswith("* "):
                options.append({"text": l[2:].strip(), "right": True})
            elif l.startswith("- ") and " | " in l:
                text, code, fb = [x.strip() for x in l[2:].split(" | ", 2)]
                options.append({"text": text, "error_code": code, "feedback_vi": fb})
            elif l.startswith("= "):
                accepted = [a.strip() for a in l[2:].split("||")]
            elif l.startswith("! "):
                error_code = l[2:].strip()
            elif l.startswith("~ "):
                text, code, fb = [x.strip() for x in l[2:].split(" | ", 2)]
                common.append({"text": text, "error_code": code, "feedback_vi": fb})
            elif l.startswith("# "):
                explanation = l[2:].strip()
            elif l.startswith("ev: "):
                evidence = l[4:].strip()
            else:
                prompt.append(l)
        if "passage" in keys:
            q["passage_id"] = keys.pop("passage")
        q["prompt"] = "\n".join(prompt)
        if "hint" in keys:
            q["hint_word"] = keys.pop("hint")
        if options:
            if qtype not in NO_SHUFFLE:
                random.Random(qid).shuffle(options)
            out, right = [], None
            for i, o in enumerate(options):
                item = {"id": LETTERS[i], "text": o["text"]}
                if o.get("right"):
                    right = LETTERS[i]
                else:
                    item["error_code"] = o["error_code"]
                    item["feedback_vi"] = o["feedback_vi"]
                out.append(item)
            q["options"] = out
            q["answer"] = {"option": right}
        else:
            q["answer"] = {"accepted": accepted}
        if error_code:
            q["error_code"] = error_code
        if common:
            q["common_wrong"] = common
        q["explanation_vi"] = explanation
        if evidence:
            q["evidence"] = evidence
        if "lesson" in keys:
            q["lesson_ref"] = keys.pop("lesson")
        if keys.pop("test", None):
            q["test"] = True
        if "set" in keys:
            sets.setdefault(keys.pop("set"), []).append(qid)
        if keys:
            raise SystemExit(f"{qid}: khóa lạ {keys}")
        questions.append(q)
    return questions, sets


def word_count(lines):
    text = " ".join(l["text"] for l in lines)
    text = re.sub(r"\(\d\)\s*_+", " ", text)
    return len(re.findall(r"[A-Za-zÀ-ỹ0-9']+", text))


def main(unit_dir):
    unit_no = int(unit_dir[1:])
    src = SRC / unit_dir
    out = APP / "content" / "units" / unit_dir
    questions, sets = [], {}
    for f in sorted(src.glob("q-*.txt")):
        qs, ss = parse_dsl(f.read_text(encoding="utf-8"), unit_no)
        questions += qs
        for k, v in ss.items():
            sets.setdefault(k, []).extend(v)
    ids = [q["id"] for q in questions]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup:
        raise SystemExit(f"Trùng id: {dup}")
    questions.sort(key=lambda q: q["id"])

    passages = json.loads((src / "passages.json").read_text(encoding="utf-8"))
    for p in passages:
        p["question_ids"] = [q["id"] for q in questions if q.get("passage_id") == p["id"]]
        p["word_count"] = word_count(p["lines"])

    practice = [q for q in questions if not q.get("test")]
    sets["PRON"] = [q["id"] for q in practice if q["skill"] == "pron"]
    sets["WORD_FORM"] = [q["id"] for q in practice if q["type"] == "word_form"]
    order = {"listening": 0, "pron": 1, "vocab": 2, "grammar": 3, "reading": 4, "writing": 5}
    test = sorted([q for q in questions if q.get("test")], key=lambda q: (order[q["skill"]], q["id"]))
    sets["UNIT_TEST"] = [q["id"] for q in test]

    meta = json.loads((src / "unit-meta.json").read_text(encoding="utf-8"))
    meta["sets"] = sets
    meta["passages"] = [p["id"] for p in passages]

    def dump(path, data):
        path.write_text("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False) for x in data) + "\n]\n", encoding="utf-8")

    dump(out / "questions.json", questions)
    dump(out / "passages.json", passages)
    (out / "unit.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{unit_dir}: {len(questions)} câu hỏi ({len(test)} câu kiểm tra), {len(passages)} bài đọc/nghe, "
          f"bộ: {', '.join(f'{k}={len(v)}' for k, v in sets.items())}")
    for p in passages:
        print(f"  {p['id']}: {p['word_count']} từ, {len(p['question_ids'])} câu")


def compile_exam(name):
    """Biên dịch một đề (tools/nguon-soan/exams/<name>/) thành content/exams/<file>."""
    src = SRC / "exams" / name
    meta = json.loads((src / "meta.json").read_text(encoding="utf-8"))
    questions, sets = parse_dsl((src / "q.txt").read_text(encoding="utf-8"), 0)
    passages = json.loads((src / "passages.json").read_text(encoding="utf-8"))
    for p in passages:
        p["question_ids"] = [q["id"] for q in questions if q.get("passage_id") == p["id"]]
        p["word_count"] = word_count(p["lines"])
    order = [sec["id"] for sec in meta["sections"]]
    for sec in meta["sections"]:
        sec["question_ids"] = sets.get("SEC:" + sec["id"], [])
    if "halves" in meta:
        meta["halves"] = [[order.index(x) for x in half] for half in meta["halves"]]
    out = {k: v for k, v in meta.items() if k != "file"}
    out["passages"] = passages
    out["questions"] = questions
    path = APP / "content" / "exams" / meta["file"]
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{meta['id']}: {len(questions)} câu, các phần: " + ", ".join(f"{s['id']}={len(s['question_ids'])}" for s in meta["sections"]))


if __name__ == "__main__":
    if sys.argv[1] == "exam":
        compile_exam(sys.argv[2])
    else:
        main(sys.argv[1])
