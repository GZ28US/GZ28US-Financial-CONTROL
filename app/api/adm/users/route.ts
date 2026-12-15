// /api/adm/users — the FULL-ACCESS accounts (15/12/2026, Márcio: Heraldo's own login). OWNER only: whoever can reset a password
// can enter as that person, so this is not open to every staff login.
//   GET                                       → { users }
//   POST { action:'create', email }           → { password } — a provisional password, shown ONCE on the owner's screen, stored nowhere
//   POST { action:'reset', email }            → { password } — a new provisional one (lost it / never signed in)
// Both leave app_metadata.must_change_password = true: until the person creates their own password (/api/account/password) the
// screen, the API (lib/auth.server) and the database (MIGRATION_senha_provisoria_1512.sql) refuse everything. Nothing is sent from here.
import { NextRequest, NextResponse } from 'next/server'
import { randomInt } from 'crypto'
import { machineAccounts, requireStaff } from '@/lib/auth.server'
import { serviceDb } from '@/lib/viewer.server'

const OWNER = 'gz28us@gmail.com'
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'   // no 0/O, 1/l/I
const provisional = () => Array.from({ length: 14 }, () => ABC[randomInt(ABC.length)]).join('')

async function owner(req: NextRequest) {
  const s = await requireStaff(req)
  return s?.email === OWNER ? s : null
}
async function accounts(db: NonNullable<ReturnType<typeof serviceDb>>) {
  const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (error) throw new Error(error.message)
  const { data: v, error: vErr } = await db.from('app_viewers').select('email')
  if (vErr) throw new Error(vErr.message)
  return { all: data.users, viewers: new Set((v || []).map(x => String(x.email).toLowerCase())) }
}

export async function GET(req: NextRequest) {
  if (!(await owner(req))) return bad('unauthorized', 401)
  const db = serviceDb()
  if (!db) return bad('SUPABASE_SERVICE_ROLE_KEY missing', 500)
  try {
    const { all, viewers } = await accounts(db)
    const robots = machineAccounts()
    const users = all.map(u => ({ email: String(u.email || '').toLowerCase(), created_at: u.created_at, last_sign_in_at: u.last_sign_in_at || null, pending: u.app_metadata?.must_change_password === true }))
      .filter(u => u.email && !viewers.has(u.email) && !robots.includes(u.email))
    return NextResponse.json({ users, owner: OWNER })
  } catch (e) { return bad((e as Error).message, 500) }
}

export async function POST(req: NextRequest) {
  if (!(await owner(req))) return bad('unauthorized', 401)
  const db = serviceDb()
  if (!db) return bad('SUPABASE_SERVICE_ROLE_KEY missing', 500)
  const b = await req.json().catch(() => ({}))
  const email = String(b.email || '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return bad('e-mail?')
  if (email === OWNER || machineAccounts().includes(email)) return bad('not from here')
  try {
    const { all, viewers } = await accounts(db)
    if (viewers.has(email)) return bad('this e-mail is a view-only account')
    const had = all.find(u => String(u.email || '').toLowerCase() === email)
    const password = provisional()
    if (b.action === 'create') {
      if (had) return bad('this e-mail already has an account')
      const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { must_change_password: true } })
      if (error) return bad(error.message, 500)
    } else if (b.action === 'reset') {
      if (!had) return bad('no account with this e-mail', 404)
      const { error } = await db.auth.admin.updateUserById(had.id, { password, app_metadata: { must_change_password: true } })
      if (error) return bad(error.message, 500)
    } else return bad('action?')
    return NextResponse.json({ ok: true, email, password }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) { return bad((e as Error).message, 500) }
}
