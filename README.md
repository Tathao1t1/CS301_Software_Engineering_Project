# SnowLearning

**Remember more. Stress less.** SnowLearning is a revision web app for students at Fulbright University Vietnam. It turns lecture slides into short-answer questions, checks answers on meaning, and brings each question back shortly before you would forget it.

**[Open the app](https://136-85-75-191.sslip.io)** · **[Watch the demo](https://github.com/Tathao1t1/CS301_Software_Engineering_Project/releases/download/demo-video/SnowLearning_demo.mp4)** (3 min 21 s) · [Architecture](docs/design/architecture.md) · [Design decisions](docs/planning/decisions.md)

[![Demo video: SnowLearning, a student project at Fulbright University Vietnam](docs/images/demo-poster.jpg)](https://github.com/Tathao1t1/CS301_Software_Engineering_Project/releases/download/demo-video/SnowLearning_demo.mp4)

## What it does

- **Learn in five-minute stops.** Think about a question, read the key idea beside the professor's slide, tap to fill a gap, then recall the answer from memory.
- **Review at the right time.** The SM-2 algorithm schedules every card. Each topic is a tree that lifts off its roots while its reviews wait.
- **Answer in your own words.** Gemini judges the meaning, not the spelling, and says what was missing. You can overrule it.
- **See what you are missing.** Share your questions for a course to see your classmates', with the ones you lack first. Questions are ranked, never people.
- **Build vocabulary.** HSK 3.0 and IELTS academic word lists hold about 12,000 words, with English or Vietnamese meanings, example sentences and audio.

Any Google account can sign in, and the word lists are open to everyone. University courses need a university code, student ID and course code.

| Reviews waiting as trees | An answer graded on meaning | Classmates' questions |
|---|---|---|
| ![Review screen with five trees floating above their roots](docs/images/review-grove.jpg) | ![An answer marked Correct with the target answer below it](docs/images/grading.jpg) | ![Community screen listing questions missing from the learner's set](docs/images/community.jpg) |

## How it works

| Part | Built with |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS |
| Backend | Python 3.12, FastAPI, SQLAlchemy, Alembic |
| Database | PostgreSQL 17 with pgvector |
| Sign-in | Firebase Authentication (Google) |
| Grading and question drafting | Gemini API |
| Hosting | Google Cloud: Compute Engine and Cloud SQL |

The backend is one service divided into modules. Each module owns its tables, and other modules reach it only through a small interface:

- **Courses & Content**: courses, topics, questions and each learner's set
- **Review Engine**: grading, SM-2 scheduling and the review log
- **Community Pool**: sharing, grouping and ranking questions
- **Question Generator** and **Vocabulary**: batch jobs that prepare content and own no tables

**Questions stay tied to the slides.** Each generated question quotes its source page, and is rejected if the quote is not found there.

**Grading uses AI only when needed.** An exact match is accepted at once; anything else goes to Gemini. If Gemini is slow or unavailable, learners mark themselves.

**Progress is private.** Classmates never see a learner's name, student ID, scores or schedule. For grading, Gemini receives the question, target answer, slide quote and typed answer, but no identity or review history.

## Run it locally

You need Docker and Node.js.

```bash
git clone https://github.com/Tathao1t1/CS301_Software_Engineering_Project.git
cd CS301_Software_Engineering_Project

# Database, backend and a local sign-in emulator
docker compose up -d --build
docker compose exec backend python -m app.modules.courses.seed
docker compose exec backend python -m app.modules.vocabulary load

# Frontend
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173> and sign in with a made-up account from the emulator. API documentation is at <http://localhost:8000/api/docs>.

- **Course questions:** lecture slides and the questions made from them are not in this repository, so university courses start empty. The word lists work in full, except audio.
- **AI grading:** copy `.env.example` to `.env`, set `GEMINI_API_KEY`, and run `docker compose up -d` again. Without a key, answers that are not an exact match are self-marked.

## Tests

```bash
docker compose exec backend pytest -q     # backend
docker compose exec backend ruff check .  # backend lint

cd frontend
npm test                                  # unit tests
npm run lint
npx playwright install chromium           # first time only
npm run test:e2e                          # full app, in its own temporary stack
```

## Documentation

- [Architecture](docs/design/architecture.md) and [use cases](docs/design/use_cases.md)
- [Design decisions](docs/planning/decisions.md), with the reason for each
- [Feasibility report](docs/planning/feasibility_report.md): scope, plan and risks
- [Deployment guide](deploy/README.md)
- [Word list sources and licences](backend/app/modules/vocabulary/data/README.md)

## Credits

Built for CS301 Software Engineering at Fulbright University Vietnam.

The word lists draw on CC-CEDICT, CVDICT, the New Academic Word List, Wiktionary and Tatoeba. The word list data is shared under CC BY-SA 4.0; see [sources and licences](backend/app/modules/vocabulary/data/README.md) for full attribution. The code has no open-source licence yet.
