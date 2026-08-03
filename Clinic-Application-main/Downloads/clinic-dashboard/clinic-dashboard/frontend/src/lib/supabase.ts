import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)

// createClient() validates its URL argument eagerly and throws if it's
// missing/malformed. That throw would happen at module-import time, which
// crashes SSR before any component gets a chance to render a friendly
// message. So when env vars are absent we fall back to a syntactically
// valid placeholder — the client still constructs, every call against it
// will simply fail at runtime (never reached, since the UI gates real calls
// behind `isSupabaseConfigured`).
export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  anonKey || 'placeholder-anon-key',
)
