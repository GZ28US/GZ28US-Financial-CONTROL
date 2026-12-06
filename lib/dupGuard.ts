// PORTEIRO ANTI-DUPLICADO — the screen side (Márcio 05/12/2026: «never write anything before checking if it's already
// there … we won't ever have any expense or income registred twice»). The check itself lives in the DATABASE
// (MIGRATION_porteiro_duplicados.sql): a trigger on every money table refuses a line that is already there, for EVERY
// writer — screens, Bank Link, AutoBook, robots. Robots can never override; they must link to the line that exists.
// Here, when a PERSON hits the block, the app shows the line that is already there and asks. Yes = «it is another
// charge»: a dup_overrides row (only a logged-in person may write one; the trigger uses it once, within 15 min, and logs
// it) and the same save again. No = nothing is saved, and the screen gets the error as before.
import { viewOnlyFetch } from '@/lib/viewOnly'

type Match = { table: string; id: string; amount: number; date: string | null; paid: boolean; label: string }
type Block = { table: string; fp: string; matches: Match[] }

const MONEY = /\/rest\/v1\/(invoice_expenses|staff_expenses|fixed_cost_expenses|inputs|inventory|assets|assets_expenses|invoice_incomes)(\?|$)/
const urlOf = (input: RequestInfo | URL) => typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url
const usd = (n: number) => 'US$ ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

async function readBlock(res: Response): Promise<Block | null> {
  if (res.ok) return null
  try {
    const j = await res.clone().json()
    const m = String(j?.message || '')
    if (!m.startsWith('DUPLICADO ')) return null
    return JSON.parse(m.slice('DUPLICADO '.length)) as Block
  } catch { return null }
}

function ask(b: Block): boolean {
  const lines = b.matches.slice(0, 6).map(m =>
    `• ${m.label} — ${usd(m.amount)}${m.date ? ' · ' + m.date.split('-').reverse().join('/') : ' · no date'}${m.paid ? ' · PAID' : ' · planned'}`)
  if (b.matches.length > 6) lines.push(`… and ${b.matches.length - 6} more`)
  return window.confirm(
    'ALREADY THERE — this line looks like one that is already booked:\n\n' + lines.join('\n') +
    '\n\nIf it is the same charge, press CANCEL and use (or pay) the line that is already there.' +
    '\nPress OK only if it is ANOTHER charge of the same value.')
}

/** the supabase-js client's fetch: view-only first, then the duplicate check on money tables. */
export async function dupGuardFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let res = await viewOnlyFetch(input, init)
  const u = urlOf(input)
  const method = String(init?.method || 'GET').toUpperCase()
  if (typeof window === 'undefined' || method !== 'POST' || !MONEY.test(u)) return res
  const okd = new Set<string>()                         // fingerprints the person already confirmed in this save
  for (let i = 0; i < 20; i++) {
    const b = await readBlock(res)
    if (!b) return res
    if (!okd.has(b.fp)) { if (!ask(b)) return res; okd.add(b.fp) }
    const h = new Headers(init?.headers)
    h.set('Content-Type', 'application/json'); h.set('Prefer', 'return=minimal')
    const base = u.slice(0, u.indexOf('/rest/v1/'))
    const ov = await viewOnlyFetch(`${base}/rest/v1/dup_overrides`, {
      method: 'POST', headers: h,
      body: JSON.stringify({ table_name: b.table, fp: b.fp, reason: 'confirmed on screen: another charge of the same value' }),
    })
    if (!ov.ok) return res
    res = await viewOnlyFetch(input, init)
  }
  return res
}
