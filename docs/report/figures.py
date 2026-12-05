"""Figures for the GradeWise AI project report and slides.

Every number drawn here is a measured result recorded in docs/ or htr/results/ (sources in comments).
Run:  python docs/report/figures.py   ->  docs/report/figures/*.png
"""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "figures"
OUT.mkdir(parents=True, exist_ok=True)

# Validated categorical palette (dataviz reference, light mode; adjacent CVD dE >= 12.6).
BLUE, ORANGE, AQUA, VIOLET = "#257de0", "#f47230", "#00b894", "#6a4ce2"
INK, INK2, GRID, SURF = "#191919", "#666666", "#e6e6e6", "#ffffff"
TINT = {BLUE: "#e3effc", ORANGE: "#fdeadf", AQUA: "#dcf5ee", VIOLET: "#ebe6fb", INK2: "#f2f2f2"}

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10, "text.color": INK, "axes.labelcolor": INK,
    "axes.edgecolor": "#bdbdbd", "xtick.color": INK2, "ytick.color": INK2, "axes.titlesize": 11,
    "axes.titleweight": "bold", "axes.spines.top": False, "axes.spines.right": False,
    "savefig.dpi": 220, "savefig.bbox": "tight", "savefig.facecolor": SURF,
})


def save(fig, name):
    fig.savefig(OUT / f"{name}.png")
    plt.close(fig)


def box(ax, x, y, w, h, text, color, size=9.5, bold_first=True, fill=None):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012,rounding_size=0.018",
                                fc=fill or TINT[color], ec=color, lw=1.4))
    lines = text.split("\n")
    if bold_first and len(lines) > 1:
        ax.text(x + w / 2, y + h / 2 + 0.012 * (len(lines) - 1), lines[0], ha="center", va="center",
                fontsize=size, fontweight="bold", color=INK)
        ax.text(x + w / 2, y + h / 2 - 0.022 * (len(lines) - 1) + 0.004, "\n".join(lines[1:]), ha="center",
                va="center", fontsize=size - 1.5, color=INK2, linespacing=1.25)
    else:
        ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=size, fontweight="bold")


def arrow(ax, a, b, color=INK2, text=None, rad=0.0, lw=1.3, tx=None):
    ax.add_patch(FancyArrowPatch(a, b, arrowstyle="-|>", mutation_scale=12, color=color, lw=lw,
                                 connectionstyle=f"arc3,rad={rad}", shrinkA=2, shrinkB=2))
    if text:
        mx, my = tx or ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        ax.text(mx, my, text, ha="center", va="center", fontsize=7.6, color=INK2,
                bbox=dict(fc=SURF, ec="none", pad=1.2))


def canvas(w, h):
    fig = plt.figure(figsize=(w, h))
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    return fig, ax


# ---------------------------------------------------------------- architecture (docs/architecture.md)
def architecture():
    fig, ax = canvas(10, 5.4)
    box(ax, 0.02, 0.60, 0.20, 0.25, "Teacher's browser\nReact 19 + Vite + TypeScript\nTanStack Query, Tailwind 4\nPDF viewer with line boxes", VIOLET)
    box(ax, 0.32, 0.60, 0.22, 0.25, "Express 5 API (Node.js)\nREST + zod contracts\nauth, CSRF guard, owner checks\nuploads, decisions, audit, CSV", BLUE)
    box(ax, 0.66, 0.60, 0.32, 0.25, "MongoDB (Mongoose)\nusers, assessments, rubrics,\nsubmissions, evaluations, audit,\njob queue, handwriting dataset", AQUA)
    box(ax, 0.32, 0.12, 0.22, 0.25, "Background worker (Node.js)\nclaims jobs with a lease,\nretries, idempotent stages,\nheartbeat", BLUE)
    box(ax, 0.02, 0.12, 0.22, 0.25, "Private file storage\nlocal folder or GridFS;\noriginals never public", INK2)
    box(ax, 0.62, 0.27, 0.36, 0.19, "htr-service (Python FastAPI, own server)\npage → lines → our TrOCR cascade\nreturns text, boxes, calibrated confidence", ORANGE)
    box(ax, 0.62, 0.03, 0.36, 0.18, "Gemini API (grading only)\nreceives typed answer TEXT + rubric,\nnever the scanned page", INK2)
    arrow(ax, (0.22, 0.735), (0.32, 0.735), text="HTTPS\nsession cookie")
    arrow(ax, (0.54, 0.735), (0.66, 0.735), text="read / write")
    arrow(ax, (0.43, 0.60), (0.43, 0.37), text="enqueue job\n(MongoDB)")
    arrow(ax, (0.52, 0.37), (0.69, 0.60), text="claim job,\nsave results", tx=(0.565, 0.515))
    arrow(ax, (0.32, 0.245), (0.24, 0.245), text="read scan")
    arrow(ax, (0.54, 0.30), (0.62, 0.345), text="scan", tx=(0.585, 0.345))
    arrow(ax, (0.54, 0.16), (0.62, 0.12), text="text only", tx=(0.583, 0.165))
    arrow(ax, (0.32, 0.66), (0.24, 0.36), text="stores upload", tx=(0.275, 0.52))
    ax.text(0.83, 0.515, "student handwriting stays on our machines", ha="center", fontsize=8, color=ORANGE,
            style="italic")
    save(fig, "architecture")


