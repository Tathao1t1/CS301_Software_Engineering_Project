import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowLeft, Check, Info } from 'lucide-react'
import { api } from '../api/client'
import type { components } from '../api/schema'
import { CourseGlyph } from '../components/CourseGlyph'
import { btnPrimary, btnSecondary, cardRaised, field, pageTitle, toneTile } from '../components/ui'
import { wordListTone } from '../lib/courses'
import type { Course, Language } from '../lib/courses'

type PublicCourse = components['schemas']['PublicCourse']

/** Join a course (UC2, D20, D24, D74; design-reference JoinCourseView.tsx): the university course
 *  first, as the platform's main purpose, with its university code, the student ID and the course
 *  code; then the public word lists, IELTS then HSK, each added with one tap. The student ID is stored only to count pilot participants and never shown (D43). */
export function JoinCourse({
  onJoined,
  onCancel,
}: {
  onJoined: (course: Course, alreadyJoined: boolean) => void
  /** Absent when the learner has no course yet, so there is nothing to go back to. */
  onCancel?: () => void
}) {
  const [universityCode, setUniversityCode] = useState('FUV')
  const [studentId, setStudentId] = useState('')
  const [courseCode, setCourseCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [lists, setLists] = useState<PublicCourse[] | null>(null)
  const [joiningList, setJoiningList] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  // The language the learner reads meanings in, asked once for every word list (D77); Vietnamese
  // when the browser is set to it, else English. Each joined list can still be switched later.
  const [meaningLanguage, setMeaningLanguage] = useState<Language>(() =>
    typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('vi') ? 'vi' : 'en',
  )

  useEffect(() => {
    let live = true
    api
      .GET('/api/courses/public')
      .then(({ data }) => live && setLists(data ?? []))
      .catch(() => live && setLists([]))
    return () => {
      live = false
    }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const body = {
      university_code: universityCode.trim(),
      student_id: studentId.trim(),
      course_code: courseCode.trim(),
    }
    if (!body.university_code || !body.student_id || !body.course_code) {
      setError('Please fill in your university code, student ID and course code.')
      return
    }
    setBusy(true)
    const { data, error: failure } = await api
      .POST('/api/courses/join', { body })
      .catch(() => ({ data: undefined, error: undefined }))
    setBusy(false)
    if (data) {
      setError(null)
      onJoined(data.course, data.already_joined)
      return
    }
    // Keep what was typed and say which code is wrong (UC2 5a).
    const detail = (failure as { detail?: unknown } | undefined)?.detail
    setError(typeof detail === 'string' ? detail : 'Could not join the course. Try again.')
  }

  async function joinList(list: PublicCourse) {
    setJoiningList(list.id)
    setListError(null)
    const { data } = await api
      .POST('/api/courses/{course_id}/join', {
        params: { path: { course_id: list.id } },
        body: { language: list.languages.includes(meaningLanguage) ? meaningLanguage : 'en' },
      })
      .catch(() => ({ data: undefined }))
    setJoiningList(null)
    if (data) onJoined(data.course, data.already_joined)
    else setListError(`Could not add ${list.name}. Try again.`)
  }

  return (
    <div className="max-w-7xl space-y-6">
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to my courses</span>
        </button>
      )}

      <div>
        <h1 className={pageTitle}>Join a course</h1>
        <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
          Your courses appear on this screen. Joining adds no cards yet: you start each topic when you are ready.
        </p>
      </div>

      <section className={`${cardRaised} max-w-5xl p-6 sm:p-8`} aria-labelledby="join-university">
        <div className="relative space-y-5">
        <div className="flex items-start gap-4">
          <CourseGlyph code="" wordList={false} tone="yellow" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--sl-tone-yellow)]">Your university course</p>
            <h2 id="join-university" className="mt-0.5 font-display text-xl sm:text-2xl font-semibold text-[var(--sl-ink)]">
              Revise for your exams
            </h2>
            <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
              Questions made from your professor’s slides. Enter your university code, student ID and the course code from
              the catalogue, for example CS203.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-3.5 flex items-start gap-2.5 text-sm text-[var(--sl-notquite-ink)]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="join-uni" className="block text-sm font-medium text-[var(--sl-ink)] mb-1.5">
                University code
              </label>
              <input
                id="join-uni"
                value={universityCode}
                onChange={(e) => setUniversityCode(e.target.value)}
                placeholder="e.g. FUV"
                autoComplete="off"
                className={`${field} min-h-[44px] border-[var(--sl-border)] font-mono uppercase`}
              />
            </div>
            <div>
              <label htmlFor="join-student" className="block text-sm font-medium text-[var(--sl-ink)] mb-1.5">
                Student ID
              </label>
              <input
                id="join-student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="e.g. 2400123"
                autoComplete="off"
                maxLength={40}
                className={`${field} min-h-[44px] border-[var(--sl-border)] font-mono`}
              />
            </div>
            <div>
              <label htmlFor="join-course" className="block text-sm font-medium text-[var(--sl-ink)] mb-1.5">
                Course code
              </label>
              <input
                id="join-course"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="e.g. CS203"
                autoComplete="off"
                className={`${field} min-h-[44px] border-[var(--sl-border)] font-mono uppercase`}
              />
            </div>
          </div>

          <div className="rounded-xl bg-[var(--sl-surface-subtle)] p-4 flex items-start gap-2.5 text-xs sm:text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
            <Info className="w-4 h-4 text-[var(--sl-ink-muted)] shrink-0 mt-0.5" aria-hidden />
            <p>
              Your student ID is stored only to count pilot participants. It is never shown to anyone and never sent to
              the AI grader.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {onCancel && (
              <button type="button" onClick={onCancel} className={btnSecondary}>
                Cancel
              </button>
            )}
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy ? 'Joining…' : 'Join course'}
            </button>
          </div>
        </form>
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="join-lists">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h2 id="join-lists" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
              Word lists
            </h2>
            <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">Open to everyone, no codes needed.</p>
          </div>
          {lists?.some((l) => l.languages.length > 1) && (
            <div className="flex flex-wrap items-center gap-3">
              <span id="meaning-language" className="text-sm text-[var(--sl-ink-secondary)]">
                Show meanings in
              </span>
              <div role="radiogroup" aria-labelledby="meaning-language" className="inline-flex rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] p-1 gap-1">
                {MEANING_LANGUAGES.map(({ value, label, lang }) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    lang={lang}
                    aria-checked={meaningLanguage === value}
                    disabled={joiningList !== null}
                    onClick={() => setMeaningLanguage(value)}
                    className={`min-h-[36px] px-3.5 rounded-lg text-sm font-medium transition-colors ${
                      meaningLanguage === value
                        ? 'bg-[var(--sl-accent-soft)] text-[var(--sl-accent-ink)]'
                        : 'text-[var(--sl-ink-secondary)] hover:bg-[var(--sl-surface-subtle)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-[var(--sl-ink-muted)]">You can switch later and keep your progress.</span>
            </div>
          )}
        </div>
        {listError && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-3.5 flex items-start gap-2.5 text-sm text-[var(--sl-notquite-ink)]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
            <span>{listError}</span>
          </div>
        )}
        {lists === null ? (
          <p className="text-sm text-[var(--sl-ink-muted)]" role="status">
            Loading…
          </p>
        ) : lists.length === 0 ? (
          <p className="text-sm text-[var(--sl-ink-muted)]">No word lists yet.</p>
        ) : (
          <div className="space-y-5">
            {groupLists(lists).map(({ label, lists: group }) => (
              <div key={label} className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--sl-ink-muted)]">{label}</h3>
                <ul className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))]">
                  {group.map((list) => {
                    const tone = wordListTone(list.course_code)
                    return (
                      <li
                        key={list.id}
                        className={`${cardRaised} p-5 flex flex-col gap-4 transition-transform hover:-translate-y-0.5 ${list.joined ? 'ring-1 ring-[var(--sl-correct-border)]' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <CourseGlyph code={list.course_code} wordList tone={tone} />
                            <div className="min-w-0">
                              <p className="font-display text-lg font-semibold leading-snug text-[var(--sl-ink)] text-balance">{shortName(list.name)}</p>
                              <p className="text-xs text-[var(--sl-ink-muted)] tabular-nums">
                                {list.word_count.toLocaleString()} words · {list.part_count} parts
                              </p>
                            </div>
                          </div>
                          {list.joined ? (
                            <span className="inline-flex items-center gap-1 min-h-[40px] text-sm font-medium text-[var(--sl-correct-ink)] shrink-0">
                              <Check className="w-4 h-4" aria-hidden /> Joined
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={joiningList !== null}
                              onClick={() => void joinList(list)}
                              aria-label={`Add ${list.name}`}
                              className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold shrink-0 transition hover:brightness-95 disabled:opacity-45 ${toneTile[tone]}`}
                            >
                              {joiningList === list.id ? 'Adding…' : 'Add'}
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

    </div>
  )
}

/** IELTS first, then HSK by level (as on Home, D68). */
function groupLists(lists: PublicCourse[]): { label: string; lists: PublicCourse[] }[] {
  const byCode = (a: PublicCourse, b: PublicCourse) => a.course_code.localeCompare(b.course_code, 'en', { numeric: true })
  const hsk = lists.filter((l) => l.course_code.startsWith('HSK')).sort(byCode)
  const other = lists.filter((l) => !l.course_code.startsWith('HSK')).sort(byCode)
  return [
    { label: 'English · IELTS', lists: other },
    { label: 'Chinese · HSK 3.0', lists: hsk },
  ].filter((g) => g.lists.length > 0)
}

/** The group heading names the exam, so a card says just "Level 1" or "Academic Vocabulary". */
function shortName(name: string): string {
  return name.replace(/^(HSK 3\.0|IELTS) /, '')
}

/** The meaning languages a word list can be read in (D77), named in their own language. */
const MEANING_LANGUAGES: { value: Language; label: string; lang: string }[] = [
  { value: 'en', label: 'English', lang: 'en' },
  { value: 'vi', label: 'Tiếng Việt', lang: 'vi' },
]
