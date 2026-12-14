"""SOLID-based unit and protocol-contract test suite for SnowLearning.

Traceable to `docs/testing/solid_testing_guideline.md`:
  - S (Single Responsibility): pure unit invariants for SM-2, grading, Settings, clustering, codes
  - O (Open/Closed): parameterized decision matrices & generator validation extensibility
  - L (Liskov Substitution): shared contract suites for Grader and TokenVerifier protocols
  - I (Interface Segregation): minimal stubs/callables for clustering and GeminiGrader retry policy
  - D (Dependency Inversion): injected clocks, cert fetchers, graders, dates, and privacy invariants

No test here hits the network, Gemini, Firebase, or real `time.sleep`.
"""

import base64
import json
import time
from collections.abc import Callable
from dataclasses import FrozenInstanceError, dataclass
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from google.auth import crypt, jwt
from google.genai import errors as genai_errors
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.auth import (
    CLOCK_SKEW_SECONDS,
    AuthUnavailable,
    EmulatorTokenVerifier,
    FirebaseTokenVerifier,
    Identity,
    InvalidToken,
    TokenVerifier,
)
from app.api.users import get_or_create_user
from app.config import Settings
from app.modules import courses, review
from app.modules.courses.seed import seed_courses
from app.modules.generator.pipeline import (
    MAX_GAP_CHARS,
    Candidate,
    SourceDocument,
    SourcePage,
    TopicRequest,
    aid_problem,
    check,
    rejection_reason,
)
from app.modules.pool.clustering import cluster, content_words, similar
from app.modules.review import (
    GeminiGrader,
    Grader,
    GraderUnavailable,
    GraderVerdict,
    InvalidOutcome,
    ItemNotDue,
    NoGrader,
    ReviewNotFound,
    sm2,
)
from app.modules.review.grading import is_exact_match, is_same_list, normalise

# =============================================================================================
# S — Single Responsibility Principle (Pure, isolated domain invariants)
# =============================================================================================


class TestSingleResponsibilitySM2:
    """TC-S-01, TC-S-02, TC-S-03: Pure SM-2 scheduling and memory-level rules."""

    @pytest.mark.parametrize("bad_quality", [-1, 0, 1, 6, 99])
    def test_tc_s_01_rejects_out_of_range_quality_and_keeps_new_item_immutable(
        self, bad_quality: int
    ) -> None:
        with pytest.raises(ValueError, match="quality must be 2-5"):
            sm2.next_schedule(sm2.NEW_ITEM, bad_quality)

        with pytest.raises(FrozenInstanceError):
            sm2.NEW_ITEM.interval_days = 99  # type: ignore[misc]

    def test_tc_s_02_rounds_half_up_and_grows_monotonically_on_good_and_easy(self) -> None:
        # Half-up check: interval 5 * EF 2.5 = 12.5 -> rounds up to 13 (not banker's rounding 12).
        schedule = sm2.Schedule(ease_factor=2.5, interval_days=5, repetitions=2)
        next_good = sm2.next_schedule(schedule, sm2.QUALITY_GOOD)
        assert next_good.interval_days == 13

        # Monotonic interval growth across repeated Good reviews.
        current = sm2.NEW_ITEM
        intervals: list[int] = []
        for _ in range(6):
            current = sm2.next_schedule(current, sm2.QUALITY_GOOD)
            intervals.append(current.interval_days)
        assert intervals == sorted(intervals)
        assert len(set(intervals)) == len(intervals)

    @pytest.mark.parametrize(
        ("repetitions", "interval_days", "expected_level"),
        [
            (0, 0, 1),
            (0, 120, 1),  # repetitions == 0 always means level 1 (lapsed / not yet)
            (1, 1, 2),
            (1, 2, 2),
            (2, 3, 3),
            (2, 6, 3),
            (3, 7, 4),
            (3, 20, 4),
            (4, 21, 5),
            (4, 59, 5),
            (5, 60, 6),
        ],
    )
    def test_tc_s_03_memory_level_boundaries(
        self, repetitions: int, interval_days: int, expected_level: int
    ) -> None:
        schedule = sm2.Schedule(
            ease_factor=sm2.INITIAL_EASE_FACTOR,
            interval_days=interval_days,
            repetitions=repetitions,
        )
        assert sm2.memory_level(schedule) == expected_level


