import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { api, ApiError } from './api'

export type Admin = { id: string; email: string; full_name: string | null }

type AuthState = {
  loading: boolean
  admin: Admin | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Call when an API request returns 401. */
  expired: () => void
}

const Ctx = createContext<AuthState>({
  loading: true,
  admin: null,
  signIn: async () => {},
  signOut: async () => {},
  expired: () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api<{ admin: Admin }>('/api/admin/session')
      .then((r) => setAdmin(r.admin))
      .catch(() => setAdmin(null))
      .finally(() => setLoading(false))
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const r = await api<{ admin: Admin }>('/api/admin/session', { json: { email, password } })
    setAdmin(r.admin)
  }, [])

  const signOut = useCallback(async () => {
    await api('/api/admin/session', { method: 'DELETE' }).catch(() => {})
    setAdmin(null)
  }, [])

  const expired = useCallback(() => setAdmin(null), [])

  return <Ctx.Provider value={{ loading, admin, signIn, signOut, expired }}>{children}</Ctx.Provider>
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
