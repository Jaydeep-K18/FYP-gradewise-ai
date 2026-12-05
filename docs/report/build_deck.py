"""Builds docs/GradeWise_AI_Presentation.pptx (16:9) with python-pptx.

Every number is a measured result from the project records (see build_report.py); estimates are labelled.
Run:  python docs/report/figures.py && python docs/report/build_deck.py
"""
from __future__ import annotations

from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Emu, Inches, Pt

HERE = Path(__file__).resolve().parent
FIG = HERE / "figures"
OUT = HERE.parent / "GradeWise_AI_Presentation.pptx"

NAVY = RGBColor(0x14, 0x1A, 0x33)
INK = RGBColor(0x1B, 0x1F, 0x3B)
MUTED = RGBColor(0x5B, 0x60, 0x75)
LIGHT = RGBColor(0xF4, 0xF5, 0xFA)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
INDIGO = RGBColor(0x5B, 0x5B, 0xD6)
INDIGO_T = RGBColor(0xEC, 0xEC, 0xFD)
BLUE = RGBColor(0x25, 0x7D, 0xE0)
ORANGE = RGBColor(0xF4, 0x72, 0x30)
ORANGE_T = RGBColor(0xFD, 0xEB, 0xDF)
TEAL = RGBColor(0x00, 0x8F, 0x72)
TEAL_T = RGBColor(0xDD, 0xF5, 0xEE)
SOFT = RGBColor(0xC9, 0xCC, 0xE8)
FONT = "Calibri"

prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]


def bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def text(slide, x, y, w, h, runs, size=16, color=INK, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP,
         name=None, spacing=4):
    """runs: str, or list of paragraphs; a paragraph is a str or a list of (text, {opts}) runs."""
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        tb.name = name
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.04)
    tf.margin_top = tf.margin_bottom = Inches(0.02)
    paras = runs if isinstance(runs, list) else [runs]
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(spacing)
        for t, o in ([(para, {})] if isinstance(para, str) else para):
            r = p.add_run()
            r.text = t
            f = r.font
            f.name = o.get("font", FONT)
            f.size = Pt(o.get("size", size))
            f.bold = o.get("bold", bold)
            f.italic = o.get("italic", False)
            f.color.rgb = o.get("color", color)
    return tb


def bullets(slide, x, y, w, h, items, size=15, color=INK, gap=6):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, it in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(gap)
        runs = [(it, {})] if isinstance(it, str) else it
        r0 = p.add_run()
        r0.text = "•  "
        r0.font.size, r0.font.color.rgb, r0.font.name = Pt(size), INDIGO, FONT
        for t, o in runs:
            r = p.add_run()
            r.text = t
            r.font.name, r.font.size = FONT, Pt(size)
            r.font.bold = o.get("bold", False)
            r.font.color.rgb = o.get("color", color)
    return tb


def card(slide, x, y, w, h, fill=LIGHT, line=None, radius=0.06):
    s = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    s.adjustments[0] = radius
    s.fill.solid()
    s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line
        s.line.width = Pt(1.25)
    s.shadow.inherit = False
    return s


def circle(slide, x, y, d, label, fill=INDIGO, color=WHITE, size=16):
    s = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
    s.fill.solid()
    s.fill.fore_color.rgb = fill
    s.line.fill.background()
    s.shadow.inherit = False
    tf = s.text_frame
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = label
    r.font.size, r.font.bold, r.font.color.rgb, r.font.name = Pt(size), True, color, FONT
    return s


def title(slide, t, sub=None, dark=False):
    text(slide, 0.6, 0.42, 12.1, 0.75, [[(t, {"bold": True})]], size=32, color=WHITE if dark else INK,
         name="Title")
    if sub:
        text(slide, 0.6, 1.12, 12.1, 0.45, sub, size=16, color=SOFT if dark else MUTED, name="Subtitle")


def footer(slide, n, dark=False):
    text(slide, 0.6, 7.05, 8, 0.3, "GradeWise AI · final-year engineering project", size=10,
         color=SOFT if dark else MUTED)
    text(slide, 11.7, 7.05, 1.0, 0.3, str(n), size=10, color=SOFT if dark else MUTED, align=PP_ALIGN.RIGHT)


def picture(slide, name, x, y, w=None, h=None):
    kw = {}
    if w:
        kw["width"] = Inches(w)
    if h:
        kw["height"] = Inches(h)
    return slide.shapes.add_picture(str(FIG / name), Inches(x), Inches(y), **kw)


def new(dark=False):
    s = prs.slides.add_slide(BLANK)
    bg(s, NAVY if dark else WHITE)
    return s


N = [0]


def nxt():
    N[0] += 1
    return N[0]


