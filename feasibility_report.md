# Feasibility Report: Collaborative Exam Revision & Active Recall Platform

**Course:** Software Engineering (Semester Project - 3 Months)  
**Institution:** Fulbright University Vietnam (FUV)  
**Target Audience:** FUV Students — Foreign language learners & recurring course cohorts  
**Cloud Infrastructure:** Sponsored Google Cloud Platform (GCP) credits provided by Course Faculty  
**Version:** 3.1 (Task Distribution Added)

**Team:** 2 Members — Computer Science (General) · Computer Science (AI Specialization)

---

## 1. Executive Summary & Project Description

### 1.1 Problem Statement
University students preparing for course examinations and language proficiency tests face two pervasive inefficiencies:
1. **Ineffective Learning Methodologies:** Many students rely on passive review methods (re-reading notes or highlighting textbooks), which cognitive science has proven produce low long-term retention compared to **Active Recall** and **Spaced Repetition**.
2. **Siloed Revision & Hidden Peer Telemetry:** Students studying for the same exam typically revise in isolation. High-yield revision questions, tricky edge cases, and summaries are scattered across informal group chats (Messenger, Telegram, Zalo) or private docs. Crucially, students have **no visibility into what their cohort is focusing on**, leading to severe revision blind spots before exam day.

### 1.2 Proposed Solution
The **Collaborative Exam Revision Platform** is a web-based learning application that combines **cognitive science-backed personal revision** with **course-level collective intelligence**, deployed as a cloud-native service on **Google Cloud Platform (GCP)**.

The platform is anchored on three foundational pillars:
- **Active Recall Engine:** Rather than passively browsing notes, students are prompted to retrieve answers from memory through interactive tabular workspaces, with instant feedback on recall accuracy.
- **Spaced Repetition Scheduling (SuperMemo SM-2):** Incorporating the Ebbinghaus forgetting curve, the platform schedules question reviews at expanding mathematical intervals to maximize memory consolidation before the scheduled exam date.
- **Cohort Revision Telemetry ("What Am I Missing?"):** By aggregating peer engagement across common courses (e.g., FUV core curriculum and language tracks), the platform computes real-time revision heatmaps, alerting students to topics their peers are actively practicing that they have neglected.

---

## 2. Team Composition & Role Distribution

The project is developed by a **2-person team** of Computer Science students. Member 1 is an FUV student; Member 2 studies at another institution. The division of responsibilities follows this: Member 1 owns everything that depends on FUV-specific knowledge (courses, topics, cohorts, the student-facing product), while Member 2 owns the algorithmic and AI components, which work on generic revision items and need no knowledge of the FUV curriculum.

| | Member 1 | Member 2 |
| :--- | :--- | :--- |
| **Major** | Computer Science | Computer Science (AI Specialization) |
| **Role** | Lead Developer & Product Integrator | Algorithms & AI Lead |
| **Owned Modules** | Domain & Content (courses, topics, revision items, seed data), Auth & Users, API layer, Frontend, Cloud Infrastructure | Review Engine (spaced repetition + answer grading), Question Generator (Vertex AI / Gemini) |
| **Key Responsibilities** | Requirements analysis, system architecture, React/TypeScript frontend (review workspace, cohort heatmap), REST API, Firebase Authentication, Docker local environment, GCP deployment (Cloud Run, Cloud SQL, Firebase Hosting), CI/CD, final integration & release | SM-2 scheduling, two-tier answer similarity (Levenshtein + Token Sort Ratio; keyword check + user override), learning-state data design (review state, review logs, embeddings), cohort gap analysis ("What Am I Missing?"), `pgvector` semantic search, Vertex AI question generation (stretch goal), algorithm documentation |
| **Shared** | Unit tests for own modules, reviewing each other's pull requests, interface contracts, integration testing | ← same |

### 2.1 Module Boundaries (Deep Module Principle)

Work is divided by **module ownership**, not by lifecycle phase. Each module follows the *deep module* principle (Ousterhout, *A Philosophy of Software Design*): a **small, simple interface** that **hides substantial complexity**. The goal is a few well-defined boundaries between the two members, rather than many small functions that must be called in the right order.

