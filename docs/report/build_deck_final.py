"""Builds docs/GradeWise_AI_Presentation_Final.pptx (16:9, 17 slides) with python-pptx.

The final deck: version 2 (build_deck.py) with a new problem statement, the motto on the proposed solution,
two end-to-end workflow slides and plain-language WiSE-FT points. Every number is a measured result from the
final report (docs/report/latex).
Run:  python docs/report/figures.py && python docs/report/deck_figures.py && python docs/report/build_deck_final.py
"""
from __future__ import annotations

from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

HERE = Path(__file__).resolve().parent
FIG = HERE / "figures"
OUT = HERE.parent / "GradeWise_AI_Presentation_Final.pptx"
PROJECT = "A Human-in-the-Loop Automated Grading System"

NAVY = RGBColor(0x1F, 0x2A, 0x44)     # colour 1: titles, headings, dark slides
ACCENT = RGBColor(0x2E, 0x6B, 0xC6)   # colour 2: highlights, numbers, chart series
GREY = RGBColor(0x5B, 0x65, 0x77)     # body text
LIGHT = RGBColor(0xF3, 0xF5, 0xF8)    # card fill
TINT = RGBColor(0xE6, 0xEE, 0xF9)     # accent card fill
RULE = RGBColor(0xD9, 0xDE, 0xE6)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
PALE = RGBColor(0xB8, 0xC4, 0xD9)     # text on navy
FONT = "Calibri"

prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]


