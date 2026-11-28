import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && key)

if (!supabaseConfigured) {
  console.warn('[Baiden Creatives] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set. Submissions and admin access are disabled.')
}

export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true },
})

export const BUCKET = 'project-assets'