# ---------------------------------------------------------------- pipeline (docs/architecture.md §Processing)
def pipeline():
    fig, ax = canvas(10, 6.2)
    stages = [(t, d.replace("|", chr(10)), c) for t, d, c in [
        ("1  Upload", "file type checked by content;|size and page limits;|duplicates detected; job queued", INK2),
        ("2  Find the lines", "deskew; remove notebook rules;|text detector + two-pass|ink grouping", ORANGE),
        ("3  Read each line", "TrOCR-small reads every line;|TrOCR-base re-reads lines|with confidence below 0.8", ORANGE),
        ("4  Check the reading", "ink coverage per page;|notebook headers removed;|unsure lines → [illegible]", AQUA),
        ("5  Locate answers", "written markers (Q2, Ans 3),|copied question text;|guesses marked 'inferred'", AQUA),
        ("6  Grade against rubric", "Gemini judges each marking|point from the TEXT and must|quote the student as evidence", BLUE),
        ("7  Check the grading", "quotes verified; marks clamped;|totals computed in code;|two runs compared", AQUA),
        ("8  Route for review", "Required / Recommended /|Routine, with plain-language|reasons", AQUA),
        ("9  Teacher decides", "approve, edit or reject|every mark; can correct|the text and re-grade", VIOLET),
        ("10  Final results", "teacher-approved marks only;|audit trail; CSV export", VIOLET),
    ]]
    w, h = 0.215, 0.235
    xs = [0.03, 0.275, 0.52, 0.765]
    pos = []
    for i, (t, d, c) in enumerate(stages):
        row = i // 4
        col = i % 4 if row % 2 == 0 else 3 - i % 4
        x = xs[col]
        y = 0.72 - row * 0.315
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
    legend = [(ORANGE, "our handwriting model (htr-service)"), (AQUA, "deterministic checks in code"),
              (BLUE, "AI grading (text only)"), (VIOLET, "teacher"), (INK2, "infrastructure")]
    ax.text(0.55, 0.30, "Who does each stage", fontsize=9, fontweight="bold", va="center")
    for k, (c, t) in enumerate(legend):
        y = 0.25 - k * 0.042
        ax.add_patch(FancyBboxPatch((0.55, y - 0.012), 0.018, 0.024, boxstyle="round,pad=0.002", fc=TINT[c], ec=c))
        ax.text(0.576, y, t, va="center", fontsize=8.5, color=INK)
    save(fig, "pipeline")


# ---------------------------------------------------------------- CER by model (docs/STATUS.md Results)
def cer_models():
    models = ["TrOCR-small, pretrained", "TrOCR-base, pretrained", "Small fine-tuned on GNHK",
              "Base fine-tuned on GNHK (E4)", "WiSE-FT small (α 0.75)", "WiSE-FT base (α 0.75)",
              "Deployed cascade (small → base)"]
    gnhk = [36.1, 31.8, 14.2, 13.2, 14.1, 12.1, 11.9]
    cvl = [7.8, 6.6, 12.7, 11.0, 9.6, 7.9, 8.1]
    fig, ax = plt.subplots(figsize=(9, 4.6))
    ys = range(len(models))[::-1]
    hgt = 0.36
    for y, g, c in zip(ys, gnhk, cvl):
        ax.barh(y + hgt / 2 + 0.01, g, height=hgt, color=BLUE, edgecolor=SURF, linewidth=1)
        ax.barh(y - hgt / 2 - 0.01, c, height=hgt, color=ORANGE, edgecolor=SURF, linewidth=1)
        ax.text(g + 0.4, y + hgt / 2, f"{g:.1f}%", va="center", fontsize=8.5, color=INK)
        ax.text(c + 0.4, y - hgt / 2, f"{c:.1f}%", va="center", fontsize=8.5, color=INK)
    ax.set_yticks(list(ys), models)
    ax.get_yticklabels()[-1].set_fontweight("bold")
    ax.set_xlabel("Character error rate (lower is better)")
    ax.set_xlim(0, 40)
    ax.xaxis.grid(True, color=GRID)
    ax.set_axisbelow(True)
    from matplotlib.patches import Patch
    ax.legend(handles=[Patch(color=BLUE, label="GNHK test: 1,906 phone-photo lines (strict CER)"),
                       Patch(color=ORANGE, label="CVL test: 566 lines, 283 unseen writers (content CER)")],
              loc="lower right", frameon=False, fontsize=8.5)
    ax.set_title("Handwriting reading accuracy on held-out test sets", loc="left")
    save(fig, "cer_models")