class TestSingleResponsibilityGrading:
    """TC-S-04, TC-S-05: Answer normalisation, exact match, and unordered list matching."""

    def test_tc_s_04_normalise_preserves_vietnamese_diacritics_and_normalises_unicode(self) -> None:
        assert is_exact_match("Phở bò!", "phở bò")
        assert not is_exact_match("pho bo", "phở bò")
        # NFD decomposed vs NFC composed accents must match identically.
        assert is_exact_match("Vie\u0323\u0302t Nam", "Việt Nam")
        assert normalise("  ‘Hello’ — “World”... ") == "'hello' - \"world\""

    @pytest.mark.parametrize(
        ("typed", "target", "question", "expected"),
        [
            # Duplicate-item spoofing must NOT pass unordered list match.
            ("hue, hue, hue, hue", "brightness, contrast, hue, saturation", "Which properties?", False),
            # 4-word items are allowed (boundary = MAX_LIST_ITEM_WORDS).
            (
                "one two three four, alpha beta",
                "alpha beta, one two three four",
                "Name the two parts.",
                True,
            ),
            # 5-word item exceeds MAX_LIST_ITEM_WORDS -> delegate to LLM grader.
            (
                "one two three four five, alpha",
                "alpha, one two three four five",
                "Name the two parts.",
                False,
            ),
            # Ordered-question keywords force LLM grading even if items match as a set.
            ("B, A", "A, B", "Which happens first and then second?", False),
            ("B, A", "A, B", "List the stages of compilation.", False),
            ("B, A", "A, B", "Give the ranking of priorities.", False),
            ("B, A", "A, B", "What is the sequence of calls?", False),
        ],
    )
    def test_tc_s_05_same_list_edge_cases(
        self, typed: str, target: str, question: str, expected: bool
    ) -> None:
        assert is_same_list(typed, target, question) is expected


class TestSingleResponsibilityConfigAndClustering:
    """TC-S-06, TC-S-07: Fail-closed Settings validation and pure clustering primitives."""

    def test_tc_s_06_production_settings_fail_closed(self) -> None:
        db = "postgresql+psycopg://u:p@localhost:5432/db"
        # Pass explicit values so pydantic-settings does not inherit test-env defaults (DIP).
        base = {
            "database_url": db,
            "app_env": "production",
            "auth_stub_uid": None,
            "firebase_auth_emulator_host": None,
            "show_slides": False,
        }

        # Missing FIREBASE_PROJECT_ID in production -> refused.
        with pytest.raises(ValidationError, match="FIREBASE_PROJECT_ID"):
            Settings(**base, firebase_project_id=None)

        # AUTH_STUB_UID in production -> refused.
        with pytest.raises(ValidationError, match="AUTH_STUB_UID"):
            Settings(**{**base, "auth_stub_uid": "dev-user"}, firebase_project_id="snowlearning-tt")

        # FIREBASE_AUTH_EMULATOR_HOST in production -> refused.
        with pytest.raises(ValidationError, match="FIREBASE_AUTH_EMULATOR_HOST"):
            Settings(
                **{**base, "firebase_auth_emulator_host": "localhost:9099"},
                firebase_project_id="snowlearning-tt",
            )

        # Valid production config succeeds.
        prod = Settings(**base, firebase_project_id="snowlearning-tt")
        assert prod.app_env == "production"
        assert prod.show_slides is False

        # Development allows stub & emulator.
        dev = Settings(
            database_url=db,
            app_env="development",
            auth_stub_uid="dev-user",
            firebase_auth_emulator_host="auth-emulator:9099",
        )
        assert dev.auth_stub_uid == "dev-user"

    def test_tc_s_07_clustering_edge_cases_and_stemming(self) -> None:
        assert cluster([], lambda x: x, lambda x: x) == []
        assert cluster(["only one"], lambda x: x, lambda x: x) == [["only one"]]

        # Short questions with < MIN_CONTENT_WORDS (1 content word) must not cluster by Jaccard.
        assert not similar("What is RAM?", "Define RAM and?")
        # Exact normalised match still succeeds regardless of length.
        assert similar("RAM?", "ram")

        # Plural stemming strips trailing 's' (>3 chars, not 'ss') and removes instruction stopwords.
        assert content_words("Define Moore outputs") == frozenset({"moore", "output"})
        assert "class" in content_words("Explain base class")
        assert "bus" in content_words("Explain data bus")


