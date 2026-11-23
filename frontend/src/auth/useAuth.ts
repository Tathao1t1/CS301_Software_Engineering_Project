import { useEffect, useState } from 'react'
import { FirebaseError } from 'firebase/app'
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from './firebase'

export type AuthState = { kind: 'loading' } | { kind: 'signed-out' } | { kind: 'signed-in'; user: User }

/** The Firebase user, kept current across sign-in, sign-out and page reloads. */
export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ kind: 'loading' })
  useEffect(
    () => onAuthStateChanged(auth, (user) => setState(user ? { kind: 'signed-in', user } : { kind: 'signed-out' })),
    [],
  )
  return state
}

/** Opens Google's account picker. Returns a message for the learner, or null on success or
 *  when they simply closed the window. */
export async function signInWithGoogle(): Promise<string | null> {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  try {
    await signInWithPopup(auth, provider)
    return null
  } catch (error) {
    const code = error instanceof FirebaseError ? error.code : ''
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null
    if (code === 'auth/popup-blocked') {
      return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'
    }
    if (code === 'auth/network-request-failed') {
      return 'Could not reach Google. Check your connection and try again.'
    }
    return 'Sign-in did not work. Please try again.'
  }
}

export function signOut(): Promise<void> {
  return firebaseSignOut(auth)
}
