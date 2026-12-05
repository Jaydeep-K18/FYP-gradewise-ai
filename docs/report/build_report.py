"""Builds docs/GradeWise_AI_Project_Report.pdf from the figures in docs/report/figures/.

Every number in this report is a measured result recorded in docs/ or htr/results/; estimates are labelled.
Run:  python docs/report/figures.py && python docs/report/build_report.py
"""
from __future__ import annotations

import os
from pathlib import Path

import matplotlib
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (CondPageBreak, Image, KeepTogether, ListFlowable, ListItem, PageBreak,
                                Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

HERE = Path(__file__).resolve().parent
FIG = HERE / "figures"
OUT = HERE.parent / "GradeWise_AI_Project_Report.pdf"

TTF = Path(matplotlib.__file__).parent / "mpl-data" / "fonts" / "ttf"
for name, file in [("DV", "DejaVuSans.ttf"), ("DV-B", "DejaVuSans-Bold.ttf"), ("DV-I", "DejaVuSans-Oblique.ttf"),
                   ("DV-BI", "DejaVuSans-BoldOblique.ttf"), ("DVM", "DejaVuSansMono.ttf")]:
    pdfmetrics.registerFont(TTFont(name, str(TTF / file)))
pdfmetrics.registerFontFamily("DV", normal="DV", bold="DV-B", italic="DV-I", boldItalic="DV-BI")

INK = colors.HexColor("#191919")
INK2 = colors.HexColor("#555555")
BLUE = colors.HexColor("#1b64be")
BLUE_T = colors.HexColor("#e3effc")
ORANGE_T = colors.HexColor("#fdeadf")
AQUA_T = colors.HexColor("#dcf5ee")
VIOLET_T = colors.HexColor("#ebe6fb")
RULE = colors.HexColor("#d0d0d0")
HEAD = colors.HexColor("#eef2f7")

ss = {
    "title": ParagraphStyle("title", fontName="DV-B", fontSize=26, leading=32, textColor=INK, alignment=TA_LEFT),
    "subtitle": ParagraphStyle("subtitle", fontName="DV", fontSize=13, leading=18, textColor=INK2),
    "h1": ParagraphStyle("h1", fontName="DV-B", fontSize=16, leading=21, textColor=BLUE, spaceBefore=6, spaceAfter=8),
    "h2": ParagraphStyle("h2", fontName="DV-B", fontSize=12, leading=16, textColor=INK, spaceBefore=10, spaceAfter=4),
    "h3": ParagraphStyle("h3", fontName="DV-B", fontSize=10.2, leading=14, textColor=INK, spaceBefore=6, spaceAfter=2),
    "body": ParagraphStyle("body", fontName="DV", fontSize=9.6, leading=14.2, textColor=INK, spaceAfter=5),
    "small": ParagraphStyle("small", fontName="DV", fontSize=8.2, leading=11, textColor=INK2, spaceAfter=4),
    "cap": ParagraphStyle("cap", fontName="DV-I", fontSize=8.2, leading=11, textColor=INK2, alignment=TA_CENTER,
                          spaceBefore=2, spaceAfter=10),
    "cell": ParagraphStyle("cell", fontName="DV", fontSize=8.2, leading=10.6, textColor=INK),
    "cellb": ParagraphStyle("cellb", fontName="DV-B", fontSize=8.2, leading=10.6, textColor=INK),
    "call": ParagraphStyle("call", fontName="DV", fontSize=9.2, leading=13.4, textColor=INK),
    "toc1": ParagraphStyle("toc1", fontName="DV", fontSize=10, leading=15, leftIndent=8),
    "toc2": ParagraphStyle("toc2", fontName="DV", fontSize=9, leading=13, leftIndent=24, textColor=INK2),
    "q": ParagraphStyle("q", fontName="DV-B", fontSize=9.4, leading=13.4, textColor=INK, spaceBefore=6),
}


class Doc(SimpleDocTemplate):
    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and getattr(f, "_toc", None) is not None:
            self.notify("TOCEntry", (f._toc, f.getPlainText(), self.page))


story: list = []
_sec = [0, 0]


def H1(text):
    _sec[0] += 1
    _sec[1] = 0
    p = Paragraph(f"{_sec[0]}. {text}", ss["h1"])
    p._toc = 0
    story.append(CondPageBreak(60 * mm))
    story.append(p)


def H2(text):
    _sec[1] += 1
    p = Paragraph(f"{_sec[0]}.{_sec[1]} {text}", ss["h2"])
    p._toc = 1
    story.append(CondPageBreak(35 * mm))
    story.append(p)


def H3(text):
    story.append(Paragraph(text, ss["h3"]))


def P(text, style="body"):
    story.append(Paragraph(text, ss[style]))


def BUL(items, style="body"):
    story.append(ListFlowable([ListItem(Paragraph(t, ss[style]), leftIndent=12, value="•") for t in items],
                              bulletType="bullet", start="•", leftIndent=12, bulletFontName="DV", bulletFontSize=8))


def NUM(items):
    story.append(ListFlowable([ListItem(Paragraph(t, ss["body"]), leftIndent=14) for t in items],
                              bulletType="1", leftIndent=14, bulletFontName="DV", bulletFontSize=9))


def CALL(title, text, tint=BLUE_T):
    t = Table([[Paragraph(f"<b>{title}</b><br/>{text}", ss["call"])]], colWidths=[170 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), tint), ("BOX", (0, 0), (-1, -1), 0, tint),
                           ("LEFTPADDING", (0, 0), (-1, -1), 9), ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                           ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
    story.append(Spacer(1, 3))
    story.append(t)
    story.append(Spacer(1, 7))


def TBL(rows, widths, head=True, bold_last=False, zebra=True):
    data = [[Paragraph(str(c), ss["cellb"] if (head and i == 0) or (bold_last and i == len(rows) - 1) else ss["cell"])
             for c in r] for i, r in enumerate(rows)]
    t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1 if head else 0)
    st = [("GRID", (0, 0), (-1, -1), 0.4, RULE), ("VALIGN", (0, 0), (-1, -1), "TOP"),
          ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
          ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    if head:
        st.append(("BACKGROUND", (0, 0), (-1, 0), HEAD))
    if zebra:
        for i in range(2 if head else 1, len(rows), 2):
            st.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#fafafa")))
    t.setStyle(TableStyle(st))
    story.append(t)
    story.append(Spacer(1, 8))


def FIGURE(name, caption, width_mm=170):
    from PIL import Image as PILImage
    path = FIG / f"{name}.png"
    w, h = PILImage.open(path).size
    img = Image(str(path), width=width_mm * mm, height=width_mm * mm * h / w)
    story.append(KeepTogether([img, Paragraph(caption, ss["cap"])]))


def page_deco(canvas, doc):
    canvas.saveState()
    if doc.page > 1:
        canvas.setFont("DV", 7.5)
        canvas.setFillColor(INK2)
        canvas.drawString(20 * mm, 287 * mm, "GradeWise AI — Project Report")
        canvas.drawRightString(190 * mm, 287 * mm, "December 2026")
        canvas.setStrokeColor(RULE)
        canvas.line(20 * mm, 285.5 * mm, 190 * mm, 285.5 * mm)
        canvas.drawCentredString(105 * mm, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


# =====================================================================================================
# Title page
story += [Spacer(1, 40 * mm),
          Paragraph("GradeWise AI", ss["title"]),
          Spacer(1, 4),
          Paragraph("An AI-assisted, teacher-in-the-loop marking assistant for handwritten answer sheets, "
                    "built around our own fine-tuned handwriting recogniser", ss["subtitle"]),
          Spacer(1, 14 * mm)]
cover = Table([[Paragraph("<b>Final-year engineering project — detailed project report</b><br/>"
                          "What the project is, why it was built, how it works, how it was built in phases, "
                          "the technology used, what was measured, and how it improves on published work.",
                          ss["call"])]], colWidths=[170 * mm])
cover.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), BLUE_T), ("LEFTPADDING", (0, 0), (-1, -1), 10),
                           ("TOPPADDING", (0, 0), (-1, -1), 9), ("BOTTOMPADDING", (0, 0), (-1, -1), 9)]))
