import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { api, ApiError } from './api'

export type Admin = { id: string; email: string | null; username: string | null; full_name: string | null }

type AuthState = {
  loading: boolean
  admin: Admin | null
  /** No administrator exists yet: the sign-in page shows first-time setup. */
  needsSetup: boolean
  /** The server could not be reached or the database is not connected. */
  serverError: string | null
  signIn: (login: string, password: string) => Promise<void>
  updateAccount: (input: { currentPassword: string; username?: string; email?: string; newPassword?: string }) => Promise<void>
  setup: (input: { code: string; email: string; name: string; password: string }) => Promise<void>
  signOut: () => Promise<void>
  /** Call when an API request returns 401. */
  expired: () => void
}

const Ctx = createContext<AuthState>({
  loading: true,
  admin: null,
  needsSetup: false,
  serverError: null,
  signIn: async () => {},
  updateAccount: async () => {},
  setup: async () => {},
  signOut: async () => {},
  expired: () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null)
  const [loading, setLoading] = useState(true)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  useEffect(() => {
    api<{ admin: Admin }>('/api/admin/session')
      .then((r) => setAdmin(r.admin))
      .catch((e) => {
        setAdmin(null)
        if (e instanceof ApiError && e.status === 401) setNeedsSetup(e.data.needsSetup === true)
        else setServerError((e as Error).message)
      })
      .finally(() => setLoading(false))
  }, [])

  const setup = useCallback(async (input: { code: string; email: string; name: string; password: string }) => {
    const r = await api<{ admin: Admin }>('/api/admin/setup', { json: input })
    setNeedsSetup(false)
    setAdmin(r.admin)
  }, [])

  const signIn = useCallback(async (login: string, password: string) => {
    const r = await api<{ admin: Admin }>('/api/admin/session', { json: { login, password } })
    setAdmin(r.admin)
  }, [])

  const updateAccount = useCallback(
    async (input: { currentPassword: string; username?: string; email?: string; newPassword?: string }) => {
      const r = await api<{ admin: Admin }>('/api/admin/session', { method: 'PATCH', json: input })
      setAdmin(r.admin)
    },
    [],
  )

  const signOut = useCallback(async () => {
    await api('/api/admin/session', { method: 'DELETE' }).catch(() => {})
    setAdmin(null)
  }, [])

  const expired = useCallback(() => setAdmin(null), [])

  return <Ctx.Provider value={{ loading, admin, needsSetup, serverError, signIn, updateAccount, setup, signOut, expired }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)

/** Wrap admin API calls so an expired session sends the user back to sign in. */
export function useAdminApi() {
  const { expired } = useAuth()
  return useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn()
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) expired()
        throw e
      }
    },
    [expired],
  )
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { loading, admin } = useAuth()
  const loc = useLocation()
  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center text-muted">
        <span className="spinner size-6" aria-label="Loading" />
      </div>
    )
  }
  if (!admin) return <Navigate to="/admin/login" replace state={{ from: loc.pathname + loc.search }} />
  return <>{children}</>
}