# ---------------------------------------------------------------------------------------------- 1 title
s = new(dark=True)
n = nxt()
text(s, 0.7, 1.55, 6.4, 0.5, "FINAL-YEAR ENGINEERING PROJECT", size=13, color=SOFT, bold=True)
text(s, 0.7, 2.05, 6.4, 1.1, [[("GradeWise AI", {"bold": True})]], size=54, color=WHITE)
text(s, 0.7, 3.2, 6.2, 1.5, "AI-assisted marking of handwritten answer sheets — with our own handwriting "
     "recogniser, checked evidence, and the teacher in charge of every mark", size=20, color=SOFT)
text(s, 0.7, 5.2, 6.2, 0.9, [[("AI suggests.  ", {"bold": True, "color": WHITE}),
                              ("The teacher decides.", {"bold": True, "color": RGBColor(0x9D, 0x9C, 0xF8)})]],
     size=22)
text(s, 0.7, 6.45, 6, 0.4, "December 2026", size=13, color=SOFT)
pic = picture(s, "app_signin.jpg", 7.35, 1.6, w=5.4)
pic.line.color.rgb = RGBColor(0x33, 0x3A, 0x60)
text(s, 7.35, 5.05, 5.4, 0.4, "The application's sign-in screen (React front end)", size=11, color=SOFT)
s.notes_slide.notes_text_frame.text = (
    "GradeWise AI is a web application that helps teachers mark handwritten exam scripts. It reads the handwriting "
    "with a model we trained ourselves, suggests marks against the teacher's rubric with quoted evidence, flags "
    "anything uncertain, and never lets a mark become final without the teacher.")

# ---------------------------------------------------------------------------------------------- 2 problem
s = new()
n = nxt()
title(s, "Why we built it", "Marking handwritten scripts is slow — and today's AI graders have blind spots")
card(s, 0.6, 1.8, 3.7, 4.9, fill=INDIGO_T)
text(s, 0.85, 2.05, 3.3, 0.5, "The workload", size=18, bold=True, color=INDIGO)
text(s, 0.85, 2.6, 3.3, 1.3, [[("2,000", {"bold": True, "size": 54, "color": INK})]])
text(s, 0.85, 3.75, 3.2, 2.7, "marking judgements in one exam for a teacher with 5 classes × 40 students × 10 "
     "questions (example). Most of the time goes into reading handwriting and checking it against the scheme.",
     size=15, color=MUTED)
probs = [("1", "Reading and judging are mixed", "When an AI mark is wrong, nobody can tell whether the handwriting was misread or the answer misjudged."),
         ("2", "Confidence is not trustworthy", "Scores come from repeated runs; in one study the confident group was still wrong about 1 time in 4."),
         ("3", "The teacher is optional", "Systems propose auto-finalising confident marks; no audit trail of who approved what."),
         ("4", "Student scans leave the school", "Every published system sends the scans to an outside AI service.")]
for i, (k, h, b) in enumerate(probs):
    y = 1.8 + i * 1.25
    circle(s, 4.75, y + 0.12, 0.55, k, fill=ORANGE)
    text(s, 5.5, y + 0.02, 7.2, 0.45, h, size=18, bold=True)
    text(s, 5.5, y + 0.47, 7.2, 0.7, b, size=14, color=MUTED)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "The 2,000 figure is an illustrative example, not a measurement. The four problems come from our literature "
    "survey of four AI-grading studies (Kortemeyer 2024, Liu 2024, Caraeni 2025, Pensieve 2025).")

# ---------------------------------------------------------------------------------------------- 3 prior work table
s = new()
n = nxt()
title(s, "What published AI graders check — and what they don't", "Survey of four grading systems for handwritten exams [3]–[6]")
cols = ["System", "Reading accuracy measured", "Confidence calibrated", "Teacher decides every mark",
        "AI evidence checked", "Scans stay on own machine"]
rows = [["Kortemeyer et al. 2024", "✗", "✗", "✗", "✗", "partly"],
        ["Liu et al. 2024", "✗", "✗", "✗ (83% auto)", "✗", "✗"],
        ["Caraeni et al. 2025", "✗", "✗", "✗", "✗", "✗"],
        ["Pensieve Grader 2025", "✗", "not described", "optional", "not described", "not stated"],
        ["GradeWise AI (ours)", "✓ 3 test sets", "✓ measured", "✓ enforced in code", "✓ quotes verified", "✓ only text leaves"]]
tbl = s.shapes.add_table(len(rows) + 1, len(cols), Inches(0.6), Inches(1.85), Inches(12.1), Inches(4.4)).table
widths = [2.9, 1.84, 1.84, 1.84, 1.84, 1.84]
for j, w in enumerate(widths):
    tbl.columns[j].width = Inches(w)
