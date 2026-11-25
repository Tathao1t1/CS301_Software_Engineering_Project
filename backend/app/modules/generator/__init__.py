"""Question Generator: turns course slides into cited items. Runs as a batch job.

Not on the request path: run it with `python -m app.modules.generator` (see `__main__.py`).
It owns no tables; accepted items are stored through the Courses & Content interface (D52).
"""

from app.modules.generator.jobs import NotApprovedForGemini, generate_topic, load_topic
from app.modules.generator.pipeline import (
    Candidate,
    GeneratorUnavailable,
    ItemGenerator,
    TopicRequest,
)

__all__ = [
    "Candidate",
    "GeneratorUnavailable",
    "ItemGenerator",
    "NotApprovedForGemini",
    "TopicRequest",
    "generate_topic",
    "load_topic",
]
