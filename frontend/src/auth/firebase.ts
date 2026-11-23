import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'

// Firebase Authentication (D19, D62). The web config comes from VITE_FIREBASE_* variables
// (public values, not secrets; locally in frontend/.env.local). In `npm run dev` without them,
// the app signs in against the Firebase Auth Emulator started by `docker compose up`, with a
// "demo-" project and a fake Google account picker.
const env = import.meta.env
const realProject = Boolean(env.VITE_FIREBASE_PROJECT_ID)
const projectId = env.VITE_FIREBASE_PROJECT_ID ?? (env.DEV ? 'demo-snowlearning' : undefined)
const apiKey = env.VITE_FIREBASE_API_KEY ?? (env.DEV ? 'demo-api-key' : undefined)

if (!projectId || !apiKey) {
  throw new Error('Firebase is not configured: set VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_API_KEY.')
}

const app = initializeApp({
  apiKey,
  projectId,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? `${projectId}.firebaseapp.com`,
  appId: env.VITE_FIREBASE_APP_ID,
})

export const auth = getAuth(app)

const emulatorUrl =
  env.VITE_FIREBASE_AUTH_EMULATOR_URL ?? (env.DEV && !realProject ? 'http://localhost:9099' : undefined)
if (emulatorUrl) {
  connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true })
}
