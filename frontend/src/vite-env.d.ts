/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  /** Development: where the Firebase Auth Emulator listens (default http://localhost:9099). */
  readonly VITE_FIREBASE_AUTH_EMULATOR_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