story += [cover, Spacer(1, 10 * mm)]
story.append(Paragraph(
    "<b>Status as of 5 December 2026.</b> The application runs end to end on the project machine: assessment "
    "creation, upload of scanned papers, reading by our own handwriting model, rubric-based AI grading, "
    "review routing, teacher decisions with an audit trail, and CSV export. Online deployment and the "
    "accuracy measurement on the project's own students are not done yet (Section 14).", ss["body"]))
story.append(Spacer(1, 4))
story.append(Paragraph(
    "<b>Honesty rule used throughout.</b> Every number is a measured result from the project's saved "
    "experiment files. Projections are labelled <i>estimate</i>. Combining existing components is not "
    "claimed as research novelty; Section 5 separates the research contribution from the engineering.",
    ss["body"]))
story.append(PageBreak())

story.append(Paragraph("Contents", ss["h1"]))
toc = TableOfContents()
toc.levelStyles = [ss["toc1"], ss["toc2"]]
toc.dotsMinLevel = 0
story.append(toc)
story.append(PageBreak())

# =====================================================================================================
H1("Executive summary")
P("Teachers spend many hours marking handwritten examination scripts. AI grading tools published in the last "
  "two years can suggest marks, but they send the scanned scripts to outside AI services, never measure how "
  "well the handwriting was read, give confidence scores that nobody has checked, and allow marks to become "
  "final without a teacher. <b>GradeWise AI</b> is a full-stack web application that keeps the speed benefit "
  "of AI marking while fixing those weaknesses.")
H3("What the system does, in one paragraph")
P("A teacher creates an assessment by uploading the question paper and the answer key; the system drafts the "
  "questions, maximum marks and marking points, and the teacher checks and saves them. The teacher then "
  "uploads the students' scanned answer sheets (PDF or photos). <b>Our own handwriting recogniser</b>, running "
  "on our own server, finds every written line and reads it, with a calibrated confidence for each line. The "
  "system locates each question's answer, and an AI model (Google Gemini) grades only the <b>typed text</b> "
  "against the teacher's rubric, quoting the student's words as evidence. Code then checks the AI: every "
  "quote must really appear in the answer, marks are clamped to the rubric, totals are computed in code, and "
  "two grading runs are compared. Each answer is routed to <b>Required</b>, <b>Recommended</b> or "
  "<b>Routine</b> review with plain-language reasons. The teacher sees the original scan beside the "
  "suggestion and approves, edits or rejects every mark. Only teacher-approved marks are exported.")
H3("Main results (measured)")
TBL([["What was measured", "Result"],
     ["Reading accuracy, phone-photo handwriting (GNHK test, 1,906 lines)",
      "Character error rate 36.1% for the off-the-shelf TrOCR-small model → <b>11.9%</b> for our deployed cascade"],
     ["Reading accuracy, 283 writers never seen in training (CVL test, 566 lines)",
      "Plain fine-tuning made it <i>worse</i> (7.8% → 12.7%); WiSE-FT brought it back to 9.6% (small) and "
      "7.9% (base); deployed cascade <b>8.1%</b>"],
     ["Full pages including line finding (60 GNHK test pages)", "16.8% CER (previous version 19.65%)"],
     ["Can a teacher trust a line that is <i>not</i> flagged?",
      "Only 2.2% (GNHK) and 0.8% (CVL) of unflagged lines are badly wrong; the flag catches over 90% of badly wrong lines"],
     ["Evidence checking", "37 of 37 AI quotes verified on typed Hindi, Marathi, Gujarati and English answers"],
     ["Reading speed", "0.41 lines/s on the laptop CPU; <b>24.9 lines/s</b> on a free Colab T4 GPU in half "
      "precision (same accuracy: 11.89% vs 11.94% CER)"],
     ["Automated tests", "server 94, client 56, handwriting package 29 — all passing (Section 13)"]],
    [78, 92])
H3("What is new compared with published work")
P("The literature survey of six key papers found eight gaps (G1–G8, Section 4). GradeWise AI addresses each "
  "one with working code, and measures most of them. The honest <b>research contribution</b> is narrower: "
  "(1) a measurement of WiSE-FT robust fine-tuning on a handwriting recogniser, which the reviewed literature does not report, showing it "
  "removes most of the accuracy lost on unseen writers without extra training; and (2) measured trust in the "
  "reading stage — how much page error comes from line finding versus reading, how often unflagged lines are "
  "wrong, and the finding that calibration fitted on one handwriting source is over-confident on another. "
  "Everything else is careful engineering integration, and is described as such.")

# =====================================================================================================
H1("Why we did this project")
H2("The problem")
P("Marking descriptive, handwritten answers is slow, repetitive and tiring, and tired marking is less "
  "consistent. A teacher with five classes of forty students and a ten-question paper makes about two "
  "thousand marking judgements per examination. Most of that time goes into reading handwriting and comparing "
  "each answer with the marking scheme — exactly the part software can help with.")
H2("Why existing AI graders are not enough")
P("Recent studies show that large language models can suggest reasonable marks for handwritten answers "
  "(Section 3). But when we read them closely, four problems kept appearing:")
BUL(["<b>Reading and judging are mixed together.</b> When an AI mark is wrong, nobody can tell whether the "
     "handwriting was misread or the answer was misjudged, because no grading study measures reading accuracy.",
     "<b>Confidence scores are not trustworthy.</b> They are taken from how much repeated AI runs disagree, which "
     "misses a page that is misread the same way every time. In one study the confident group was still wrong "
     "about one time in four.",
     "<b>The teacher is optional.</b> Several systems propose letting the AI finalise its most confident marks "
     "with no human check, and none keeps an audit trail of who approved each mark.",
     "<b>Student scans leave the institution.</b> Every system sends the scanned scripts to an outside AI "
     "service (OpenAI, Mathpix or an unnamed provider)."])
CALL("In plain words",
     "We wanted the speed of AI marking without its blind spots: know exactly how well the handwriting was read, "
     "say honestly when the system is unsure, keep student handwriting on our own machines, and never let a mark "
     "become final unless a teacher approved it.")
H2("Project objective")
P("Reduce the teacher's marking workload while improving speed, consistency and transparency — without "
  "removing human judgement. The AI suggests; the teacher decides.")

# =====================================================================================================
H1("Prior work: what the literature does")
P("Our literature survey (<i>GradeWise_Literature_Survey.pdf</i>, 16 pages) reviewed six papers chosen to "
  "cover each stage of the pipeline: two model papers (reading handwriting, and robust fine-tuning) and four "
  "AI-grading systems for handwritten exams.")
TBL([["#", "Paper", "Stage", "Data", "Key result", "Main weakness"],
     ["1", "TrOCR, Li et al., AAAI 2023 [1]", "Reading single lines", "IAM, 2,915 test lines",
      "CER 3.42% (base), 2.89% (large)", "One clean scanned benchmark; pre-cut lines; no confidence"],
     ["2", "WiSE-FT, Wortsman et al., CVPR 2022 [2]", "Robust fine-tuning", "CLIP on ImageNet + 5 shifted sets",
      "Shifted-data accuracy 68.6% → 76.9% vs standard fine-tuning", "Image classification only; best α picked on test sets"],
     ["3", "Kortemeyer et al., PRPER 2024 [3]", "Transcribe and grade", "252 students, thermodynamics, ETH Zurich",
      "R² 0.43–0.58 against teaching assistants", "Reading error not measured; confidence blind to misreading"],
     ["4", "Liu et al., arXiv 2024 [4]", "Transcribe, grade, filter", "54 students, maths mock exam, ETH",
      "Accuracy 0.59–0.62; filter false positives 7–41%", "Unreadable answers discarded; voluntary, low-stakes exam"],
     ["5", "Caraeni et al., LAK 2025 [5]", "Grade directly from image", "18 students, probability exam, US",
      "46.7% exact; mean error 7.66% of marks", "Tiny sample, one grader, reading and judging mixed"],
     ["6", "Pensieve Grader, Yang et al., arXiv 2025 [6]", "Full platform", "300,000+ responses, 20+ institutions",
      "95.4% on high-confidence grades; 65% time saved", "Vendor self-evaluation; models unnamed; review optional"]],
    [6, 33, 22, 30, 38, 41])
