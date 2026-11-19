"""Text normalisation used ONLY for scoring.

Transcriptions are stored verbatim (spelling, case and punctuation exactly as
written). Two scoring views are reported:

- strict:  Unicode NFC, typographic quotes/dashes mapped to ASCII, whitespace
           collapsed. Everything else (case, punctuation, spelling) counts.
- content: strict + lower-case + punctuation removed. Measures whether the
           words were read, ignoring case/punctuation slips.
"""
from __future__ import annotations

import re
import unicodedata

_TYPOGRAPHIC = str.maketrans({
    "‘": "'", "’": "'", "‚": "'", "‛": "'",
    "“": '"', "”": '"', "„": '"',
    "–": "-", "—": "-", "−": "-",
    " ": " ", "…": "...",
})
_WS = re.compile(r"\s+")
_PUNCT = re.compile(r"[^\w\s]", re.UNICODE)


def strict(text: str) -> str:
    text = unicodedata.normalize("NFC", text).translate(_TYPOGRAPHIC)
    return _WS.sub(" ", text).strip()


def content(text: str) -> str:
    text = _PUNCT.sub(" ", strict(text).lower())
    return _WS.sub(" ", text).strip()


NORMALISERS = {"strict": strict, "content": content}