def text(slide, x, y, w, h, runs, size=16, color=NAVY, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP,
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
            f.name = FONT
            f.size = Pt(o.get("size", size))
            f.bold = o.get("bold", bold)
            f.italic = o.get("italic", False)
            f.color.rgb = o.get("color", color)
    return tb


def bullets(slide, x, y, w, h, items, size=15, color=GREY, gap=8):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, it in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(gap)
        runs = [(it, {})] if isinstance(it, str) else it
        r0 = p.add_run()
        r0.text = "■  "
        r0.font.size, r0.font.color.rgb, r0.font.name = Pt(size - 5), ACCENT, FONT
        for t, o in runs:
            r = p.add_run()
            r.text = t
            r.font.name, r.font.size = FONT, Pt(size)
            r.font.bold = o.get("bold", False)
            r.font.color.rgb = NAVY if o.get("bold") else color
    return tb


def rect(slide, x, y, w, h, fill=LIGHT, line=None, shape=MSO_SHAPE.RECTANGLE):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    s.fill.solid()
    s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line
        s.line.width = Pt(1)
    s.shadow.inherit = False
    return s


def num(slide, x, y, d, label, fill=ACCENT, size=14):
    s = rect(slide, x, y, d, d, fill=fill, shape=MSO_SHAPE.OVAL)
    tf = s.text_frame
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = label
    r.font.size, r.font.bold, r.font.color.rgb, r.font.name = Pt(size), True, WHITE, FONT
    return s


def card(slide, x, y, w, h, fill=LIGHT, bar=True):
    """Flat card with a thin accent bar on the left."""
    rect(slide, x, y, w, h, fill=fill)
    if bar:
        rect(slide, x, y, 0.06, h, fill=ACCENT)


def new(t=None, sub=None, dark=False):
    s = prs.slides.add_slide(BLANK)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = NAVY if dark else WHITE
    n = len(prs.slides)
    if t:
        text(s, 0.6, 0.4, 12.1, 0.7, [[(t, {"bold": True})]], size=30, color=WHITE if dark else NAVY, name="Title")
        rect(s, 0.64, 1.12, 0.8, 0.05, fill=ACCENT)
        if sub:
            text(s, 0.6, 1.25, 12.1, 0.45, sub, size=16, color=PALE if dark else GREY, name="Subtitle")
    if not dark:
        rect(s, 0.6, 6.98, 12.13, 0.012, fill=RULE)
        text(s, 0.6, 7.03, 8, 0.3, PROJECT, size=10, color=GREY)
        text(s, 11.7, 7.03, 1.0, 0.3, str(n), size=10, color=GREY, align=PP_ALIGN.RIGHT)
    return s


def notes(s, t):
    s.notes_slide.notes_text_frame.text = t


def picture(slide, name, x, y, w=None, h=None):
    kw = {}
    if w:
        kw["width"] = Inches(w)
    if h:
        kw["height"] = Inches(h)
    return slide.shapes.add_picture(str(FIG / name), Inches(x), Inches(y), **kw)


def table(slide, x, y, w, col_w, header, rows, row_h=0.62, size=13, first_bold=True):
    tbl = slide.shapes.add_table(len(rows) + 1, len(header), Inches(x), Inches(y), Inches(w),
                                 Inches(row_h * (len(rows) + 1))).table
    for j, cw in enumerate(col_w):
        tbl.columns[j].width = Inches(cw)
    for i in range(len(rows) + 1):
        tbl.rows[i].height = Inches(row_h)
        for j in range(len(header)):
            cell = tbl.cell(i, j)
            val = header[j] if i == 0 else rows[i - 1][j]
            cell.text = ""
            cell.margin_left = cell.margin_right = Inches(0.1)
            p = cell.text_frame.paragraphs[0]
            r = p.add_run()
            r.text = val
            r.font.name, r.font.size = FONT, Pt(size)
            r.font.bold = i == 0 or (first_bold and j == 0)
            r.font.color.rgb = WHITE if i == 0 else (NAVY if j == 0 else GREY)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            cell.fill.fore_color.rgb = NAVY if i == 0 else (LIGHT if i % 2 == 0 else WHITE)
    return tbl


# ============================================================================================ 1 title
s = new(dark=True)
rect(s, 0, 0, 0.18, 7.5, fill=ACCENT)
text(s, 0.9, 1.7, 11, 0.45, "FINAL-YEAR ENGINEERING PROJECT", size=14, color=PALE, bold=True)
text(s, 0.9, 2.2, 11.5, 1.9, [[(PROJECT, {"bold": True})]], size=48, color=WHITE)
text(s, 0.9, 3.95, 10.5, 0.9, "AI-assisted marking of handwritten answer sheets, with the teacher in charge "
     "of every final mark", size=20, color=PALE)
rect(s, 0.95, 5.05, 0.8, 0.05, fill=ACCENT)
text(s, 0.9, 5.3, 6, 0.4, "Project by", size=14, color=PALE)
text(s, 0.9, 5.7, 6, 0.9, [[("Jaydeep Kamble", {"bold": True})], [("Sakshi Kore", {"bold": True})]], size=20,
     color=WHITE, spacing=2)
notes(s, "A web application that helps teachers mark handwritten exam scripts. It reads the handwriting with a "
         "model we trained ourselves, suggests marks against the teacher's rubric with quoted evidence, flags "
         "anything uncertain, and never lets a mark become final without the teacher.")

# ============================================================================================ 2 problem statement
s = new("Problem statement", "Traditional handwritten answer sheet evaluation presents several challenges")
probs = [("Time-consuming", "Manually checking large numbers of answer sheets takes significant time and effort"),
         ("Handwriting variations", "Different handwriting styles make answers hard to read and interpret"),
         ("Subjective evaluation", "Students express the same concept in different words"),
         ("Partial marking", "Finding correct concepts and awarding fair partial marks needs careful manual assessment"),
         ("Lack of automation", "Transcription, marking and result preparation are repetitive manual work")]
for i, (h, b) in enumerate(probs):
    x = 0.6 + i * 2.455
    card(s, x, 1.95, 2.3, 3.15)
    num(s, x + 0.3, 2.2, 0.55, str(i + 1))
    text(s, x + 0.3, 2.95, 1.9, 0.75, h, size=17, bold=True)
    text(s, x + 0.3, 3.75, 1.9, 1.3, b, size=13.5, color=GREY)
rect(s, 0.6, 5.35, 12.13, 1.4, fill=NAVY)
text(s, 0.95, 5.35, 11.5, 1.4, [[("The need: ", {"bold": True, "color": PALE}),
                                 ("an intelligent system that recognises handwritten answers and assists in consistent, "
                                  "rubric-based evaluation, while keeping teachers in control.", {"bold": True})]],
     size=18, color=WHITE, anchor=MSO_ANCHOR.MIDDLE)
notes(s, "Marking handwritten scripts by hand is slow, handwriting varies, the same idea can be written in many ways, "
         "and fair partial marking needs care. Most of the transcription, marking and result preparation is "
         "repetitive. We need a system that reads the handwriting and helps with rubric-based marking, without "
         "taking the decision away from the teacher.")

# ============================================================================================ 4 literature
s = new("Literature review", "Six core papers: two recognition models and four AI-grading studies of handwritten exams")
table(s, 0.6, 1.9, 12.13, [2.9, 2.55, 3.4, 3.28], ["Paper", "Approach", "Key result", "Main limitation"], [
    ["TrOCR (Li et al., 2023)", "Reads single text lines", "CER 3.42% on IAM (base model)", "One clean benchmark; no confidence"],
    ["WiSE-FT (Wortsman et al., 2022)", "Robust fine-tuning", "Shifted-data accuracy 68.6% → 76.9%", "Image classification only"],
    ["Kortemeyer et al., 2024", "Transcribe, then grade", "R² 0.43–0.58 vs TAs (252 students)", "Reading error never measured"],
    ["Liu et al., 2024", "Transcribe, grade, filter", "Accuracy 0.59–0.62 (54 students)", "Unreadable answers discarded"],
    ["Caraeni et al., 2025", "Grade straight from the image", "46.7% exact marks (18 students)", "Tiny sample; reading and judging mixed"],
    ["Pensieve (Yang et al., 2025)", "Deployed grading platform", "95.4% on high-confidence grades", "Vendor self-evaluation; review optional"]],
      row_h=0.62, size=13)
notes(s, "Two model papers: TrOCR for line recognition and WiSE-FT for fine-tuning without losing robustness. Four "
         "AI-grading studies of handwritten exams. Model papers are measured carefully but only on clean benchmarks; "
         "grading papers report grade agreement but never how well the handwriting was read.")

# ============================================================================================ 5 research gaps
s = new("Research gaps", "What none of the six papers does")
gaps = [("G1", "Reading and judging mixed", "No grading study reports a transcription error rate"),
        ("G2", "Clean benchmarks only", "Recognisers tested on clean, pre-cut lines"),
        ("G3", "Robust fine-tuning untested for text", "WiSE-FT shown only for image classifiers"),
        ("G4", "Untrustworthy confidence", "In one study the 'confident' grades were still wrong about 1 time in 4"),
        ("G5", "Teacher authority optional", "Confident marks auto-accepted; no record of who approved each mark"),
        ("G6", "Explanations unchecked", "No one verifies the evidence the AI quotes"),
        ("G7", "Data leaves the institution", "Every system sends student scans to an outside AI service"),
        ("G8", "Weak evaluation", "Small samples; settings tuned on the test data")]
for i, (g, h, b) in enumerate(gaps):
    r, c = divmod(i, 4)
    x, y = 0.6 + c * 3.08, 1.95 + r * 2.45
    card(s, x, y, 2.9, 2.25)
    text(s, x + 0.25, y + 0.18, 1.0, 0.45, g, size=20, bold=True, color=ACCENT)
    text(s, x + 0.25, y + 0.68, 2.5, 0.7, h, size=16, bold=True)
    text(s, x + 0.25, y + 1.38, 2.5, 0.85, b, size=13, color=GREY)
notes(s, "G1 to G4 are technical gaps about reading and confidence; G5 to G8 are about trust, privacy and evidence. "
         "The 1-in-4 figure is from Liu et al. 2024, whose confidence filter let 83% of grades through.")

# ============================================================================================ 6 proposed solution
s = new("Proposed solution", "Ten stages from upload to final marks; reading and grading are separate, stored stages")
picture(s, "pipeline_titles_simple.png", 2.03, 1.7, h=4.72)
rect(s, 0.6, 6.47, 12.13, 0.45, fill=NAVY)
text(s, 0.6, 6.47, 12.13, 0.45, [[("AI suggests.  ", {"color": PALE}), ("The teacher has final authority.", {})]],
     size=17, bold=True, color=WHITE, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
notes(s, "Blue: our own handwriting model on our server. Grey: checks written in code, and the AI grader, which only "
         "ever sees typed text. Navy: the teacher, who makes every final decision. Because every stage is stored, an "
         "error can be traced to reading or to grading. Our motto: AI suggests, the teacher has final authority.")

# ============================================================================================ 8 architecture
s = new("System architecture", "A MERN application, a background worker, and our own handwriting service")
picture(s, "architecture_simple.png", 0.6, 1.85, w=8.2)
bullets(s, 9.05, 1.95, 3.7, 4.9, [
    [("Job queue in MongoDB: ", {"bold": True}), ("retries, and survives restarts", {})],
    [("No duplicate work: ", {"bold": True}), ("a stored reading is reused; decided marks never overwritten", {})],
    [("Replaceable AI provider: ", {"bold": True}), ("one interface; Gemini today", {})],
    [("Security: ", {"bold": True}), ("hashed passwords, secure session cookie, owner checks on every request", {})]],
        size=14, gap=12)
notes(s, "Why a separate Python service? Training and running a transformer model needs PyTorch. Keeping it as a "
         "small private service lets the application itself stay MERN. Student scans go only to our own service; "
         "Gemini receives typed text and the rubric.")

# ============================================================================================ 9 tech stack
s = new("Technology stack")
stack = [("Frontend", "React + TypeScript"),
         ("Backend", "Node.js + Express"),
         ("Database", "MongoDB"),
         ("Handwriting AI", "PyTorch + TrOCR (Hugging Face)"),
         ("Grading AI", "Google Gemini"),
         ("Model training", "Google Colab (T4 GPU)")]
for i, (h, b) in enumerate(stack):
    r, c = divmod(i, 3)
    x, y = 0.6 + c * 4.1, 1.75 + r * 2.5
    card(s, x, y, 3.93, 2.2, fill=TINT if i in (3, 4) else LIGHT)
    text(s, x + 0.35, y + 0.4, 3.4, 0.4, h.upper(), size=13, bold=True, color=ACCENT)
    text(s, x + 0.35, y + 0.9, 3.4, 1.1, b, size=22, bold=True)
notes(s, "Only the main technologies. The application is MERN; the handwriting model runs as a small Python service "
         "because PyTorch is needed. Training used the free Colab GPU with public data only.")


# ============================================================================================ 8-9 end-to-end workflow
def flow(s, first, steps):
    """Five step cards joined by arrows. steps: (title, where, [three short points])."""
    for i, (h, where, pts) in enumerate(steps):
        k = first + i
        x = 0.6 + i * 2.48
        card(s, x, 1.85, 2.2, 4.1, fill=TINT if k in (5, 6) else LIGHT, bar=False)
        rect(s, x, 1.85, 2.2, 0.06, fill=NAVY if k == 10 else ACCENT)
        num(s, x + 0.2, 2.1, 0.5, str(k), fill=NAVY if k == 10 else ACCENT, size=13)
        text(s, x + 0.2, 2.72, 1.9, 0.75, h, size=16, bold=True)
        text(s, x + 0.2, 3.45, 1.9, 0.3, where.upper(), size=10, bold=True, color=ACCENT)
        bullets(s, x + 0.12, 3.85, 2.02, 2.05, pts, size=13.5, gap=7)
        if i < 4:
            a = rect(s, x + 2.24, 3.75, 0.2, 0.3, fill=ACCENT, shape=MSO_SHAPE.RIGHT_ARROW)


s = new("End-to-end workflow (1/2)", "From teacher login to line images")
flow(s, 1, [
    ("Teacher login", "Express + MongoDB", ["Password checked with bcrypt", "JWT in an HttpOnly cookie",
                                            "Owner check on every request"]),
    ("Create assessment", "Gemini + teacher", ["Upload question paper and answer key", "Gemini drafts questions, marks, rubric",
                                               "Teacher checks, then saves"]),
    ("Upload answer sheets", "Express API", ["One PDF per student", "Type, size, pages and duplicates checked",
                                             "Stored privately; one job per paper"]),
    ("Background worker", "Node.js + MongoDB", ["Claims a job atomically", "5-min lease, renewed every 30 s",
                                                "Sends the PDF to the Python service"]),
    ("Line segmentation", "Python service", ["PyMuPDF renders; OpenCV cleans pages", "RapidOCR (PP-OCRv4) locates text",
                                             "Two-pass ink grouping; coverage < 0.85 flagged"])])
text(s, 8.6, 6.25, 4.13, 0.4, "continued on the next slide  →", size=12, color=GREY, align=PP_ALIGN.RIGHT)
notes(s, "1. The teacher signs in; the password is checked with bcrypt and a JWT is stored in an HttpOnly cookie "
         "(gw_session). Every protected request is checked, so one teacher cannot see another's papers. "
         "2. The teacher uploads the question paper and answer key; Gemini drafts the questions, model answers, marks "
         "and criteria, but nothing is saved until the teacher has checked and edited it. "
         "3. Answer sheets are uploaded, usually one PDF per student. The backend checks the real file type, size "
         "(20 MB per file, 60 files per request, 40 pages per paper) and duplicates, stores the original privately "
         "and creates one job per paper. "
         "4. The Node.js worker claims a job atomically with findOneAndUpdate, so two workers never take the same "
         "paper. The 5-minute lease is renewed every 30 seconds; if a worker crashes, another takes over when the "
         "lease expires. "
         "5. In the Python service, PyMuPDF renders pages, OpenCV deskews and cleans them, and RapidOCR's PP-OCRv4 "
         "detector only locates text regions; it is not our recogniser. Two passes assign ink to lines so words and "
         "punctuation are not lost. Each line keeps its page and box. If less than 85% of the ink is captured, the "
         "page gets a WRITING_NOT_READ warning.")

s = new("End-to-end workflow (2/2)", "From recognised text to teacher-approved marks")
flow(s, 6, [
    ("Read handwriting", "TrOCR (our model)", ["Encoder reads the image; decoder writes text",
                                               "Base re-reads if confidence < 0.8", "Below 0.15 → [illegible]"]),
    ("Map answers", "Node.js worker", ["Written markers first (Q1)", "Then question text, headings, numbering",
                                       "Inferred or unmatched → flagged"]),
    ("Grade with Gemini", "Gemini, text only", ["Question, model answer, rubric + student text",
                                                "Each criterion judged → partial marks", "Explanation + quoted evidence"]),
    ("Verify in code", "Express + Zod", ["Criteria, bounds, 0.5-mark steps", "Total computed by the backend",
                                         "Quotes checked; two runs compared"]),
    ("Review and decide", "Teacher", ["Required / Recommended / Routine", "Approve, edit, reject or correct text",
                                      "Audit log; CSV of approved marks"])])
rect(s, 0.6, 6.15, 12.13, 0.6, fill=NAVY)
text(s, 0.6, 6.15, 12.13, 0.6, "It does not replace the teacher: it automates transcription, rubric-based evaluation "
     "and evidence; the final decision stays human.", size=15, bold=True, color=WHITE, align=PP_ALIGN.CENTER,
     anchor=MSO_ANCHOR.MIDDLE)
notes(s, "6. TrOCR, a transformer OCR model: a vision encoder reads the line image and a text decoder writes the text "
         "token by token. The small model reads every line; if its calibrated confidence is below 0.8 the base model "
         "re-reads it and the more confident reading is kept. Below 0.15 the grader sees [illegible] instead of a guess. "
         "7. Lines are grouped into answers: explicit markers such as Q1 or Ans 3 first, then the question text, "
         "headings and numbering. Unmatched writing is kept and flagged; inferred matches are flagged too. "
         "8. Gemini receives the question, model answer, rubric, grading notes and the recognised answer, judges each "
         "criterion separately so partial marks are possible, explains its marks and quotes the student as evidence. "
         "9. We do not trust the output blindly: Zod checks every criterion is present, marks are in range and in "
         "half-mark steps; the backend computes the total; every quote is checked against the answer with "
         "Levenshtein fuzzy matching; each answer is graded twice (temperature 0 and 0.7) and the difference is a "
         "signal. 10. The answer is routed to Required, Recommended or Routine review; even routine needs a teacher "
         "decision. The teacher sees the page, transcription, marks, explanation, evidence and reasons, and approves, "
         "edits, rejects or corrects the text (only that question is re-graded). Every decision is audited; results "
         "and CSV use approved marks only.")

# ============================================================================================ 10 recogniser
s = new("Core research: our own handwriting recogniser", "TrOCR fine-tuned on phone photos, made robust with WiSE-FT, run as a cascade")
blocks = [("TrOCR", "A transformer: an image encoder reads the line image; a text decoder writes the text. Small (62 M) and base (334 M) models."),
          ("Fine-tuning on GNHK", "5,401 phone-photo handwriting lines, 8 epochs on a free T4 GPU."),
          ("WiSE-FT", "Fine-tuning hurt on unseen writers. Averaging the weights fixes it with no extra training:"),
          ("Cascade + calibration", "The small model reads every line; the base model re-reads lines with calibrated confidence below 0.8.")]
for i, (h, b) in enumerate(blocks):
    x = 0.6 + i * 3.08
    card(s, x, 1.95, 2.9, 4.55, fill=TINT if i == 2 else LIGHT)
    num(s, x + 0.28, 2.18, 0.55, str(i + 1))
    text(s, x + 0.28, 2.9, 2.45, 0.5, h, size=18, bold=True)
    text(s, x + 0.28, 3.45, 2.45, 2.0, b, size=14, color=GREY)
text(s, 6.92, 5.05, 2.55, 1.3, [[("θ = (1 − α)·θ", {}), ("pre", {"size": 11}), (" + α·θ", {}), ("ft", {"size": 11})],
                               [("α = 0.75, chosen on validation data", {"size": 12, "color": GREY, "bold": False})]],
     size=16, color=NAVY, bold=True)
notes(s, "Why our own model: student handwriting stays on our server, reading accuracy can be measured line by line, "
         "and the model does not silently correct student spelling. θ_pre are the pretrained weights, θ_ft the "
         "fine-tuned weights. Datasets: GNHK (CC BY 4.0) for training and test; CVL for 283 writers never used in "
         "training or model choice. The cascade gives base-model accuracy at about two-thirds of its cost.")

# ============================================================================================ 11 results chart
s = new("Results: reading accuracy on held-out tests", "Character error rate (CER): lower is better")
cd = CategoryChartData()
cd.categories = ["Pretrained small", "Pretrained base", "Fine-tuned small", "Fine-tuned base", "WiSE-FT small",
                 "WiSE-FT base", "Deployed cascade"]
cd.add_series("GNHK test (phone photos)", (36.1, 31.8, 14.2, 13.2, 14.1, 12.1, 11.9))
cd.add_series("CVL test (283 unseen writers)", (7.8, 6.6, 12.7, 11.0, 9.6, 7.9, 8.1))
ch = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.6), Inches(1.8), Inches(8.5), Inches(5.05), cd).chart
ch.has_legend = True
ch.legend.position = XL_LEGEND_POSITION.TOP
ch.legend.include_in_layout = False
ch.legend.font.size = Pt(12)
ch.legend.font.color.rgb = NAVY
for ser, col in zip(ch.plots[0].series, (NAVY, ACCENT)):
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
dl.font.color.rgb = NAVY
va = ch.value_axis
va.maximum_scale = 40
va.has_major_gridlines = True
va.major_gridlines.format.line.color.rgb = RGBColor(0xE6, 0xE8, 0xEC)
va.tick_labels.font.size = Pt(11)
va.tick_labels.font.color.rgb = GREY
va.format.line.fill.background()
ca = ch.category_axis
ca.tick_labels.font.size = Pt(11)
ca.tick_labels.font.color.rgb = NAVY
ca.format.line.color.rgb = RULE
for i, (big, lab) in enumerate([("11.9%", "deployed cascade on GNHK test, down from 36.1% for the off-the-shelf model"),
                                ("8.1%", "on 283 unseen CVL writers; plain fine-tuning had made it worse (12.7% / 11.0%)")]):
    y = 1.95 + i * 2.45
    card(s, 9.4, y, 3.33, 2.2, fill=TINT if i == 0 else LIGHT)
    text(s, 9.65, y + 0.15, 3.0, 0.8, [[(big, {"bold": True, "size": 40, "color": ACCENT if i == 0 else NAVY})]])
    text(s, 9.65, y + 1.0, 2.95, 1.15, lab, size=13.5, color=GREY)