# =============================================================================================
# O — Open/Closed Principle (Parameterized policies & extensible validation pipelines)
# =============================================================================================


class TestOpenClosedPolicies:
    """TC-O-01, TC-O-02: Table-driven outcome rules and generator candidate checks."""

    @pytest.mark.parametrize(
        ("verdict_source", "grader_correct", "peeked_on_reviewed", "button", "i_was_right", "allowed"),
        [
            # Exact match -> must pick a rating (hard/good/easy), never not_quite or override.
            ("exact", True, False, "good", False, True),
            ("exact", True, False, "hard", False, True),
            ("exact", True, False, "easy", False, True),
            ("exact", True, False, "not_quite", False, False),
            ("exact", True, False, "good", True, False),
            # Blank ("I don't know") -> only not_quite without override.
            ("blank", True, False, "not_quite", False, True),
            ("blank", True, False, "good", False, False),
            ("blank", True, False, "good", True, False),
            # Grader said Not quite -> either not_quite (no override) or rating WITH i_was_right=True.
            ("grader", False, False, "not_quite", False, True),
            ("grader", False, False, "good", True, True),
            ("grader", False, False, "good", False, False),
            ("grader", False, False, "not_quite", True, False),
            # Self-marked (grader unavailable) -> rating or not_quite, never i_was_right=True.
            ("self_marked", None, False, "good", False, True),
            ("self_marked", None, False, "not_quite", False, True),
            ("self_marked", None, False, "good", True, False),
            # Peeked on a previously reviewed item -> only not_quite without override (D58, D67).
            ("exact", True, True, "not_quite", False, True),
            ("exact", True, True, "good", False, False),
            ("exact", True, True, "good", True, False),
        ],
    )
    def test_tc_o_01_outcome_decision_table(
        self,
        session: Session,
        verdict_source: str,
        grader_correct: bool | None,
        peeked_on_reviewed: bool,
        button: review.Button,
        i_was_right: bool,
        allowed: bool,
    ) -> None:
        seed_courses(session)
        user = get_or_create_user(session, "ocp-learner", None)
        joined = courses.join_course(
            session, user.id, university_code="FUV", course_code="CS201", student_id="2400101"
        )
        topic_id = courses.find_topic(
            session, university_code="FUV", course_code="CS201", topic_name=courses.GENERAL_REVIEW
        )
        assert joined.course_id is not None
        item = courses.add_personal_item(
            session,
            user.id,
            topic_id=topic_id,
            question="What is LIFO?",
            answer="Last in first out",
            format="exam_concept",
        )
        day1 = date(2030, 1, 1)

        if peeked_on_reviewed:
            # First complete a review so the item has an existing ReviewState.
            first = review.grade_answer(
                session, user.id, item.id, "Last in first out", NoGrader(), today=day1
            )
            review.schedule_next_review(session, user.id, first.review_id, button="good", today=day1)
            today = day1 + timedelta(days=1)
        else:
            today = day1

        typed = {"exact": "Last in first out", "blank": "   "}.get(verdict_source, "a stack")
        grader: Grader
        if verdict_source == "self_marked":
            grader = NoGrader()
        else:
            grader = _StaticGrader(correct=bool(grader_correct))

        attempt = review.grade_answer(
            session,
            user.id,
            item.id,
            typed,
            grader,
            peeked=peeked_on_reviewed,
            today=today,
        )

        if allowed:
            nxt = review.schedule_next_review(
                session,
                user.id,
                attempt.review_id,
                button=button,
                i_was_right=i_was_right,
                today=today,
            )
            assert nxt.interval_days >= 1
        else:
            with pytest.raises(InvalidOutcome):
                review.schedule_next_review(
                    session,
                    user.id,
                    attempt.review_id,
                    button=button,
                    i_was_right=i_was_right,
                    today=today,
                )

    @pytest.mark.parametrize(
        ("gap", "key_terms", "expect_ok"),
        [
            # Valid gap + key terms (boundary: 4 key terms, 4-word gap answer).
            (
                {"text": "A stack uses ___ order.", "answer": "last in first out", "wrong": ["FIFO", "random"]},
                ("last", "in", "first", "out"),
                True,
            ),
            # Gap missing blank or having two blanks -> rejected.
            ({"text": "No blank here.", "answer": "stack", "wrong": ["queue", "heap"]}, (), False),
            ({"text": "Two ___ blanks ___.", "answer": "stack", "wrong": ["queue", "heap"]}, (), False),
            # Gap sentence > MAX_GAP_CHARS -> rejected.
            ({"text": "x" * (MAX_GAP_CHARS - 2) + "___", "answer": "stack", "wrong": ["q", "h"]}, (), False),
            # Gap answer > 4 words -> rejected.
            (
                {"text": "A stack is ___.", "answer": "a last in first out", "wrong": ["FIFO", "heap"]},
                (),
                False,
            ),
            # Gap answer not present in item answer or quote -> rejected.
            ({"text": "A stack is ___.", "answer": "binary tree", "wrong": ["queue", "heap"]}, (), False),
            # Duplicate wrong option or wrong option equal to answer -> rejected.
            ({"text": "A stack is ___.", "answer": "LIFO", "wrong": ["FIFO", "fifo"]}, (), False),
            ({"text": "A stack is ___.", "answer": "LIFO", "wrong": ["lifo", "FIFO"]}, (), False),
            # Key term not in answer -> rejected.
            (None, ("nonexistent",), False),
            # More than 4 key terms -> rejected.
            (None, ("last", "in", "first", "out", "stack"), False),
        ],
    )
    def test_tc_o_02_generator_learning_aid_validation_and_page_correction(
        self, gap: dict | None, key_terms: tuple[str, ...], expect_ok: bool
    ) -> None:
        candidate = Candidate(
            document=1,
            page=2,
            quote="A stack is a last in first out (LIFO) data structure.",
            question="What ordering does a stack follow?",
            answer="A stack uses last in first out (LIFO) ordering.",
            format="exam_concept",
            gap=gap,
            key_terms=key_terms,
        )
        problem = aid_problem(candidate)
        assert (problem is None) is expect_ok

        # Also verify check() auto-corrects off-by-one slide citations without mutating valid logic.
        request = TopicRequest(
            course_name="Data Structures",
            course_code="CS201",
            topic_name="Stacks",
            documents=(
                SourceDocument(
                    number=1,
                    file="lec6.pdf",
                    title="Stacks and Queues",
                    kind="lecture",
                    pages=(
                        SourcePage(number=1, text="Title page only."),
                        SourcePage(
                            number=2,
                            text="A stack is a last in first out (LIFO) data structure.",
                        ),
                    ),
                ),
            ),
        )
        # Cite page 1 when the quote actually sits on page 2.
        off_by_one = Candidate(
            document=1,
            page=1,
            quote="A stack is a last in first out (LIFO) data structure.",
            question="What ordering does a stack follow?",
            answer="Last in first out (LIFO).",
            format="exam_concept",
        )
        assert rejection_reason(off_by_one, request) is not None
        checked = check([off_by_one], request)
        assert len(checked.accepted) == 1
        assert checked.accepted[0]["page"] == 2