for i in range(len(rows) + 1):
    tbl.rows[i].height = Inches(0.7)
    for j in range(len(cols)):
        cell = tbl.cell(i, j)
        val = cols[j] if i == 0 else rows[i - 1][j]
        cell.text = ""
        p = cell.text_frame.paragraphs[0]
        p.alignment = PP_ALIGN.LEFT if j == 0 else PP_ALIGN.CENTER
        r = p.add_run()
        r.text = val
        ours = i == len(rows)
        r.font.name = "Segoe UI Symbol" if val[:1] in "✓✗" else FONT
        r.font.size = Pt(13 if i else 13)
        r.font.bold = i == 0 or ours or j == 0
        r.font.color.rgb = WHITE if i == 0 else (TEAL if (ours and j) else (ORANGE if val.startswith("✗") else INK))
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.fill.solid()
        cell.fill.fore_color.rgb = NAVY if i == 0 else (TEAL_T if ours else (LIGHT if i % 2 else WHITE))
text(s, 0.6, 6.4, 12.1, 0.5, "Model papers: TrOCR [1] is tested only on clean scanned lines (IAM); WiSE-FT [2] only on "
     "image classification. Sources: team literature survey §8.", size=12, color=MUTED)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "This table is from our literature survey. None of the four grading systems measures how well the handwriting "
    "was read, none calibrates confidence, and none makes the teacher's decision mandatory.")

# ---------------------------------------------------------------------------------------------- 4 gaps
s = new()
n = nxt()
title(s, "Eight research gaps — and how GradeWise AI fills each", "G1–G4 technical · G5–G8 trust, privacy and evidence")
gaps = [("G1", "Reading vs judging mixed", "Separate stored stages; page error split: 43% line finding"),
        ("G2", "Only clean benchmarks", "Tested on phone photos, 283 unseen writers, full pages"),
        ("G3", "WiSE-FT untested for text", "Applied to a handwriting model: −3 CER points on unseen writers"),
        ("G4", "Untrustworthy confidence", "Calibrated; only 2.2% / 0.8% of unflagged lines badly wrong"),
        ("G5", "Teacher optional", "No mark final without a signed-in teacher; full audit trail"),
        ("G6", "Explanations unchecked", "Every quote verified against the answer (37/37, 4 scripts)"),
        ("G7", "Scans leave the school", "Own recogniser on own server; only typed text goes to the AI"),
        ("G8", "Weak evaluation", "Validation-only choices, bootstrap intervals, model version pinned")]
for i, (g, h, b) in enumerate(gaps):
    r, c = divmod(i, 4)
    x, y = 0.6 + c * 3.08, 1.85 + r * 2.5
    card(s, x, y, 2.88, 2.3, fill=INDIGO_T if i < 4 else TEAL_T)
    circle(s, x + 0.22, y + 0.22, 0.62, g, fill=INDIGO if i < 4 else TEAL, size=15)
    text(s, x + 0.22, y + 0.95, 2.5, 0.45, h, size=15, bold=True)
    text(s, x + 0.22, y + 1.38, 2.5, 0.9, b, size=13, color=MUTED)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "Status: G1, G4, G6 implemented and measured; G2 and G3 measured (own students still to be verified); G5 and G7 "
    "implemented with tests; G8 implemented. The research contribution is G3 plus the measured trust analysis (G1, "
    "G4); the rest is engineering integration.")

# ---------------------------------------------------------------------------------------------- 5 pipeline
s = new()
n = nxt()
title(s, "How it works: ten stages from upload to final marks", "Reading and grading are separate, stored stages — every error can be traced")
picture(s, "pipeline.png", 1.55, 1.65, h=5.25)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "Orange: our own handwriting model on our server. Teal: deterministic checks written in code. Blue: the AI grader, "
    "which only ever sees typed text. Violet: the teacher, who makes every final decision.")

# ---------------------------------------------------------------------------------------------- 6 teacher journey
s = new()
n = nxt()
title(s, "What the teacher does", "The functional workflow in the application")
steps = [("Create assessment", "Upload question paper + answer key; AI drafts questions, marks and rubric; teacher checks and saves"),
         ("Upload papers", "Many PDFs or photos at once; checked, de-duplicated, stored privately"),
         ("Automatic processing", "Lines found and read on our server; answers located; graded against the rubric"),
         ("Review inbox", "Answers sorted Required → Recommended → Routine, with plain-language reasons"),
         ("Side-by-side review", "Scan with read lines outlined beside suggested marks and verified quotes; approve, edit or reject"),
         ("Final results", "Only teacher-approved marks; audit trail; CSV export")]
