"""Community Pool: give-to-get sharing, grouping similar questions, ranking by gaps (D1–D7, D79).

This is the module's public interface. It reads learner-written items through the Courses &
Content interface and owns only `pool_shares` and `pool_copies` (D52).
"""

from app.modules.pool.service import (
    MIN_COHORT,
    AlreadyCopied,
    NotInPool,
    NotSharing,
    PoolEntry,
    PoolView,
    copy_from_pool,
    pool_view,
    share_course,
    shared_course_ids,
    stop_sharing,
)

__all__ = [
    "MIN_COHORT",
    "AlreadyCopied",
    "NotInPool",
    "NotSharing",
    "PoolEntry",
    "PoolView",
    "copy_from_pool",
    "pool_view",
    "share_course",
    "shared_course_ids",
    "stop_sharing",
]
