"""Speed settings must not change what is read: line finding in worker processes (HTR_SEGMENT_WORKERS)
gives the same lines as line finding in the service process."""
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np
import pytest

pytest.importorskip("rapidocr_onnxruntime")

from gradewise_htr.segment import segment_page  # noqa: E402
from gradewise_htr.service import _segment_worker_init  # noqa: E402


def _page() -> np.ndarray:
    """A ruled page with five lines of script-like writing (synthetic; only geometry is checked)."""
    img = np.full((1400, 1000, 3), 255, np.uint8)
    words = ["the cell membrane", "controls what enters", "and leaves the cell", "osmosis moves water", "across it slowly"]
    for i, w in enumerate(words):
        y = 180 + i * 140
        cv2.line(img, (40, y + 12), (960, y + 12), (210, 200, 190), 1)
        cv2.putText(img, w, (70, y), cv2.FONT_HERSHEY_SCRIPT_SIMPLEX, 2.0, (30, 30, 30), 3, cv2.LINE_AA)
    return img


def _boxes(sp) -> list[tuple]:
    return [tuple(int(v) for v in ln.box) for ln in sp.lines]


def test_line_finding_in_worker_processes_matches_in_process():
    page = _page()
    serial = segment_page(page)
    assert len(serial.lines) >= 3, "synthetic page should produce several lines"
    with ProcessPoolExecutor(2, initializer=_segment_worker_init, initargs=(2,)) as pool:
        parallel = list(pool.map(segment_page, [page, page]))
    for sp in parallel:
        assert _boxes(sp) == _boxes(serial)
        assert round(sp.skew_deg, 3) == round(serial.skew_deg, 3)
        for a, b in zip(sp.lines, serial.lines):
            assert np.array_equal(a.image, b.image)


def test_gpu_detector_setting_falls_back_to_cpu_with_identical_lines(monkeypatch):
    """HTR_DETECTOR_GPU=1 on a machine without CUDA must still work and find the same lines."""
    from gradewise_htr import segment

    page = _page()
    segment._detector.cache_clear()
    default = _boxes(segment.segment_page(page))
    monkeypatch.setenv("HTR_DETECTOR_GPU", "1")
    segment._detector.cache_clear()
    try:
        gpu_setting = _boxes(segment.segment_page(page))
    finally:
        monkeypatch.delenv("HTR_DETECTOR_GPU")
        segment._detector.cache_clear()
    assert gpu_setting == default