for i, (h, b) in enumerate(steps):
    x = 0.6 + i * 2.06
    card(s, x, 2.0, 1.9, 4.1, fill=LIGHT)
    circle(s, x + 0.65, 2.25, 0.6, str(i + 1), fill=INDIGO if i < 5 else TEAL)
    text(s, x + 0.12, 3.05, 1.66, 0.8, h, size=15, bold=True, align=PP_ALIGN.CENTER)
    text(s, x + 0.12, 3.85, 1.66, 2.4, b, size=13, color=MUTED)
text(s, 0.6, 6.45, 12.1, 0.45, [[("Teacher text correction: ", {"bold": True}),
                                 ("if a line was misread, the teacher types the right text; only that question is "
                                  "re-graded and the machine reading is kept for the audit.", {})]], size=13, color=INK)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "The AI never finalises anything. Even Routine answers wait for the teacher; bulk approval exists only for Routine "
    "items and is itself an audited action.")

# ---------------------------------------------------------------------------------------------- 7 architecture
s = new()
n = nxt()
title(s, "Architecture", "A MERN modular monolith, a background worker, and our own handwriting service")
picture(s, "architecture.png", 0.6, 1.7, w=8.1)
bl = [[("MongoDB job queue: ", {"bold": True}), ("atomic claim, 5-min lease, retries; survives restarts", {})],
      [("Idempotent stages: ", {"bold": True}), ("a stored reading is reused on retry; decided marks never overwritten", {})],
      [("Replaceable AI provider: ", {"bold": True}), ("one interface; Gemini today, a labelled mock for development", {})],
      [("Security: ", {"bold": True}), ("bcrypt, httpOnly JWT cookie, CSRF header, owner checks on every query", {})]]
bullets(s, 8.95, 1.85, 3.8, 4.9, bl, size=14, gap=10)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "Why a separate Python service? Training and running a transformer model needs PyTorch. Keeping it as a small "
    "private service lets the application itself stay MERN.")

# ---------------------------------------------------------------------------------------------- 8 tech stack
s = new()
n = nxt()
title(s, "Technology stack", "Chosen for the MERN requirement, privacy and a five-day build")
stack = [("Frontend", "React 19 · Vite 8 · TypeScript · Tailwind CSS 4 · TanStack Query · React Router · react-pdf", INDIGO),
         ("Backend", "Node.js · Express 5 · TypeScript · zod 4 shared contracts · Multer uploads · Helmet", INDIGO),
         ("Database", "MongoDB + Mongoose 9: data, job queue and optional GridFS file storage", INDIGO),
         ("Handwriting AI", "Python · PyTorch · Hugging Face TrOCR · FastAPI · OpenCV · RapidOCR (ONNX) · PyMuPDF", ORANGE),
         ("Grading AI", "Google Gemini (3.5 Flash-Lite, 3.8 Flash fallback) via a replaceable provider interface", ORANGE),
         ("Quality & ops", "Vitest · Supertest · in-memory MongoDB · Testing Library · pytest · Docker Compose · Colab T4 for training", TEAL)]
for i, (h, b, c) in enumerate(stack):
    r, col = divmod(i, 2)
    x, y = 0.6 + col * 6.15, 1.85 + r * 1.65
    card(s, x, y, 5.95, 1.45, fill=LIGHT)
    tag = card(s, x + 0.2, y + 0.22, 1.75, 0.45, fill=c, radius=0.3)
    tag.text_frame.text = ""
    p = tag.text_frame.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r_ = p.add_run()
    r_.text = h
    r_.font.size, r_.font.bold, r_.font.color.rgb, r_.font.name = Pt(13), True, WHITE, FONT
    text(s, x + 2.15, y + 0.18, 3.65, 1.15, b, size=13.5, color=INK)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "No Redis, Kafka or Kubernetes: a MongoDB-backed job queue is enough at this scale and survives restarts. "
    "Training ran on the free Colab T4 GPU with public data only.")

# ---------------------------------------------------------------------------------------------- 9 core research
s = new()
n = nxt()
title(s, "Core research: our own handwriting recogniser", "TrOCR fine-tuned on phone photos, made robust with WiSE-FT, run as a cascade")
blocks = [("1", "TrOCR", "A transformer: an image encoder reads the line image in patches; a text decoder writes the text. Small (62 M) and base (334 M) models."),
          ("2", "Fine-tuning on GNHK", "5,401 phone-photo handwriting lines, 8 epochs on a free T4. Error on GNHK fell from 36.1% to 14.2% (small)."),
          ("3", "WiSE-FT", "Fine-tuning hurt on unseen writers. Mixing the weights fixes it with no extra training:"),
          ("4", "Cascade + calibration", "Small model reads every line; base re-reads lines with calibrated confidence below 0.8. Base accuracy, about two-thirds of its cost.")]