H2("What each grading system does about trust")
TBL([["System", "Reading accuracy measured separately", "Confidence score", "Confidence calibrated",
      "Teacher must decide every mark", "AI evidence checked", "Scans stay on own machine"],
     ["Kortemeyer et al. [3]", "No", "Yes (spread of 10 runs)", "No", "No", "No", "Partly (pseudonyms; Swiss cloud)"],
     ["Liu et al. [4]", "No (failures discarded)", "Yes (spread of 5 runs)", "No", "No (83% auto-accepted)", "No", "No"],
     ["Caraeni et al. [5]", "No", "No", "No", "No", "No", "No"],
     ["Pensieve Grader [6]", "No", "Yes (high/medium/low)", "Not described", "Optional", "Not described", "Not stated"],
     ["<b>GradeWise AI (ours)</b>", "<b>Yes</b> (CER on three test sets)", "<b>Yes</b> (per line and per answer)",
      "<b>Yes</b> (reading confidence)", "<b>Yes</b> (enforced in code)", "<b>Yes</b> (quotes verified)",
      "<b>Yes</b> (only typed text leaves)"]],
    [30, 25, 24, 21, 24, 21, 25])
P("Source: the team's literature survey §8, which also lists the verified bibliographic details (Section 18).",
  "small")

# =====================================================================================================
H1("Research gaps and how GradeWise AI fills them")
P("The survey found eight gaps. G1–G4 are technical; G5–G8 concern trust, privacy and the quality of "
  "evidence. The table states, for each, what the system does and how far it is proven. "
  "<b>Implemented</b> = in the code with automated tests; <b>Measured</b> = an experiment with saved results.")
TBL([["Gap in prior work", "What GradeWise AI does", "Status and evidence"],
     ["<b>G1. Reading and judging are mixed.</b> No grading study reports a transcription error rate [3]–[6].",
      "Reading and grading are separate, stored stages. Every line keeps its text, its box on the scan, its "
      "confidence and the model that read it. Page error is split into line finding vs reading. The teacher "
      "can correct the text and get a fresh suggestion; the machine reading is kept.",
      "Implemented + measured. Line finding causes about 43% of page error (16.8% vs 9.6% CER on the same 601 lines)."],
     ["<b>G2. Handwriting models proven only on clean benchmarks</b> [1].",
      "Our own TrOCR cascade, fine-tuned on GNHK phone photos, tested on 283 unseen CVL writers and on 60 full "
      "pages including line finding.",
      "Measured. Own students: in progress (5,497 lines loaded, none verified yet)."],
     ["<b>G3. Robust fine-tuning untested for text recognition</b> [2].",
      "WiSE-FT applied to an encoder–decoder handwriting model; α chosen on validation only; the full α curve "
      "published.",
      "Measured (one seed). CVL CER −3.0 points [−3.5, −2.6]; GNHK −1.05 [−1.45, −0.71] for the base model."],
     ["<b>G4. Confidence is not trustworthy</b> [3], [4], [6].",
      "Line confidence is calibrated; doubtful lines are re-read by the larger model; an answer with any doubtful "
      "line is never Routine; marks resting on a doubtful line require review.",
      "Implemented + measured. Unflagged lines badly wrong: 2.2% / 0.8%. Calibration does not transfer: ECE 0.066 "
      "(GNHK) vs 0.213 (CVL)."],
     ["<b>G5. Teacher authority is optional</b> [3], [4], [6].",
      "No mark is final without a signed-in teacher's approve, edit or reject, enforced in code. Every decision, "
      "correction and reopen is audited. Exports contain approved marks only. No “trust the AI” mode.",
      "Implemented (integration tests)."],
     ["<b>G6. AI explanations are not checked.</b>",
      "Every evidence quote is checked against the student's text; unverifiable quotes are flagged. Marks clamped "
      "per criterion; totals computed in code; two grading runs compared. Works in Devanagari and Gujarati.",
      "Implemented + measured. 37/37 quotes verified on typed Hindi, Marathi, Gujarati and English answers."],
     ["<b>G7. Student data leaves the institution</b> [3]–[6].",
      "Handwriting is read by our own model on our own server; only typed text goes to the grading model.",
      "Implemented. Gemini vision kept only as an opt-in, labelled baseline."],
     ["<b>G8. Weak evaluation practice</b> [2]–[6].",
      "Model choices on validation only; test sets used once; bootstrap confidence intervals; an unseen-writer "
      "test set; exact model version, prompt version and temperature stored with every grading run.",
      "Implemented + measured."]],
    [44, 72, 54])
CALL("How to say it to a professor",
     "“Existing AI graders measure the final mark but never the reading step, so they cannot say whether an error "
     "came from bad handwriting recognition or bad judgement, and their confidence is uncalibrated. We built and "
     "measured our own handwriting recogniser, calibrated its confidence, tested it on writers it had never seen, "
     "showed that WiSE-FT fixes the accuracy that fine-tuning loses on those writers, and built a system in which "
     "the teacher must approve every mark and only typed text ever leaves our server.”", AQUA_T)

# =====================================================================================================
H1("What exactly is our contribution")
H2("Research contribution (measured)")
NUM(["<b>Robust fine-tuning for handwriting recognition (G3).</b> Fine-tuning TrOCR on phone-photo handwriting "
     "(GNHK) cut in-domain error sharply but made both model sizes significantly <i>worse</i> on 283 unseen "
     "writers from another dataset (CVL): +4.9 points (small) and +4.3 points (base). WiSE-FT weight "
     "interpolation between the pretrained and fine-tuned weights removes most of that regression with no extra "
     "training and no in-domain loss. Measured on two test sets with bootstrap confidence intervals; one seed.",
     "<b>Measured trust in the reading stage (G1, G4).</b> (a) About 43% of full-page error comes from line "
     "finding, not from reading. (b) Lines the system does not flag are rarely badly wrong (2.2% GNHK, 0.8% CVL). "
     "(c) Calibration fitted on one handwriting source is over-confident on another (ECE 0.066 vs 0.213), so the "
     "app describes confidence as a guide, not a probability."])
H2("Engineering contribution (an integration, not a research claim)")
BUL(["Calibrated line confidence feeds review routing; marks that rest on doubtful lines always require review.",
     "Evidence quotes are verified in any script, so an AI explanation that refers to words the student did not "
     "write is caught.",
     "The teacher can correct the transcript; the machine reading is kept and the change audited.",
     "No mark is final without the teacher; every decision is logged.",
     "Student handwriting never leaves our server."])
P("We do <b>not</b> claim that GradeWise AI grades more accurately or more fairly than teachers: no teacher-marked "
  "agreement study has been run yet (Section 14).")