notes(s, "GNHK test: 1,906 lines, strict CER. CVL test: 566 lines from 283 writers, content CER. Every model choice "
         "was made on validation data; each test set was run once.")

# ============================================================================================ 12 WiSE-FT
s = new("Key finding: fine-tuning over-specialises, WiSE-FT fixes it", "Our main research result")
picture(s, "wise_path_simple.png", 0.6, 1.8, h=5.05)
bullets(s, 8.85, 1.95, 3.9, 4.9, [
    [("Fine-tuning ", {"bold": True}), ("cut GNHK error sharply but made both models worse on unseen writers.", {})],
    [("WiSE-FT ", {"bold": True}), ("(weight averaging, no extra training) removes most of that loss.", {})],
    [("No cost on GNHK: ", {"bold": True}), ("it also improved there.", {})]],
        size=16, gap=16)
notes(s, "If asked for numbers: fine-tuning cut GNHK error by 19 to 22 points; WiSE-FT improved the base model by "
         "3.0 CER points on unseen writers (95% interval 2.6 to 3.5) and by 1.05 points on GNHK (0.71 to 1.45). "
         "The WiSE-FT paper tested only image classifiers; we measured it on an encoder-decoder handwriting model. "
         "The result is from one training seed.")

# ============================================================================================ 13 gaps -> solutions
s = new("Research gaps and our solutions")
table(s, 0.6, 1.5, 12.13, [0.75, 3.35, 8.03], ["", "Research gap", "What we built"], [
    ["G1", "Reading and judging mixed", "Reading and grading are separate, stored stages; page error split into line finding and reading"],
    ["G2", "Clean benchmarks only", "Tested on phone photos, 283 unseen writers and full pages"],
    ["G3", "Robust fine-tuning untested for text", "WiSE-FT applied to handwriting: −3.0 CER points on unseen writers"],
    ["G4", "Untrustworthy confidence", "Calibrated line confidence (error 0.217 → 0.033); doubtful lines go to the teacher"],
    ["G5", "Teacher authority optional", "No mark is final without the teacher; every action recorded in an audit log"],
    ["G6", "Explanations unchecked", "Every quoted piece of evidence is checked against the student's answer"],
    ["G7", "Data leaves the institution", "Our own recogniser on our own server; only typed text goes to the AI grader"],
    ["G8", "Weak evaluation", "Choices made on validation data; test sets run once; confidence intervals reported"]],
      row_h=0.6, size=14)
