# GradeWise AI — Project Instructions

## 1. Project Overview

**Project:** GradeWise AI — AI-Powered, Human-in-the-Loop Answer Sheet Evaluation Assistant  
**Project type:** Final-year engineering project (FYP)  
**Target delivery:** A functional, demonstrable application within five days  
**Preferred technology direction:** MERN stack, with additional technologies selected only where they provide clear value.

GradeWise AI is an AI-powered answer sheet evaluation assistant designed to reduce the time and effort teachers spend manually correcting examination papers. Teachers can upload examination question papers, answer keys, marking schemes and multiple scanned student answer sheets. The system processes each answer sheet, interprets handwritten responses, identifies answers corresponding to individual questions and evaluates them against the teacher-provided answer key and marking rubric.

Unlike traditional automated grading systems that rely on exact keyword matching, GradeWise AI should use semantic understanding to evaluate the meaning of student responses. It should recognize differently worded but conceptually correct answers, award appropriate partial marks, identify incorrect or missing information and explain its evaluation.

For each student and question, the system should generate suggested marks, a question-wise evaluation, supporting evidence taken from the student's answer and a confidence or uncertainty indicator. Its central principle is **human-in-the-loop grading**: AI assists with evaluation, but the teacher retains complete authority over final grades.

Evaluations involving unclear handwriting, ambiguous explanations, missing evidence or uncertain marking decisions should be flagged for teacher review. Teachers should be able to view the original scanned answer sheet alongside the AI-generated evaluation, accept the suggestion, modify the marks or reject the recommendation. Only teacher-approved marks are final.

A centralized teacher dashboard should support bulk-processing progress, student-wise results, pending reviews, assessment management and final examination reports.

**Primary objective:** Reduce teachers' manual grading workload while improving evaluation speed, consistency and transparency without removing human judgment or teacher control.

---

## 2. Product Principles and Non-Negotiable Requirements

1. **Teacher authority is mandatory.** The AI must never independently finalize or publish a student's grade. Every final result must be approved by the teacher.
2. **Rubric-led evaluation.** Evaluate against the teacher's answer key and marking rubric. Do not invent criteria or silently change the marking scheme.
3. **Semantic understanding.** Do not rely only on exact keyword matching. Recognize equivalent explanations and valid alternative wording.
4. **Fair partial marking.** Award marks criterion by criterion where the rubric permits partial credit. Respect each question's maximum marks and the assessment's total marks.
5. **Evidence-backed suggestions.** Each awarded or deducted criterion should include evidence from the student's response and a concise explanation. Never fabricate quotations or evidence.
6. **Visible uncertainty.** Unreadable handwriting, uncertain extraction, ambiguous answers, missing evidence and invalid model output must be surfaced for review rather than concealed.
7. **Original-document traceability.** Preserve the original uploaded answer sheet and make the relevant page available beside the extracted answer and AI evaluation.
8. **Auditable teacher decisions.** Record approvals, edits, rejections and final marks, including who made the change and when.
9. **Reliable bulk processing.** The application must handle batches of student answer sheets, show progress and recover sensibly from individual failures.
10. **Secure student information.** Protect uploaded papers, student identifiers, credentials and API keys. Use private file storage and appropriate access controls.
11. **Real functionality over mock demonstrations.** Mock data or providers may be used during UI and integration development, but they must be clearly identified and must never be presented as genuine AI evaluation.
12. **Build for the five-day deadline.** Prioritize a complete end-to-end workflow and the core research contribution over optional features and unnecessary infrastructure.

### Initial MVP scope