# =====================================================================================================
H1("How the system works — functional walkthrough")
P("This is what a teacher does in the application, screen by screen.")
TBL([["#", "Screen", "What happens"],
     ["1", "Sign in", "Teacher accounts with hashed passwords and a secure session cookie. Every record is "
      "scoped to its owner; another teacher's papers return “not found”."],
     ["2", "Dashboard", "Assessments, papers in progress, pending reviews, and a card showing both handwriting "
      "models and every measured evaluation, including unseen writers. A warning appears if no worker is online."],
     ["3", "New assessment", "Upload the question paper and the answer key (PDF or photo). The AI drafts "
      "questions, maximum marks and marking points. Code checks the draft: marks that neither document states "
      "stay empty for the teacher, marking points that do not add up are flagged (never rescaled), splits the "
      "AI proposed itself are labelled “suggested”. Nothing is saved until the teacher presses <b>Create assessment</b>."],
     ["4", "Upload answer sheets", "Many PDFs or image sets at once, one student per paper. Files are checked by "
      "content (not just extension), size and page count; duplicates are detected by SHA-256 hash; originals "
      "are stored privately. Processing runs in the background."],
     ["5", "Batch progress", "Live status per paper (queued, reading page n of m, grading, needs review, "
      "failed with a readable reason, retry button)."],
     ["6", "Review inbox", "All answers waiting for a decision, Required first, with the reasons."],
     ["7", "Review workspace", "Left: the original scan with each read line outlined, its confidence and the "
      "model that read it. Right: the suggested marks per marking point, the quoted evidence (verified or not), "
      "the explanation, the review level and reasons, and the AI model version used. Actions: approve, edit "
      "marks (per marking point), or reject and enter own marks. The teacher can also correct the answer text; "
      "that one question is re-graded and the change audited."],
     ["8", "Results", "Totals from teacher-approved marks only; a paper is final only when every question has a "
      "decision. CSV export (formula-injection safe, with a byte-order mark for Indic scripts)."],
     ["9", "Handwriting data", "The annotation workspace for the research dataset: contributors' lines with model "
      "drafts, consent per writer, verbatim transcription with history, and immutable training releases."]],
    [9, 31, 130])
H2("Review levels and reasons")
P("Every answer gets one level. The thresholds are named constants and are provisional until calibrated against "
  "real teacher decisions.")
TBL([["Level", "Meaning", "Typical reasons (codes in the system)"],
     ["<b>Required</b>", "The teacher must look closely before deciding.",
      "A mark rests on a line the recogniser was unsure about (EVIDENCE_ON_UNCERTAIN_READING); most of the answer "
      "illegible or many low-confidence lines; answer not found; unsupported script; AI output invalid; marks "
      "given without a quote or with no quote found in the answer; AI marks outside the rubric (MARKS_ADJUSTED); "
      "large disagreement between grading runs; mock provider"],
     ["<b>Recommended</b>", "Worth a check; something is uncertain.",
      "Some low-confidence lines; writing on the page that was not read (WRITING_NOT_READ); answer located by "
      "inference (QUESTION_MATCH_INFERRED); poor scan quality; some quotes not found; small disagreement between "
      "grading runs; low self-reported AI confidence"],
     ["<b>Routine</b>", "No warning signal. Still needs the teacher's approval.",
      "None. Bulk approval exists only for Routine items and is itself an audited action."]],
    [30, 44, 96])
CALL("Key design rule", "Even a Routine answer is only a suggestion. The code that writes a final mark can only be "
     "reached through a signed-in teacher's action, and it always writes an audit event.", VIOLET_T)

# =====================================================================================================
H1("Workflow of the system (processing pipeline)")
FIGURE("pipeline", "Figure 1. The ten stages from upload to final results. Colours show who does each stage.")
P("Reading the handwriting and grading are <b>separate stages with separately stored outputs</b>, so every error "
  "can be traced to the stage that caused it.")
H3("Stage by stage")
NUM(["<b>Upload.</b> Type checked by the file's magic bytes, size and page limits, PDF opened to count pages, "
     "SHA-256 duplicate check. The original is stored privately and a job is queued; the web request returns "
     "immediately.",
     "<b>Find the lines</b> (htr-service). Pages are rendered (0.1 s per page), deskewed, notebook rules and the "
     "margin line are removed, and text lines are found by a pretrained text detector (PP-OCRv4 via RapidOCR) "
     "followed by our two-pass ink-grouping step, which joins missed words and margin labels to their line.",
     "<b>Read each line.</b> Our fine-tuned TrOCR-small reads every line. Where its calibrated confidence is below "
     "0.8, our fine-tuned TrOCR-base re-reads it and the more confident reading is kept.",
     "<b>Check the reading.</b> Ink coverage per page (share of the writing that ended up in a read line; below "
     "0.85 raises WRITING_NOT_READ), notebook headers such as “Date / Page” removed, and very-low-confidence "
     "lines become <i>[illegible]</i> in the grader's text so no mark can rest on an invented reading.",
     "<b>Locate answers.</b> By written markers (“Q2”, “Ans 3”), copied question text and headings. Matches "
     "made by inference are labelled and routed to review; text before any marker stays unassigned.",
     "<b>Grade against the rubric.</b> Gemini receives the questions, the rubric and the typed answer text — "
     "never the image. It judges each marking point and must quote the student as evidence. Output must match a "
     "strict JSON schema.",
     "<b>Check the grading.</b> Output that misses a marking point is rejected; marks are clamped to each point's "
     "range and half-mark steps; every quote is verified against the transcription; totals are computed in code; "
     "grading runs twice and the spread is recorded. Blank answers get a deterministic 0 without calling the AI.",
     "<b>Route for review</b> (a pure function): Required / Recommended / Routine with stage-labelled reasons.",
     "<b>Teacher decides</b>: approve, edit, reject; optional text correction with one-question re-grade.",
     "<b>Final results</b>: approved marks only, audit trail, CSV export."])
H2("Background processing and reliability")
BUL(["Jobs live in MongoDB; no Redis or message broker is needed at this scale.",
     "A worker claims a job atomically and holds a 5-minute lease it keeps renewing. If the worker dies, the lease "
     "expires and another worker takes the job over.",
     "A unique index allows only one live job per paper, so a double click cannot duplicate work.",
     "Temporary AI failures (rate limits, 5xx, timeouts) are retried with exponential back-off; permanent ones "
     "(bad key, missing file) fail at once with a readable message.",
     "Stages are idempotent: a stored reading is reused on retry (no re-reading), evaluations are upserted per "
     "question, and an evaluation that already has a teacher decision is never overwritten."])

# =====================================================================================================
H1("Architecture and technology stack")
FIGURE("architecture", "Figure 2. System architecture: a MERN modular monolith, a background worker, and our own "
       "handwriting service. Only typed text goes to the external AI.")
H2("Technology stack and why each piece was chosen")
TBL([["Layer", "Technology", "Why"],
     ["Frontend", "React 19, Vite 8, TypeScript, Tailwind CSS 4, TanStack Query 5, React Router 7, react-pdf, "
      "lucide icons", "Required MERN stack; typed components; server state cached and refreshed by TanStack Query; "
      "react-pdf shows the original scan with page navigation and zoom."],
     ["Backend API", "Node.js, Express 5, TypeScript", "MERN; one language across the stack; simple, well-known REST."],
     ["Contracts", "zod 4 in a shared workspace", "One schema validates requests on the server, types the client and "
      "validates the AI's structured output."],
     ["Database", "MongoDB with Mongoose 9", "Flexible documents fit rubrics and evaluations; also hosts the job "
      "queue and, optionally, file storage (GridFS)."],
     ["Background work", "Node.js worker + MongoDB job queue", "Long grading must not depend on one HTTP request; "
      "persistent jobs survive restarts."],
     ["Handwriting recognition", "Python, PyTorch, Hugging Face Transformers (TrOCR), FastAPI, OpenCV, RapidOCR "
      "(ONNX Runtime), PyMuPDF", "Training and running a transformer model needs PyTorch; kept as a small "
      "private service so the application itself stays MERN."],
     ["AI grading", "Google Gemini (gemini-3.5-flash-lite, with gemini-3.8-flash as fallback) through a replaceable "
      "provider interface", "Available to the developer; structured JSON output; one class to swap vendors. A "
      "labelled mock provider for development."],
     ["Security", "bcrypt, JWT in an httpOnly cookie, CSRF header check, Helmet + CSP, rate limiting, owner "
      "checks", "Protects student data and teacher accounts."],
     ["Testing", "Vitest, Supertest, mongodb-memory-server, Testing Library, jsdom, pytest",
      "Unit and integration tests for API, pipeline, UI and the HTR package."],
     ["Training hardware", "Google Colab free T4 GPU (public data only)", "No local GPU; free; no student data sent."],
     ["Deployment files", "Docker, docker-compose", "One command to run API, worker, htr-service and MongoDB."]],
    [26, 62, 82])
