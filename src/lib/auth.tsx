import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from './supabase'

type AuthState = {
  loading: boolean
  session: Session | null
  isAdmin: boolean
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState>({ loading: true, session: null, isAdmin: false, signOut: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(supabaseConfigured)

  useEffect(() => {
    if (!supabaseConfigured) return
    let active = true

    const check = async (s: Session | null) => {
      setSession(s)
      if (!s) {
        setIsAdmin(false)
        setLoading(false)
        return
      }
      const { data, error } = await supabase.rpc('is_admin')
      if (active) {
        setIsAdmin(!error && data === true)
        setLoading(false)
      }
    }

    supabase.auth.getSession().then(({ data }) => check(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'TOKEN_REFRESHED') {
        setSession(s)
        return
      }
      setLoading(true)
      // Defer so we don't call Supabase inside the auth callback.
      setTimeout(() => check(s), 0)
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signOut = async () => {
    await supabase.auth.signOut()
  }

  return <Ctx.Provider value={{ loading, session, isAdmin, signOut }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { loading, session, isAdmin } = useAuth()
  const loc = useLocation()
  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center text-muted">
        <span className="spinner size-6" aria-label="Loading" />
      </div>
    )
  }
  if (!session || !isAdmin) return <Navigate to="/admin/login" replace state={{ from: loc.pathname + loc.search }} />
  return <>{children}</>
}
