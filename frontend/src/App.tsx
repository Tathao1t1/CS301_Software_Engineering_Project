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
import { HomePage } from './home/HomePage'
import { ItemsPage } from './items/ItemsPage'
import { ReviewPage } from './review/ReviewPage'
import type { Course } from './lib/courses'
import { useTheme } from './lib/theme'
import type { Theme } from './lib/theme'

type DueItem = components['schemas']['DueItem']
type Item = components['schemas']['Item']

type Data =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ok'; due: DueItem[]; items: Item[]; courses: Course[] }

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
  const [sessionActive, setSessionActive] = useState(false)
  const [data, setData] = useState<Data>({ kind: 'loading' })
  const [reloads, setReloads] = useState(0)
  const [toasts, setToasts] = useState<Toast[]>([])

  // The due list, the item set and the courses (for topic names, D56) feed Home, the nav badge
  // and every page.
  useEffect(() => {
    let cancelled = false
    Promise.all([api.GET('/api/reviews/due'), api.GET('/api/items'), api.GET('/api/courses')])
      .then(([due, items, courses]) => {
        if (cancelled) return
        setData(
          due.data && items.data && courses.data
            ? { kind: 'ok', due: due.data, items: items.data, courses: courses.data }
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
          ? `${topicName}: ${data.added} ${data.added === 1 ? 'question' : 'questions'} added — due today`
          : `${topicName} started`,
        'success',
      )
    },
    [refresh, showToast],
  )

  function navigate(target: Route, addQuestion = false) {
    setOpenAdd(addQuestion)
    setRoute(target)
  }

  return (
    <>
      <Shell
        route={route}
        dueCount={data.kind === 'ok' ? data.due.length : 0}
        theme={theme}
        hideMobileNav={route === 'review' && sessionActive}
        accountEmail={user.email}
        onNavigate={navigate}
        onToggleTheme={onToggleTheme}
        onSignOut={() => void signOut()}
      >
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
            courses={data.courses}
            onStartReview={() => navigate('review')}
            onOpenQuestions={(add) => navigate('questions', add)}
          />
        )}
        {data.kind === 'ok' && route === 'review' && (
          <ReviewPage
            due={data.due}
            items={data.items}
            courses={data.courses}
            onChanged={refresh}
            onExitHome={() => navigate('home')}
            onSessionActiveChange={setSessionActive}
          />
        )}
        {data.kind === 'ok' && route === 'courses' && (
          <CoursesPage
            courses={data.courses}
            items={data.items}
            due={data.due}
            onStartTopic={startTopic}
            onReview={() => navigate('review')}
          />
        )}
        {data.kind === 'ok' && route === 'questions' && (
          // The key reopens the add dialog each time Home asks for it.
          <ItemsPage
            key={openAdd ? 'add' : 'list'}
            items={data.items}
            courses={data.courses}
            openAddOnMount={openAdd}
            onChanged={refresh}
            onToast={showToast}
          />
        )}
      </Shell>
      <Toasts toasts={toasts} />
    </>
  )
}

export default App
