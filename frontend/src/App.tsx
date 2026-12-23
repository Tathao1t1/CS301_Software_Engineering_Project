import { useCallback, useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { api } from './api/client'
import type { components } from './api/schema'
import { SignInPage } from './auth/SignInPage'
import { signOut, useAuth } from './auth/useAuth'
import { Shell } from './components/Shell'
import type { Route } from './components/Shell'
import { Toasts } from './components/Toasts'
import type { Toast } from './components/Toasts'
import { btnSecondary, card } from './components/ui'
import { CoursesPage } from './courses/CoursesPage'
import { BreakOffer, BreakScreen } from './focus/FocusBreak'
import { FocusButton } from './focus/FocusButton'
import { useFocusTimer } from './focus/useFocusTimer'
import { HomePage } from './home/HomePage'
import { ItemsPage } from './items/ItemsPage'
import { LearnPage } from './learn/LearnPage'
import { PoolPage } from './pool/PoolPage'
import { ReviewPage } from './review/ReviewPage'
import type { Course, PracticeMode } from './lib/courses'
import { buildNotices } from './lib/notifications'
import { SESSION_REVIEWS, todayPlan } from './lib/today'
import type { NotificationAction } from './lib/notifications'
import { useTheme } from './lib/theme'
import type { Theme } from './lib/theme'

type DueItem = components['schemas']['DueItem']
type Item = components['schemas']['Item']
type Upcoming = components['schemas']['UpcomingReviews']
type LevelCount = components['schemas']['MemoryLevelCount']

type Data =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ok'; due: DueItem[]; items: Item[]; courses: Course[]; upcoming: Upcoming[]; levels: LevelCount[] }

let nextToastId = 1

/** Sign-in gate (D19): the sign-in page until Firebase reports a signed-in user. */
function App() {
  const [theme, toggleTheme] = useTheme()
  const auth = useAuth()

  if (auth.kind === 'loading') {
    return <div className="min-h-dvh bg-[var(--sl-canvas)]" aria-busy="true" />
  }
  if (auth.kind === 'signed-out') {
    return <SignInPage theme={theme} onToggleTheme={toggleTheme} />
  }
  // Keyed by UID so nothing from one account's session survives into another's.
  return <Workspace key={auth.user.uid} user={auth.user} theme={theme} onToggleTheme={toggleTheme} />
}

function Workspace({ user, theme, onToggleTheme }: { user: User; theme: Theme; onToggleTheme: () => void }) {
  const [route, setRoute] = useState<Route>('home')
  const [openAdd, setOpenAdd] = useState(false)
  const [openJoin, setOpenJoin] = useState(false)
  const [courseFocus, setCourseFocus] = useState<string | null>(null)
  const [sessionActive, setSessionActive] = useState(false)
  const [data, setData] = useState<Data>({ kind: 'loading' })
  const [reloads, setReloads] = useState(0)
  const [toasts, setToasts] = useState<Toast[]>([])
  // Which practice the Review screen runs (D69), and the topic to learn as soon as it is started.
  // `today` marks a session started from Home (D78): capped reviews, then the next new stop.
  const [practice, setPractice] = useState<{ mode: PracticeMode; topicId: string | null; run: number; today?: boolean }>({
    mode: 'review',
    topicId: null,
    run: 0,
  })

  // The Pomodoro timer (D87) runs across screens; the pages only report what was finished.
  const { focus, actions: focusActions } = useFocusTimer(user.uid)

  // The due list, the item set and the courses (for topic names, D56) feed Home, the nav badge
  // and every page; the upcoming review days feed the notifications, the memory levels Home's course cards.
  useEffect(() => {
    let cancelled = false
    Promise.all([
      api.GET('/api/reviews/due'),
      api.GET('/api/items'),
      api.GET('/api/courses'),
      api.GET('/api/reviews/upcoming'),
      api.GET('/api/reviews/levels'),
    ])
      .then(([due, items, courses, upcoming, levels]) => {
        if (cancelled) return
        setData(
          due.data && items.data && courses.data && upcoming.data && levels.data
            ? { kind: 'ok', due: due.data, items: items.data, courses: courses.data, upcoming: upcoming.data, levels: levels.data }
            : { kind: 'error' },
        )
      })
      .catch(() => !cancelled && setData({ kind: 'error' }))
    return () => {
      cancelled = true
    }
  }, [reloads])

  const refresh = useCallback(() => setReloads((n) => n + 1), [])

  const showToast = useCallback((message: string, tone: Toast['tone'] = 'neutral') => {
    const id = nextToastId++
    setToasts((current) => [...current, { id, message, tone }])
    setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 3400)
  }, [])

  const startTopic = useCallback(
    async (topicId: string, topicName: string) => {
      const { data } = await api
        .POST('/api/topics/{topic_id}/start', { params: { path: { topic_id: topicId } } })
        .catch(() => ({ data: undefined }))
      if (!data) {
        showToast(`Could not start ${topicName}.`)
        return
      }
      refresh()
      showToast(
        data.added > 0
          ? `${topicName}: ${data.added} new ${data.added === 1 ? 'card' : 'cards'} to learn`
          : `${topicName} started`,
        'success',
      )
      // Starting is the first visit: learn the new cards now, not as reviews due today (D69).
      if (data.added > 0) {
        setPractice((p) => ({ mode: 'learn', topicId, run: p.run + 1 }))
        setRoute('review')
      }
    },
    [refresh, showToast],
  )

  // A course the learner just joined: refresh the lists and say so (UC2 5b when already joined).
  const joined = useCallback(
    (course: Course, alreadyJoined: boolean) => {
      refresh()
      showToast(alreadyJoined ? `You are already in ${course.course_code}` : `Joined ${course.name}`, 'success')
    },
    [refresh, showToast],
  )

  function navigate(target: Route, addQuestion = false, join = false, courseId: string | null = null) {
    setOpenAdd(addQuestion)
    setOpenJoin(join)
    setCourseFocus(courseId)
    if (target === 'review') setPractice((p) => ({ mode: 'review', topicId: null, run: p.run + 1 }))
    setRoute(target)
  }

  function practise(mode: PracticeMode, topicId: string | null = null) {
    setPractice((p) => ({ mode, topicId, run: p.run + 1 }))
    setRoute('review')
  }

  /** Today's session (D78): due reviews first; with none due, straight to the next new stop. */
  function startToday() {
    if (data.kind !== 'ok') return
    const plan = todayPlan(data.due, data.courses)
    if (plan.reviews > 0) {
      setPractice((p) => ({ mode: 'review', topicId: null, run: p.run + 1, today: true }))
      setRoute('review')
    } else if (plan.learnTopicId) {
      practise('learn', plan.learnTopicId)
    }
  }

  /** Today's session with the Pomodoro timer running (D87). */
  function startFocus() {
    focusActions.start()
    startToday()
  }

  /** The next new stop: the topic of the oldest new card, opened at its first unlearned stop. */
  function learnNext() {
    if (data.kind !== 'ok') return
    practise('learn', todayPlan(data.due, data.courses).learnTopicId)
  }

  const reviewDue = data.kind === 'ok' ? data.due.filter((d) => !d.is_new) : []
  const notices = data.kind === 'ok' ? buildNotices(data.due, data.upcoming, data.courses) : []

  function onNoticeAction(action: NotificationAction) {
    if (action === 'courses') navigate('courses')
    else practise(action)
  }

  return (
    <>
      <Shell
        route={route}
        dueCount={reviewDue.length}
        theme={theme}
        hideMobileNav={route === 'review' && sessionActive}
        accountEmail={user.email}
        accountName={user.displayName}
        accountPhoto={user.photoURL}
        notices={notices}
        timer={<FocusButton focus={focus} actions={focusActions} />}
        timerRunning={focus.phase !== 'idle'}
        onNoticeAction={onNoticeAction}
        onNavigate={navigate}
        onToggleTheme={onToggleTheme}
        onSignOut={() => void signOut()}
      >
        {focus.phase === 'learning-done' && <BreakOffer actions={focusActions} />}
        {data.kind === 'loading' && (
          <p className="text-sm text-[var(--sl-ink-muted)]" role="status">
            Loading…
          </p>
        )}
        {data.kind === 'error' && (
          <div className={`${card} max-w-lg p-6 space-y-3`} role="alert">
            <h1 className="font-display text-lg font-semibold">Can’t reach the server</h1>
            <p className="text-sm text-[var(--sl-ink-secondary)]">
              Your questions could not be loaded. If you are developing locally, check that{' '}
              <code className="font-mono text-xs">docker compose up</code> is running.
            </p>
            <button type="button" onClick={refresh} className={btnSecondary}>
              Try again
            </button>
          </div>
        )}
        {data.kind === 'ok' && route === 'home' && (
          <HomePage
            due={data.due}
            items={data.items}
            upcoming={data.upcoming}
            levels={data.levels}
            courses={data.courses}
            name={user.displayName}
            notices={notices}
            onNoticeAction={onNoticeAction}
            onStartToday={startToday}
            onStartFocus={focus.phase === 'idle' ? startFocus : undefined}
            onOpenQuestions={(add) => navigate('questions', add)}
            onJoinCourse={() => navigate('courses', false, true)}
            onOpenCourse={(courseId) => navigate('courses', false, false, courseId)}
          />
        )}
        {data.kind === 'ok' && route === 'review' && practice.mode === 'learn' && (
          <LearnPage
            key={`learn-${practice.run}`}
            topicId={practice.topicId}
            due={data.due}
            courses={data.courses}
            onChanged={refresh}
            onExitHome={() => navigate('home')}
            onOpenCourses={() => navigate('courses')}
            onProgress={focusActions.add}
            onSessionActiveChange={setSessionActive}
          />
        )}
        {data.kind === 'ok' && route === 'review' && practice.mode === 'review' && (
          <ReviewPage
            key={`review-${practice.run}`}
            due={data.due}
            upcoming={data.upcoming}
            levels={data.levels}
            items={data.items}
            courses={data.courses}
            onChanged={refresh}
            onExitHome={() => navigate('home')}
            onSessionActiveChange={setSessionActive}
            sessionLimit={practice.today ? SESSION_REVIEWS : undefined}
            onLearnNew={learnNext}
            onProgress={focusActions.add}
          />
        )}
        {data.kind === 'ok' && route === 'courses' && (
          <CoursesPage
            key={openJoin ? 'join' : `list-${courseFocus ?? ''}`}
            openJoin={openJoin}
            initialCourseId={courseFocus}
            onJoined={joined}
            onLeft={(course) => {
              refresh()
              showToast(`You left ${course.course_code}. Join again any time to pick up where you left off.`, 'success')
            }}
            onLanguageChanged={(message) => {
              refresh()
              showToast(message, 'success')
            }}
            courses={data.courses}
            items={data.items}
            due={data.due}
            onStartTopic={startTopic}
            onReview={() => practise('review')}
            onLearn={(topicId) => practise('learn', topicId)}
          />
        )}
        {data.kind === 'ok' && route === 'questions' && (
          // The key reopens the add dialog each time Home asks for it.
          <ItemsPage
            key={openAdd ? 'add' : 'list'}
            items={data.items}
            courses={data.courses}
            openAddOnMount={openAdd}
            onJoinCourse={() => navigate('courses', false, true)}
            onChanged={refresh}
            onToast={showToast}
          />
        )}
        {data.kind === 'ok' && route === 'pool' && (
          <PoolPage
            courses={data.courses}
            onChanged={refresh}
            onToast={showToast}
            onJoinCourse={() => navigate('courses', false, true)}
          />
        )}
      </Shell>
      {(focus.phase === 'break' || focus.phase === 'break-done') && <BreakScreen focus={focus} actions={focusActions} />}
      <Toasts toasts={toasts} />
    </>
  )
}

export default App
