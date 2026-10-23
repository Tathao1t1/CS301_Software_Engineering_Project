# Software Architecture Sketch

![Architecture sketch of the Revision Platform](diagrams/architecture.svg)

Reading the sketch:

- Large shaded box: where a group of layers runs (the learner's browser, the backend on Cloud Run).
- White box: a layer, or a module inside the domain layer.
- Solid arrow: a request or data moving in that direction. Dashed arrow: a check or setup step, not part of normal request traffic.
- Dashed module border: code that runs as a batch job, not on user requests.

## Architectural style

**Layered architecture, with the domain layer divided into modules.**

The system is cut in two directions. Layers cut it horizontally, by technical job; modules cut the domain layer vertically, by feature.

### Layered

Every request passes down through four layers, and each layer calls only the layer directly below it.

| Layer | Runs in | Job | Knows nothing about |
|---|---|---|---|
| **Presentation** | The learner's browser (React app) | Draws the screens and sends requests | Business rules, the database, Gemini |
| **API** | Backend | Receives HTTP requests, checks the sign-in token, validates input, calls the right module | Business rules |
| **Domain** | Backend | The business rules: grading, SM-2 scheduling, give-to-get, slide citations | HTTP, SQL, which LLM is used |
| **Infrastructure** | Backend | Talks to the outside world: SQL repositories, the Gemini client, the Cloud Storage client | Why it is being asked |

Below the infrastructure layer sit the data stores and external services: PostgreSQL with pgvector, Cloud Storage, Gemini and Firebase Authentication.

Placed on machines, these layers form three tiers: the browser, the backend server and the data stores. "Why these choices" explains how the tiers and layers were chosen.

Not allowed, for example: the presentation layer reading the database, or an API route calling Gemini directly. Both skip a layer.

### Modular

The domain layer is divided into four modules, one per feature area. Each module has a small public interface, hides how it works, and owns its own tables.

| Module | Feature area |
|---|---|
| **Courses & Content** | Universities, courses, topics, revision items, joining a course |
| **Review Engine** | Due list, LLM grading, SM-2 scheduling |
| **Community Pool** | Give-to-get sharing, clustering similar items, ranking by gaps |
| **Question Generator** | Turning slides into cited items (runs as a batch job) |

Two rules apply:

- **Modules call each other only through their interfaces.** The Review Engine asks Courses & Content for an item's target answer; it never queries the items table itself.
- **A module reads and writes only its own tables.** Only the Review Engine touches review state, so no other module can see how well a learner is doing.

### The two together

Each module has its own slice of every backend layer:

| | Courses & Content | Review Engine | Community Pool | Question Generator |
|---|---|---|---|---|
| **API** | `/courses` routes | `/reviews` routes | `/pool` routes | none (batch job) |
| **Domain** | joining, items | grading, SM-2 | give-to-get, ranking | quote-on-slide check |
| **Infrastructure** | SQL | SQL, Gemini | SQL, pgvector | Gemini, Cloud Storage |

## Main components

| Component | Responsibility |
|---|---|
| **React SPA** (Firebase Hosting) | The four screens: Review, Courses & topics, Write first, Community pool. Holds no business rules. |
| **Firebase Authentication** | Google sign-in for any Google account (D19). Issues the ID token the browser sends with every request. |
| **API layer** | REST routes, ID token check, request and response validation. Generates the OpenAPI spec that the front end's TypeScript types are built from. |
| **Courses & Content** | Universities, courses, topics and revision items (one item model for vocabulary and exam questions); joining a course with university code, student ID and course code (D24). |
| **Review Engine** | Due list (D25), LLM grading of typed answers to Correct / Not quite (D22), "I was right" override, Hard / Good / Easy rating and SM-2 scheduling (D23). |
| **Community Pool** | Give-to-get sharing per course (D1–D2), clustering near-duplicate items with pgvector (D7), ranking by importance and the learner's gaps. Never exposes another learner's mastery data (D3–D4). |
| **Question Generator** | Offline job: reads course slides, asks Gemini for items, keeps only items whose quote is really on the cited slide (D9). Not on the request path. |
| **Infrastructure layer** | Repositories (all SQL), the Cloud Storage client and the Gemini client (prompts, retries, timeouts). The only code that talks to outside systems. |
| **Cloud SQL — PostgreSQL + pgvector** | Users, courses, items, schedules, review log, embeddings. |
| **Cloud Storage** | Course slides and seed data. |
| **Secret Manager** | Database password and API keys, injected into the container at deploy time. |
| **Vertex AI — Gemini** | Grades answers, generates slide-grounded items, produces embeddings. |

## Why these choices

### Tiers and layers answer different questions

"Three-tier client–server" and "layered" are often presented as alternatives, but they describe different things:

- A **tier** is **physical**: a separate place where code runs, such as the learner's browser, a server, or a database server. Tiers talk to each other over a network.
- A **layer** is **logical**: a group of code with one kind of responsibility, such as handling requests or applying business rules. Layers can share one machine.

A three-tier client–server system is a layered architecture whose layers are spread over three machines. So the choice was made in two steps: first how many tiers, then how to layer and divide the code inside them.

| Tier (where it runs) | Layers it holds |
|---|---|
| **Client:** the learner's browser | Presentation |
| **Application:** the backend on Cloud Run | API, domain (four modules), infrastructure |
| **Data:** Cloud SQL and Cloud Storage | The stored data itself |

### What the architecture had to satisfy

1. **Privacy rules that learners cannot get around.** Others may see that a learner revises an item, never how well (D3–D5). Student IDs are never shown to other learners (D20).
2. **Secrets kept off learners' devices:** the Gemini credentials and the database password.
3. **Verdicts that can be trusted.** LLM verdicts and ratings drive the SM-2 schedule and feed the cohort gap calculation, so a learner must not be able to fake them.
4. **Shared data across learners.** The community pool, clustering and cohort gaps need one central database with SQL and pgvector.
5. **Change in the parts still undecided.** The grader's details, the LLM provider, the fallback and the ranking formula are open questions.
6. **One developer and a 12-week schedule.** Few moving parts, and code that can be tested piece by piece.
7. **Low cost** (D26).

### Step 1: how many tiers

| Option | What it means | Verdict |
|---|---|---|
| **One tier** | Everything runs in the browser and data stays on the device | Rejected for the real app: no sharing between learners, and nowhere safe for the Gemini key. This is exactly what the prototype does, which is fine for a throwaway prototype. |
| **Two tiers** | The browser talks straight to a database or a backend-as-a-service (such as Firestore) | Rejected: the business rules would sit in the browser or in database security rules. Learners could read raw data, fake verdicts or bypass the privacy rules, and calling Gemini would still need server code. |
| **Three tiers** | Browser → application server → database | **Chosen.** |

Why three tiers satisfies the needs above:

- **The rules run where learners cannot touch them** (needs 1 and 3). The browser only shows what the application tier sends. The privacy rules, grading and scheduling all run on the server, so editing the app in the browser cannot change a verdict or reveal someone's mastery data.
- **Secrets stay on the server** (need 2). Only the application tier holds the Gemini credentials and the database password.
- **One shared database** (need 4). Every learner's data meets in Cloud SQL, where the pool and cohort aggregates can be computed with SQL and pgvector.
- **Each tier can change on its own.** The React app can be redesigned without touching the server, and the server can change its grading without a new app release.
- **Each tier maps onto a managed Google Cloud service:** Firebase Hosting, Cloud Run and Cloud SQL. There are no servers to administer (needs 6 and 7).

### Step 2: layers inside the application tier

Three tiers say where code runs, not how the backend code is organised. Without layers, one route function could check the token, query SQL, call Gemini and apply SM-2 all at once. That works at first, but it is hard to test and hard to change. Splitting the backend into API, domain and infrastructure layers gives:

- **Separation of concerns.** HTTP handling, business rules and database or LLM access each live in one place, so a change to one does not ripple into the others.
- **Testability** (need 6). The domain rules (SM-2, give-to-get, the slide citation check) can be unit-tested without a web server, a database or Gemini, using a fake Gemini that returns fixed verdicts.
- **Replaceable parts** (need 5). Moving from the free Gemini API in development to Vertex AI for the pilot (D26), adding a `rapidfuzz` match before the LLM, or changing provider touches only the infrastructure layer.
- **One security checkpoint** (need 1). Every request passes through the API layer, so the sign-in check cannot be forgotten on a single route.

### Step 3: modules inside the domain layer

Layers alone would still leave every business rule in one big domain layer. Dividing it by feature into four modules adds:

- **Changes stay local** (need 5). Grading prompts, SM-2 numbers, clustering and ranking formulas are hidden inside their module, so they can change without touching the rest.
- **Privacy by structure** (need 1). Only the Review Engine owns review state, so the Community Pool can get gap information only as aggregates through `gap_signals` (D3–D5). The rule is built into the structure, not left to every query.
- **Manageable for one developer** (need 6). Each module can be built, read and tested on its own, one feature area at a time.
- **Room to grow.** A new feature, such as the Pomodoro timer planned for later, becomes a new module rather than code spread across the existing ones.

### Trade-offs we accept

| Cost of this choice | Why it is acceptable |
|---|---|
| Every action is a network round trip from browser to server to database | A few database queries take milliseconds; the noticeable wait is the Gemini call, which would exist in any design. |
| More parts to set up than a two-tier app: hosting, Cloud Run and Cloud SQL | All three are managed services; Cloud SQL is the biggest fixed cost, so it is not created until Sprint 3. |
| Simple reads (e.g. listing topics) still pass through every layer, even when the domain layer adds little | One consistent path is easier to follow and secure than special cases. |
| Layer and module boundaries are rules, not walls | A check such as `import-linter` in CI can flag code that skips a layer or reaches into another module. |

## Deep dive

### Module view

The sketch shows what talks to what. This view shows what each backend module offers, what it hides, and which data it owns. Function names are indicative; the real contracts come with the code.

![Module view of the backend](diagrams/architecture_modules.svg)

Two rules hold the design together:

- **A module touches only its own tables.** The Community Pool never reads review state; it calls `gap_signals`, which returns aggregates across sharing learners only (D5), with the minimum cohort size applied. This is how "others see that you revise an item, never how well" (D3–D4) is enforced by structure rather than by remembering to filter.
- **Modules call each other only through their interfaces.** The Review Engine asks Courses & Content for an item's question and target answer; it never queries the items table itself. Grading prompts, SM-2 numbers, clustering and ranking formulas can then change without touching any other module.

Courses & Content is the module everyone depends on, so its interface should settle first.

### One request through the layers: grading an answer

This is the busiest path in the system; the sequence diagram in `UML_diagram.md` shows the same flow from the learner's side.

1. **Browser.** The React app sends `POST /reviews/answers` with the item ID and the typed answer, and the Firebase ID token in the `Authorization` header.
2. **API layer.** Verifies the token (Firebase Admin SDK, checking Google's public keys, which are cached so this is usually not a network call), turns it into a user ID, validates the body, and calls `review_engine.submit_answer(user_id, item_id, answer)`.
3. **Review Engine.** Gets the question and target answer from `courses_content.get_items`, checks that the item is in this learner's set, and asks the Gemini client for a verdict. The Gemini client applies a timeout and has thinking turned off. The engine stores the verdict as a pending review-log entry and returns the verdict and target answer. **The schedule is not changed yet.**
4. **Browser.** Shows the verdict. The learner may press "I was right", then rates Hard / Good / Easy, or presses Next after Not quite.
5. **Second request.** `POST /reviews/outcomes` carries the outcome and whether the verdict was overridden. `review_engine.record_outcome` maps it to an SM-2 quality (D23), updates the review state, completes the log entry and returns the next due date.

Splitting grading from scheduling means an override never has to undo an update. Most of the learner's wait is the Gemini call in step 3; everything else is a few database queries.

### Where it runs: local first, then Google Cloud

| Part | Sprints 1–2: on the laptop ($0) | Sprint 3 onwards: pilot |
|---|---|---|
| React app | Vite dev server | Firebase Hosting |
| Backend | FastAPI in Docker (`docker compose`), auto-reload | The same image on Cloud Run, `min-instances: 0` |
| Database | PostgreSQL + pgvector container | Cloud SQL `db-f1-micro` |
| Sign-in | Firebase Authentication (free), or its local emulator | Firebase Authentication |
| Gemini | Gemini API free tier, test data only (D26) | Vertex AI on the faculty credits (D26) |
| Slides | Local folder | Cloud Storage |
| Secrets | `.env` file, never committed | Secret Manager |
| Question Generator | Script run by hand | The same script, or a Cloud Run job |

Only the infrastructure layer knows which column it is running in; switching from the free Gemini API to Vertex AI is a configuration change in the Gemini client, not a code change in the modules.

### Quality goals and how the architecture meets them

| Goal | How |
|---|---|
| **Privacy** (D3–D5, D20, Decree 13/2023) | Mastery data stays inside the Review Engine; the pool gets aggregates only. No endpoint returns another learner's student ID. Gemini prompts contain the question and answers, never names or student IDs. |
| **Low cost** (D26) | The backend scales to zero on Cloud Run; a Flash-Lite-class model with thinking off; a request quota on the Vertex AI API plus budget alerts; question generation in batch mode. |
| **Responsiveness** | Only `submit_answer` waits on Gemini; the due list, ratings and pool are plain database queries. The fallback when Gemini is slow is still open (D22). |
| **Maintainability for one developer** | One repository, one backend language, modules with narrow interfaces, front-end types generated from the API's OpenAPI spec. |
| **Testability** | Domain modules depend on the infrastructure layer through interfaces, so tests can use a fake Gemini that returns fixed verdicts and an in-memory schedule. |
| **Trustworthy content** (D9) | The Question Generator rejects any item whose quote is not on the cited slide before anything is saved. |

### Alternatives considered

| Alternative | Why not |
|---|---|
| **Firebase only** (Firestore + Cloud Functions, no own backend) | Fewer parts, but cohort aggregates and pgvector clustering need SQL, and the privacy rules would be spread across security rules and functions instead of one module. |
| **Node API plus a Python worker** | Two languages and two deployments; rejected in D18 because grading, embeddings and slide extraction are all Python. |
| **Server-rendered pages** instead of a single-page app | Simpler to build, but the review loop (hidden answer, verdict, override, rating) is highly interactive, and the stack already chose React. A reasonable alternative, not a wrong one. |

## Risks this architecture must handle

- **LLM grading latency.** Every typed answer waits on Gemini (D22). The Gemini client needs a timeout and a fallback; the fallback is still an open question in `decisions.md`.
- **Cold starts.** After an idle period the first request starts a new container. Keeping imports light (no scikit-learn, D18) keeps this short.
- **LLM cost.** Grading cost grows with every answer. The pilot is capped at about 50 learners (D26), and the Vertex AI quota and budget alerts put a ceiling on mistakes such as a retry loop.
