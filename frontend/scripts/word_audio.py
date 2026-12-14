# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "kokoro-onnx==0.*", "misaki[en]==0.9.*", "mlx-audio==0.6.*", "pypinyin", "numpy", "pip",
#   "en-core-web-sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl",
# ]
# ///
"""Pronunciation audio for every word card and example sentence (D84).

    uv run frontend/scripts/word_audio.py                  # make the clips that are missing
    uv run frontend/scripts/word_audio.py --check          # only count what is missing or left over
    uv run frontend/scripts/word_audio.py --prune          # also delete clips no card uses any more
    uv run frontend/scripts/word_audio.py --retry          # more tries for the clips in audio-doubtful.txt
    uv run frontend/scripts/word_audio.py --only human     # one source: human, english or chinese

Three sources, all free and all run on this Mac (Apple Silicon), so no text leaves it. Needs ffmpeg.

- human: Chinese words recorded by people, from audio-cmn (CC BY-SA 3.0 US, Yue Tan and Chen Wang):
      git clone --depth 1 --filter=blob:none --sparse https://github.com/hugolpz/audio-cmn.git \\
        slides/vocabulary/audio-cmn/repo && git -C slides/vocabulary/audio-cmn/repo sparse-checkout set 64k
- english: IELTS words and sentences, American, the open Kokoro model (Apache 2.0).
- chinese: what nobody recorded (longer words, every example sentence), the open Qwen3-TTS model
  (Apache 2.0), voice Serena. A speech recogniser (Whisper) listens to each clip; a wrong one is made
  again, and those still doubtful after a few tries are listed in slides/vocabulary/audio-doubtful.txt.

Clips go to frontend/public/audio/ (git-ignored, copied into the build). Safe to stop and repeat.
"""

import argparse
import difflib
import json
import re
import subprocess
import sys
import unicodedata
import urllib.request
from collections import defaultdict
from multiprocessing import Pool
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "backend/app/modules/vocabulary/data"
OUT = ROOT / "frontend/public/audio"
DOWNLOADS = ROOT / "slides/vocabulary"
KOKORO = DOWNLOADS / "kokoro"
RECORDINGS = DOWNLOADS / "audio-cmn/repo/64k"
DOUBTFUL = DOWNLOADS / "audio-doubtful.txt"
RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"
KOKORO_FILES = ("kokoro-v1.0.onnx", "voices-v1.0.bin")
QWEN = "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit"
WHISPER = "mlx-community/whisper-large-v3-turbo-asr-fp16"
TRIES = 4
# Part of each file name, so a new voice means new files. Keep in step with VOICE in src/lib/speech.ts.
VOICE = {"en": "af_heart", "zh": "human+serena"}
HAN = re.compile(r"[\u3400-\u9fff]")

Clip = tuple[str, str, str]  # language, text, reading


def clip_path(clip: Clip) -> Path:
    """FNV-1a (64 bit) of "voice|text|reading"; keep in step with clipUrl in src/lib/speech.ts."""
    language, text, reading = clip
    value = 0xCBF29CE484222325
    for byte in f"{VOICE[language]}|{text}|{reading}".encode():
        value = ((value ^ byte) * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
    name = f"{value:016x}"
    return OUT / name[:2] / f"{name}.mp3"


def wanted() -> list[Clip]:
    clips: dict[Clip, None] = {}
    for language, file in (("en", "ielts.json"), ("zh", "hsk.json")):
        for word_list in json.loads((DATA / file).read_text(encoding="utf-8")):
            for card in word_list["cards"]:
                clips[language, card["answer"], card.get("answer_note") or ""] = None
                if example := card.get("example"):
                    clips[language, example["text"], example.get("reading") or ""] = None
    return list(clips)


def save(clip: Clip, pieces: list, rate: int) -> None:
    """Trim the silence round each piece, join them, even out the volume and write the mp3."""
    import numpy as np

    joined = []
    for piece in pieces:
        piece = np.asarray(piece, dtype=np.float32).reshape(-1)
        loud = np.flatnonzero(np.abs(piece) > 0.015 * max(1e-4, float(np.abs(piece).max())))
        if len(loud):
            piece = piece[max(0, loud[0] - int(rate * 0.04)) : loud[-1] + int(rate * 0.12)]
        joined += [np.zeros(int(rate * 0.4), dtype=np.float32)] if joined else []
        joined.append(piece / max(1e-4, float(np.abs(piece).max())) * 0.85)
    joined = [np.zeros(int(rate * 0.03), dtype=np.float32), *joined, np.zeros(int(rate * 0.06), dtype=np.float32)]
    path = clip_path(clip)
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".part")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
         "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "56k",
         "-f", "mp3", str(partial)],
        input=np.concatenate(joined).tobytes(), check=True,
    )
    partial.rename(path)