for i, (k, h, b) in enumerate(blocks):
    x = 0.6 + i * 3.08
    card(s, x, 1.85, 2.88, 4.6, fill=ORANGE_T if i == 2 else LIGHT)
    circle(s, x + 0.22, 2.07, 0.6, k, fill=ORANGE)
    text(s, x + 0.22, 2.85, 2.5, 0.5, h, size=17, bold=True)
    text(s, x + 0.22, 3.4, 2.5, 2.2, b, size=13.5, color=MUTED)
text(s, 6.82, 4.75, 2.75, 1.3, [[("θ = (1 − α)·θ", {}), ("pre", {"size": 11}), (" + α·θ", {}), ("ft", {"size": 11})],
                               [("α = 0.75, chosen on validation only", {"size": 12, "color": MUTED})]],
     size=15, color=INK, bold=False)
text(s, 0.6, 6.55, 12.1, 0.4, "Datasets: GNHK (CC BY 4.0) for training and test; CVL for 283 writers never used anywhere else.",
     size=12, color=MUTED)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "Why our own model: student handwriting stays on our server, reading accuracy can be measured line by line, and "
    "the model does not silently correct student spelling the way a vision language model might.")

# ---------------------------------------------------------------------------------------------- 10 results chart
s = new()
n = nxt()
title(s, "Results: reading accuracy on held-out tests", "Character error rate — lower is better")
cd = CategoryChartData()
cats = ["Pretrained small", "Pretrained base", "Fine-tuned small", "Fine-tuned base", "WiSE-FT small", "WiSE-FT base",
        "Deployed cascade"]
cd.categories = cats
cd.add_series("GNHK test (phone photos)", (36.1, 31.8, 14.2, 13.2, 14.1, 12.1, 11.9))
cd.add_series("CVL test (283 unseen writers)", (7.8, 6.6, 12.7, 11.0, 9.6, 7.9, 8.1))
gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.6), Inches(1.7), Inches(8.4), Inches(5.2), cd)
ch = gf.chart
ch.has_legend = True
ch.legend.position = XL_LEGEND_POSITION.TOP
ch.legend.include_in_layout = False
ch.legend.font.size = Pt(12)
ch.legend.font.color.rgb = INK
for ser, col in zip(ch.plots[0].series, (BLUE, ORANGE)):
    ser.format.fill.solid()
    ser.format.fill.fore_color.rgb = col
ch.plots[0].gap_width = 60
ch.plots[0].overlap = -10
ch.plots[0].has_data_labels = True
dl = ch.plots[0].data_labels
dl.number_format = '0.0"%"'
dl.number_format_is_linked = False
dl.position = XL_LABEL_POSITION.OUTSIDE_END
dl.font.size = Pt(10)
dl.font.color.rgb = INK
va = ch.value_axis
va.maximum_scale = 40
va.has_major_gridlines = True
va.major_gridlines.format.line.color.rgb = RGBColor(0xE6, 0xE6, 0xE6)
va.tick_labels.font.size = Pt(11)
va.tick_labels.font.color.rgb = MUTED
va.format.line.fill.background()
ca = ch.category_axis
ca.tick_labels.font.size = Pt(11)
ca.tick_labels.font.color.rgb = INK
ca.format.line.color.rgb = RGBColor(0xBD, 0xBD, 0xBD)
card(s, 9.3, 1.85, 3.45, 2.3, fill=TEAL_T)
text(s, 9.5, 1.95, 3.1, 0.8, [[("11.9%", {"bold": True, "size": 40, "color": TEAL})]])
text(s, 9.5, 2.85, 3.1, 1.2, "deployed cascade on GNHK test, down from 36.1% for the off-the-shelf model", size=13, color=INK)
card(s, 9.3, 4.35, 3.45, 2.3, fill=ORANGE_T)
text(s, 9.5, 4.45, 3.1, 0.8, [[("8.1%", {"bold": True, "size": 40, "color": ORANGE})]])
text(s, 9.5, 5.35, 3.1, 1.2, "on 283 unseen CVL writers; plain fine-tuning had made it worse (12.7% / 11.0%)",
     size=13, color=INK)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "GNHK test: 1,906 lines, strict CER. CVL test: 566 lines from 283 writers, content CER. Every model choice was made "
    "on validation data; each test set was run once.")

# ---------------------------------------------------------------------------------------------- 11 WiSE-FT insight
s = new()
n = nxt()
title(s, "Key finding: fine-tuning over-specialises — WiSE-FT fixes it", "Our research contribution (gap G3)")
picture(s, "wise_path.png", 0.6, 1.7, h=5.1)
bl = [[("Fine-tuning ", {"bold": True}), ("cut GNHK error by about 22 points but made both models significantly worse on unseen writers (+4.9 and +4.3 points).", {})],
      [("WiSE-FT ", {"bold": True}), ("(weight averaging, no extra training) removes most of that loss: CVL −3.0 points [−3.5, −2.6] for base.", {})],
      [("No in-domain cost: ", {"bold": True}), ("GNHK also improved, −1.05 points [−1.45, −0.71].", {})],
      [("Honest limit: ", {"bold": True}), ("one training seed; repeats deferred.", {})]]