H2("Code organisation")
TBL([["Workspace", "Role"],
     ["<b>shared/</b>", "zod schemas and types for every request and response. Contracts change here first."],
     ["<b>server/</b>", "Express API, worker, the processing pipeline (htr.ts, grade.ts, routing.ts, text.ts, "
      "process.ts), job queue, storage drivers, AI providers, tests."],
     ["<b>client/</b>", "React app: dashboard, assessment import and editor, upload and progress, review inbox, review "
      "workspace, results, handwriting-data workspace."],
     ["<b>htr/</b>", "Python package: data preparation, training, WiSE-FT, calibration, segmentation, cascade, "
      "evaluation, benchmarks, and the FastAPI htr-service."]],
    [26, 144])
H2("Security boundaries")
BUL(["Passwords hashed with bcrypt; session is a JWT in an httpOnly, SameSite cookie; login is rate-limited.",
     "State-changing requests must carry a custom header that cross-site forms cannot send (CSRF protection).",
     "Every database lookup includes the owner; uploaded papers are never publicly addressable and are streamed "
     "only through an authenticated, owner-checked route.",
     "AI keys live only in server environment variables; logs never contain document contents.",
     "Student text is treated as data: prompts tell the model to ignore instructions written on the paper; CSV "
     "export neutralises spreadsheet formula injection."])

# =====================================================================================================
H1("The handwriting recogniser — the core research")
H2("Why we built our own instead of using an AI vision API")
P("The first version of the reading stage (phase 2) used Gemini's vision model to transcribe scans. That design "
  "sends student handwriting to an outside service, its output cannot be measured line by line, and a vision "
  "language model may silently “correct” what the student wrote. A teacher must see what the student actually "
  "wrote. We therefore trained our own recogniser and kept Gemini vision only as a separately labelled baseline.")
H2("Key concepts in plain words")
TBL([["Concept", "Explanation"],
     ["Handwritten text recognition (HTR)", "Turning an image of handwriting into text. Our model reads one text "
      "line at a time, so pages are first split into lines."],
     ["TrOCR", "A transformer model from Microsoft [1]: an image encoder (a vision transformer that cuts the line "
      "image into small patches) and a text decoder that writes the text one token at a time. We use TrOCR-small "
      "(62 M parameters) and TrOCR-base (334 M)."],
     ["Fine-tuning", "Continuing to train a pretrained model on our kind of data (phone photos of handwriting) so "
      "it adapts to it."],
     ["Character error rate (CER)", "The number of character insertions, deletions and substitutions needed to "
      "turn the model's text into the true text, divided by the true length. 10% CER ≈ one wrong character in ten. "
      "<i>Strict</i> CER counts case and punctuation; <i>content</i> CER ignores them."],
     ["Over-specialisation", "A fine-tuned model gets better on the training kind of data but can lose the general "
      "ability it had, so it does worse on different writers."],
     ["WiSE-FT", "Weight-space ensembling [2]: the final weights are a mix of the pretrained and the fine-tuned "
      "weights, θ = (1 − α)·θ<sub>pretrained</sub> + α·θ<sub>fine-tuned</sub>. No extra training is needed; α is "
      "chosen on validation data."],
     ["Cascade", "A fast model reads everything; only lines it is unsure about are re-read by a slower, more "
      "accurate model. Accuracy of the big model at a fraction of its cost."],
     ["Calibration", "Turning raw model scores into a number that behaves like a probability: of lines with "
      "confidence 0.8, about 80% should be right. Measured by the expected calibration error (ECE; 0 is perfect)."],
     ["AUROC", "How well a confidence score separates good lines from bad ones (0.5 = chance, 1 = perfect)."]],
    [40, 130])
H2("Data")
TBL([["Dataset", "What it is", "How we used it"],
     ["GNHK [7]", "English handwriting “in the wild”: phone photos of notes from Africa, Asia, Europe and North "
      "America; CC BY 4.0", "Training: 5,401 lines; validation: 474 lines from held-out training pages; test: "
      "1,906 lines and 60 full pages. Byte-identical copies verified by hash."],
     ["CVL [8]", "Scanned handwriting from many writers, a different source", "566 test lines from 283 writers never "
      "used anywhere else: the unseen-writer test. Validation lines from other CVL writers."],
     ["GradeWise-HW", "Our contributors' real notebook pages (3 consenting writers)", "5,497 lines loaded with model "
      "drafts in the annotation workspace; not yet verified, so no accuracy is claimed on them."]],
    [26, 60, 84])
H2("Experiments, in the order they were run")
TBL([["ID", "Experiment", "Outcome"],
     ["E1", "TrOCR-small fine-tuned on GNHK on the laptop CPU (1 epoch, 85 min per epoch)",
      "CER 36.1% → 18.6%: fine-tuning is the dominant effect. Showed CPU training is too slow."],
     ["E1-GPU", "Same, 8 epochs on a free Colab T4", "14.2% test CER"],
     ["E3", "16 epochs", "No better on validation, slightly worse on test: overfitting on 5.4k lines"],
     ["E4", "TrOCR-base, 8 epochs", "13.2% test CER; significantly better than small on validation (−2.2 points)"],
     ["E5", "Full pages; int8 quantisation; CPU vs GPU decoding",
      "Segmentation costs about 3.5 CER points; int8 is 33% faster but +10.7 CER points (rejected); CPU and GPU "
      "decoding identical on 200/200 lines"],
     ["S, S2", "Line segmentation, tuned on validation pages only",
      "S2 fixed fragmented notebook lines: line precision 57.4% → 66.5%; page CER 19.65% → 18.70%"],
     ["E6", "Unseen writers (CVL) and WiSE-FT, protocol written before any result",
      "Fine-tuning hurt on CVL; WiSE-FT α 0.75 fixed most of it (Figure 4, Figure 5)"],
     ["Cascade", "Small → base with calibrated threshold, chosen on validation",
      "Matches WiSE-base accuracy while re-reading only about 66% of lines with base"],
     ["E7", "Line-crop cleaning (flattening background, stretching contrast)",
      "Helped on clean crops but made full pages worse (16.8% → 17.7%); not deployed"],
     ["Beam search", "Width 4 vs greedy decoding", "No better (13.23% vs 13.20%) and 50% slower; greedy kept"]],
    [16, 68, 86])
H2("Results")
FIGURE("cer_models", "Figure 3. Character error rate on two held-out test sets. Blue: the kind of handwriting we "
       "trained on. Orange: 283 writers from another dataset that no model ever saw.")
FIGURE("wise_path", "Figure 4. The same models as points: x = error on GNHK, y = error on unseen CVL writers. "
       "Fine-tuning moves left but up; WiSE-FT moves back down while staying left.", 150)
FIGURE("wise_alpha", "Figure 5. Choosing α on validation data only. α = 0 is the pretrained model, α = 1 the "
       "fine-tuned one; 0.75 gives nearly the best of both.", 150)
P("Paired bootstrap tests (resampling writers or pages, 2,000 resamples) show the WiSE-FT gains are significant: "
  "small model on CVL −3.05 points [−3.56, −2.54]; base vs E4 on CVL −3.02 [−3.51, −2.55] and on GNHK −1.05 "
  "[−1.45, −0.71].")