- Teacher-facing authentication and dashboard.
- Create and manage an assessment.
- Enter questions, answer keys, maximum marks and marking rubrics.
- Upload multiple scanned answer sheets (initially, one student's paper per PDF or image set).
- Process PDFs and images and extract handwritten responses.
- Associate extracted responses with students and questions.
- Evaluate answers against the teacher's rubric.
- Generate criterion-level marks, explanations and evidence.
- Identify uncertain evaluations and create a teacher review queue.
- Display the original document beside the evaluation.
- Allow teachers to approve, edit or reject suggested marks.
- Store approval history and calculate final marks only from teacher-approved results.
- Show batch progress and export final results, at minimum as CSV.

Treat automatic separation of multiple students from one combined scan, student portals, advanced analytics and other enhancements as secondary unless the core workflow is already reliable.

---

## 3. Research-First Requirement and Expected Research Contribution

Before committing to the final implementation design, investigate existing research papers, published approaches and prior implementations related to:

- Automated short-answer and descriptive-answer grading.
- Handwritten answer recognition and document understanding.
- Rubric-based and criterion-level assessment.
- Semantic similarity and large-language-model-based evaluation.
- Partial-credit assignment and explanation generation.
- Confidence estimation, uncertainty detection and selective human review.
- Human-in-the-loop educational assessment systems.
- Fairness, consistency, explainability and reliability in automated grading.

### Research process

1. Search for relevant and recent peer-reviewed papers, conference publications, surveys and credible technical reports. Include foundational work where it is important.
2. Verify publication titles, authors, dates, venues and links. Do not invent citations, results or publication details.
3. For each relevant work, summarize its problem, data, method, evaluation approach, reported results and stated limitations.
4. Compare approaches rather than simply listing papers. Identify what existing systems do well and where they fall short.
5. Distinguish limitations explicitly reported by authors from gaps inferred by our own analysis.
6. Identify a specific, achievable research gap that can be investigated and evaluated within this project and its five-day implementation window.
7. Formulate a defensible problem statement and a concise set of proposed contributions based on the evidence.
8. Keep a bibliography and link each research claim to its source.

### Potential improvement areas to investigate

Do not assume these are proven research gaps. Verify them through the literature review and select only those supported by evidence and feasible to implement:

- Combining handwriting/document extraction quality with grading uncertainty, so poor extraction is not mistaken for a confident grading decision.
- Criterion-level grading with traceable evidence from the student's original response.
- A review-routing mechanism that sends ambiguous or low-evidence answers to the teacher.
- Transparent explanations for partial-credit decisions.
- Teacher override and approval records that support a measurable comparison between AI suggestions and teacher decisions.
- Evaluation of grading agreement, error patterns and the risk of confidently incorrect suggestions.

### Required research outputs

Create and maintain concise research notes in the repository. They should include:

- A comparison table of the most relevant prior work.
- Limitations and research gaps, with supporting citations.
- The final problem statement.
- Proposed system contributions and how they differ from prior approaches.
- A practical evaluation plan and measurable metrics.

Do not spend the entire deadline researching. Time-box the initial literature review, establish a defensible direction early, and continue implementation while recording relevant findings. Never claim novelty merely because the application combines existing components. Clearly distinguish an engineering integration from a genuinely evaluated research contribution.

---

## 4. Technology Stack Requirements

The preferred stack is **MERN: MongoDB, Express.js, React.js and Node.js**. The developer is already familiar with MERN, so use it as the default foundation unless research or a concrete technical requirement demonstrates a compelling reason to introduce another technology.

The goal is a modern, production-quality, full-stack application suitable for a major final-year engineering project. Do not substitute a simplified prototype for the intended product.

### Preferred foundation

- **Frontend:** React.js, preferably with Vite and TypeScript.
- **Backend:** Node.js and Express.js, preferably with TypeScript.
- **Database:** MongoDB with Mongoose.
- **API:** Clearly structured REST APIs with validated request and response contracts.
- **Frontend routing and data handling:** Select stable, appropriate libraries and keep server state and UI state organized.
- **UI:** Build a polished, responsive teacher-facing application with a consistent design system and professional dashboard experience.
- **Document viewing:** Use a suitable browser PDF viewer that supports page navigation and zoom.
- **File uploads:** Validate type and size, use secure upload handling and store originals in private object storage.
- **Testing:** Use appropriate backend, frontend, integration and browser-based end-to-end testing tools.

### Additional technologies

Select document-processing libraries, AI SDKs, background-job tools, file-storage providers, authentication libraries, monitoring and deployment services based on verified requirements. Explain why each significant dependency is needed. Prefer a modular monolith and a separate background worker for batch grading where appropriate. Avoid adding microservices, Redis, Kafka, Kubernetes or other infrastructure solely to make the project appear more advanced.

### AI provider requirements

- Use a replaceable AI-provider abstraction so the grading and document-processing services are not tightly coupled to one model vendor.
- The initial provider may use the developer's available Gemini API access, subject to model capability, current API documentation, quotas, cost and data-use policies.
- Keep AI credentials exclusively on the backend and in environment variables or a secrets manager.
- Do not assume the Claude Code subscription provides API access for the deployed application. Development-model access and application inference credentials are separate concerns.
- Validate current model names, SDKs, pricing, limits and privacy terms using official documentation before implementation.
- Use structured outputs and validate them against application schemas before saving or displaying results.

### Explicit exclusions

Do not use SQLite or a Streamlit dashboard as the application's primary database or frontend. Do not switch to a Python/FastAPI backend merely for convenience. Do not replace the requested full-stack application with notebooks, scripts or a throwaway demo. An additional language or service may be introduced only when there is a clear technical justification and it does not undermine the MERN foundation or delivery deadline.

---

## 5. AI Evaluation and Document-Processing Expectations

Treat document understanding and grading as separate stages so the application can identify where an error occurred.

### Document-processing stage

- Accept supported PDF and image formats.
- Validate uploads and preserve the original files.
- Extract pages and prepare images where needed (for example, rotation or image enhancement).
- Extract handwritten or printed responses using a suitable vision/document model or OCR pipeline.
- Retain page references and, where feasible, answer-region references so teachers can trace extracted text to the original paper.
- Identify missing, unreadable or uncertain content explicitly.
- Associate answers with the correct student, question and page. Do not silently guess when identification is ambiguous.

### Rubric and grading stage

- Represent every question's maximum marks and marking criteria in structured data.
- Evaluate each criterion against the student's actual response.
- Support valid alternative wording and conceptually equivalent answers.
- Assign partial marks only according to the teacher's rubric and the evidence present.
- Explain awarded and deducted marks.
- Enforce score bounds and consistency checks.
- Return a structured result containing the student and question identifiers, maximum marks, suggested marks, criterion results, evidence, explanation, uncertainty indicators and review reasons.
- Validate all model output with a schema. Reject, retry or route malformed or incomplete results to review.

### Confidence and review routing

Do not treat a language model's self-reported confidence as a calibrated probability. Build an explicit review/uncertainty mechanism using available signals such as extraction quality, answer readability, question-identification certainty, rubric coverage, evidence quality and ambiguity. Initially use clearly labelled review categories or provisional thresholds. Calibrate any numerical confidence score against teacher-marked examples before presenting it as statistically meaningful.

Low-quality extraction, missing evidence, ambiguous interpretation, out-of-range marks, failed validation or conflicting results should trigger review. Even high-confidence outputs remain suggestions until the teacher approves them.

---

## 6. Full-Stack Architecture and Data Expectations

Design a clean, maintainable architecture with clearly separated frontend, API, domain/service logic, AI-provider integration, document processing, persistence and background processing.

Plan appropriate data models for at least:

- Teacher/user accounts.
- Assessments, questions, answer keys and rubrics.
- Student submissions and uploaded-file references.
- Batch grading jobs and per-submission processing status.
- AI evaluations and criterion-level results.
- Teacher approvals, mark overrides and audit events.

A grading batch must not depend on one long-running HTTP request. Use a persistent job mechanism and controlled background processing. Record queued, processing, completed and failed states, support safe retries and prevent duplicate processing from creating duplicate final results. Persist job state and completed evaluations so a worker restart does not erase progress.

Keep API contracts, shared types, validation schemas and database decisions consistent across agents. Establish these interfaces before parallel implementation begins. Protect document access and enforce authorization on every relevant API route.

---

## 7. Claude Code Orchestration and Model Strategy

Use **Claude Fable 5.2 as the primary orchestrator, architect and final decision-maker** while the developer's available Fable usage credits last.

Fable 5.2 should:

- Own the overall architecture and technical direction.
- Plan the work and prioritize tasks against the five-day deadline.
- Delegate bounded, independent tasks to specialist subagents.
- Decide which model is appropriate for each task based on complexity and importance.
- Define shared interfaces before parallel implementation.
- Review agent outputs, resolve conflicts and integrate the work.
- Make final decisions about architecture, research direction and critical grading behaviour.
- Verify the application end to end and report honestly on what works and what remains incomplete.

### Model allocation

Use the strongest available model, such as Opus, for the highest-impact work: critical research synthesis, architecture decisions, difficult reasoning, AI evaluation design and high-risk code review. Use Sonnet for substantial implementation and specialist engineering. Use Haiku for routine boilerplate, simple documentation, mechanical transformations and straightforward checks.

Fable 5.2 remains the lead decision-maker. Before configuring agents, verify the exact model identifiers and model availability in the current Claude Code environment. Do not invent model aliases or assume a model is available if the installation does not expose it. If a requested model is unavailable, select the closest available alternative and report the substitution.

### Suggested specialist roles

Create only the agents that add clear value. Potential roles include:

- **Research specialist:** Literature search, paper comparison, research gap and bibliography.
- **Backend specialist:** Express APIs, MongoDB/Mongoose models, authentication, uploads and job processing.
- **Frontend specialist:** React application, dashboard, assessment workflow and teacher review interface.
- **AI/document specialist:** Provider integration, handwriting/document extraction, rubric evaluation and structured outputs.
- **QA/security specialist:** Tests, edge cases, authorization, upload security and independent review.

Limit simultaneous agents where parallel work would create file conflicts or integration overhead. Give each agent a narrow task, explicit files or module boundaries, required outputs and acceptance criteria. Do not allow agents to make conflicting shared-schema or API-contract decisions independently. Fable must review and integrate their work.

---

## 8. Claude Code Skills, Plugins, MCP and Development Environment

Optimize Claude Code for high-quality reasoning with low unnecessary token usage.

1. Inspect the existing Claude Code environment and repository before changing anything.
2. Identify the skills, plugins, MCP servers, connectors and tools that are genuinely relevant to this project.
3. Verify each tool's source, compatibility, permissions, maintenance status and purpose before installation.
4. Install only useful tools. Do not install large collections of overlapping or unverified plugins just to maximize the number of tools.
5. Prefer focused, reusable project skills for MERN architecture, research synthesis, document processing, rubric-based grading, human review and full-stack testing.
6. Keep project instructions and agent definitions clear and concise. Load detailed specialist instructions only when needed where the Claude Code skill mechanism supports it.
7. Avoid repeated full-repository scans, unnecessary documentation dumps, duplicate code generation and verbose agent reports.
8. Use targeted file inspection, concise progress summaries and focused tests.
9. Preserve a short milestone/status record so work can continue across sessions without rereading the entire conversation.
10. Never expose secrets in prompts, logs, generated reports or source control. Review permissions before enabling MCP servers or connectors.

Do not claim that a plugin, skill, connector or MCP server has been installed unless the installation was actually completed and verified.

---

## 9. Five-phase Delivery Plan

The schedule is a prioritization guide, not permission to skip validation. Reassess it as soon as the first handwriting and AI-evaluation experiments produce evidence.

### phase 1 — Research direction and application foundation

- Inspect the repository and development environment.
- Begin the focused literature review and identify a defensible, achievable research gap.
- Establish the architecture, folder structure, shared types, database models and API contracts.
- Set up the React frontend, Express backend and MongoDB connection.
- Implement the assessment/rubric foundation and initial upload workflow.

### Day 2 — Document pipeline and early feasibility test

- Implement secure PDF/image ingestion and private file storage.
- Build page extraction and the original-document viewing experience.
- Test handwriting/document interpretation on representative sample papers.
- Check extraction quality and whether answers can be associated with the correct questions.
- Decide quickly whether the selected document AI approach is sufficient or whether a fallback is required.

### phase 3 — Core AI grading

- Implement rubric-based semantic evaluation.
- Add criterion-level marks, partial credit, explanations and supporting evidence.
- Validate structured AI responses and score constraints.
- Implement uncertainty indicators and review routing.
- Compare a sample of AI suggestions against teacher-marked examples.

### phase 4 — Human review and complete workflow

- Complete the teacher dashboard and batch-progress experience.
- Implement the side-by-side original answer/evaluation interface.
- Add teacher approval, editing, rejection and audit history.
- Calculate final marks from teacher-approved results.
- Add results reporting and CSV export.

### phase 5 — Testing, deployment and demonstration

- Run end-to-end tests on a representative batch, aiming for at least 30 individual student papers where feasible.
- Test unreadable handwriting, ambiguous answers, partial credit, invalid model output, upload failures, retries and teacher overrides.
- Measure grading agreement and review-routing behaviour against teacher-marked samples.
- Check authentication, authorization, upload validation, secret handling and document privacy.
- Deploy the frontend, API and worker, configure the database and private file storage, and verify the public application.
- Prepare concise setup instructions, architecture documentation, research findings, limitations and a reproducible demonstration.

### Scope control

The first priority is a complete working path from teacher-created assessment to uploaded papers, AI-suggested marks, teacher review and approved final results. Defer optional features until this path works reliably. Raise blockers early and propose practical alternatives rather than spending the deadline on speculative infrastructure.

---

## 10. Testing, Evaluation and Evidence of Success

The project must be evaluated as an application and as a research-backed grading approach.

### Functional testing

Test authentication, assessment creation, rubric validation, supported uploads, page extraction, student/question association, grading jobs, retries, result persistence, teacher edits, approval, audit logs and export.

### Grading evaluation

Use a set of teacher-marked sample responses as the reference benchmark. Report actual measured results; do not invent performance figures. Consider:

- Mean Absolute Error between AI-suggested marks and teacher marks.
- Exact agreement rate.
- Agreement within a specified mark tolerance.
- Criterion-level agreement where appropriate.
- High-confidence error rate, once confidence has been calibrated.
- Percentage of responses routed to teacher review.
- Document/handwriting extraction failure rate.
- Processing time compared with the observed manual process.

Report sample size, marking rubric, evaluation procedure and limitations. Do not claim that the AI is more accurate or fairer than teachers unless the experiment supports that conclusion. Treat teacher disagreement as data to investigate, not automatically as proof that either side is correct.

### Failure and edge cases

Test missing pages, blank answers, duplicate submissions, incorrect student identifiers, rotated or low-quality scans, unreadable handwriting, malformed AI output, rate limits, provider outages, interrupted workers, retries, out-of-range marks and unauthorized document access.

---

## 11. Deployment and Local Execution

The application must be runnable locally and deployable online. Select hosting and storage providers based on current pricing, reliability, background-worker support, persistence and free-tier limitations. Verify current provider documentation rather than assuming that a free service supports persistent files or always-on workers.

Keep separate development and production environment configurations. Use environment variables or a secrets manager for database credentials, signing secrets, storage credentials and AI API keys. Never commit `.env` files or secrets.

The deployed frontend, API, worker, database and object storage must be configured to communicate securely. Verify the production upload and grading workflow using test documents before declaring deployment complete.

---

## 12. Execution Rules and First Actions

Take ownership of coordinating the project from research and architecture through implementation, testing, deployment and documentation. Be proactive, critical and pragmatic. Do not ask the developer to repeat information already present in this file or repository.

**Start by doing the following, in order:**

1. Inspect the repository, existing code, package configuration and Claude Code environment. Preserve useful existing work.
2. Verify available models, skills, plugins, MCP tools and relevant official documentation. Do not assume tool availability.
3. Conduct a focused initial literature review and produce a comparison of the most relevant prior work, limitations and candidate research gaps.
4. Recommend a specific research contribution that is evidence-based and feasible within the deadline. State what is known, inferred and still uncertain.
5. Propose the system architecture, repository structure, data models, API contracts, AI-provider interface, background-processing design and security boundaries.
6. Create a short milestone checklist and delegate clearly bounded tasks to suitable subagents.
7. Begin implementation in small, testable increments. Validate the document-understanding and grading feasibility as early as possible.

At every milestone, report briefly:

- What was implemented or researched.
- Which files or modules changed.
- Which tests were actually run and their results.
- Current blockers, risks and known limitations.
- The next highest-priority task.

Do not claim that code works, tests pass, a tool is installed, research proves a gap or deployment is complete unless that has been verified. If a feature cannot be completed within the deadline, explain the limitation and deliver the strongest honest working alternative.

**Final success criterion:** A deployable MERN-based GradeWise AI application that accepts teacher-defined assessments and multiple student answer sheets, interprets responses, produces rubric-based and evidence-backed AI grading suggestions, flags uncertain cases, and lets the teacher review and approve every final grade—supported by a credible review of prior research and an honest evaluation of the system's performance.

## extra important information
this is a very important project to me  BE AMBITIOUS. and i dont want to use claude code fable5.2 on usage credits only on the free context model till 16th november so once it tries to switch to use credits let me know and switch the model back to opus 5.5 because i dont want to pay extra tha my monthly subscription.
When switching models from a Fable 5.2 to an Opus model(when fable5.2 will stop using), just compact the session.(/compact) Then the Opus 5.5 can read the compact session to understand the context instead of the entire session. That will save some tokens. 
