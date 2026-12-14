"""Draws architecture.svg and architecture_modules.svg next to this file.

Edit this script and re-run it; do not hand-edit the SVGs. Standard library only:

    python3 docs/design/diagrams/draw_architecture.py
"""
from pathlib import Path
from html import escape

INK = "#222"
GREY = "#777"


class Svg:
    def __init__(self, w, h):
        self.w, self.h, self.parts = w, h, []

    def rect(self, x, y, w, h, fill="#fff", dashed=False, rx=6, ink=INK):
        d = ' stroke-dasharray="6 4"' if dashed else ""
        self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{ink}" stroke-width="1.5"{d}/>')

    def text(self, x, y, s, size=12, bold=False, italic=False, anchor="start", mono=False, fill=INK):
        a = f' text-anchor="{anchor}" font-size="{size}"'
        if bold:
            a += ' font-weight="bold"'
        if italic:
            a += ' font-style="italic"'
        if mono:
            a += ' font-family="Menlo, Consolas, monospace"'
        self.parts.append(f'<text x="{x}" y="{y}"{a} fill="{fill}">{escape(s)}</text>')

    def line(self, x1, y1, x2, y2, color="#bbb"):
        self.parts.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="1"/>')

    def arrow(self, pts, dashed=False, both=False):
        d = ' stroke-dasharray="6 4"' if dashed else ""
        start = ' marker-start="url(#solid-rev)"' if both else ""
        p = " ".join(f"{x},{y}" for x, y in pts)
        self.parts.append(f'<polyline points="{p}" fill="none" stroke="{INK}" stroke-width="1.5"{d} marker-end="url(#solid)"{start}/>')

    def box(self, x, y, w, h, title, lines=(), dashed=False, sub=None, size=13):
        self.rect(x, y, w, h, dashed=dashed)
        cx = x + w / 2
        self.text(cx, y + 22, title, size=size, bold=True, anchor="middle")
        yy = y + 22
        if sub:
            yy += 16
            self.text(cx, yy, sub, size=11.5, italic=True, anchor="middle")
        for ln in lines:
            yy += 16
            self.text(cx, yy, ln, anchor="middle", fill=GREY if dashed else INK)

    def save(self, path):
        head = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" '
            'font-family="Helvetica, Arial, sans-serif" font-size="14">\n<defs>\n'
            '  <marker id="solid" markerWidth="12" markerHeight="10" refX="11" refY="5" orient="auto" markerUnits="userSpaceOnUse">\n'
            f'    <path d="M1,1 L11,5 L1,9 Z" fill="{INK}" stroke="{INK}" stroke-width="1"/>\n  </marker>\n'
            '  <marker id="solid-rev" markerWidth="12" markerHeight="10" refX="1" refY="5" orient="auto" markerUnits="userSpaceOnUse">\n'
            f'    <path d="M11,1 L1,5 L11,9 Z" fill="{INK}" stroke="{INK}" stroke-width="1"/>\n  </marker>\n</defs>\n'
            f'<rect width="{self.w}" height="{self.h}" fill="#fff"/>\n'
        )
        with open(path, "w") as f:
            f.write(head + "\n".join(self.parts) + "\n</svg>\n")