H2("Calibration and the trust analysis")
TBL([["Measured on held-out test lines", "GNHK test", "CVL test (unseen source)"],
     ["Lines flagged for checking", "35.3%", "32.7%"],
     ["Unflagged lines that are badly wrong (CER > 30%)", "<b>2.2%</b>", "<b>0.8%</b>"],
     ["Badly wrong lines caught by the flag", "90.5%", "93.5%"],
     ["Expected calibration error (ECE)", "0.066", "<b>0.213</b> (over-confident)"],
     ["AUROC", "0.877", "0.863"]],
    [80, 40, 50])
P("The deployed base model's own calibration on GNHK test: ECE 0.217 raw → 0.033 after calibration, AUROC 0.88. "
  "The lesson: the flag is a reliable filter for serious misreadings, but the confidence number does not transfer "
  "to new handwriting sources, so the app calls it a guide. Re-calibrating on our own students' verified lines is "
  "the planned fix.")
FIGURE("error_split", "Figure 6. On the same lines, reading alone gives 9.6% CER and full pages give 16.8%: about "
       "43% of page error comes from finding the lines.", 150)

# =====================================================================================================
H1("The AI grading engine and its safeguards")
H2("How a grading call works")
BUL(["The prompt contains the question, the maximum marks, each marking point with its marks, the model answer, "
     "and the student's typed answer. It never contains the scan or the student's identity.",
     "The model must return, for every marking point, the marks it suggests, whether the point is met, a short "
     "explanation and the exact words of the student that support it. The answer must match a strict JSON schema "
     "(validated with zod); invalid output is retried and, if still invalid, routed to Required review.",
     "Production grades six questions per call (one call per question is available; see Section 16).",
     "Each run stores the model name and version, prompt version and temperature, so results can be reproduced."])
H2("Checks done by code, not by the AI")
TBL([["Check", "Why it matters"],
     ["Every marking point must be covered", "No silent patching of missing criteria."],
     ["Marks clamped to each point's range and half-mark steps", "The AI cannot exceed the rubric; corrections are flagged."],
     ["Totals computed in code", "Arithmetic is never left to the language model."],
     ["Every quote verified against the student's text (works in Indic scripts)", "An invented justification is caught."],
     ["Two independent grading runs compared", "Disagreement is a review reason."],
     ["Blank answer → 0 without calling the AI; unreadable → no suggestion", "No mark rests on nothing."],
     ["Model fallback chain, rate limiter, cooldown for overloaded models", "Free-tier limits and outages do not break a batch."]],
    [80, 90])
H2("Multilingual answers")
P("Hindi, Marathi and Gujarati handwriting is not read by our English model; such papers go to Required review with "
  "SCRIPT_NOT_SUPPORTED and the teacher reads or types the answer. Typed Indic answers were graded correctly in "
  "25 of 25 constructed cases, and Indic combining marks are preserved in quotes and in the CSV.")

# =====================================================================================================
H1("What we optimised")
H2("Accuracy")
TBL([["Optimisation", "Before", "After"],
     ["Fine-tuning TrOCR-small on GNHK", "36.1% CER", "14.2% CER"],
     ["WiSE-FT (α 0.75), base model, unseen writers", "11.0% CVL CER", "7.9%"],
     ["Small → base cascade with calibrated threshold", "base-level accuracy at 100% base cost", "same accuracy, base "
      "re-reads about 66% of lines"],
     ["Notebook segmentation S2 + ink assignment", "57.4% line precision, 19.65% page CER", "66.5%, 18.70% (16.8% with "
      "the cascade)"],
     ["Answer location (copied question text, headings, partly read numbers)", "10 and 5 of 20 answers located on two "
      "real papers", "20 and 20 of 20 (development papers; inferred matches go to review)"]],
    [70, 50, 50])
H2("Speed")
P("Reading speed was the main practical problem: on the laptop CPU a 14-page paper took about 14–24 minutes. "
  "The speed sprint (5 December) measured every part of the pipeline before changing anything.")
FIGURE("speed", "Figure 7. Lines read per second by the deployed cascade on 1,906 GNHK test lines. The fp16 setting "
       "changes 1.5% of lines and lowers CER slightly (11.89% vs 11.94%).", 165)
SPEED_ROWS = [["Measured", "Result"],
              ["Two real papers (29 pages, 940 lines), laptop CPU, before the timeout fix",
               "72 minutes for one paper, 3 reading attempts (the worker aborted papers slower than 300 s)"],
              ["Same two papers after the fix", "37.8 minutes in total, one attempt each (2.42 s per line)"],
              ["PDF to page images", "0.10–0.13 s per page: negligible"],
              ["Line finding on the laptop, one process", "4.06 s per page (detector 38% of it)"],
              ["Line finding with 4 parallel processes × 4 threads (new setting)", "<b>2.05 s per page</b> (2.0× faster), identical lines"],
              ["Reading on a free T4 GPU, production settings", "8.9 lines/s, output identical to the laptop on all 1,906 lines"],
              ["Reading on a T4 in half precision (new setting)", "<b>24.9 lines/s</b>, CER 11.89%"],
              ["60 full GNHK pages on a T4 (line finding on 2 CPU cores + fp16 reading)",
               "355.6 s in total; line finding 299 s of it, reading only 39.7 s"],
              ["Line finding on Colab with the text detector also on the T4 (benchmark script only)",
               "4.46 → 1.65 s per page; identical line boxes on all 60 pages (823 lines)"]]
TBL(SPEED_ROWS, [92, 78])
H3("Can 15 papers be read in under 5 minutes?")
P("<b>Not on the laptop CPU</b>: 15 papers like our two test papers (about 7,000 lines) would take about 4.8 hours "
  "(<i>estimate</i> from the measured rate). <b>With a GPU it becomes feasible for typical papers</b>: reading on a "
  "T4 in half precision is about 60 times faster than the laptop. Once reading is on a GPU, finding the lines on "
  "the CPU becomes the bottleneck, which is why parallel line finding was added.")
TBL([["Scenario (estimates from measured rates)", "Reading on T4 fp16", "Line finding, 4 processes", "Reading time"],
     ["15 papers × 4 pages (≈ 60 pages, ≈ 1,950 lines)", "≈ 80–95 s", "≈ 125 s", "≈ 2–2.5 min: <b>under 5 min</b>"],
     ["15 papers × 14–15 pages (≈ 217 pages, ≈ 7,000 lines)", "≈ 280–335 s", "≈ 445 s", "≈ 7.5 min: <b>over 5 min</b>"]],
    [70, 32, 34, 34])
P("Reading and line finding overlap (pages are segmented ahead while earlier pages are read), so the total is close "
  "to the larger of the two. Line finding assumes an 8-core CPU like the laptop's. The range for reading allows "
  "for real papers sending more lines to the larger model than GNHK does. Grading time is excluded: it depends on "
  "the AI provider's rate limits. These are projections, not end-to-end measurements of the application on a GPU "
  "host. Long papers could also get under 5 minutes by moving the text detector to the GPU as well "
  "(HTR_DETECTOR_GPU, measured above on Colab).",
  "small")
H3("New opt-in settings (production defaults unchanged)")
TBL([["Setting", "Effect", "Verified"],
     ["HTR_HALF=1", "Half-precision (fp16) reading on a CUDA GPU; ignored on CPU", "CER 11.94% → 11.89%; 98.5% of "
      "lines identical"],
     ["HTR_BATCH_SIZE=16", "Lines per GPU batch (default 8)", "Batch sweep 1–64 on the T4"],
     ["HTR_SEGMENT_WORKERS=4", "Finds lines of upcoming pages in parallel processes, sharing the CPU cores",
      "Identical lines (automated test and a real 3-page check); 4.06 → 2.05 s per page on the laptop"],
     ["HTR_DETECTOR_GPU=1", "Text detector on a CUDA GPU (needs onnxruntime-gpu); falls back to CPU",
      "Colab T4: 4.46 → 1.65 s per page, identical boxes on 60 pages; fallback tested"],
     ["GRADING_CONCURRENCY=6", "A paper's grading calls are sent together, under the per-minute AI limit (on by "
      "default; 1 = one after another)", "Real Gemini test: 30.5 → 14.4 s for 4 calls, identical marks; 2 unit tests"]],
    [40, 72, 58])