# =============================================================================================
# L — Liskov Substitution Principle (Protocol Contract Test Suites)
# =============================================================================================


class _StaticGrader:
    def __init__(self, *, correct: bool, reason: str = "Checked by static grader.") -> None:
        self._correct = correct
        self._reason = reason
        self.calls: list[dict] = []

    def grade(
        self, *, question: str, target: str, answer: str, quote: str | None
    ) -> GraderVerdict:
        self.calls.append({"question": question, "target": target, "answer": answer, "quote": quote})
        return GraderVerdict(correct=self._correct, reason=self._reason, model="static-fake")


def _fake_gemini_grader(response=None, error: Exception | None = None) -> GeminiGrader:
    class _FakeModels:
        def generate_content(self, **_kwargs):
            if error is not None:
                raise error
            return response

    return GeminiGrader(
        api_key="unused",
        model_name="contract-model",
        client=SimpleNamespace(models=_FakeModels()),
        clock=lambda: 0.0,
        sleep=lambda _: None,
    )


class TestLiskovGraderContract:
    """TC-L-01: Every Grader implementation honors the Grader protocol contract."""

    @pytest.mark.parametrize(
        "grader_factory",
        [
            pytest.param(NoGrader, id="NoGrader"),
            pytest.param(lambda: _StaticGrader(correct=True), id="StaticGrader-correct"),
            pytest.param(lambda: _StaticGrader(correct=False), id="StaticGrader-wrong"),
            pytest.param(
                lambda: _fake_gemini_grader(
                    response=SimpleNamespace(parsed={"correct": True, "reason": "Matches target."}, text="")
                ),
                id="GeminiGrader-valid",
            ),
            pytest.param(
                lambda: _fake_gemini_grader(
                    response=SimpleNamespace(parsed={"correct": True, "reason": "   "}, text="")
                ),
                id="GeminiGrader-blank-reason",
            ),
            pytest.param(
                lambda: _fake_gemini_grader(error=RuntimeError("unexpected sdk crash")),
                id="GeminiGrader-raw-exception",
            ),
        ],
    )
    def test_tc_l_01_grader_substitutability_contract(
        self, grader_factory: Callable[[], Grader]
    ) -> None:
        grader = grader_factory()
        try:
            verdict = grader.grade(
                question="What is a stack?",
                target="LIFO data structure",
                answer="Last in first out",
                quote=None,
            )
        except GraderUnavailable:
            # Contract allows raising GraderUnavailable (never raw RuntimeError/ValidationError).
            return

        assert isinstance(verdict, GraderVerdict)
        assert isinstance(verdict.correct, bool)
        assert isinstance(verdict.reason, str)
        assert verdict.reason.strip() != ""


