# GradeWise-HW annotation guidelines

A line becomes training data only when a person approves its transcription. The model draft is a suggestion and is often wrong. Check every word against the image.

## The transcription

1. **Type exactly what is written.** Keep spelling mistakes ("recieve"), grammar mistakes, abbreviations ("eqn", "w.r.t."), capitals and punctuation as the writer wrote them. Never correct anything. A grader must be able to trust that the text matches the paper.
2. **One line, one transcription.** Transcribe only the ink inside the line crop. If the box cuts off part of the line, transcribe what is visible and tick **Box cuts the line**.
3. **Crossed-out text:** leave it out and tick **Struck-through text left out**.
4. **Formulas:** write them in plain text: `x^2 + 2x = 0`, `a/b`, `sqrt(3)`, `->` for arrows, `<=`, `>=`. Tick **Mostly formula / symbols** if formulas make up most of the line.
5. **Symbols you cannot type** (circled numbers, special arrows): use the closest plain-text form, for example `(1)` or `=>`.
6. **Spacing:** separate words with single spaces. Do not add spaces the writer did not leave between characters, as in `I1-I2`.

## The decision

| Button | Use when |
|---|---|
| **Approve** (Enter) | The transcription matches the ink exactly. |
| **Unreadable** (Alt+U) | You cannot read the line with confidence. Do not guess. |
| **Not a text line** (Alt+R) | The box shows two lines merged, a drawing or table, printed text, faint bleed-through from the other side of the page, a page edge, or nothing at all. |

## Personal data

Tick **Contains a name / roll number** for any line showing a name, roll or registration number, email or phone number. These lines never leave the machine and are excluded from every release.

## Consent

Annotate a writer's pages only after that writer has agreed in writing (see `CONSENT_FORM.md`). Record the consent on the Handwriting data page. Lines from writers without recorded consent are excluded from releases automatically.

## Quality check

About 10% of lines should be transcribed a second time by a different person without seeing the first transcription. This measures annotation agreement, which caps how low a meaningful character error rate (CER) can go.