H3("Faster grading")
P("Grading used to send a paper's AI calls one after another: a 15-question paper makes 3 groups × 2 runs = 6 calls "
  "of about 7–8 s each, so about 45 s per paper. The calls are independent, so they are now sent together (at most "
  "six at a time) and still pass through the rate limiter, so the quota is never exceeded. Results are collected by "
  "position, so marks, evidence and review routing are exactly what the sequential order gave. Measured with the "
  "real Gemini key on a made-up two-question test: <b>30.5 s → 14.4 s</b> with identical marks, even though one call "
  "hit a temporary Gemini error and was retried.")
H3("What did not help on the laptop")
TBL([["Tried on a real 3-page paper (77 lines), laptop CPU", "Time", "Effect"],
     ["Cascade threshold 0.8 (default): 50 lines re-read by the large model", "237.4 s", "—"],
     ["Cascade threshold 0.6: 43 lines re-read", "225.3 s (5% faster)", "7 of 77 readings changed: <b>not adopted</b>"]],
    [92, 34, 44])
P("On real student papers most lines fall below both thresholds, so a lower threshold saves little time. Earlier, "
  "int8 quantisation was rejected (+10.7 CER points). On this CPU the large model costs about 3.5 s per line; "
  "only a GPU removes that.", "small")
H2("Reliability")
BUL(["Worker no longer uses a 300-second HTTP fetch to the handwriting service; long papers no longer restart from "
     "scratch (72 min with 3 attempts → one attempt).",
     "A stored reading is reused when grading is retried, so an AI outage never forces re-reading.",
     "A teacher's text correction re-grades only that question (one AI call instead of re-reading the paper).",
     "Model fallback chain and rate limiter for the free AI tier; during the sprint Gemini returned 503/504 errors "
     "for about 11 minutes, which exhausted the job's 4 attempts — a real limitation of the free tier."])

# =====================================================================================================
H1("How we built it — the five phases")
FIGURE("phases", "Figure 8. The five phases. Spans are approximate; milestone dates come from the project records.")
TBL([["Phase", "Goal", "What we did", "Key decision"],
     ["<b>1. Research and foundation</b>",
      "Find a defensible research gap; set up the application skeleton",
      "Time-boxed literature review (24 papers checked, 16 Nov); architecture, shared zod contracts, MongoDB models, "
      "Express API, React app, authentication, assessment and rubric model",
      "MERN modular monolith + separate worker; replaceable AI provider"],
     ["<b>2. Document pipeline and feasibility</b>",
      "Upload papers safely and test whether handwriting can be read",
      "Secure upload validation, private storage, PDF viewer, job queue; first reading test with Gemini vision; "
      "dataset audit (18 Nov): GNHK chosen, our contributors' pages loaded",
      "Build and measure our <b>own</b> handwriting recogniser; Gemini only grades text"],
     ["<b>3. Own handwriting model + AI grading</b>",
      "Train, measure and deploy the recogniser; grade against rubrics",
      "E1–E5 on Colab T4, segmentation S/S2, calibration, CVL unseen-writer test, WiSE-FT, cascade (19 Nov); "
      "criterion-level grading with schema validation, quote verification, clamping, two runs, review routing",
      "Deploy the WiSE-FT small → base cascade, chosen on validation only"],
     ["<b>4. Teacher review and full workflow</b>",
      "Make the teacher the final authority",
      "Review inbox and side-by-side review workspace, approve/edit/reject, audit trail, results and CSV, "
      "annotation workspace with consent, assessment import from uploaded papers (20 Nov), Docker files",
      "No “trust the AI” mode; exports contain approved marks only"],
     ["<b>5. Evaluation, optimisation, documentation</b>",
      "Measure honestly; close survey gaps; make it fast enough",
      "Held-out test results, literature survey (4 Dec), answer location, teacher text correction, multilingual "
      "handling, confidence analysis, grading-batch study, speed sprint on GPU (5 Dec), this report",
      "Report only measured numbers; leave method changes to the owner"]],
    [30, 34, 70, 36])
H2("How the work was done")
BUL(["<b>Validation first, test once.</b> Every model choice was made on validation data; each test set was run once "
     "after the choice, and experiment protocols were written down before results were seen.",
     "<b>Small increments.</b> Each feature was built with automated tests and checked in the browser before the "
     "next one started.",
     "<b>Free resources only.</b> Training and GPU benchmarks ran on free Colab T4 sessions with public data only; "
     "no student scan was sent to Colab or to the AI.",
     "<b>Records kept.</b> A status file, an experiment log and decision records allow the work to be checked and "
     "repeated."])

# =====================================================================================================
H1("Testing and evaluation")
H2("Automated tests (all passing, 5 December 2026)")
TBL([["Suite", "Tests", "What they cover"],
     ["Server (Vitest + Supertest + in-memory MongoDB)", "94", "API integration (auth, ownership, uploads, decisions, "
      "audit, CSV), assessment import, pipeline units, review routing, HTR client, quote verification, multilingual"],
     ["Client (Vitest + Testing Library)", "56", "Rubric editor, review panels, answer-text editor, formatting, queries"],
     ["Handwriting package (pytest)", "29", "Data loading, metrics, geometry, segmentation, calibration, speed settings "
      "(parallel line finding gives identical lines)"],
     ["TypeScript type check", "clean", "All three workspaces"]],
    [56, 14, 100])
H2("Evaluation protocol")
BUL(["Metrics: strict and content CER and WER, word accuracy, insertion rate (hallucination indicator), share of "
     "misspellings reproduced verbatim, AUROC and ECE of confidence, seconds per line.",
     "95% confidence intervals by resampling writers or pages (bootstrap, 2,000 resamples).",
     "An external unseen-writer test set (CVL) that no model ever saw.",
     "End-to-end evaluation on full pages, so line-finding errors count.",
     "Real-paper workflow tests through the actual application (two writers' 14–15 page papers)."])

# =====================================================================================================
H1("Limitations (stated honestly)")
BUL(["<b>No accuracy number yet on our own students' handwriting.</b> 5,497 contributor lines are loaded but 0 are "
     "verified; until they are, GNHK and CVL are the evidence. On one real writer (W001) many lines are still "
     "misread and every answer is routed to Required review.",
     "<b>No grading-agreement study against teachers.</b> We do not claim the AI marks as well as a teacher.",
     "<b>Line finding</b> causes about 43% of page error and is heuristic (pretrained detector + ink grouping).",
     "<b>Calibration does not transfer</b> across handwriting sources (ECE 0.213 on CVL); review thresholds are "
     "provisional.",
     "<b>WiSE-FT result is from one training seed</b>; seed repeats were deferred.",
     "<b>Speed:</b> on the laptop CPU a 14-page paper takes 14–24 minutes; the 5-minute target for 15 papers needs a "
     "GPU host and holds only for shorter papers (estimate).",
     "<b>Free AI tier:</b> Google may use submitted content; real student answers should only be graded with a billed "
     "key or with names removed. Outages of about 11 minutes were observed.",
     "<b>Not deployed online yet</b>; Docker images were built and smoke-tested locally.",
     "GNHK publishes no writer IDs, so GNHK test numbers may be optimistic for unseen writers (hence the CVL test)."])