# ---------------------------------------------------------------- WiSE-FT path (docs/STATUS.md Results)
def wise_path():
    fig, ax = plt.subplots(figsize=(7.6, 4.8))
    series = {"TrOCR-small": (BLUE, [(36.1, 7.8), (14.2, 12.7), (14.1, 9.6)]),
              "TrOCR-base": (ORANGE, [(31.8, 6.6), (13.2, 11.0), (12.1, 7.9)])}
    names = ["pretrained", "fine-tuned", "WiSE-FT"]
    for label, (c, pts) in series.items():
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            ax.annotate("", (x1, y1), (x0, y0), arrowprops=dict(arrowstyle="-|>", color=c, lw=1.8,
                                                                shrinkA=6, shrinkB=6))
        ax.scatter(*zip(*pts), s=70, color=c, edgecolor=SURF, linewidth=2, zorder=3, label=label)
        left = label == "TrOCR-base"
        for (x, y), n in zip(pts, names):
            if n == "pretrained":
                ax.text(x, y - 0.75, f"{n}\n{x:.1f}% / {y:.1f}%", fontsize=7.8, color=INK, ha="center")
            else:
                ax.text(x - 0.7 if left else x + 0.7, y + (0.45 if (n == "fine-tuned" and not left) else -0.1), f"{n}\n{x:.1f}% / {y:.1f}%", fontsize=7.8,
                        color=INK, ha="right" if left else "left", va="center")
    ax.set_xlabel("GNHK test CER: the kind of handwriting we trained on (%)")
    ax.set_ylabel("CVL test CER: unseen writers (%)")
    ax.set_xlim(4, 40)
    ax.set_ylim(5, 14.5)
    ax.grid(True, color=GRID)
    ax.set_axisbelow(True)
    ax.legend(frameon=False, loc="upper right")
    ax.set_title("Fine-tuning helps on GNHK but hurts on unseen writers; WiSE-FT recovers most of it", loc="left",
                 fontsize=10)
    save(fig, "wise_path")


# ---------------------------------------------------------------- WiSE-FT alpha curve (htr/results/*-val__wise-small-*)
def wise_alpha():
    res = ROOT / "htr" / "results"
    alphas = [0.0, 0.25, 0.5, 0.75, 1.0]
    g, c = [], []
    for a in alphas:
        g.append(100 * json.loads((res / f"gnhk-val__wise-small-a{a:.2f}.metrics.json").read_text())["strict"]["cer"])
        c.append(100 * json.loads((res / f"cvl-val__wise-small-a{a:.2f}.metrics.json").read_text())["content"]["cer"])
    fig, ax = plt.subplots(figsize=(7.2, 4.0))
    ax.plot(alphas, g, color=BLUE, lw=2, marker="o", ms=7, mec=SURF, mew=2, label="GNHK validation (strict CER)")
    ax.plot(alphas, c, color=ORANGE, lw=2, marker="o", ms=7, mec=SURF, mew=2, label="CVL validation, unseen writers (content CER)")
    ax.axvline(0.75, color=INK2, lw=1, ls="--")
    ax.text(0.765, 17.5, "chosen α = 0.75\n(validation only)", fontsize=8.2, color=INK2)
    for x, y, dy in [(0.0, g[0], 1.2), (1.0, g[-1], 1.0), (0.75, g[3], 1.0),
                     (1.0, c[-1], -2.2), (0.75, c[3], -2.4), (0.0, c[0], -2.4)]:
        ax.text(x, y + dy, f"{y:.1f}%", ha="center", fontsize=8)
    ax.set_xticks(alphas, ["0\n(pretrained)", "0.25", "0.5", "0.75", "1\n(fine-tuned)"])
    ax.set_xlabel("α: how far the weights move from the pretrained model toward the fine-tuned model")
    ax.set_ylabel("Character error rate (%)")
    ax.set_ylim(0, 36)
    ax.grid(True, axis="y", color=GRID)
    ax.set_axisbelow(True)
    ax.legend(frameon=False, loc="upper right", bbox_to_anchor=(1.0, 0.82), fontsize=8.5)
    ax.set_title("WiSE-FT weight interpolation, TrOCR-small", loc="left")
    save(fig, "wise_alpha")


