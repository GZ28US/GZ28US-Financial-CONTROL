import { createClient } from '@supabase/supabase-js'
import { dupGuardFetch } from '@/lib/dupGuard'

// dupGuardFetch = viewOnlyFetch (lib/viewOnly: a VIEW-ONLY account's writes stop in the browser — the database refuses
// them anyway, MIGRATION_app_viewer_readonly.sql) + the anti-duplicate gate (lib/dupGuard: when the database says a money
// line is ALREADY THERE, the person sees it and decides — MIGRATION_porteiro_duplicados.sql).
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { global: { fetch: dupGuardFetch } }
)