def decode(path: Path, rate: int):
    import numpy as np

    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ar", str(rate), "-ac", "1", "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


# --- Pinyin ---------------------------------------------------------------------------------


def numbered(pinyin: str) -> str:
    """"Nǐ zhǎo shéi?" -> "ni3zhao3shei2": tone digits at the mark, everything else dropped.

    The digit sits right after its vowel, so syllables are compared with `numbered` on both sides."""
    tones = {"̄": "1", "́": "2", "̌": "3", "̀": "4"}
    out = ""
    for ch in unicodedata.normalize("NFD", pinyin.lower().replace("ü", "v").replace("ǖ", "v̄")
                                    .replace("ǘ", "v́").replace("ǚ", "v̌").replace("ǜ", "v̀")):
        if ch in tones:
            out += tones[ch]
        elif "a" <= ch <= "z":
            out += ch
    return out


def align(text: str, reading: str) -> list[str] | None:
    """The syllable of each Chinese character ("zhao3", neutral "de5", "r" for erhua), or None."""
    from pypinyin import Style, pinyin

    target = numbered(reading)
    chars = HAN.findall(text)

    def options(ch: str) -> dict[str, str]:
        found = {}
        marked = pinyin(ch, style=Style.TONE, heteronym=True)[0]
        for mark in marked:
            base = re.sub(r"\d", "", numbered(mark))
            for tone in "1234":
                for variant in _marked(base, tone):
                    found[variant] = base + tone
            found[base] = base + "5"
        if ch == "儿":
            found["r"] = "r"
        # The readings the dictionary gives come first; other tones allow 不 bú, 一 yí and 先生 xiānsheng.
        return dict(sorted(found.items(), key=lambda kv: -len(kv[0])))

    table = [options(ch) for ch in chars]
    dead: set[tuple[int, int]] = set()

    def walk(i: int, at: int) -> list[str] | None:
        if i == len(chars):
            return [] if at == len(target) else None
        if (i, at) in dead:
            return None
        for written, syllable in table[i].items():
            if target.startswith(written, at) and (rest := walk(i + 1, at + len(written))) is not None:
                return [syllable, *rest]
        dead.add((i, at))
        return None

    return walk(0, 0)


def _marked(base: str, tone: str) -> list[str]:
    """Where pinyin puts the tone mark in a syllable, written the way `numbered` writes it."""
    for vowel in "ae":
        if vowel in base:
            at = base.index(vowel)
            break
    else:
        at = base.index("o") if "ou" in base else max((base.rfind(v) for v in "iouv"), default=-1)
    return [base[: at + 1] + tone + base[at + 1 :]] if at >= 0 else []


# --- Human recordings -----------------------------------------------------------------------


def recordings(clips: list[Clip]) -> dict[Clip, list[Path]]:
    """The recording(s) of each Chinese word somebody has recorded.

    A character read more than one way in the lists (长, 还, 得) takes the recording of the syllable on
    its card, since the character's own recording has only one of them; two readings give both."""
    spoken: dict[str, set[str]] = defaultdict(set)
    for _, text, reading in clips:
        for one in reading.split(" / "):
            for ch, syllable in zip(HAN.findall(text), align(text, one) or [], strict=False):
                if syllable != "r":
                    spoken[ch].add(syllable)
    # Neutral tones are not among the syllables. 的 is recorded as a character, light and short; 了, 子,
    # 过, 头 and 哪 are recorded with their full tones (liǎo, zǐ...), so their light reading is the flat
    # first-tone syllable, cut short by _copy_recording (the speaker's own 的 is just as flat and short).
    light = {"de5": "hsk/cmn-的.mp3"} | {f"{x}5": f"syllabs/cmn-{x}1.mp3" for x in ("le", "zi", "guo", "tou", "na")}
    found = {}
    for clip in clips:
        _, text, reading = clip
        whole = RECORDINGS / "hsk" / f"cmn-{text}.mp3"
        toned = {s for s in spoken[text] if not s.endswith("5")}
        # 头 is often a neutral tou inside a word; only its own card's reading matters then.
        if len(text) > 1 or (len(toned) <= 1 and text not in "了子过头哪着得地"):
            if whole.exists() and "/" not in reading:
                found[clip] = [whole]
                continue
            if len(text) > 1:
                if whole.exists():
                    found[clip] = [whole]
                continue
        paths = []
        for one in reading.split(" / "):
            syllable = (align(text, one) or [""])[0]
            exact = RECORDINGS / "syllabs" / f"cmn-{syllable}.mp3"
            other = RECORDINGS / light.get(syllable, f"hsk/cmn-{text}.mp3")
            paths.append(exact if exact.exists() else other)
        paths = list(dict.fromkeys(paths))
        if all(path.exists() for path in paths):
            found[clip] = paths
    return found