# ---------------------------------------------------------------- page error split (HTR_AND_EXTRACTION_IMPROVEMENTS §3)
def error_split():
    fig, ax = plt.subplots(figsize=(7.4, 1.9))
    ax.barh(0, 9.6, color=ORANGE, edgecolor=SURF, linewidth=2, height=0.5)
    ax.barh(0, 7.2, left=9.6, color=BLUE, edgecolor=SURF, linewidth=2, height=0.5)
    ax.text(4.8, 0, "reading: 9.6 points", ha="center", va="center", color=SURF, fontsize=9, fontweight="bold")
    ax.text(13.2, 0, "line finding: 7.2 (≈43%)", ha="center", va="center", color=SURF, fontsize=9, fontweight="bold")
    ax.text(16.9, 0, "  16.8% page CER", va="center", fontsize=9, color=INK)
    ax.set_xlim(0, 21)
    ax.set_yticks([])
    ax.spines["left"].set_visible(False)
    ax.set_xlabel("Character error rate on the same 601 GNHK test lines (%)")
    ax.set_title("Where full-page reading errors come from", loc="left")
    save(fig, "error_split")


# ---------------------------------------------------------------- speed (PERFORMANCE_OPTIMIZATION §7)
def speed():
    labels = ["Laptop CPU (Ryzen 7 5700U), production cascade", "Colab T4 GPU, fp32, batch 8",
              "Colab T4 GPU, fp16, batch 16", "Colab T4 GPU, fp16, threshold 0.6 (owner decision)"]
    vals = [0.41, 8.9, 24.9, 33.0]
    cer = ["11.94%", "11.94%", "11.89%", "12.19%"]
    fig, ax = plt.subplots(figsize=(8.6, 2.9))
    ys = list(range(len(vals)))[::-1]
    for y, v, c, lab in zip(ys, vals, cer, labels):
        ax.barh(y, v, color=BLUE if "0.6" not in lab else "#84b9f3", height=0.55, edgecolor=SURF)
        ax.text(v + 0.4, y, f"{v:g} lines/s   (GNHK test CER {c})", va="center", fontsize=8.5)
    ax.set_yticks(ys, labels, fontsize=8.6)
    ax.set_xlim(0, 48)
    ax.set_xlabel("Lines read per second (higher is better)")
    ax.xaxis.grid(True, color=GRID)
    ax.set_axisbelow(True)
    ax.set_title("Reading speed of the cascade, measured", loc="left")
    save(fig, "speed")


# ---------------------------------------------------------------- phases timeline (documented dates; approximate spans)
def phases():
    import datetime as dt
    d = dt.date
    rows = [
        ("1  Research and foundation", d(2026, 11, 14), d(2026, 11, 17), VIOLET),
        ("2  Document pipeline and feasibility", d(2026, 11, 16), d(2026, 11, 19), INK2),
        ("3  Own handwriting model + AI grading", d(2026, 11, 17), d(2026, 11, 20), ORANGE),
        ("4  Teacher review and full workflow", d(2026, 11, 18), d(2026, 11, 30), BLUE),
        ("5  Evaluation, optimisation, documentation", d(2026, 11, 19), d(2026, 12, 6), AQUA),
    ]
    fig, ax = plt.subplots(figsize=(9.4, 3.0))
    base = d(2026, 11, 13)
    ys = []
    for i, (lab, s, e, c) in enumerate(rows):
        y = len(rows) - 1 - i
        ax.barh(y, (e - s).days, left=(s - base).days, color=TINT[c], edgecolor=c, height=0.55, lw=1.3)
        ys.append((y, lab))
    ax.set_yticks([y for y, _ in ys], [lab for _, lab in ys], fontsize=8.8, color=INK)
    ax.tick_params(axis="y", length=0)
    ticks = [d(2026, 11, 14), d(2026, 11, 18), d(2026, 11, 22), d(2026, 11, 26), d(2026, 11, 30), d(2026, 12, 4)]
    ax.set_xticks([(t - base).days for t in ticks], [t.strftime("%d %b") for t in ticks])
    ax.spines["left"].set_visible(False)
    ax.xaxis.grid(True, color=GRID)
    ax.set_axisbelow(True)
    ax.set_title("Project phases, November–December 2026 (spans approximate)", loc="left", fontsize=10)
    save(fig, "phases")


if __name__ == "__main__":
    for f in (architecture, pipeline, cer_models, wise_path, wise_alpha, error_split, speed, phases):
        f()
        print("wrote", f.__name__)
