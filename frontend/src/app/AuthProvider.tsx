import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createApiClient } from '../api/client'
import { createAuthSession } from './authSession'
import type { AuthSession } from './authSession'

const SessionContext = createContext<AuthSession | null>(null)
const initialState = { kind: 'restoring' } as const
const subscribeWithoutProvider = () => () => undefined
const getInitialState = () => initialState

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session] = useState(() => createAuthSession(createApiClient(), queryClient))

  useEffect(() => {
    void session.restore()
    return () => session.cancelRestore()
  }, [session])

  useEffect(() => {
    function onFocus() {
      const state = session.getSnapshot()
      if (state.kind === 'authenticated') void session.refresh(state.signal)
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [session])

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
}

export function useAuth() {
  const session = useContext(SessionContext)
  const state = useSyncExternalStore(
    session?.subscribe ?? subscribeWithoutProvider,
    session?.getSnapshot ?? getInitialState,
    session?.getSnapshot ?? getInitialState,
  )
  return { session, state }
}