bullets(s, 8.85, 1.85, 3.9, 5.0, bl, size=14, gap=10)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "The WiSE-FT paper only tested image classifiers and named language tasks as future work. We measured it on an "
    "encoder-decoder handwriting model, with 95% bootstrap confidence intervals over writers.")

# ---------------------------------------------------------------------------------------------- 12 trust
s = new()
n = nxt()
title(s, "Can the teacher trust what is not flagged?", "Measured on held-out lines and AI evidence")
stats = [("2.2%", "of unflagged GNHK lines are badly wrong (0.8% on unseen CVL writers)", TEAL),
         (">90%", "of badly wrong lines are flagged for the teacher (90.5% / 93.5%)", TEAL),
         ("37 / 37", "AI evidence quotes verified against the answer, in English, Hindi, Marathi and Gujarati", INDIGO),
         ("43%", "of full-page error comes from finding the lines, not reading them (16.8% vs 9.6% CER)", ORANGE)]
for i, (big, lab, c) in enumerate(stats):
    r, col = divmod(i, 2)
    x, y = 0.6 + col * 6.15, 1.85 + r * 2.35
    card(s, x, y, 5.95, 2.15, fill=LIGHT)
    text(s, x + 0.3, y + 0.25, 2.4, 1.2, [[(big, {"bold": True, "size": 44, "color": c})]], anchor=MSO_ANCHOR.MIDDLE)
    text(s, x + 2.7, y + 0.35, 3.05, 1.5, lab, size=15, color=INK, anchor=MSO_ANCHOR.MIDDLE)
text(s, 0.6, 6.55, 12.1, 0.45, [[("Honest caveat: ", {"bold": True}),
                                 ("calibration fitted on GNHK is over-confident on CVL (ECE 0.066 vs 0.213), so the app "
                                  "shows confidence as a guide, not a probability.", {})]], size=13)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "Badly wrong means a line character error rate above 30%. Marks that rest on a doubtful line always go to Required "
    "review, even when two grading runs agree.")

# ---------------------------------------------------------------------------------------------- 13 speed
s = new()
n = nxt()
title(s, "What we optimised: speed", "Reading 15 papers in under 5 minutes — measured, then projected")
cd = CategoryChartData()
cd.categories = ["Laptop CPU", "T4 GPU fp32", "T4 GPU fp16", "T4 fp16, threshold 0.6"]
cd.add_series("Lines per second", (0.41, 8.9, 24.9, 33.0))
gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Inches(0.6), Inches(1.75), Inches(6.6), Inches(3.6), cd)
ch = gf.chart
ch.has_legend = False
ch.has_title = True
ch.chart_title.text_frame.text = "Lines read per second (GNHK test, 1,906 lines)"
ch.chart_title.text_frame.paragraphs[0].runs[0].font.size = Pt(13)
ch.chart_title.text_frame.paragraphs[0].runs[0].font.bold = True
ch.chart_title.text_frame.paragraphs[0].runs[0].font.color.rgb = INK
pl = ch.plots[0]
pl.gap_width = 50
ser = pl.series[0]
ser.format.fill.solid()
ser.format.fill.fore_color.rgb = BLUE
pl.has_data_labels = True
pl.data_labels.number_format = "0.0#"
pl.data_labels.number_format_is_linked = False
pl.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END
pl.data_labels.font.size = Pt(11)
pl.data_labels.font.color.rgb = INK
ch.category_axis.reverse_order = True
ch.category_axis.tick_labels.font.size = Pt(11)
ch.category_axis.tick_labels.font.color.rgb = INK
ch.value_axis.tick_labels.font.size = Pt(10)
ch.value_axis.tick_labels.font.color.rgb = MUTED
ch.value_axis.maximum_scale = 40
ch.value_axis.major_gridlines.format.line.color.rgb = RGBColor(0xE6, 0xE6, 0xE6)
text(s, 0.6, 5.45, 6.6, 1.4, [[("Same accuracy: ", {"bold": True}), ("fp32 GPU output identical to the laptop on all 1,906 lines; "
                                                                        "fp16 CER 11.89% vs 11.94%. Threshold 0.6 tested on a real paper: only 5% faster, 7 of 77 lines changed, so 0.8 stays.", {})]],
     size=13, color=MUTED)