def _generate_rsa_pair() -> tuple[str, str]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()
    pub = key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()
    return priv, pub


_RSA_PRIVATE, _RSA_PUBLIC = _generate_rsa_pair()
_CONTRACT_PROJECT = "solid-contract-project"


def _make_jwt(claims: dict, *, signed: bool) -> str:
    if signed:
        signer = crypt.RSASigner.from_string(_RSA_PRIVATE, key_id="k1")
        return jwt.encode(signer, claims).decode()

    def _b64(data: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode()

    return f"{_b64({'alg': 'none', 'typ': 'JWT'})}.{_b64(claims)}."


class TestLiskovTokenVerifierContract:
    """TC-L-02: FirebaseTokenVerifier and EmulatorTokenVerifier enforce identical claim rules."""

    @pytest.fixture(params=["firebase", "emulator"])
    def verifier_pair(self, request: pytest.FixtureRequest) -> tuple[TokenVerifier, bool, int]:
        now = int(time.time())
        if request.param == "firebase":
            verifier: TokenVerifier = FirebaseTokenVerifier(
                _CONTRACT_PROJECT,
                fetch_certs=lambda: ({"k1": _RSA_PUBLIC}, 3600.0),
                clock=lambda: float(now),
            )
            return verifier, True, now
        verifier = EmulatorTokenVerifier(_CONTRACT_PROJECT, clock=lambda: float(now))
        return verifier, False, now

    def _base_claims(self, now: int, **overrides) -> dict:
        claims = {
            "aud": _CONTRACT_PROJECT,
            "iss": f"https://securetoken.google.com/{_CONTRACT_PROJECT}",
            "sub": "learner-42",
            "email": "student@fulbright.edu.vn",
            "iat": now - 30,
            "auth_time": now - 30,
            "exp": now + 600,
        }
        claims.update(overrides)
        return {k: v for k, v in claims.items() if v is not None}

    def test_tc_l_02_valid_token_and_clock_skew_boundary(
        self, verifier_pair: tuple[TokenVerifier, bool, int]
    ) -> None:
        verifier, signed, now = verifier_pair
        # Valid right on the allowed clock-skew boundary (iat = now + CLOCK_SKEW_SECONDS).
        token = _make_jwt(
            self._base_claims(now, iat=now + CLOCK_SKEW_SECONDS, auth_time=now),
            signed=signed,
        )
        assert verifier.verify(token) == Identity(uid="learner-42", email="student@fulbright.edu.vn")

    @pytest.mark.parametrize(
        "bad_claims_fn",
        [
            pytest.param(lambda _n: {"aud": "wrong-project"}, id="wrong-aud"),
            pytest.param(lambda _n: {"iss": "https://evil.example/project"}, id="wrong-iss"),
            pytest.param(lambda _n: {"sub": ""}, id="empty-sub"),
            pytest.param(lambda _n: {"sub": "a" * 129}, id="sub-over-128-chars"),
            pytest.param(lambda _n: {"sub": None}, id="missing-sub"),
            pytest.param(lambda _n: {"exp": None}, id="missing-exp"),
            pytest.param(lambda _n: {"iat": None}, id="missing-iat"),
            pytest.param(lambda _n: {"auth_time": None}, id="missing-auth-time"),
            pytest.param(
                lambda n: {"exp": n - CLOCK_SKEW_SECONDS - 1, "iat": n - 120, "auth_time": n - 120},
                id="expired-past-skew",
            ),
            pytest.param(
                lambda n: {"iat": n + CLOCK_SKEW_SECONDS + 1},
                id="future-iat-past-skew",
            ),
            pytest.param(
                lambda n: {"auth_time": n + CLOCK_SKEW_SECONDS + 1},
                id="future-auth-time-past-skew",
            ),
        ],
    )
    def test_tc_l_02_invalid_claims_always_raise_invalid_token(
        self,
        verifier_pair: tuple[TokenVerifier, bool, int],
        bad_claims_fn: Callable[[int], dict],
    ) -> None:
        verifier, signed, now = verifier_pair
        token = _make_jwt(self._base_claims(now, **bad_claims_fn(now)), signed=signed)
        with pytest.raises(InvalidToken):
            verifier.verify(token)

    def test_tc_l_02_malformed_jwt_raises_invalid_token(
        self, verifier_pair: tuple[TokenVerifier, bool, int]
    ) -> None:
        verifier, _, _ = verifier_pair
        with pytest.raises(InvalidToken):
            verifier.verify("not.a.valid.jwt")


# =============================================================================================
# I — Interface Segregation Principle (Minimal test doubles & narrow seams)
# =============================================================================================


class TestInterfaceSegregation:
    """TC-I-01, TC-I-02: Narrow extractors in clustering and minimal doubles in GeminiGrader."""

    def test_tc_i_01_cluster_works_on_minimal_non_orm_stubs(self) -> None:
        @dataclass(frozen=True)
        class _LightCard:
            id: int
            topic: str
            text: str

        cards = [
            _LightCard(1, "FSM", "What is a Moore machine?"),
            _LightCard(2, "ISA", "what is a moore machine"),  # exact match clusters across topics
            _LightCard(3, "FSM", "What do Moore machine outputs depend on?"),
            _LightCard(4, "FSM", "What does a Moore machine's output depend on?"),  # similar same topic
            _LightCard(5, "ISA", "Explain what Moore machine outputs depend on"),  # similar OTHER topic
        ]

        groups = cluster(cards, question=lambda c: c.text, topic=lambda c: c.topic)
        grouped_ids = [[c.id for c in g] for g in groups]

        assert grouped_ids == [[1, 2], [3, 4], [5]]

    @pytest.mark.parametrize("retry_status", [429, 500, 503])
    def test_tc_i_02_gemini_grader_retries_transient_statuses_with_narrow_clock_and_sleep(
        self, retry_status: int
    ) -> None:
        now = 0.0
        sleeps: list[float] = []
        calls = 0

        def fake_clock() -> float:
            return now

        def fake_sleep(seconds: float) -> None:
            nonlocal now
            sleeps.append(seconds)
            now += seconds

        class _MinimalModels:
            def generate_content(self, **_kwargs):
                nonlocal calls
                calls += 1
                if calls == 1:
                    raise genai_errors.ClientError(
                        retry_status, {"error": {"message": "transient"}}
                    )
                return SimpleNamespace(parsed={"correct": True, "reason": "Recovered."}, text="")

        grader = GeminiGrader(
            api_key="unused",
            model_name="narrow-model",
            client=SimpleNamespace(models=_MinimalModels()),
            clock=fake_clock,
            sleep=fake_sleep,
        )

        verdict = grader.grade(question="Q", target="T", answer="A", quote=None)
        assert verdict == GraderVerdict(correct=True, reason="Recovered.", model="narrow-model")
        assert calls == 2
        assert sleeps == [1.0]

    @pytest.mark.parametrize(
        "non_retry_error",
        [
            pytest.param(genai_errors.ClientError(400, {"error": {"message": "bad"}}), id="400"),
            pytest.param(genai_errors.ClientError(403, {"error": {"message": "forbidden"}}), id="403"),
            pytest.param(TimeoutError("deadline exceeded"), id="timeout"),
        ],
    )
    def test_tc_i_02_gemini_grader_does_not_retry_non_retryable_errors(
        self, non_retry_error: Exception
    ) -> None:
        calls = 0
        sleeps: list[float] = []

        class _FailingModels:
            def generate_content(self, **_kwargs):
                nonlocal calls
                calls += 1
                raise non_retry_error

        grader = GeminiGrader(
            api_key="unused",
            model_name="narrow-model",
            client=SimpleNamespace(models=_FailingModels()),
            clock=lambda: 0.0,
            sleep=sleeps.append,
        )

        with pytest.raises(GraderUnavailable):
            grader.grade(question="Q", target="T", answer="A", quote=None)
        assert calls == 1
        assert sleeps == []


# =============================================================================================
# D — Dependency Inversion Principle (Injected clocks, fetchers, graders, dates & privacy)
# =============================================================================================


class TestDependencyInversion:
    """TC-D-01, TC-D-02, TC-D-03: Deterministic injected dependencies & privacy invariants."""

    def test_tc_d_01_firebase_verifier_caches_and_refreshes_certs_using_injected_clock(
        self,
    ) -> None:
        now = float(int(time.time()))
        fetches = 0

        def fetch_certs() -> tuple[dict[str, str], float]:
            nonlocal fetches
            fetches += 1
            return {"k1": _RSA_PUBLIC}, 60.0

        verifier = FirebaseTokenVerifier(
            _CONTRACT_PROJECT,
            fetch_certs=fetch_certs,
            clock=lambda: now,
        )
        token = _make_jwt(
            {
                "aud": _CONTRACT_PROJECT,
                "iss": f"https://securetoken.google.com/{_CONTRACT_PROJECT}",
                "sub": "u1",
                "iat": int(now) - 10,
                "auth_time": int(now) - 10,
                "exp": int(now) + 300,
            },
            signed=True,
        )

        # Two calls within 60 s cache window -> 1 fetch.
        verifier.verify(token)
        now += 30.0
        verifier.verify(token)
        assert fetches == 1

        # Past cache expiry -> triggers second fetch.
        now += 31.0
        verifier.verify(token)
        assert fetches == 2

        # Cert fetcher failure propagates as AuthUnavailable.
        broken = FirebaseTokenVerifier(
            _CONTRACT_PROJECT,
            fetch_certs=lambda: (_ for _ in ()).throw(AuthUnavailable("offline")),
            clock=lambda: now,
        )
        with pytest.raises(AuthUnavailable):
            broken.verify(token)

    def test_tc_d_02_review_service_short_circuits_grader_and_respects_injected_today(
        self, session: Session
    ) -> None:
        seed_courses(session)
        user = get_or_create_user(session, "dip-learner", None)
        courses.join_course(
            session, user.id, university_code="FUV", course_code="CS203", student_id="2400202"
        )
        topic_id = courses.find_topic(
            session, university_code="FUV", course_code="CS203", topic_name=courses.GENERAL_REVIEW
        )
        item = courses.add_personal_item(
            session,
            user.id,
            topic_id=topic_id,
            question="Which components sit in a CPU?",
            answer="ALU, Control Unit, Registers",
            format="exam_concept",
        )
        day1 = date(2030, 1, 1)
        spy_grader = _StaticGrader(correct=False)

        # 1. Blank answer -> skipped, grader called 0 times.
        skipped = review.grade_answer(session, user.id, item.id, "   ", spy_grader, today=day1)
        assert skipped.verdict == "not_quite"
        assert skipped.verdict_source == "skipped"
        assert len(spy_grader.calls) == 0

        # 2. Same unordered list -> exact_match, grader STILL called 0 times.
        reordered = review.grade_answer(
            session, user.id, item.id, "Registers, ALU and Control Unit", spy_grader, today=day1
        )
        assert reordered.verdict == "correct"
        assert reordered.verdict_source == "exact_match"
        assert len(spy_grader.calls) == 0

        # 3. Complete review on day1 -> due on day1 + 1; grading on day1 raises ItemNotDue.
        nxt = review.schedule_next_review(
            session, user.id, reordered.review_id, button="good", today=day1
        )
        assert nxt.due_on == day1 + timedelta(days=1)
        with pytest.raises(ItemNotDue):
            review.grade_answer(session, user.id, item.id, "anything", spy_grader, today=day1)

        # 4. On day1 + 1, non-exact answer delegates to injected grader exactly once.
        day2 = day1 + timedelta(days=1)
        graded = review.grade_answer(
            session, user.id, item.id, "arithmetic logic unit only", spy_grader, today=day2
        )
        assert graded.verdict == "not_quite"
        assert graded.verdict_source == "grader"
        assert len(spy_grader.calls) == 1

    def test_tc_d_03_cross_user_isolation_and_privacy_invariants(self, session: Session) -> None:
        seed_courses(session)
        alice = get_or_create_user(session, "alice-uid", "alice@example.com")
        bob = get_or_create_user(session, "bob-uid", "bob@example.com")

        # Course code normalisation via public interface (TC-S-08).
        joined = courses.join_course(
            session, alice.id, university_code=" fuv ", course_code=" cs 203 ", student_id="2409999"
        )
        assert joined.already_joined is False

        topic_id = courses.find_topic(
            session, university_code="FUV", course_code="CS203", topic_name=courses.GENERAL_REVIEW
        )
        alice_item = courses.add_personal_item(
            session,
            alice.id,
            topic_id=topic_id,
            question="What is a flip-flop?",
            answer="Edge-triggered storage element",
            format="exam_concept",
        )
        today = date(2030, 1, 1)

        # Bob cannot grade Alice's item.
        with pytest.raises(courses.ItemNotInSet):
            review.grade_answer(
                session, bob.id, alice_item.id, "Edge-triggered storage element", NoGrader(), today=today
            )

        # Bob cannot complete Alice's pending review attempt.
        alice_attempt = review.grade_answer(
            session, alice.id, alice_item.id, "Edge-triggered storage element", NoGrader(), today=today
        )
        with pytest.raises(ReviewNotFound):
            review.schedule_next_review(
                session, bob.id, alice_attempt.review_id, button="good", today=today
            )

        # Before Alice schedules an outcome, reviewed_learner_items returns empty; after, only the UUID.
        alice_set_item = courses.get_set_item(session, alice.id, alice_item.id)
        assert review.reviewed_learner_items(session, [alice_set_item.learner_item_id]) == set()
        review.schedule_next_review(
            session, alice.id, alice_attempt.review_id, button="good", today=today
        )
        reviewed_ids = review.reviewed_learner_items(session, [alice_set_item.learner_item_id])
        assert reviewed_ids == {alice_set_item.learner_item_id}