def overview(path):
    s = Svg(1120, 800)
    # Browser
    s.rect(40, 30, 760, 130, fill="#fafafa", rx=0)
    s.text(56, 52, "Presentation — React app in the learner’s browser (Vite dev server now; Firebase Hosting later)", size=14, bold=True)
    screens = [
        ("Home", ["due list"], False),
        ("Review", ["recall, verdict,", "Hard / Good / Easy"], False),
        ("Items", ["add, edit, remove", "personal items"], False),
        ("Courses & topics", ["join course,", "start topic"], True),
        ("Write first", ["own Q&A, then", "missed points"], True),
        ("Community pool", ["shared items,", "ranked by gaps"], True),
    ]
    for i, (t, ls, dash) in enumerate(screens):
        s.box(56 + i * 123, 66, 113, 80, t, ls, dashed=dash, size=12.5)

    # Firebase auth (planned)
    s.box(850, 52, 230, 86, "Firebase Authentication", ["Google sign-in, ID tokens", "(planned)"], dashed=True)
    s.arrow([(800, 95), (850, 95)], dashed=True, both=True)

    # Browser <-> backend
    s.arrow([(380, 160), (380, 238)])
    s.text(390, 192, "HTTPS + JSON, /api/…", size=12)
    s.text(390, 208, "typed client from the OpenAPI spec", size=11.5, italic=True)
    s.arrow([(330, 238), (330, 160)])
    s.text(320, 200, "JSON", size=12, anchor="end")

    # Backend
    s.rect(40, 238, 1040, 382, fill="#fafafa", rx=0)
    s.text(56, 260, "Backend — FastAPI in Docker (Cloud Run later)", size=14, bold=True)
    s.rect(60, 272, 1000, 54, rx=4)
    s.text(76, 292, "API layer", size=13, bold=True)
    s.text(76, 312, "routes under /api · request models · get_current_user (stub now, Firebase token check later) · get_grader · commits · errors → HTTP · owns users", size=12)
    s.arrow([(1050, 115), (1050, 272)], dashed=True)
    s.text(1044, 200, "verify ID token", size=11.5, anchor="end", italic=True)

    mods = [
        ("Courses & Content", None, ["courses, topics, items,", "each learner’s set", "", "owns: courses, topics,", "revision_items, learner_items"], False),
        ("Review Engine", None, ["due list, exact match,", "grading, SM-2, review log", "", "owns: review_states,", "review_log"], False),
        ("Question Generator", "batch job, run as a CLI", ["slides → cited items,", "reviewed, then loaded", "", "owns no tables"], False),
        ("Community Pool", "planned (D35)", ["give-to-get, clustering,", "gap ranking"], True),
    ]
    for i, (t, sub, ls, dash) in enumerate(mods):
        x = 60 + i * 255
        s.box(x, 362, 235, 128, t, ls, dashed=dash, sub=sub)
    for i in (0, 1, 3):
        x = 60 + i * 255 + 117
        s.arrow([(x, 326), (x, 362)], dashed=(i == 3))

    s.rect(60, 510, 440, 90, rx=4)
    s.text(76, 532, "Shared infrastructure", size=13, bold=True)
    s.text(76, 552, "infra/db.py: database engine, session, ORM base", size=12)
    s.text(76, 570, "config.py: settings from the environment (.env)", size=12)
    s.text(76, 588, "one session per request; the route commits", size=12, italic=True)

    s.rect(520, 510, 540, 90, rx=4)
    s.text(536, 532, "Adapters behind protocols", size=13, bold=True)
    s.text(536, 552, "review.Grader: NoGrader now → Gemini grader (planned, 8 s timeout)", size=12)
    s.text(536, 570, "generator.ItemGenerator: GeminiGenerator", size=12)
    s.text(536, 588, "extract.py: PyMuPDF text, Tesseract OCR", size=12)
    s.arrow([(177, 490), (177, 510)])
    s.arrow([(420, 490), (420, 510)])
    s.arrow([(535, 490), (535, 510)])
    s.arrow([(690, 490), (690, 510)])

    # Data stores
    s.text(40, 762, "Data stores and external services (bottom row)", size=12, bold=True)
    stores = [
        ("PostgreSQL + pgvector", ["Docker now,", "Cloud SQL later"], False),
        ("slides/ folder", ["PDFs, OCR cache,", "generated JSON"], False),
        ("Gemini API (free tier)", ["item generation from", "course material (D55)"], False),
        ("Gemini API (free tier)", ["answer grading,", "real learners (D65)"], True),
        ("Secret Manager", ["keys and passwords", "(.env now)"], True),
    ]
    for i, (t, ls, dash) in enumerate(stores):
        s.box(40 + i * 210, 660, 196, 80, t, ls, dashed=dash, size=12.5)
    s.arrow([(200, 600), (200, 660)])
    s.text(208, 634, "SQL", size=12)
    s.arrow([(600, 600), (330, 660)])
    s.text(352, 628, "read PDFs", size=12)
    s.arrow([(760, 600), (530, 660)])
    s.text(668, 640, "prompts", size=12)
    s.arrow([(930, 600), (770, 660)], dashed=True)
    s.text(860, 640, "grading", size=12, italic=True)
    s.text(40, 782, "Dashed border or arrow: planned, not built yet.", size=12, italic=True, fill=GREY)
    s.save(path)


