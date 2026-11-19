"""Read members of a remote zip over HTTP range requests, without downloading the whole archive.
Used to take a small, documented sample of a large public dataset (e.g. CVL, 4.2 GB) for evaluation."""
from __future__ import annotations

import io
import urllib.request


class HttpRangeFile(io.RawIOBase):
    def __init__(self, url: str, block: int = 1 << 20):
        self.url, self.pos, self.block = url, 0, block
        req = urllib.request.Request(url, method="HEAD")
        with urllib.request.urlopen(req, timeout=60) as r:
            self.size = int(r.headers["Content-Length"])
            self.final_url = r.geturl()
        self._cache_start, self._cache = -1, b""

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def _fetch(self, start: int, end: int) -> bytes:
        req = urllib.request.Request(self.final_url, headers={"Range": f"bytes={start}-{end - 1}"})
        for attempt in range(6):
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    return r.read()
            except Exception:  # noqa: BLE001 - transient network errors are retried
                if attempt == 5:
                    raise
        return b""

    def read(self, n=-1):
        if n is None or n < 0:
            n = self.size - self.pos
        n = min(n, self.size - self.pos)
        if n <= 0:
            return b""
        cs, ce = self._cache_start, self._cache_start + len(self._cache)
        if not (cs <= self.pos and self.pos + n <= ce):
            start = self.pos
            self._cache = self._fetch(start, min(self.size, start + max(n, self.block)))
            self._cache_start = start
        off = self.pos - self._cache_start
        data = self._cache[off:off + n]
        self.pos += len(data)
        return data

    def readinto(self, b):
        data = self.read(len(b)); b[:len(data)] = data; return len(data)