opt = [("60×", "faster reading on a free T4 GPU in half precision than on the laptop CPU"),
       ("2.0×", "faster line finding with 4 parallel processes (4.06 → 2.05 s/page), identical lines"),
       ("2×", "faster grading: a paper's AI calls sent together (30.5 → 14.4 s), identical marks")]
for i, (big, lab) in enumerate(opt):
    y = 1.75 + i * 1.12
    card(s, 7.5, y, 5.25, 0.98, fill=LIGHT)
    text(s, 7.65, y + 0.12, 1.45, 0.75, [[(big, {"bold": True, "size": 26, "color": INDIGO})]], anchor=MSO_ANCHOR.MIDDLE)
    text(s, 9.1, y + 0.1, 3.55, 0.8, lab, size=13, color=INK, anchor=MSO_ANCHOR.MIDDLE)
card(s, 7.5, 5.2, 5.25, 1.3, fill=ORANGE_T)
text(s, 7.7, 5.3, 4.95, 1.15, [[("15 papers in 5 min? ", {"bold": True}), ("Not on a laptop CPU (≈ 4.8 h). On one T4 GPU: "
                                 "≈ 2–2.5 min for 4-page papers, ≈ 7.5 min for 14-page papers (estimates).", {})]],
     size=13, color=INK)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "Measured: laptop 37.8 minutes for two real 14-15 page papers. On a Colab T4 with public GNHK data, 60 full pages in "
    "355.6 s; after reading moves to the GPU, finding lines on the CPU becomes the bottleneck. The 15-paper numbers are "
    "projections from these measured rates, not an end-to-end run on a GPU host. Also fixed: a 300 s timeout made long "
    "papers restart (72 min, 3 attempts); now one attempt. HTR_DETECTOR_GPU=1 moves line finding to the GPU too "
    "(4.46 to 1.65 s per page on Colab, identical lines).")

# ---------------------------------------------------------------------------------------------- 14 phases
s = new()
n = nxt()
title(s, "How we built it: five phases", "November–December 2026")
ph = [("1", "Research & foundation", "Literature review (24 papers checked, 16 Nov); architecture; shared contracts; MERN skeleton; auth; rubric model"),
      ("2", "Document pipeline & feasibility", "Secure upload, private storage, PDF viewer, job queue; Gemini-vision baseline; dataset audit; decision to build our own recogniser (18 Nov)"),
      ("3", "Own HTR model + AI grading", "Training on Colab T4; segmentation; calibration; unseen-writer test; WiSE-FT cascade (19 Nov); rubric grading with checks; review routing"),
      ("4", "Teacher review & workflow", "Review inbox and side-by-side workspace; approve / edit / reject; audit; CSV; annotation workspace; assessment import (20 Nov)"),
      ("5", "Evaluation & optimisation", "Held-out results; literature survey (4 Dec); answer location; text correction; multilingual handling; GPU speed sprint (5 Dec)")]
for i, (k, h, b) in enumerate(ph):
    x = 0.6 + i * 2.47
    circle(s, x + 0.85, 1.9, 0.62, k, fill=[INDIGO, MUTED, ORANGE, BLUE, TEAL][i])
    if i < 4:
        ln = s.shapes.add_connector(1, Inches(x + 1.55), Inches(2.21), Inches(x + 2.47 + 0.77), Inches(2.21))
        ln.line.color.rgb = SOFT
        ln.line.width = Pt(2)
    card(s, x, 2.8, 2.32, 3.7, fill=LIGHT)
    text(s, x + 0.15, 2.95, 2.02, 0.85, h, size=16, bold=True)
    text(s, x + 0.15, 3.8, 2.02, 2.65, b, size=13.5, color=MUTED)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "Rules we followed throughout: choose on validation, test once; build in small increments with automated tests; "
    "free resources only, with public data for any cloud GPU work; keep records of every experiment and decision.")

# ---------------------------------------------------------------------------------------------- 15 testing
s = new()
n = nxt()
title(s, "Testing and evaluation", "Automated tests all passing on 5 December 2026")
tests = [("94", "server tests", "API integration with in-memory MongoDB: auth, ownership, uploads, decisions, audit, CSV, pipeline, routing"),
         ("56", "client tests", "Rubric editor, review panels, answer-text editor, formatting and queries"),
         ("29", "handwriting tests", "Data, metrics, geometry, segmentation, calibration and speed settings")]
for i, (big, lab, b) in enumerate(tests):
    x = 0.6 + i * 4.1
    card(s, x, 1.85, 3.9, 2.45, fill=INDIGO_T)
    text(s, x + 0.25, 1.95, 1.6, 1.0, [[(big, {"bold": True, "size": 48, "color": INDIGO})]])
    text(s, x + 1.85, 2.25, 1.95, 0.5, lab, size=15, bold=True)
    text(s, x + 0.25, 3.05, 3.45, 1.2, b, size=13, color=MUTED)