def modules(path):
    s = Svg(1240, 560)
    s.rect(40, 20, 1160, 50, fill="#fafafa", rx=4)
    s.text(56, 40, "API layer (not a module)", size=13, bold=True)
    s.text(56, 58, "routes /api/courses, /api/items, /api/reviews, /api/pool · get_current_user · get_grader · owns the users table · never queries module tables", size=12)

    cols = [
        ("Question Generator", "batch job (CLI)", False,
         ["generate_topic", "load_topic", "ItemGenerator (protocol)", "NotApprovedForGemini"],
         ["manifests and approvals", "PDF text and OCR", "prompt design", "quote-on-page check"],
         ["none: JSON files in", "slides/<course>/generated/"]),
        ("Courses & Content", None, False,
         ["list_courses", "add_personal_item", "list_set_items", "get_set_item", "update_own_item", "remove_from_set", "find_topic", "add_slide_items"],
         ["one item model (D45)", "set membership", "duplicate questions"],
         ["courses, topics,", "revision_items,", "learner_items"]),
        ("Review Engine", None, False,
         ["due_items", "upcoming_reviews", "grade_answer", "schedule_next_review", "reviewed_learner_items", "Grader (protocol)", "NoGrader"],
         ["answer normalisation", "SM-2 numbers (EF, interval)", "UTC+7 calendar date"],
         ["review_states,", "review_log"]),
        ("Community Pool", "D79, D83; votes, reports planned", False,
         ["share_course", "stop_sharing", "shared_course_ids", "pool_view", "copy_from_pool"],
         ["give-to-get check,", "text clustering, ranking,", "minimum cohort (k = 3)"],
         ["pool_shares,", "pool_copies"]),
    ]
    W, GAP, X0, Y0, H = 215, 100, 40, 120, 350
    for i, (t, sub, dash, iface, hides, owns) in enumerate(cols):
        x = X0 + i * (W + GAP)
        s.rect(x, Y0, W, H, dashed=dash)
        fill = GREY if dash else INK
        s.text(x + W / 2, Y0 + 22, t, size=13, bold=True, anchor="middle")
        y = Y0 + 22
        if sub:
            y += 16
            s.text(x + W / 2, y, sub, size=11.5, italic=True, anchor="middle")
        y = Y0 + 46
        for label, items, mono in (("Interface", iface, True), ("Hides", hides, False), ("Owns tables", owns, False)):
            s.line(x + 10, y, x + W - 10, y)
            y += 14
            s.text(x + 12, y, label, size=11.5, bold=True, fill=fill)
            for it in items:
                y += 15
                s.text(x + 12, y, it, size=12 if not mono else 11.5, mono=mono, fill=fill)
            y += 12
    # API -> Courses, Review
    for i in (1, 2):
        cx = X0 + i * (W + GAP) + W / 2
        s.arrow([(cx, 70), (cx, Y0)])
    cx = X0 + 3 * (W + GAP) + W / 2
    s.arrow([(cx, 70), (cx, Y0)])
    # Generator -> Courses
    gx = X0 + W
    s.arrow([(gx, 230), (gx + GAP, 230)])
    s.text(gx + GAP / 2, 204, "find_topic", size=10.5, anchor="middle", mono=True)
    s.text(gx + GAP / 2, 220, "add_slide_items", size=10, anchor="middle", mono=True)
    # Review -> Courses
    rx = X0 + 2 * (W + GAP)
    s.arrow([(rx, 230), (rx - GAP, 230)])
    s.text(rx - GAP / 2, 204, "list_set_items", size=10, anchor="middle", mono=True)
    s.text(rx - GAP / 2, 220, "get_set_item", size=10.5, anchor="middle", mono=True)
    # Pool -> Courses, routed under the Review Engine
    px = X0 + 3 * (W + GAP) + W / 2
    courses_x = X0 + 1 * (W + GAP) + W / 2
    s.arrow([(px, Y0 + H), (px, Y0 + H + 22), (courses_x, Y0 + H + 22), (courses_x, Y0 + H)])
    s.text((px + courses_x) / 2, Y0 + H + 40, "course_set_links · has_joined · add_personal_item", size=10.5, anchor="middle", mono=True)
    # Pool -> Review: yes/no per set entry, counted by the pool (D83)
    rev_right = X0 + 2 * (W + GAP) + W
    pool_left = X0 + 3 * (W + GAP)
    s.arrow([(pool_left, 300), (rev_right, 300)])
    s.text((pool_left + rev_right) / 2, 274, "reviewed_", size=10.5, anchor="middle", mono=True)
    s.text((pool_left + rev_right) / 2, 290, "learner_items", size=10.5, anchor="middle", mono=True)

    s.text(40, 540, "Arrows show which module calls which. A module reads and writes only its own tables; anything else goes through another module’s interface.", size=12, italic=True)
    s.save(path)


if __name__ == "__main__":
    out = Path(__file__).parent
    overview(out / "architecture.svg")
    modules(out / "architecture_modules.svg")