| Module | Owner | Interface (indicative) | Hidden inside |
| :--- | :--- | :--- | :--- |
| **Review Engine** | Member 2 | Get due items · Submit answer → verdict, feedback, next due date · Override verdict ("I was right") · Get cohort gaps | Grader selection by item format, similarity thresholds, verdict → SM-2 quality mapping, EF/interval updates, review state & logs |
| **Question Generator** | Member 2 | Generate draft items from source text | Prompt design, output validation, near-duplicate filtering via embeddings |
| **Domain & Content** | Member 1 | Course/topic/item management, item lookup for the Review Engine | `Course → Topic → RevisionItem` schema, seed data, permissions |
| **Frontend & API** | Member 1 | — (consumes the modules above) | UI state, routing, rendering, auth handling |

The Review Engine and Question Generator receive plain item IDs and item content; they never depend on FUV-specific concepts. Interfaces are agreed in Sprint 1, and Member 2 provides stub implementations early so that frontend work is not blocked. Detailed interface contracts will be specified in a separate design document.

> [!NOTE]
> Because authentication is restricted to `@fulbright.edu.vn` accounts, Member 2 will use a development login bypass (local) or an allowlisted account (deployed). Access to the faculty GCP project must be confirmed before Sprint 3.

### 2.2 Feasibility Rationale for a 2-Person Team

A 2-person team is viable for this project's defined scope for the following reasons:

1. **Workload separation is clean.** The two members meet at a small number of deep module interfaces, allowing them to work in parallel across sprints without frequent merge conflicts or constant coordination.
2. **AI specialization directly covers the hardest features.** The most algorithmically complex components — SM-2 scheduling, fuzzy answer grading, and the optional Vertex AI question generation — fall naturally within Member 2's specialization, reducing research overhead.
3. **MoSCoW scoping is conservative.** The MVP is deliberately restricted to 8 weeks, with Should-Have and Could-Have features buffered into Sprints 5–6. This leaves room for the team to absorb unexpected delays without descoping the core product.
4. **Serverless infrastructure reduces ops burden.** Using Cloud Run, Firebase Hosting, and managed Cloud SQL eliminates server administration overhead that would otherwise require a dedicated DevOps role.

> [!IMPORTANT]
> **Bus Factor Acknowledgement:** With a 2-person team, each technical domain has a bus factor of 1. To mitigate this, both members will participate in code review for all pull requests, and shared documentation (API contracts, schema migrations) will be maintained in the repository throughout the project — not written retroactively in the final sprint.

---

## 3. Project Scope & Feature Prioritization (MoSCoW Framework)

To guarantee high engineering quality within the strict 3-month timeframe, features are scoped using the **MoSCoW** prioritization model.