notes(s, "G4 numbers: expected calibration error of the deployed model on GNHK test, before and after calibration; "
         "the flag catches 90.5% of badly wrong GNHK lines (93.5% on CVL). G6: 37 of 37 evidence quotes were found "
         "verbatim in the answers tested. G1, G2, G3, G4 and G6 are measured; G5, G7 and G8 are built into the "
         "application and covered by automated tests.")

# ============================================================================================ 14 applications
s = new("Applications")
apps = [("Schools and colleges", "First-pass marking of handwritten unit tests, internal exams and assignments"),
        ("University exam cells", "Helps examiners through large semester batches; each mark still approved by the examiner"),
        ("Re-evaluation", "Scan, marks, quoted evidence and audit trail side by side make re-checks fast and transparent"),
        ("Coaching and mock tests", "Quicker, criterion-level feedback on practice papers"),
        ("Privacy-sensitive institutions", "Handwriting is read on the institution's own server; scans never leave it"),
        ("Digitised answer scripts", "Searchable transcriptions linked to the page and line they came from")]
for i, (h, b) in enumerate(apps):
    r, c = divmod(i, 3)
    x, y = 0.6 + c * 4.1, 1.7 + r * 2.5
    card(s, x, y, 3.93, 2.1)
    text(s, x + 0.35, y + 0.3, 3.4, 0.5, h, size=18, bold=True)
    text(s, x + 0.35, y + 0.9, 3.4, 1.4, b, size=14.5, color=GREY)
