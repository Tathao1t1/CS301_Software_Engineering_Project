# Design reference (SnowLearning)

A copy of the UI design from https://github.com/Tathao1t1/revision-platform-UI at commit `dc615ed`, made in Google AI Studio from the design brief. It runs on mock data (`src/data/seedData.ts`) and is **not built, linted or type-checked** with the app.

The live app in `../src/` ports this design onto the real API. Screens whose backend does not exist yet stay here until their slice is built:

| Screen | File | Waits for |
|---|---|---|
| Join a course | `src/components/JoinCourseView.tsx` | ported to `../src/courses/JoinCourse.tsx` (D74) |
| Course and topic view | `src/components/CourseView.tsx` | courses/topics API, start topic |
| Write first, then compare | `src/components/WireframesView.tsx` | write-first (D13, if time allows) |
| Community pool | `src/components/CommunityView.tsx` | ported to `../src/pool/PoolPage.tsx` (D79); votes and reports wait for their slice |
| Design system gallery | `src/components/DesignSystemView.tsx` | reference only |

Left out of the copy: the Express server and its in-browser Gemini grading (grading stays in FastAPI, D18 and D22), the lockfile, and the original logo image (a copyrighted character; the app uses its own snowflake mark).
