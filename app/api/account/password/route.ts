// POST /api/account/password { password } — the person replaces the PROVISIONAL password with their own (15/12/2026). The only route a
// must_change_password account may call; it asks the token itself (requireStaff refuses that account everywhere) and works only
// while the mark is on. The mark comes off here, on the server, together with the new password — never from the browser.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { serviceDb } from '@/lib/viewer.server'

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  const db = serviceDb()
  if (!token || !db) return bad('unauthorized', 401)
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await anon.auth.getUser(token)
  const user = data?.user
  if (error || !user?.email || user.app_metadata?.must_change_password !== true) return bad('unauthorized', 401)
  const password = String((await req.json().catch(() => ({}))).password || '')
  if (password.length < 10 || password.length > 72) return bad('The password needs 10 to 72 characters.')
  // the provisional one again = not their own
  const same = await anon.auth.signInWithPassword({ email: user.email, password })
  if (same.data?.session) return bad('That is the provisional password. Choose a new one.')
  const { error: uErr } = await db.auth.admin.updateUserById(user.id, { password, app_metadata: { must_change_password: false } })
  if (uErr) return bad(uErr.message, 400)
  return NextResponse.json({ ok: true })
}
