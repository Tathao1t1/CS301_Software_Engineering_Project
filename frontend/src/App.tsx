import { useEffect, useState } from 'react'
import { api } from './api/client'
import type { components } from './api/schema'
import { ItemsPage } from './items/ItemsPage'

type Health = components['schemas']['Health']

type State =
  | { kind: 'loading' }
  | { kind: 'ok'; health: Health }
  | { kind: 'error' }

function App() {
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    api
      .GET('/api/health')
      .then(({ data }) => setState(data ? { kind: 'ok', health: data } : { kind: 'error' }))
      .catch(() => setState({ kind: 'error' }))
  }, [])

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">Revision Platform</h1>
      <p className="mt-2 text-sm text-gray-600" role="status">
        {state.kind === 'loading' && 'Checking the backend…'}
        {state.kind === 'ok' &&
          `Backend: ${state.health.status} · Database: ${state.health.database}`}
        {state.kind === 'error' && 'Backend not reachable. Is `docker compose up` running?'}
      </p>
      {state.kind === 'ok' && <ItemsPage />}
    </main>
  )
}

export default App
