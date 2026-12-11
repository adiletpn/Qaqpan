"""«Озвучить»: one neural voice on every phone instead of whatever the device has.

Russian — ru-RU-SvetlanaNeural, Kazakh — kk-KZ-AigulNeural (Microsoft neural voices via edge-tts). The audio is
cached on disk by text, so a phrase is synthesised once. If the voice service is unreachable the endpoint fails and
the page falls back to the device voice — the button never goes silent.
"""

from __future__ import annotations

import asyncio
import hashlib
from pathlib import Path

VOICES = {"ru": "ru-RU-SvetlanaNeural", "kk": "kk-KZ-AigulNeural"}
RATE = "-6%"  # a little slower: the main listeners are 50+
CACHE = Path(__file__).resolve().parent.parent / "data" / "tts_cache"
MAX_CHARS = 1500


async def _synth(text: str, voice: str, out: Path) -> None:
    import edge_tts  # imported lazily: the rest of the server works without it

    tmp = out.with_suffix(".part")
    await edge_tts.Communicate(text, voice, rate=RATE).save(str(tmp))
    tmp.replace(out)


def speech_file(text: str, lang: str) -> Path:
    """The mp3 on disk (synthesised once per text). Served as a file so byte-range requests work: iPhone Safari
    refuses to play audio from a server that cannot answer «Range: bytes=0-1» with 206."""
    text = " ".join(text.replace("**", "").split())[:MAX_CHARS]
    if not text:
        raise ValueError("empty text")
    voice = VOICES.get(lang, VOICES["ru"])
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / (hashlib.sha256(f"{voice}|{RATE}|{text}".encode()).hexdigest()[:32] + ".mp3")
    if not out.exists():
        asyncio.run(asyncio.wait_for(_synth(text, voice, out), timeout=20))
    return out


def speech(text: str, lang: str) -> bytes:
    return speech_file(text, lang).read_bytes()
