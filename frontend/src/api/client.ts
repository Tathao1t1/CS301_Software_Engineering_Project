import createClient from 'openapi-fetch'
import { auth } from '../auth/firebase'
import type { paths } from './schema'

// Typed API client. `schema.d.ts` is generated from the backend's OpenAPI spec:
// run `npm run gen:api` (with the backend up) after any change to a route or model.
export const api = createClient<paths>()

// Every request carries the signed-in learner's Firebase ID token (D62). getIdToken returns
// the cached token and refreshes it shortly before it expires (tokens last an hour).
api.use({
  async onRequest({ request }) {
    const user = auth.currentUser
    if (user) request.headers.set('Authorization', `Bearer ${await user.getIdToken()}`)
    return request
  },
})