> [!IMPORTANT]
> **Key Architectural Decision: Unified Item Engine**  
> Rather than building two disconnected sub-applications ("Vocabulary App" and "Exam App"), the system unifies them under a single polymorphic **Question/Item Engine**. A vocabulary card is simply a short-answer question, while an exam concept is a structured-answer question. This cuts backend code redundancy by ~50%.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Unified Data Schema                             │
│                                                                        │
│  [ Course / Subject ] ──> [ Topic / Module ] ──> [ Revision Item ]     │
│                                                          │             │
│        ┌─────────────────────────────────────────────────┴────────┐    │
│        ▼                                                          ▼    │
│  Format: Vocabulary / Terminology                 Format: Exam Concept │
│  Prompt: "Ephemeral"                              Prompt: "Explain MVCC│
│  Target: "Lasting for a very short time"                  in PostgreSQL"│
│  Validation: Fuzzy string match                   Validation: Keywords │
│                                                   & Self-assessment    │
└────────────────────────────────────────────────────────────────────────┘
```

### 3.1 Must-Have (MVP - Weeks 1 to 8)
- **Authentication & Domain Locking:** Google OAuth via **Firebase Authentication / GCP Identity Platform**, strictly restricted to `@fulbright.edu.vn` university email accounts.
- **Structured Tabular Revision Workspace:** Notion-style responsive data table allowing students to organize items with metadata: Question, Target Answer, Topic Tag, Difficulty, Status (*Unattempted, Learning, Mastered*), and Next Review Date.
- **Spaced Repetition Engine (SM-2 Implementation):** Deterministic algorithm calculating review intervals ($I_n$), repetition number ($n$), and easiness factor ($EF$) based on student recall ratings (1–5).
- **Dual Active Recall Modes:**
  1. *Quick Self-Assessment Mode:* Flip card $\rightarrow$ reveal answer $\rightarrow$ self-rate recall (1 to 5).
  2. *Active Typing Mode:* Prompt presented $\rightarrow$ user types answer $\rightarrow$ automated similarity score computed $\rightarrow$ instant manual override button (*"I was right"*).
- **Community Question Bank:** Shared course repository where students can publish questions and "fork" peer-contributed questions into their personal revision table.
- **Basic Cohort Coverage Heatmap:** Visual breakdown comparing personal topic revision percentage vs. the cohort average.
- **Containerized Cloud Deployment:** Backend packaged in a Docker container running on **Google Cloud Run** connected to a managed **Google Cloud SQL (PostgreSQL)** database.

### 3.2 Should-Have (Weeks 9 to 11)
- **Exam Countdown Mode:** Dynamic adjustment of the SM-2 intervals as the target exam date approaches, prioritizing high-yield unmastered items.
- **Community Peer-Review & Verification:** Upvoting/downvoting on shared questions, with a "Verified by Course TA/Top Contributor" badge.
- **Bulk CSV/JSON Import:** Easy onboarding allowing students to upload existing word lists or syllabus review sheets.
- **Automated CI/CD:** GitHub Actions building and deploying directly to Google Cloud Run upon merging to `main`.

### 3.3 Could-Have (Post-MVP / Stretch Goals on GCP)
- **AI-Assisted Question Generation (Vertex AI):** Utilizing the course's GCP credit allocation to interface with **Google Vertex AI (Gemini 1.5 Flash)** to draft question-answer pairs from uploaded course notes (with human TA review).
- **Semantic Similarity via `pgvector`:** Enabling the `pgvector` extension in Cloud SQL to perform vector cosine similarity for open-ended conceptual questions.

### 3.4 Won't-Have (Explicitly Out of Scope for 3 Months)
- Real-time collaborative multi-cursor cell editing (Google Docs style CRDTs) — replaced by safe asynchronous publish/fork workflows.
- Native iOS/Android apps (a mobile-responsive Progressive Web App will be used instead).
- Full LMS grading, grading rubrics, or assignment submission portals.

---

## 4. Technical Approach & Cloud Architecture

### 4.1 Google Cloud Platform (GCP) System Architecture

```mermaid
graph TD
    User["👤 Student / FUV Cohort\n(@fulbright.edu.vn)"]
    
    subgraph Edge ["🌐 Edge & Client Layer"]
        FirebaseHost["Firebase Hosting (GCP)\n• Global CDN\n• React / Vite SPA"]
        FirebaseAuth["Firebase Auth / GCP Identity\n• Google OAuth SSO\n• Domain-locked to @fulbright.edu.vn"]
    end

    subgraph Compute ["⚙️ Serverless Application Layer"]
        CloudRun["Google Cloud Run (Serverless Container)\n• Node.js / FastAPI REST API\n• Auto-scales to 0 (Preserves Credits)\n• Native HTTPS & Zero Server Management"]
        SecretMgr["GCP Secret Manager\n• DB Passwords & JWT Secrets"]
    end

    subgraph Data ["💾 Managed Data Layer"]
        CloudSQL[("Google Cloud SQL (PostgreSQL)\n• Relational DB for SM-2 & Aggregations\n• pgvector enabled for similarity search")]
        CloudStorage[("Google Cloud Storage (GCS)\n• Course Syllabus & Seed Data")]
    end

    subgraph AI ["🧠 (Optional Stretch) AI Layer"]
        VertexAI["Google Vertex AI\n• Gemini 1.5 Flash API\n• Billed directly to GCP project credits"]
    end

    User --> FirebaseHost
    User --> FirebaseAuth
    FirebaseHost --> CloudRun
    FirebaseAuth -.->|"JWT Bearer Token"| CloudRun

    CloudRun --> CloudSQL
    CloudRun --> CloudStorage
    CloudRun --> SecretMgr
    CloudRun -.-> VertexAI
