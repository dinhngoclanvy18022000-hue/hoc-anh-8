"""Tạo tệp âm thanh thu sẵn cho mọi câu app đọc (bài nghe, từ vựng, câu mẫu…).

App ưu tiên phát các tệp này; chỉ khi câu chưa có tệp mới dùng giọng đọc của máy.
Nhờ vậy phần Nghe chạy được trên mọi điện thoại, kể cả trình duyệt trong Zalo/Messenger.

Cách chạy (đứng ở thư mục gốc của app):
  python3 tools/nguon-soan/tao-am-thanh.py --dem                       # chỉ đếm số câu, ước lượng thời lượng
  python3 tools/nguon-soan/tao-am-thanh.py --mo-hinh <thư mục Kokoro> --cache <thư mục tạm>

Cần: pip install kokoro-onnx soundfile; ffmpeg; mô hình Kokoro v1.0 (kokoro-v1.0.int8.onnx, voices-v1.0.bin).
Kết quả:
  content/audio/index.json   ánh xạ câu → [gói, vị trí byte, độ dài byte]
  content/audio/<gói>.mp3    các câu của một nhóm nối liền (mỗi đoạn là một tệp MP3 hoàn chỉnh)
Câu đã tạo được giữ trong thư mục cache, lần sau chỉ tạo câu mới.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent.parent
CONTENT = APP / "content"
OUT = CONTENT / "audio"

VOICES = {"female": ["bf_emma", "bf_isabella"], "male": ["bm_george", "bm_lewis"]}
DEFAULT_VOICE = "bf_emma"
SPEED = 0.95          # tốc độ gốc của bản thu; app chỉnh tiếp bằng playbackRate
BITRATE = "48k"
FEMALE_NAMES = ["Mai", "Linh", "Lan", "Hoa", "Anna", "Lily", "Mi"]  # giống js/views/grammar.js

# Sửa cách đọc (chỉ đổi chữ đưa vào bộ tạo giọng, chữ hiển thị trong app giữ nguyên).
# Thêm dòng mới khi unit sau có tên riêng, từ tiếng Việt hoặc con số đọc sai.
TEXT_SUBS = [
    (r"\b2050\b", "twenty fifty"),      # năm: đọc kiểu Anh
    (r"\bSuoi\b", "Swoy"),              # Suối
    (r"\bGiang\b", "Zang"),             # Hà Giang
    (r"\bger\b", "gair"),               # lều của người Mông Cổ /ɡeə/
]
PHONEME_SUBS = [
    ("ˈeɪtʃmˈɒŋɡ", "mˈɒŋ"),             # Hmong: không đánh vần chữ H
    ("hˈəʊə", "hwˈɑː"),                 # Hoa
]


def norm(text):
    """Khóa tra cứu: giống hàm audioKey() trong js/speech.js."""
    return " ".join(str(text).split())


class Collector:
    def __init__(self):
        self.items = {}   # khóa → (giọng, gói)

    def add(self, text, pack, voice=DEFAULT_VOICE):
        key = norm(text)
        if key and key not in self.items:
            self.items[key] = (voice, pack)


def passage_voices(p):
    """Gán giọng cho từng người nói; hai người cùng giới dùng hai giọng khác nhau."""
    used = {"female": 0, "male": 0}
    out = {}
    for s in p.get("speakers") or []:
        g = s.get("voice", "female")
        pool = VOICES.get(g, VOICES["female"])
        out[s["id"]] = pool[min(used.get(g, 0), len(pool) - 1)]
        used[g] = used.get(g, 0) + 1
    return out


def collect():
    c = Collector()
    for udir in sorted((CONTENT / "units").glob("u*")):
        tag = udir.name
        vocab = json.loads((udir / "vocab.json").read_text())
        for card in vocab:
            c.add(card["word"], f"{tag}-tu")
            for ex in card.get("examples", []):
                c.add(ex["en"], f"{tag}-tu")
        unit = json.loads((udir / "unit.json").read_text())
        for g in unit.get("grammar", []):
            for line in (g.get("discover") or {}).get("dialogue", []):
                voice = VOICES["female"][0] if line["speaker"] in FEMALE_NAMES else VOICES["male"][0]
                c.add(line["text"].replace("**", ""), f"{tag}-np", voice)
        pr = unit.get("pronunciation") or {}
        for s in pr.get("sounds", []):
            for w in s.get("words", []):
                c.add(w, f"{tag}-noi")
        for pair in pr.get("pairs", []):
            for w in pair:
                c.add(w, f"{tag}-noi")
        for s in pr.get("sentences", []):
            c.add(s, f"{tag}-noi")
        for t in unit.get("speaking", []):
            if t.get("type") == "repeat":
                for s in t["items"]:
                    c.add(s, f"{tag}-noi")
            elif t.get("type") == "read_aloud":
                c.add(t["text"], f"{tag}-noi")
            elif t.get("type") == "qa":
                for it in t["items"]:
                    c.add(it["question"], f"{tag}-noi")
        passages = json.loads((udir / "passages.json").read_text())
        add_passages(c, passages, tag)
    for f in sorted((CONTENT / "exams").glob("*.json")):
        exam = json.loads(f.read_text())
        add_passages(c, exam.get("passages", []), f.stem, listening_only=True)
    return c


def add_passages(c, passages, tag, listening_only=False):
    for p in passages:
        pack = f"{tag}-{p['id'].split('-')[-1].lower()}"
        if p["kind"] == "listening":
            voices = passage_voices(p)
            for line in p["lines"]:
                c.add(line["text"], pack, voices.get(line.get("speaker"), DEFAULT_VOICE))
        elif not listening_only:
            # Giống readAll() trong js/views/reading.js: chỗ trống đọc là "blank".
            for line in p["lines"]:
                c.add(re.sub(r"\(\d\)\s*_+", "blank", line["text"]), pack)
        for g in p.get("glossary", []):
            c.add(g["word"], f"{tag}-tu")


def phonemes(kokoro, text):
    for pat, rep in TEXT_SUBS:
        text = re.sub(pat, rep, text)
    ph = kokoro.tokenizer.phonemize(text, "en-gb")
    for a, b in PHONEME_SUBS:
        ph = ph.replace(a, b)
    return ph


def synth_all(c, model_dir, cache, part=None):
    import numpy as np
    import soundfile as sf
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(str(model_dir / "kokoro-v1.0.int8.onnx"), str(model_dir / "voices-v1.0.bin"))
    cache.mkdir(parents=True, exist_ok=True)
    todo = []
    for key, (voice, pack) in c.items.items():
        ph = phonemes(kokoro, key)
        h = hashlib.sha1(f"{voice}|{SPEED}|{BITRATE}|{ph}".encode()).hexdigest()[:16]
        todo.append((key, voice, pack, cache / f"{h}.mp3", ph))
    new = [t for t in todo if not t[3].exists()]
    if part:  # chạy song song: tiến trình i/n chỉ làm câu thứ i, i+n, …
        i, n = part
        new = new[i::n]
    print(f"{len(todo)} câu, cần tạo mới {len(new)}", flush=True)
    for n, (key, voice, pack, mp3, ph) in enumerate(new, 1):
        samples, sr = kokoro.create(ph, voice=voice, speed=SPEED, lang="en-gb", is_phonemes=True)
        samples = trim(np.asarray(samples, dtype="float32"), sr)
        wav = mp3.with_suffix(".wav")
        sf.write(wav, samples, sr)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-ar", "24000",
                        "-codec:a", "libmp3lame", "-b:a", BITRATE, "-write_xing", "0", "-id3v2_version", "0",
                        str(mp3)], check=True)
        wav.unlink()
        if n % 10 == 0 or n == len(new):
            print(f"  {n}/{len(new)}", flush=True)
    return [t[:4] for t in todo]


def trim(x, sr, thresh=0.004, pad=0.12):
    """Cắt khoảng lặng đầu, cuối; giữ lại 0,12 giây hai bên."""
    import numpy as np
    idx = np.where(np.abs(x) > thresh)[0]
    if not len(idx):
        return x
    a = max(0, idx[0] - int(pad * sr))
    b = min(len(x), idx[-1] + int(pad * sr))
    return x[a:b]


def pack_all(todo):
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.mp3"):
        old.unlink()
    packs, items = {}, {}
    for key, voice, pack, mp3 in todo:
        data = mp3.read_bytes()
        path = OUT / f"{pack}.mp3"
        start = path.stat().st_size if path.exists() else 0
        with open(path, "ab") as f:
            f.write(data)
        items[key] = [pack, start, len(data)]
        packs[pack] = start + len(data)
    index = {"v": 1, "voice": "Kokoro v1.0 (en-GB)", "packs": packs, "items": items}
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")))
    total = sum(packs.values())
    print(f"Đã ghi {len(packs)} gói, {len(items)} câu, {total / 1e6:.2f} MB vào {OUT.relative_to(APP)}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dem", action="store_true", help="chỉ đếm câu và ước lượng thời lượng")
    ap.add_argument("--mo-hinh", type=Path, help="thư mục chứa mô hình Kokoro")
    ap.add_argument("--cache", type=Path, help="thư mục giữ các câu đã tạo")
    ap.add_argument("--phan", help="chạy song song, ví dụ 0/2 và 1/2 (không đóng gói)")
    a = ap.parse_args()
    c = collect()
    words = sum(len(k.split()) for k in c.items)
    by_pack = {}
    for k, (_, pack) in c.items.items():
        by_pack[pack] = by_pack.get(pack, 0) + 1
    print(f"{len(c.items)} câu, {words} từ, khoảng {words / 2.4 / 60:.1f} phút âm thanh")
    print(", ".join(f"{p}: {n}" for p, n in sorted(by_pack.items())))
    if a.dem:
        return
    if not a.mo_hinh or not a.cache:
        sys.exit("Cần --mo-hinh và --cache (hoặc --dem).")
    part = tuple(int(x) for x in a.phan.split("/")) if a.phan else None
    todo = synth_all(c, a.mo_hinh, a.cache, part)
    if not part:
        pack_all(todo)


if __name__ == "__main__":
    main()