notes(s, "These are intended uses of the system as built; none of them has been trialled in an institution yet.")

# ============================================================================================ 15 future work
s = new("Future work")
fw = [("Our own students' handwriting", "Verify a sample of lines per writer, measure accuracy, then fine-tune on it"),
      ("Teacher agreement study", "Compare AI suggestions with teacher marks; tune review thresholds on real decisions"),
      ("Online deployment on a GPU", "Reading measured 60× faster on a T4 GPU than on a laptop CPU"),
      ("Better line finding", "The largest remaining source of full-page reading error"),
      ("Indian-language handwriting", "Extend the recogniser to Hindi and Marathi scripts"),
      ("Repeat the WiSE-FT study", "More training seeds to confirm the result")]
for i, (h, b) in enumerate(fw):
    r, c = divmod(i, 2)
    x, y = 0.6 + c * 6.15, 1.55 + r * 1.75
    card(s, x, y, 5.98, 1.55)
    num(s, x + 0.3, y + 0.47, 0.6, str(i + 1))
    text(s, x + 1.15, y + 0.2, 4.65, 0.45, h, size=17, bold=True)
    text(s, x + 1.15, y + 0.68, 4.65, 0.8, b, size=14, color=GREY)
notes(s, "The 60× figure is measured on GNHK test lines: 0.41 lines per second on the laptop CPU vs 24.9 on a T4 in "
         "half precision. Line finding accounts for about 43% of full-page error (16.8% vs 9.6% CER).")

