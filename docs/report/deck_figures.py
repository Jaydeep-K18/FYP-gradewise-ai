"""Re-draws the deck diagrams from docs/report/figures.py in a two-colour palette (navy + blue, greys).

Usage: python docs/report/deck_figures.py   ->  docs/report/figures/*_simple.png
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import figures as F  # noqa: E402
from matplotlib.patches import FancyBboxPatch  # noqa: E402

NAVY, ACCENT, GREY = "#1F2A44", "#2E6BC6", "#6B7385"
F.OUT = HERE / "figures"
F.OUT.mkdir(parents=True, exist_ok=True)
F.INK = "#1F2A44"
F.BLUE, F.ORANGE, F.AQUA, F.VIOLET, F.INK2 = NAVY, ACCENT, NAVY, NAVY, GREY
F.TINT = {NAVY: "#E9ECF2", ACCENT: "#E6EEF9", GREY: "#F3F4F6"}


def pipeline():
    plt, canvas, box, arrow = F.plt, F.canvas, F.box, F.arrow
    fig, ax = canvas(10, 6.2)
    stages = [(t, d.replace("|", chr(10)), c) for t, d, c in [
        ("1  Upload", "file type checked by content;|size and page limits;|duplicates detected; job queued", GREY),
        ("2  Find the lines", "deskew; remove notebook rules;|text detector + two-pass|ink grouping", ACCENT),
        ("3  Read each line", "TrOCR-small reads every line;|TrOCR-base re-reads lines|with confidence below 0.8", ACCENT),
        ("4  Check the reading", "ink coverage per page;|notebook headers removed;|unsure lines → [illegible]", GREY),
        ("5  Locate answers", "written markers (Q2, Ans 3),|copied question text;|guesses marked 'inferred'", GREY),
        ("6  Grade against rubric", "Gemini judges each marking|point from the TEXT and must|quote the student as evidence", GREY),
        ("7  Check the grading", "quotes verified; marks clamped;|totals computed in code;|two runs compared", GREY),
        ("8  Route for review", "Required / Recommended /|Routine, with plain-language|reasons", GREY),
        ("9  Teacher decides", "approve, edit or reject|every mark; can correct|the text and re-grade", NAVY),
        ("10  Final results", "teacher-approved marks only;|audit trail; CSV export", NAVY),
    ]]
    w, h = 0.215, 0.235
    xs = [0.03, 0.275, 0.52, 0.765]
    pos = []
    for i, (t, d, c) in enumerate(stages):
        row = i // 4
        col = i % 4 if row % 2 == 0 else 3 - i % 4
        x, y = xs[col], 0.72 - row * 0.315
        box(ax, x, y, w, h, f"{t}\n{d}", c, size=9.2)
        pos.append((x, y))
    for i in range(len(stages) - 1):
        (x0, y0), (x1, y1) = pos[i], pos[i + 1]
        if abs(y0 - y1) < 1e-6:
            if x1 > x0:
                arrow(ax, (x0 + w, y0 + h / 2), (x1, y1 + h / 2))
            else:
                arrow(ax, (x0, y0 + h / 2), (x1 + w, y1 + h / 2))
        else:
            arrow(ax, (x0 + w / 2, y0), (x1 + w / 2, y1 + h))
    legend = [(ACCENT, "our handwriting model, on our own server"),
              (GREY, "system: checks in code and AI grading (text only)"),
              (NAVY, "teacher: the only one who can finalise a mark")]
    for k, (c, t) in enumerate(legend):
        y = 0.24 - k * 0.055
        ax.add_patch(FancyBboxPatch((0.55, y - 0.013), 0.02, 0.026, boxstyle="round,pad=0.002",
                                    fc=F.TINT[c], ec=c, lw=1.4))
        ax.text(0.58, y, t, va="center", fontsize=9, color=NAVY)
    F.save(fig, "pipeline_simple")


def pipeline_titles():
    """Same ten stages as pipeline(), titles only, in a larger font (deck version 2)."""
    arrow = F.arrow
    fig, ax = F.canvas(10, 5.0)
    stages = [("Upload", GREY), ("Find the lines", ACCENT), ("Read each line", ACCENT),
              ("Check the reading", GREY), ("Locate answers", GREY), ("Grade against rubric", GREY),
              ("Check the grading", GREY), ("Route for review", GREY), ("Teacher decides", NAVY),
              ("Final results", NAVY)]
    w, h = 0.215, 0.22
    xs = [0.03, 0.275, 0.52, 0.765]
    pos = []
    for i, (t, c) in enumerate(stages):
        row = i // 4
        col = i % 4 if row % 2 == 0 else 3 - i % 4
        x, y = xs[col], 0.73 - row * 0.345
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012,rounding_size=0.018",
                                    fc=F.TINT[c], ec=c, lw=1.6))
        ax.text(x + w / 2, y + h * 0.70, str(i + 1), ha="center", va="center", fontsize=15,
                fontweight="bold", color=ACCENT if c == ACCENT else GREY)
        ax.text(x + w / 2, y + h * 0.36, t, ha="center", va="center", fontsize=12.5, fontweight="bold",
                color=NAVY)
        pos.append((x, y))
    for i in range(len(stages) - 1):
        (x0, y0), (x1, y1) = pos[i], pos[i + 1]
        if abs(y0 - y1) < 1e-6:
            if x1 > x0:
                arrow(ax, (x0 + w, y0 + h / 2), (x1, y1 + h / 2), lw=1.6)
            else:
                arrow(ax, (x0, y0 + h / 2), (x1 + w, y1 + h / 2), lw=1.6)
        else:
            arrow(ax, (x0 + w / 2, y0), (x1 + w / 2, y1 + h), lw=1.6)
    legend = [(ACCENT, "our handwriting model, on our own server"),
              (GREY, "system: checks in code and AI grading (text only)"),
              (NAVY, "teacher: the only one who can finalise a mark")]
    for k, (c, t) in enumerate(legend):
        y = 0.19 - k * 0.07
        ax.add_patch(FancyBboxPatch((0.55, y - 0.017), 0.022, 0.034, boxstyle="round,pad=0.002",
                                    fc=F.TINT[c], ec=c, lw=1.4))
        ax.text(0.585, y, t, va="center", fontsize=12, color=NAVY)
    F.save(fig, "pipeline_titles_simple")


def renamed(fn, name):
    orig = F.save
    F.save = lambda fig, _n: orig(fig, name)
    try:
        fn()
    finally:
        F.save = orig


renamed(F.architecture, "architecture_simple")
pipeline()
pipeline_titles()
F.wise_path.__globals__["BLUE"], F.wise_path.__globals__["ORANGE"] = ACCENT, NAVY
renamed(F.wise_path, "wise_path_simple")
print("ok")