def _copy_recording(job: tuple[Clip, list[Path]]) -> None:
    import numpy as np

    clip, paths = job
    pieces = []
    for path, one in zip(paths, clip[2].split(" / "), strict=False):
        audio = decode(path, 24000)
        if path.parent.name == "syllabs" and (align(clip[1], one) or [""])[0].endswith("5"):
            start = int(np.flatnonzero(np.abs(audio) > 0.03 * np.abs(audio).max())[0])
            audio = audio[start : start + 5300].copy()  # about 0.22 s
            audio[-1900:] *= np.linspace(1, 0, 1900, dtype=np.float32)
        pieces.append(audio)
    save(clip, pieces, 24000)


# --- English: Kokoro ------------------------------------------------------------------------

_state: dict = {}


def _setup_english() -> None:
    import onnxruntime as ort
    from kokoro_onnx import Kokoro
    from misaki import en, espeak

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(str(KOKORO / KOKORO_FILES[0]), options, providers=["CPUExecutionProvider"])
    _state["model"] = Kokoro.from_session(session, str(KOKORO / KOKORO_FILES[1]))
    _state["phonemes"] = en.G2P(trf=False, british=False, fallback=espeak.EspeakFallback(british=False))


def _speak_english(clip: Clip) -> None:
    audio, rate = _state["model"].create(
        _state["phonemes"](clip[1])[0], voice=VOICE["en"], speed=0.95, is_phonemes=True
    )
    save(clip, [audio], rate)


def download_kokoro() -> None:
    KOKORO.mkdir(parents=True, exist_ok=True)
    for name in KOKORO_FILES:
        path = KOKORO / name
        if path.exists():
            continue
        print("downloading", name, flush=True)
        partial = path.with_suffix(".part")
        with urllib.request.urlopen(RELEASE + name) as response, partial.open("wb") as f:
            size = int(response.headers.get("Content-Length") or 0)
            while chunk := response.read(1 << 20):
                f.write(chunk)
        if size and partial.stat().st_size != size:
            sys.exit(f"{name} was cut short; run again")
        partial.rename(path)


# --- Chinese nobody recorded: Qwen3-TTS, checked by Whisper ---------------------------------


class Serena:
    def __init__(self) -> None:
        from mlx_audio.stt.utils import load_model as load_listener
        from mlx_audio.tts.utils import load_model as load_voice

        self.voice = load_voice(QWEN)
        self.listener = load_listener(WHISPER)

    def speak(self, clip: Clip, tries: int = TRIES, beat: float = -1.0) -> tuple[float, str]:
        """Make the clip, keeping the try that is heard best; returns its score (1 = exact) and what was heard.

        A clip that already exists is only replaced by one scoring above `beat`."""
        import mlx.core as mx
        import numpy as np

        _, text, _ = clip
        sentence = text if re.search(r"[。！？!?.…]$", text) else text + "。"
        longest = 1.0 + 0.5 * len(text)
        best = (beat, "", None, 0)
        for attempt in range(tries):
            parts = list(self.voice.generate(text=sentence, voice="serena", lang_code="chinese",
                                             temperature=0.5 + 0.1 * (attempt % 5), max_tokens=int(longest * 14) + 12))
            audio = np.concatenate([np.array(p.audio, dtype=np.float32).reshape(-1) for p in parts])
            rate = parts[0].sample_rate
            heard = self.hear(audio, rate)
            score = heard_score(text, heard)
            if len(audio) / rate > longest:
                score -= 0.3
            if score > best[0]:
                best = (score, heard, audio, rate)
            if score >= 0.999:
                break
        score, heard, audio, rate = best
        if audio is not None:
            save(clip, [audio], rate)
        mx.clear_cache()  # thousands of clips in one run
        return score, heard

    def hear(self, audio, rate: int) -> str:
        import numpy as np

        at = np.arange(0, len(audio) / rate, 1 / 16000)
        slow = np.interp(at, np.arange(len(audio)) / rate, audio).astype(np.float32)
        padded = np.concatenate([np.zeros(4800, np.float32), slow, np.zeros(9600, np.float32)])
        return self.listener.generate(padded, language="zh", temperature=0.0).text.strip()