# ============================================================================================ 16 conclusion
s = new("Conclusion")
concl = [("Research", "WiSE-FT measured on a handwriting recogniser: it recovers most of the accuracy plain fine-tuning loses on unseen writers."),
         ("Measured trust", "We measured where page errors come from and how rarely unflagged lines are badly wrong, so doubtful cases reach the teacher."),
         ("A working system", "A complete MERN application: from uploaded scans to teacher-approved marks, audit trail and CSV export.")]
for i, (h, b) in enumerate(concl):
    x = 0.6 + i * 4.1
    card(s, x, 1.6, 3.93, 3.6)
    num(s, x + 0.35, 1.9, 0.6, str(i + 1))
    text(s, x + 0.35, 2.7, 3.35, 0.5, h, size=20, bold=True)
    text(s, x + 0.35, 3.3, 3.35, 1.8, b, size=15, color=GREY)
rect(s, 0.6, 5.5, 12.13, 1.2, fill=NAVY)
text(s, 0.9, 5.5, 11.6, 1.2, "Teachers get evidence-backed mark suggestions and a review queue for doubtful cases, "
     "while every final mark stays a human decision.", size=18, color=WHITE, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)
notes(s, "Separate the research contribution (WiSE-FT and the trust measurements) from the engineering integration "
         "(the full teacher-in-the-loop application). Unflagged lines badly wrong: 2.2% on GNHK, 0.8% on CVL.")

# ============================================================================================ 17 thank you
s = new(dark=True)
rect(s, 0, 0, 0.18, 7.5, fill=ACCENT)
text(s, 0.6, 2.6, 12.1, 1.5, [[("Thank you", {"bold": True})]], size=60, color=WHITE, align=PP_ALIGN.CENTER,
     anchor=MSO_ANCHOR.MIDDLE)
rect(s, 6.27, 4.2, 0.8, 0.05, fill=ACCENT)

prs.core_properties.title = PROJECT
prs.core_properties.author = "Jaydeep Kamble, Sakshi Kore"
prs.save(OUT)
print("wrote", OUT, len(prs.slides), "slides")
