import createClient from 'openapi-fetch'
import type { paths } from './schema'

// Typed API client. `schema.d.ts` is generated from the backend's OpenAPI spec:
// run `npm run gen:api` (with the backend up) after any change to a route or model.
export const api = createClient<paths>()