# =====================================================================================================
H1("Future work")
NUM(["Verify 30–50 contributor lines per writer for a first CER on our own students; then about 300 per writer to "
     "fine-tune on real student handwriting (experiment E2) starting from the WiSE-FT base model.",
     "Re-calibrate confidence and the review thresholds on our own students' lines and real teacher decisions.",
     "Better line finding (the largest remaining error source).",
     "A grading-agreement study against teacher marks, and accuracy per review level.",
     "WiSE-FT seed repeats.",
     "Deploy on a host with a GPU (or a college lab machine) using the new fp16 and parallel line-finding settings.",
     "Handwriting recognition for Indic scripts."])

# =====================================================================================================
H1("Decisions left to the project owner")
TBL([["Decision", "Options and measured trade-off", "Current setting"],
     ["Grading questions per AI call", "1 per call: quotes verified 99%; 6 per call: 92–95%, fewer calls. 10 of 14 "
      "papers got the same totals either way.", "6 per call"],
     ["Cascade threshold (decided)", "0.6 is 33 vs 24.9 lines/s on the T4 (GNHK val CER 9.86% vs 9.49%), but on a "
      "real paper on the laptop only 5% faster with 7 of 77 lines changed.", "0.8 kept"],
     ["Hosting", "A 2–4 vCPU / 4 GB VM runs everything on CPU (slow reading); a GPU host is needed for the speed target.",
      "Not deployed"]],
    [38, 100, 32])

# =====================================================================================================
H1("Appendix A — likely viva questions and short answers")
QA = [
    ("Why not just send the scans to GPT-4 or Gemini like the published systems?",
     "Three reasons: student handwriting would leave the institution (G7); a vision model's reading cannot be measured "
     "line by line, so a wrong mark cannot be traced to reading or judging (G1); and a language model may silently "
     "correct the student's spelling. Our own recogniser keeps the scan local, and its error is measured."),
    ("What is the research contribution, exactly?",
     "The measured effect of WiSE-FT on a handwriting recogniser — it removes most of the accuracy lost on unseen "
     "writers after fine-tuning — and the measured trust analysis of the reading stage. The rest is engineering "
     "integration."),
    ("Why did fine-tuning make the model worse on CVL?",
     "It specialised the model to GNHK's phone photos and lost some of the general ability learned in pretraining. "
     "WiSE-FT mixes the two sets of weights, keeping most of both."),
    ("How do you know you did not tune on the test set?",
     "Every choice (α, threshold, segmentation settings, model size) was made on validation data; protocols were "
     "written before results; each test set was run once after the choice; CVL writers were never used for anything "
     "else."),
    ("What does the confidence number mean?",
     "A calibrated estimate that a line is read well, fitted on GNHK validation lines. It works as a filter (over 90% "
     "of badly wrong lines are flagged) but is over-confident on a new handwriting source, so the app treats it as a "
     "guide."),
    ("Can the AI give a student marks on its own?",
     "No. Final marks are written only by a signed-in teacher's approve, edit or reject action, enforced in the "
     "server code, and every such action is audited. Exports contain approved marks only."),
    ("What stops the AI from inventing a justification?",
     "Every quote it gives as evidence is checked against the student's text; unverifiable quotes are flagged and the "
     "answer is routed to review."),
    ("Why MongoDB for the job queue instead of Redis?",
     "At this scale an atomic claim with a lease in MongoDB is enough and survives restarts; adding Redis would add "
     "infrastructure without a measured need."),
    ("Why is processing slow, and how would you fix it?",
     "The 334 M-parameter base model reads at about 0.4 lines per second on a laptop CPU. On a T4 GPU in half "
     "precision the cascade reads 24.9 lines per second (measured); line finding then becomes the bottleneck, so it "
     "can now run in parallel processes (2.0× faster on the laptop)."),
    ("What would you do next?",
     "Verify our own students' lines to measure and fine-tune on them, re-calibrate the thresholds against teacher "
     "decisions, and run an agreement study."),
]
for q, a in QA:
    story.append(KeepTogether([Paragraph(f"Q. {q}", ss["q"]), Paragraph(a, ss["body"])]))

H1("Appendix B — running the project locally")
P("Prerequisites: Node.js, MongoDB, Python 3.12 with the htr virtual environment. Secrets stay in "
  "<font name='DVM'>server/.env</font> (never committed).")
for cmd in ["npm install", "npm run dev            # API + client", "npm run start:worker   # background worker",
            "cd htr; .venv\\Scripts\\python.exe -m uvicorn gradewise_htr.service:app --port 8100",
            "npm run typecheck; npm test; cd htr; .venv\\Scripts\\python.exe -m pytest tests"]:
    story.append(Paragraph(cmd, ParagraphStyle("code", fontName="DVM", fontSize=8.3, leading=11.5,
                                               backColor=colors.HexColor("#f4f4f4"), leftIndent=6, borderPadding=3)))
    story.append(Spacer(1, 3))
P("Docker: <font name='DVM'>docker compose up</font> runs MongoDB, the API, the worker and the htr-service "
  "(<i>docs/deployment.md</i>).")

H1("References")
REFS = [
    "[1] M. Li, T. Lv, J. Chen, L. Cui, Y. Lu, D. Florencio, C. Zhang, Z. Li, and F. Wei, “TrOCR: Transformer-based "
    "optical character recognition with pre-trained models,” in Proc. AAAI, vol. 37, no. 11, pp. 13094–13102, 2023, "
    "doi: 10.1609/aaai.v37i11.26538.",
    "[2] M. Wortsman, G. Ilharco, J. W. Kim, M. Li, S. Kornblith, R. Roelofs, R. Gontijo-Lopes, H. Hajishirzi, "
    "A. Farhadi, H. Namkoong, and L. Schmidt, “Robust fine-tuning of zero-shot models,” in Proc. IEEE/CVF CVPR, 2022, "
    "pp. 7959–7971, doi: 10.1109/CVPR52688.2022.00780.",
    "[3] G. Kortemeyer, J. Nöhl, and D. Onishchuk, “Grading assistance for a handwritten thermodynamics exam using "
    "artificial intelligence: An exploratory study,” Phys. Rev. Phys. Educ. Res., vol. 20, Art. no. 020144, 2024, "
    "doi: 10.1103/PhysRevPhysEducRes.20.020144.",
    "[4] T. Liu, J. Chatain, L. Kobel-Keller, G. Kortemeyer, T. Willwacher, and M. Sachan, “AI-assisted automated "
    "short answer grading of handwritten university level mathematics exams,” arXiv:2408.11728, 2024.",
    "[5] A. Caraeni, A. Scarlatos, and A. Lan, “Evaluating GPT-4 at grading handwritten solutions in math exams,” in "
    "Proc. LAK '25, 2025. arXiv:2411.05231.",
    "[6] Y. Yang, M. Kim, M. Rondinelli, and K. Shao, “Pensieve Grader: An AI-powered, ready-to-use platform for "
    "effortless handwritten STEM grading,” arXiv:2507.01431, 2025.",
    "[7] A. W. C. Lee, J. Chung, and M. Lee, “GNHK: A dataset for English handwriting in the wild,” in Proc. ICDAR, 2021.",
    "[8] F. Kleber, S. Fiel, M. Diem, and R. Sablatnig, “CVL-DataBase: An off-line database for writer retrieval, "
    "writer identification and word spotting,” in Proc. 12th ICDAR, 2013, pp. 560–564, doi: 10.1109/ICDAR.2013.117.",
]
for r in REFS:
    P(r, "small")
P("Project sources (in docs/): STATUS, architecture, PROJECT_DIFFERENTIATION, research/htr-experiments, "
  "PERFORMANCE_OPTIMIZATION, TESTING_AND_BENCHMARKS and the literature survey.", "small")


if __name__ == "__main__":
    doc = Doc(str(OUT), pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm,
              bottomMargin=16 * mm, title="GradeWise AI — Project Report", author="GradeWise AI project team",
              subject="Final-year engineering project report")
    doc.multiBuild(story, onFirstPage=page_deco, onLaterPages=page_deco)
    print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")