```

### 4.2 Technology Stack Details
- **Frontend Client:** React (Vite) + TypeScript.
  - *UI & Tables:* Vanilla CSS / TailwindCSS + **TanStack Table v8** (virtualized rendering for fast scrolling through large question sets).
  - *Formatting:* Markdown + KaTeX (rendering equations, math, and code blocks).
  - *Hosting:* **Firebase Hosting** (Google Cloud global CDN, custom domain support, zero server cost).
- **Identity & Authentication:** **Firebase Authentication (GCP Identity Platform)**.
  - Google Sign-In with strict domain whitelist (`@fulbright.edu.vn`). Eliminates custom password hashing, reset emails, and token vulnerabilities.
- **Backend API:** Node.js (Express/NestJS) or Python (FastAPI) packaged via **Docker**.
  - Deployed on **Google Cloud Run** (fully managed serverless container runtime).
  - Scales to 0 when idle, resulting in near-zero compute credit drain during off-hours.
- **Database:** **Google Cloud SQL for PostgreSQL**.
  - Provides ACID compliance for spaced repetition logs and complex relational aggregations (`GROUP BY topic_id`).
  - Native support for the `pgvector` extension for future semantic matching.
- **Configuration & Security:** **GCP Secret Manager**.
  - All database credentials and environment secrets are injected at runtime into Cloud Run, enforcing professional 12-factor application security.
- **Core Algorithms:**
  1. **Spaced Repetition (SuperMemo SM-2):**
     $$EF' = EF + (0.1 - (5 - q) \times (0.08 + (5 - q) \times 0.02))$$
     Interval calculation: $I(1) = 1$, $I(2) = 6$, $I(n) = I(n-1) \times EF'$.
  2. **Answer Similarity Evaluation (Two-Tier):**
     - *Vocabulary / Short Answers:* Fast, deterministic string metrics combining **Levenshtein Distance** and **Token Sort Ratio** (handles minor typos, casing, and word re-ordering).
     - *Conceptual / Descriptive Answers:* Keyword presence checking paired with **Student Confirmation Override** (*"I was right / Accept my answer"*).

---

## 5. Resource Requirements & GCP Budget Optimization

Because the course faculty is sponsoring Google Cloud resources, optimizing credit consumption is a primary feasibility goal. We avoid costly always-on Virtual Machines (Compute Engine) or Kubernetes (GKE), choosing serverless and micro-tiered services instead.

### 5.1 Cloud Resource Budget Allocation (Monthly Breakdown)

| GCP Service | Tier / Sizing | Purpose | Est. Monthly Cost | Funding Source |
| :--- | :--- | :--- | :---: | :--- |
| **Firebase Hosting** | Free Tier (Spark) | Frontend SPA hosting & Global CDN | $0.00 | Included free |
| **Firebase Auth** | Identity Platform Free Tier | Google SSO for `@fulbright.edu.vn` (< 50,000 MAU) | $0.00 | Included free |
| **Google Cloud Run** | 1 vCPU, 512 MB RAM, `min-instances: 0` | Serverless Backend REST API (auto-scales to zero) | ~$1.00 – $3.00 | Sponsored GCP Credits |
| **Google Cloud SQL** | PostgreSQL `db-f1-micro` (1 shared vCPU, 0.6 GB RAM, 10 GB SSD) | Core relational database & revision logs | ~$9.00 – $13.00 | Sponsored GCP Credits |
| **GCP Secret Manager** | Standard (< 10 secrets) | Database passwords & runtime API secrets | < $0.10 | Sponsored GCP Credits |
| **Cloud Storage (GCS)** | Standard Bucket (< 5 GB) | Course syllabus files & question seed backups | < $0.20 | Sponsored GCP Credits |
| **Vertex AI (Optional)** | Gemini 1.5 Flash ($0.075 / 1M input tokens) | Stretch goal: AI question generation | ~$1.00 – $2.00 | Sponsored GCP Credits |
| **Total Cloud Run Rate** | **Optimized Serverless Footprint** | **Entire Production Environment** | **~$12.00 – $18.00 / month** | **Well within standard course allocation ($50–$100)** |

### 5.2 Credit Preservation Strategies
1. **Scale-to-Zero Compute:** Cloud Run instances terminate when no requests arrive (e.g., overnight), consuming zero compute credits.
2. **Right-Sized Managed Database:** Using `db-f1-micro` prevents the common student mistake of provisioning expensive multi-core instances ($100+/mo).
3. **Automated Billing Alerts:** A GCP Cloud Billing Budget Alert is configured with email webhooks at **$20.00, $40.00, and $60.00** to ensure the project never exceeds faculty budget allocations.

---

## 6. Agile Development Schedule & Iterative Feedback Cycles (12 Weeks)

Rather than following a traditional Waterfall model with "Big Upfront Infrastructure Setup," the project adopts an **Iterative & Incremental Agile lifecycle (Scrum-based 2-week Sprints)**.

> [!TIP]
> **Why Cloud Deployment is Scheduled for Sprint 3 (Not Day 1):**
> 1. **Credit Preservation:** Managed databases like Cloud SQL bill continuously per hour once provisioned. Developing locally for the first 4 weeks saves ~30% of your faculty credit allocation.
> 2. **Rapid Schema Iteration:** In Sprints 1–2, database models change daily. Running migrations locally in Docker (`docker compose up`) is instantaneous and frictionless compared to remote Cloud SQL proxies.
> 3. **Early Value & Faster Feedback:** The team focuses on shipping a working personal revision prototype first to test core active recall UX with peers before spending time on cloud IAM and deployment pipelines.

```mermaid
gantt
    title Agile 2-Week Sprint Roadmap with Feedback Milestones
    dateFormat  YYYY-MM-DD
    
    section Sprint 1 - Local Skeleton W1-2
    Reqs Data Modeling and Local Docker  :done,    s1_1, 2026-10-01, 10d
    Local Walking Skeleton Prototype     :done,    s1_2, after s1_1, 4d
    Milestone 1 - Arch Approval          :milestone, m1, after s1_2, 0d

    section Sprint 2 - Core Engine W3-4
    SM-2 Algorithm and Unit Tests        :active,  s2_1, after s1_2, 7d
    Dual Recall UX Typing and Flip       :active,  s2_2, after s2_1, 7d
    Milestone 2 - Peer Usability Review  :milestone, m2, after s2_2, 0d

    section Sprint 3 - Cloud and Alpha W5-6
    GCP Cloud Run and Cloud SQL Setup    :         s3_1, after s2_2, 6d
    Firebase Auth with FUV Domain SSO    :         s3_2, after s3_1, 4d
    Course Bank and Question Forking     :         s3_3, after s3_1, 8d
    Milestone 3 - Midterm Live Demo      :milestone, m3, after s3_3, 0d

    section Sprint 4 - Cohort Telemetry W7-8
    Aggregation Queries and DB Indexing  :         s4_1, after s3_3, 7d
    What Am I Missing Heatmap UI         :         s4_2, after s4_1, 7d
    Milestone 4 - Pilot Launch 1 Course  :         s4_3, after s4_2, 0d

    section Sprint 5 - Seeding and CICD W9-10
    FUV Syllabus Seeding and TA Badges   :         s5_1, after s4_2, 7d
    GitHub Actions CICD to Cloud Run     :         s5_2, after s5_1, 5d
    Milestone 5 - TA Verification Review :milestone, m5, after s5_2, 0d

    section Sprint 6 - Hardening W11-12
    Security Audit Cloud Logging E2E     :         s6_1, after s5_2, 8d
    Final Report and Presentation Prep   :         s6_2, after s6_1, 6d
    Milestone 6 - Final Course Defense   :milestone, m6, after s6_2, 0d
