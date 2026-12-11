"""«Озвучить»: one neural voice on every phone instead of whatever the device has.

Russian — ru-RU-SvetlanaNeural, Kazakh — kk-KZ-AigulNeural (Microsoft neural voices via edge-tts). The audio is
cached on disk by text, so a phrase is synthesised once. If the voice service is unreachable the endpoint fails and
the page falls back to the device voice — the button never goes silent.
"""

from __future__ import annotations

import asyncio
import hashlib
import re
import threading
from pathlib import Path

VOICES = {"ru": "ru-RU-SvetlanaNeural", "kk": "kk-KZ-AigulNeural"}
RATE = "-6%"  # a little slower: the main listeners are 50+
CACHE = Path(__file__).resolve().parent.parent / "data" / "tts_cache"
MAX_CHARS = 1500


_SENTENCE = re.compile(r"(?<=[.!?…])\s+")
_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def _parts(text: str, size: int = 50) -> list[str]:
    """Sentences glued into pieces of ~50 chars: the pieces are voiced in parallel, so a long verdict is ready
    in the time of its longest sentence instead of the sum of all of them."""
    out: list[str] = []
    for s in _SENTENCE.split(text):
        if out and len(out[-1]) + len(s) < size:
            out[-1] += " " + s
        else:
            out.append(s)
    return [x for x in out if x.strip()]


async def _one(text: str, voice: str) -> bytes:
    import edge_tts  # imported lazily: the rest of the server works without it

    buf = bytearray()
    async for chunk in edge_tts.Communicate(text, voice, rate=RATE).stream():
        if chunk["type"] == "audio":
            buf += chunk["data"]
    return bytes(buf)


async def _synth(text: str, voice: str) -> bytes:
    parts = await asyncio.gather(*(_one(x, voice) for x in _parts(text)))
    return b"".join(parts)  # plain MP3 frames: the pieces play back to back as one file


def speech_file(text: str, lang: str) -> Path:
    """The mp3 on disk (synthesised once per text). Served as a file so byte-range requests work: iPhone Safari
    refuses to play audio from a server that cannot answer «Range: bytes=0-1» with 206."""
    text = " ".join(text.replace("**", "").split())[:MAX_CHARS]
    if not text:
        raise ValueError("empty text")
    voice = VOICES.get(lang, VOICES["ru"])
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / (hashlib.sha256(f"{voice}|{RATE}|{text}".encode()).hexdigest()[:32] + ".mp3")
    with _locks_guard:
        lock = _locks.setdefault(out.name, threading.Lock())
    with lock:  # the browser may ask for the same file twice at once (range requests): voice it once
        if not out.exists():
            audio = asyncio.run(asyncio.wait_for(_synth(text, voice), timeout=30))
            if not audio:
                raise RuntimeError("no audio")
            tmp = out.with_name(f"{out.stem}.{threading.get_ident()}.part")
            tmp.write_bytes(audio)
            tmp.replace(out)
    return out


def speech(text: str, lang: str) -> bytes:
    return speech_file(text, lang).read_bytes()