def heard_score(text: str, heard: str) -> float:
    """How closely the pinyin of what was heard matches the text (characters may differ: 在/再)."""
    from pypinyin import Style, lazy_pinyin

    def sounds(s: str) -> list[str]:
        return lazy_pinyin("".join(HAN.findall(s)), style=Style.TONE3, neutral_tone_with_five=True)

    def plain(syllables: list[str]) -> list[str]:
        return [re.sub(r"\d", "", x) for x in syllables]

    # Whisper rarely writes the 儿 of 有点儿, and swaps the particles 的/地 and 吗/么.
    for a, b in (("儿", ""), ("地", "的"), ("么？", "吗？")):
        text, heard = text.replace(a, b), heard.replace(a, b)
    said, got = sounds(text), sounds(heard)
    if re.search(r"[A-Za-z0-9０-９〇零]", text + heard):  # names and numbers are written many ways
        return max(0.0, min(1.0, difflib.SequenceMatcher(None, plain(said), plain(got)).ratio() + 0.15))
    if plain(said) == plain(got):
        # Tones weigh a little: Whisper picks characters by sense, so a mismatch is only a hint.
        wrong = sum(a != b for a, b in zip(said, got, strict=True))
        return 1.0 if wrong <= len(said) // 4 else 0.95
    return 0.9 * difflib.SequenceMatcher(None, plain(said), plain(got)).ratio()


def retry(clips: dict[str, Clip]) -> None:
    """Give each doubtful clip more tries, keep only improvements, and list what is still doubtful."""
    rows = [line.split("\t") for line in DOUBTFUL.read_text(encoding="utf-8").splitlines()]
    serena, left = Serena(), []
    for n, (_, _, _, heard, name) in enumerate(rows, 1):
        if name not in clips:
            continue
        clip, heard = clips[name], heard.removeprefix("heard: ")
        score = heard_score(clip[1], heard)
        if score < 0.9:
            new, new_heard = serena.speak(clip, tries=15, beat=score)
            if new > score:
                score, heard = new, new_heard
        if score < 0.9:
            left.append(f"{score:.2f}\t{clip[1]}\t{clip[2]}\theard: {heard}\t{name}\n")
        print(f"{n}/{len(rows)}", flush=True)
    DOUBTFUL.write_text("".join(left), encoding="utf-8")


# --- Running --------------------------------------------------------------------------------


def _pooled(work, jobs: list, workers: int, setup=None) -> None:
    with Pool(workers, setup) as pool:
        for n, _ in enumerate(pool.imap_unordered(work, jobs, chunksize=8), 1):
            if n % 500 == 0 or n == len(jobs):
                print(f"{n}/{len(jobs)}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="only count missing and unused clips")
    parser.add_argument("--prune", action="store_true", help="delete clips no card uses")
    parser.add_argument("--retry", action="store_true", help="make the clips in audio-doubtful.txt again")
    parser.add_argument("--only", choices=("human", "english", "chinese"), help="make only this source's clips")
    parser.add_argument("--limit", type=int, help="make at most this many clips of each source")
    parser.add_argument("--workers", type=int, default=5)
    args = parser.parse_args()

    clips = wanted()
    paths = {clip_path(c): c for c in clips}
    if len(paths) != len(clips):
        sys.exit("two clips share a file name")
    missing = [c for p, c in paths.items() if not p.exists()]
    unused = [p for p in OUT.glob("*/*.mp3") if p not in paths]

    chinese = [c for c in clips if c[0] == "zh"]
    if not RECORDINGS.exists():
        sys.exit(f"{RECORDINGS} is missing: see the top of this script")
    recorded = recordings(chinese)
    todo = {
        "human": [c for c in missing if c in recorded],
        "english": [c for c in missing if c[0] == "en"],
        "chinese": [c for c in missing if c[0] == "zh" and c not in recorded],
    }
    print(f"{len(clips)} clips wanted ({len(recorded)} from recordings), {len(unused)} unused; missing: "
          + ", ".join(f"{len(v)} {k}" for k, v in todo.items()), flush=True)
    if args.check:
        return
    if args.prune:
        for path in unused:
            path.unlink()
    if args.retry:
        retry({str(p.relative_to(OUT)): c for p, c in paths.items()})
        return
    for source in todo:
        todo[source] = todo[source][: args.limit] if args.only in (None, source) else []

    if todo["human"]:
        _pooled(_copy_recording, [(c, recorded[c]) for c in todo["human"]], args.workers)
    if todo["english"]:
        download_kokoro()
        _pooled(_speak_english, todo["english"], args.workers, _setup_english)
    if todo["chinese"]:
        serena = Serena()
        for n, clip in enumerate(todo["chinese"], 1):
            score, heard = serena.speak(clip)
            if score < 0.9:
                with DOUBTFUL.open("a", encoding="utf-8") as f:
                    f.write(f"{score:.2f}\t{clip[1]}\t{clip[2]}\theard: {heard}\t{clip_path(clip).relative_to(OUT)}\n")
            if n % 100 == 0 or n == len(todo["chinese"]):
                print(f"{n}/{len(todo['chinese'])}", flush=True)


if __name__ == "__main__":
    main()
