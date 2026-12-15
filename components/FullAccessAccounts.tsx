'use client'
// FULL-ACCESS ACCOUNTS (15/12/2026) — on /adm/viewers, above the view-only ones. Only the owner's login sees it (the route refuses the
// rest). The provisional password appears ONCE here, for the owner to hand over; nothing is sent from this screen.
import { useCallback, useEffect, useState } from 'react'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { fmtStamp } from '@/lib/orlando'

type U = { email: string; created_at: string; last_sign_in_at: string | null; pending: boolean }

export default function FullAccessAccounts() {
  const [d, setD] = useState<{ users: U[]; owner: string } | null>(null)
  const [email, setEmail] = useState(() => typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('new') || '')
  const [made, setMade] = useState<{ email: string; password: string } | null>(null)
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const r = await fetch(`${BASE_PATH}/api/adm/users`, { headers: await sessionHeaders(), cache: 'no-store' })
    if (r.ok) setD(await r.json())
    else if (r.status !== 401) setMsg(`✖ HTTP ${r.status}`)
  }, [])
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t) }, [load])
  const post = async (action: 'create' | 'reset', who: string) => {
    setMsg(''); setMade(null); setBusy(true)
    try {
      const r = await fetch(`${BASE_PATH}/api/adm/users`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify({ action, email: who }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) setMsg('✖ ' + (j.error || r.status))
      else { setMade({ email: j.email, password: j.password }); if (action === 'create') setEmail('') }
      await load()
    } catch { setMsg('✖ No connection. Try again.') } finally { setBusy(false) }
  }
  if (!d) return msg ? <p className="text-red-400 mb-4">{msg}</p> : null
  return <section className="mb-10">
    <h1 className="text-2xl font-bold">FULL-ACCESS ACCOUNTS</h1>
    <p className="text-sm text-gray-400 mt-1">Opens and edits the whole app. The account starts with a provisional password and opens nothing until the person creates their own on the first sign-in.</p>
    <form onSubmit={e => { e.preventDefault(); void post('create', email) }} className="mt-4 bg-gray-950 border border-gray-800 rounded-xl p-4">
      <div className="font-bold mb-2">NEW ACCOUNT</div>
      <div className="flex flex-wrap gap-2">
        <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="name@gz28us.com" aria-label="E-mail" autoComplete="off" className="bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 flex-1 min-w-[220px]" />
        <button disabled={busy} className="bg-green-700 hover:bg-green-600 disabled:opacity-50 px-4 py-2 rounded-xl font-bold">CREATE WITH PROVISIONAL PASSWORD</button>
      </div>
      {made && <div className="mt-3 text-sm"><div className="text-amber-300">Provisional password of {made.email} — shown only now. Nothing was sent.</div>
        <div className="mt-1 flex gap-2 items-center"><code className="break-all bg-black border border-gray-800 rounded px-2 py-1 flex-1 text-lg">{made.password}</code>
          <button type="button" onClick={() => navigator.clipboard.writeText(made.password).then(() => setMsg('✓ password copied'), () => setMsg('✖ Could not copy. Select the password and copy it.'))} className="border border-gray-600 px-3 py-1 rounded-lg">COPY</button></div></div>}
      {msg && <p className="text-sm mt-2" role="status">{msg}</p>}
    </form>
    {d.users.map(u => <div key={u.email} className="mt-2 bg-gray-950 border border-gray-800 rounded-xl p-3 text-sm flex justify-between items-center gap-3">
      <div className="min-w-0"><div className="font-semibold break-all">{u.email} {u.pending ? <span className="text-amber-300">· WAITING FOR THEIR OWN PASSWORD</span> : <span className="text-emerald-400">· FULL ACCESS</span>}</div>
        <div className="text-gray-400">created {fmtStamp(u.created_at)} · {u.last_sign_in_at ? `last sign-in ${fmtStamp(u.last_sign_in_at)}` : 'never signed in'}</div></div>
      {u.email !== d.owner && <button disabled={busy} onClick={() => { if (confirm(`New provisional password for ${u.email}? The current one stops working.`)) void post('reset', u.email) }} className="border border-gray-600 disabled:opacity-50 px-3 py-2 rounded-lg shrink-0">NEW PASSWORD</button>}
    </div>)}
  </section>
}
