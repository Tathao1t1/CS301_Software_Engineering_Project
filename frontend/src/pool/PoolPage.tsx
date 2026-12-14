import { useEffect, useState } from 'react'
import { Check, ChevronDown, ChevronUp, Copy, Lock, ShieldCheck, Users } from 'lucide-react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { MathText } from '../components/MathText'
import { btnPrimary, btnSecondary, card, pageTitle } from '../components/ui'
import type { Course } from '../lib/courses'

type PoolView = components['schemas']['PoolView']
type PoolEntry = components['schemas']['PoolEntry']
type Filter = 'missing' | 'all' | 'popular'

type Pool = { kind: 'loading' } | { kind: 'error' } | { kind: 'locked' } | { kind: 'ok'; view: PoolView }

/** The community pool (D1–D7, D79; design-reference CommunityView.tsx). Per course, all-or-nothing: a learner who
 *  shares their questions sees every sharing classmate's, grouped by similar wording and ranked by what is missing
 *  from their own set. Copy puts a question in the set as the learner's own. Nobody's name, scores or schedule is
 *  shown, and counts appear only from `min_cohort` classmates (D3, D4). Most learnt ranks questions, slide and
 *  classmates', by how many sharing classmates learnt them (D83); there is no ranking of learners. */
export function PoolPage({
  courses,
  onChanged,
  onToast,
  onJoinCourse,
}: {
  courses: Course[]
  onChanged: () => void
  onToast: (message: string, tone?: 'neutral' | 'success') => void
  onJoinCourse: () => void
}) {
  // University courses first: word lists rarely get learners' own questions.
  const ordered = [...courses].sort((a, b) => Number(a.kind === 'word_list') - Number(b.kind === 'word_list'))
  const [courseId, setCourseId] = useState(ordered[0]?.id ?? '')
  const [shared, setShared] = useState<Set<string> | null>(null)
  const [minCohort, setMinCohort] = useState(3)
  // The last pool loaded, kept on screen while a copy reloads it.
  const [fetched, setFetched] = useState<{ courseId: string; pool: Pool } | null>(null)
  const [reloads, setReloads] = useState(0)
  const [busy, setBusy] = useState(false)
  const course = ordered.find((c) => c.id === courseId)

  useEffect(() => {
    api.GET('/api/pool/sharing').then(({ data }) => {
      setShared(new Set(data?.course_ids ?? []))
      if (data) setMinCohort(data.min_cohort)
    })
  }, [])

  const isShared = !!courseId && !!shared?.has(courseId)
  useEffect(() => {
    if (!isShared) return
    let cancelled = false
    api
      .GET('/api/pool/{course_id}', { params: { path: { course_id: courseId } } })
      .then(({ data }) => !cancelled && setFetched({ courseId, pool: data ? { kind: 'ok', view: data } : { kind: 'error' } }))
      .catch(() => !cancelled && setFetched({ courseId, pool: { kind: 'error' } }))
    return () => {
      cancelled = true
    }
  }, [courseId, isShared, reloads])

  const pool: Pool =
    shared === null
      ? { kind: 'loading' }
      : !isShared
        ? { kind: 'locked' }
        : fetched?.courseId === courseId
          ? fetched.pool
          : { kind: 'loading' }

  async function setSharing(sharing: boolean) {
    if (!course) return
    if (!sharing && !window.confirm(`Stop sharing your ${course.course_code} questions? The pool locks again; copies classmates made stay theirs.`)) return
    setBusy(true)
    const { response } = await api
      .PUT('/api/pool/{course_id}/sharing', { params: { path: { course_id: course.id } }, body: { sharing } })
      .catch(() => ({ response: undefined }))
    setBusy(false)
    if (!response?.ok) {
      onToast(`Could not change sharing for ${course.course_code}.`)
      return
    }
    setShared((current) => {
      const next = new Set(current)
      if (sharing) next.add(course.id)
      else next.delete(course.id)
      return next
    })
    onToast(sharing ? `Sharing ${course.course_code}: the pool is open` : `Stopped sharing ${course.course_code}`, 'success')
  }

  async function copy(entry: PoolEntry) {
    const { data } = await api
      .POST('/api/pool/{course_id}/items/{item_id}/copy', {
        params: { path: { course_id: courseId, item_id: entry.item_id } },
      })
      .catch(() => ({ data: undefined }))
    if (!data) {
      onToast('Could not copy that question.')
      return
    }
    onToast(`Added to your set under ${entry.topic_name}`, 'success')
    setReloads((n) => n + 1)
    onChanged()
  }

  if (ordered.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className={pageTitle}>Community</h1>
        <div className={`${card} p-6 max-w-xl space-y-3`}>
          <p className="text-sm text-[var(--sl-ink-secondary)]">Join a course to share questions with classmates and see what you might be missing.</p>
          <button type="button" onClick={onJoinCourse} className={btnPrimary}>
            Join a course
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className={pageTitle}>Community</h1>
          <p className="text-sm text-[var(--sl-ink-secondary)] max-w-2xl">
            Classmates’ questions, with similar ones grouped together and the ones missing from your set first.
          </p>
        </div>
        <div role="tablist" aria-label="Course" className="flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--sl-surface-subtle)] border border-[var(--sl-border)] self-start md:self-auto">
          {ordered.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={c.id === courseId}
              onClick={() => setCourseId(c.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                c.id === courseId ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-sm' : 'text-[var(--sl-ink-muted)] hover:text-[var(--sl-ink)]'
              }`}
            >
              {shared?.has(c.id) ? <Users className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {c.course_code}
            </button>
          ))}
        </div>
      </div>

      {course && pool.kind === 'locked' && <ShareCard course={course} busy={busy} onShare={() => void setSharing(true)} />}
      {pool.kind === 'loading' && (
        <p className="text-sm text-[var(--sl-ink-muted)]" role="status">
          Loading…
        </p>
      )}
      {pool.kind === 'error' && (
        <p className="text-sm text-[var(--sl-ink-secondary)]" role="alert">
          The pool could not be loaded.
        </p>
      )}
      {course && pool.kind === 'ok' && (
        <PoolList view={pool.view} course={course} minCohort={minCohort} busy={busy} onCopy={copy} onStop={() => void setSharing(false)} />
      )}
    </div>
  )
}

function ShareCard({ course, busy, onShare }: { course: Course; busy: boolean; onShare: () => void }) {
  return (
    <section className={`${card} p-6 sm:p-8 space-y-5 max-w-3xl`}>
      <div className="space-y-2">
        <p className="inline-flex items-center gap-2 text-xs font-medium text-[var(--sl-ink-muted)]">
          <Lock className="w-3.5 h-3.5" /> Give to get
        </p>
        <h2 className="font-display text-xl font-semibold">Share your {course.course_code} questions to see your classmates’</h2>
        <p className="text-sm text-[var(--sl-ink-secondary)]">
          Sharing covers every question you write in {course.name}, now and later. Once you share, you see the questions of
          everyone else who shares this course, and which of them you don’t have yet.
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Users className="w-4 h-4 text-[var(--sl-accent-ink)]" /> Classmates see
          </p>
          <p className="text-sm text-[var(--sl-ink-secondary)]">Your questions and answers, without your name.</p>
        </div>
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="w-4 h-4 text-[var(--sl-correct-ink)]" /> Never shown
          </p>
          <p className="text-sm text-[var(--sl-ink-secondary)]">Your name, student ID, scores, schedule or review history.</p>
        </div>
      </div>
      <div className="pt-4 border-t border-[var(--sl-border)] flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--sl-ink-muted)]">You can stop sharing at any time; copies classmates made stay theirs.</p>
        <button type="button" onClick={onShare} disabled={busy} className={btnPrimary}>
          Share and open the pool
        </button>
      </div>
    </section>
  )
}

function PoolList({
  view,
  course,
  minCohort,
  busy,
  onCopy,
  onStop,
}: {
  view: PoolView
  course: Course
  minCohort: number
  busy: boolean
  onCopy: (entry: PoolEntry) => Promise<void>
  onStop: () => void
}) {
  const [filter, setFilter] = useState<Filter>(view.missing_count > 0 ? 'missing' : 'all')
  const [topic, setTopic] = useState('ALL')
  const popular = filter === 'popular'
  const topics = [...new Set([...view.entries, ...view.popular].map((e) => e.topic_name))]
  const shown = (popular ? view.popular : view.entries).filter(
    (e) => (filter !== 'missing' || !e.in_my_set) && (topic === 'ALL' || e.topic_name === topic),
  )

  return (
    <div className="space-y-5">
      <section className={`${card} p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div className="space-y-1">
          <p className="font-display text-lg font-semibold">
            {view.missing_count > 0
              ? `${view.missing_count} ${view.missing_count === 1 ? 'question' : 'questions'} you don’t have yet`
              : view.entries.length > 0
                ? 'You have every question in the pool'
                : 'No classmate has shared questions here yet'}
          </p>
          <p className="text-sm text-[var(--sl-ink-secondary)]">
            {view.sharing_count !== null
              ? `${view.sharing_count} classmates share ${course.course_code}.`
              : `Fewer than ${minCohort} classmates share ${course.course_code} so far.`}{' '}
            Counts appear once at least {minCohort} classmates revise a question.
          </p>
        </div>
        <button type="button" onClick={onStop} disabled={busy} className={`${btnSecondary} self-start sm:self-auto`}>
          Stop sharing
        </button>
      </section>

      {(view.entries.length > 0 || view.popular.length > 0) && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1 p-1 rounded-xl bg-[var(--sl-surface-subtle)] border border-[var(--sl-border)]">
            {(['missing', 'all', 'popular'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium ${
                  filter === f ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-sm' : 'text-[var(--sl-ink-muted)]'
                }`}
              >
                {f === 'missing'
                  ? `What am I missing? (${view.missing_count})`
                  : f === 'all'
                    ? `All (${view.entries.length})`
                    : `Most learnt (${view.popular.length})`}
              </button>
            ))}
          </div>
          <select
            aria-label="Filter by topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)]"
          >
            <option value="ALL">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      )}

      {popular && (
        <p className="text-sm text-[var(--sl-ink-secondary)]">
          The questions most classmates have learnt, from the slides and from classmates. It ranks questions, never people.
        </p>
      )}
      {shown.length === 0 && (popular || view.entries.length > 0) && (
        <p className="text-sm text-[var(--sl-ink-secondary)]">
          {popular
            ? `No question has been learnt by ${minCohort} classmates yet.`
            : 'Nothing missing here. Switch to All to see every question.'}
        </p>
      )}
      <div className="space-y-4">
        {shown.map((entry, index) => (
          <EntryCard key={entry.item_id} entry={entry} rank={popular ? index + 1 : undefined} onCopy={onCopy} />
        ))}
      </div>
    </div>
  )
}

/** One question. With `rank` it is shown in the Most learnt ranking (D83), with how many classmates learnt it. */
function EntryCard({ entry, rank, onCopy }: { entry: PoolEntry; rank?: number; onCopy: (entry: PoolEntry) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [copying, setCopying] = useState(false)
  const wordings = entry.other_wordings

  return (
    <article className={`${card} p-5 sm:p-6 space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sl-ink-muted)]">
        <p className="flex flex-wrap items-center gap-2">
          {rank !== undefined && <span className="font-mono font-semibold text-[var(--sl-accent-ink)] tabular-nums">#{rank}</span>}
          <span className="font-medium text-[var(--sl-ink-secondary)]">{entry.topic_name}</span>
          {rank !== undefined && entry.learnt_count !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{entry.learnt_count} classmates learnt it</span>
            </>
          )}
          {rank === undefined && entry.revising_count !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{entry.revising_count} classmates revising</span>
            </>
          )}
        </p>
        {entry.copied ? (
          <span className="font-medium text-[var(--sl-correct-ink)]">Copied to your set</span>
        ) : entry.from_slides && !entry.in_my_set ? (
          <span className="font-medium text-[var(--sl-accent-ink)]">From the slides · start its topic in Courses</span>
        ) : entry.in_my_set ? (
          <span>You have a question like this</span>
        ) : (
          <span className="font-medium text-[var(--sl-accent-ink)]">Missing from your set</span>
        )}
      </div>
      <h3 className="text-base sm:text-lg font-medium leading-relaxed">
        <MathText text={entry.question} />
      </h3>
      <p className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
        <span className="font-medium text-[var(--sl-ink)]">Answer: </span>
        <MathText text={entry.answer} />
      </p>
      {wordings.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4 py-1"
          >
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {open ? 'Hide other wordings' : `${wordings.length} other ${wordings.length === 1 ? 'wording' : 'wordings'}`}
          </button>
          {open && (
            <ul className="mt-2 p-3.5 rounded-xl bg-[var(--sl-canvas)] border border-[var(--sl-border)] space-y-1.5 text-sm text-[var(--sl-ink-secondary)]">
              {wordings.map((w) => (
                <li key={w}>
                  <MathText text={w} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!entry.copied && !entry.in_my_set && !entry.from_slides && (
        <div className="pt-3 border-t border-[var(--sl-border)]">
          <button
            type="button"
            disabled={copying}
            onClick={async () => {
              setCopying(true)
              await onCopy(entry)
              setCopying(false)
            }}
            className={`${btnSecondary} inline-flex items-center gap-2`}
          >
            <Copy className="w-4 h-4" /> Copy to my questions
          </button>
        </div>
      )}
      {entry.copied && (
        <p className="pt-3 border-t border-[var(--sl-border)] text-xs text-[var(--sl-ink-muted)] inline-flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" /> Yours now: edit or remove it in My questions.
        </p>
      )}
    </article>
  )
}