```

### 6.1 Agile Sprint Implementation & Feedback Overview

| Sprint & Timeline | What We Will Build (Implementation Focus) | Working Deliverable | Feedback & Review Checkpoint |
| :--- | :--- | :--- | :--- |
| **Sprint 1**<br>Weeks 1–2 | System architecture, PostgreSQL schema design, and local Docker dev setup | **Local Prototype:** Minimal table where a student can create and view revision questions | **Professor Review:** Requirements and architecture sign-off *(Cloud spend: $0.00)* |
| **Sprint 2**<br>Weeks 3–4 | Spaced repetition algorithm (SM-2) and active recall UX (typing vs. flip mode) | **Personal Revision App:** Working local application with automated review intervals | **Peer Testing:** Usability test with 3–5 classmates to evaluate recall UI friction |
| **Sprint 3**<br>Weeks 5–6 | Deploy to **Google Cloud Run** + **Cloud SQL**, Firebase Auth (`@fulbright.edu.vn`), and question sharing | **Live Alpha Platform:** Cloud-hosted app with FUV Google SSO and community question bank | **Midterm Demo:** Live cloud demonstration to professor & course TAs |
| **Sprint 4**<br>Weeks 7–8 | Cohort telemetry aggregations and the "What Am I Missing?" gap heatmap | **Telemetry Dashboard:** Visual heatmap comparing personal revision to cohort averages | **Course Pilot:** Beta trial with 1 real FUV course section (e.g., Intro to CS) |
| **Sprint 5**<br>Weeks 9–10 | Seed 50+ official FUV syllabus questions, add TA verified badges, and setup CI/CD | **Feature-Complete Platform:** Seeded question bank with automated testing & deployment | **TA Review:** Feedback on question accuracy, upvoting, and moderation controls |
| **Sprint 6**<br>Weeks 11–12 | End-to-end testing, Cloud Logging latency monitoring, and final bug triage | **Production Release:** Hardened, stable platform with complete technical documentation | **Final Defense:** Capstone presentation and live grading defense |

### 6.2 Sprint-by-Sprint Narrative & Feedback Loops

- **Sprint 1 (Weeks 1–2): Inception & Local "Walking Skeleton"**
  - *Engineering Focus:* User stories, relational schema design, local Docker environment (`docker-compose` with PostgreSQL, backend, and React).
  - *Sprint Deliverable:* A functional local prototype where a user can add a question and view it in a table.
  - *Feedback Loop:* Architecture & requirements sign-off with the course professor. **Cloud spend: $0.00.**

- **Sprint 2 (Weeks 3–4): Personal Active Recall & SM-2 Engine**
  - *Engineering Focus:* SuperMemo SM-2 interval calculations, unit test suite, and the Dual Recall interface (Quick Flip vs. Typing with fuzzy distance).
  - *Sprint Deliverable:* A working personal revision app on localhost with automated review scheduling.
  - *Feedback Loop:* Usability test session with 3–5 classmates to evaluate typing fatigue vs. self-assessment accuracy.

- **Sprint 3 (Weeks 5–6): Cloud Deployment & Community Alpha**
  - *Engineering Focus:* Containerize backend with Docker, deploy to **Google Cloud Run**, provision **Cloud SQL (`db-f1-micro`)**, and configure **Firebase Auth** with `@fulbright.edu.vn` Google SSO. Build community question bank & forking.
  - *Sprint Deliverable:* Live, secure HTTPS staging URL. Students can sign in and fork shared questions.
  - *Feedback Loop:* **Midterm Evaluation Demo** with the professor and TAs. Cloud billing starts here (saving 4 weeks of credit consumption).

- **Sprint 4 (Weeks 7–8): Cohort Telemetry & Gap Detection**
  - *Engineering Focus:* High-performance SQL aggregation queries (`GROUP BY topic_id`), database indexing, and the "What Am I Missing?" visual heatmap.
  - *Sprint Deliverable:* Live dashboard showing class revision distribution vs. student coverage.
  - *Feedback Loop:* Beta release to 1 FUV cohort section (e.g., Intro to CS). Gather user feedback on whether the gap metric motivates studying.

- **Sprint 5 (Weeks 9–10): Course Seeding, CI/CD & TA Badges**
  - *Engineering Focus:* Pre-seeding 50+ verified syllabus questions, adding TA/Instructor "Verified" badges, establishing automated GitHub Actions CI/CD to Cloud Run.
  - *Sprint Deliverable:* Feature-complete, populated course environment with automated test & deploy pipelines.
  - *Feedback Loop:* Review with course TAs to evaluate question quality and moderation controls.

- **Sprint 6 (Weeks 11–12): Hardening, Observability & Final Defense**
  - *Engineering Focus:* End-to-end testing (Playwright), monitoring latency via GCP Cloud Logging, Secret Manager audit, load testing basic traffic.
  - *Sprint Deliverable:* Production release, final project report, and live demonstration.
  - *Feedback Loop:* Final academic project defense and grading presentation.

---

## 7. Comprehensive Risk Analysis & Mitigation Strategies

| # | Risk Identified | Likelihood | Impact | Concrete Engineering Mitigation |
| :- | :--- | :---: | :---: | :--- |
| **R1** | **Time Constraint:** 3 months is insufficient to build two distinct applications (Vocab + Exam). | **High** | **Critical** | **Unified Architecture:** Unify both features under a single polymorphic data model (`RevisionItem`). Vocab and exam prompts use the exact same SM-2 scheduler, differing only in prompt length and answer validation threshold. |
| **R2** | **UX Friction:** Users dislike tedious manual typing for every question. | **High** | **Moderate** | **Dual Recall Modes with Override:** Provide a fast "Flip & Self-Rate" mode (Anki style) alongside the typing mode. In typing mode, always provide a one-click *"I was right"* override button to prevent frustration from strict string mismatches. |
| **R3** | **Content Reliability:** Peer-shared questions and answers may contain factual errors. | **Medium** | **High** | **3-Layer Quality Control:**<br>1. *Pre-seeded Foundation:* Seed 50+ vetted questions per course from official syllabi.<br>2. *Community Voting:* Upvote/downvote ratio displayed on every shared item.<br>3. *TA Badge:* Allow course instructors/TAs to pin "Verified" questions. |
| **R4** | **Algorithm Fragility:** Similarity grading fails on paraphrased answers; SM-2 intervals feel inappropriate. | **Medium** | **Moderate** | **Deterministic Algorithms over Black-Boxes:**<br>- Use battle-tested **SuperMemo SM-2** (empirically validated over 30 years).<br>- Avoid unpredictable black-box LLM grading in the critical loop; use token-sort string distance for vocabulary, and keyword matching + user confirmation for complex answers. |
| **R5** | **Cold Start Problem:** Empty community space if too few students join initially. | **High** | **High** | **Targeted FUV Launch + Demo Seeding:**<br>- Restrict initial launch to **2 specific high-enrollment FUV courses** (e.g., Intro CS and French/Vietnamese).<br>- Include an automated database seed script generating realistic cohort telemetry, ensuring the "What am I missing?" dashboard is fully demonstrable even with low concurrent traffic on demo day. |
| **R6** | **Cloud Budget Runaway:** Accidental overconsumption of professor's GCP credits by unmonitored compute or oversized instances. | **Medium** | **High** | **Serverless Architecture & Budget Thresholds:**<br>- Deploy on **Cloud Run with scale-to-zero** (`min-instances: 0`).<br>- Strictly provision shared-core Cloud SQL (`db-f1-micro`).<br>- Configure GCP Billing Alerts at **$20, $40, and $60** with email webhooks. |

---

## 8. Conclusion & Feasibility Verdict

The project is **technically, operationally, and economically feasible** within the 3-month timeframe:
- **Economically Feasible:** Utilizing a serverless, right-sized architecture on **Google Cloud Platform** keeps total operating expenses under **$15.00/month**, easily accommodated by standard academic GCP credit allocations.
- **Technically Feasible:** Built on industry-standard cloud patterns (Firebase Hosting + Auth, Cloud Run Docker containers, managed Cloud SQL, Secret Manager) and deterministic algorithms (SM-2, Levenshtein distance).
- **Operationally Feasible:** By integrating `@fulbright.edu.vn` single sign-on and seeding real questions from recurring FUV courses, the platform eliminates user onboarding friction and provides immediate value to test cohorts.