ev = [[("Metrics: ", {"bold": True}), ("character and word error rate, misspellings kept, AUROC and calibration error, seconds per line", {})],
      [("Rigour: ", {"bold": True}), ("validation-only choices, test sets run once, 95% bootstrap intervals over writers or pages", {})],
      [("Realism: ", {"bold": True}), ("unseen-writer test set, full pages including line finding, real papers through the app", {})],
      [("Reproducible: ", {"bold": True}), ("benchmark scripts; model version, prompt and temperature stored with every grading run", {})]]
bullets(s, 0.6, 4.6, 12.1, 2.3, ev, size=14, gap=6)
footer(s, n)
s.notes_slide.notes_text_frame.text = "Plus a clean TypeScript type check across all three workspaces."

# ---------------------------------------------------------------------------------------------- 16 limitations
s = new()
n = nxt()
title(s, "Limitations and next steps", "What is not proven yet — stated honestly")
card(s, 0.6, 1.85, 5.95, 4.95, fill=ORANGE_T)
text(s, 0.85, 2.0, 5.5, 0.5, "Limitations", size=18, bold=True, color=ORANGE)
bullets(s, 0.85, 2.55, 5.5, 4.2, [
    "No accuracy number yet on our own students: 5,497 lines loaded, none verified",
    "No grading-agreement study against teachers",
    "Line finding still causes about 43% of page error",
    "Calibration does not transfer between handwriting sources",
    "WiSE-FT result from one training seed",
    "Speed target needs a GPU host; not deployed online yet"], size=14, gap=7)
card(s, 6.8, 1.85, 5.95, 4.95, fill=TEAL_T)
text(s, 7.05, 2.0, 5.5, 0.5, "Next steps", size=18, bold=True, color=TEAL)
bullets(s, 7.05, 2.55, 5.5, 4.2, [
    "Verify 30–50 lines per student writer → first real CER; then fine-tune on them",
    "Re-calibrate confidence and review thresholds on real teacher decisions",
    "Line finding on GPU too: 4.46 → 1.65 s/page, same lines (measured on Colab)",
    "Agreement study with teachers; WiSE-FT seed repeats",
    "Deploy htr-service on a GPU machine with the new fp16 settings",
    "Handwriting recognition for Indic scripts"], size=14, gap=7)
footer(s, n)
s.notes_slide.notes_text_frame.text = (
    "We do not claim that the AI marks more accurately or more fairly than a teacher. Owner decisions still open: "
    "grading questions per AI call (1 or 6). The cascade threshold was tested on a real paper and stays at 0.8.")

# ---------------------------------------------------------------------------------------------- 17 conclusion
s = new(dark=True)
n = nxt()
title(s, "What GradeWise AI contributes", dark=True)
concl = [("Research", "WiSE-FT measured on a handwriting recogniser: it recovers most of the accuracy fine-tuning loses on unseen writers."),
         ("Measured trust", "How much page error is line finding vs reading, how rarely unflagged lines are wrong, and that calibration does not transfer."),
         ("A working system", "Reading measured, confidence calibrated, evidence checked, scans kept local — and no mark final without the teacher.")]
for i, (h, b) in enumerate(concl):
    x = 0.6 + i * 4.1
    card(s, x, 1.75, 3.9, 3.6, fill=RGBColor(0x22, 0x29, 0x4A))
    circle(s, x + 0.3, 2.0, 0.6, str(i + 1), fill=RGBColor(0x7C, 0x7C, 0xF0))
    text(s, x + 0.3, 2.8, 3.3, 0.5, h, size=19, bold=True, color=WHITE)
    text(s, x + 0.3, 3.35, 3.3, 1.9, b, size=14.5, color=SOFT)
text(s, 0.6, 5.75, 12.1, 0.8, [[("AI suggests.  ", {"bold": True, "color": WHITE}),
                                ("The teacher decides.", {"bold": True, "color": RGBColor(0x9D, 0x9C, 0xF8)})]],
     size=30, align=PP_ALIGN.CENTER)
text(s, 0.6, 6.55, 12.1, 0.4, "Thank you — questions welcome", size=15, color=SOFT, align=PP_ALIGN.CENTER)
s.notes_slide.notes_text_frame.text = (
    "Close by separating the research contribution (WiSE-FT and the trust measurements) from the engineering "
    "integration (the full teacher-in-the-loop application).")

prs.core_properties.title = "GradeWise AI — project presentation"
prs.core_properties.author = "GradeWise AI project team"
prs.save(OUT)
print("wrote", OUT, len(prs.slides), "slides")
