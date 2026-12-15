'use client'
// First sign-in with a PROVISIONAL password (15/12/2026): the person creates their own here, and only then the app opens.
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'

export default function NewPassword() {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState('')
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (pw.length < 10) return setErr('The password needs at least 10 characters.')
    if (pw !== pw2) return setErr('The two passwords are different.')
    setBusy(true)
    try {
      const { data } = await supabase.auth.getSession()
      const email = data.session?.user.email || ''
      const r = await fetch(`${BASE_PATH}/api/account/password`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify({ password: pw }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) return setErr(j.error === 'unauthorized' ? 'This session expired. Sign out and sign in again.' : j.error || `Error ${r.status}`)
      // a fresh session, without the provisional mark: AuthGate opens the app on SIGNED_IN
      const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
      if (error) { await supabase.auth.signOut(); return }   // the new password is saved: the login screen takes it
    } catch { setErr('No connection. Try again.') } finally { setBusy(false) }
  }
  const inp = 'w-full bg-gray-900 border border-gray-700 rounded-2xl px-5 py-4 text-xl'
  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm bg-gray-900 border border-gray-700 rounded-3xl p-8 flex flex-col gap-5">
        <div className="text-center mb-2"><h1 className="text-3xl font-bold">GZ28US</h1><p className="text-gray-400 mt-1">Create your own password to open the app</p></div>
        <div><label htmlFor="npw" className="block mb-2 text-sm font-bold text-gray-400">NEW PASSWORD (10+ characters)</label>
          <input id="npw" type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" className={inp} required minLength={10} maxLength={72} /></div>
        <div><label htmlFor="npw2" className="block mb-2 text-sm font-bold text-gray-400">REPEAT THE PASSWORD</label>
          <input id="npw2" type="password" value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" className={inp} required minLength={10} maxLength={72} /></div>
        {err && <p className="text-red-400 text-sm" role="alert">{err}</p>}
        <button type="submit" disabled={busy} className="bg-green-700 hover:bg-green-600 disabled:opacity-50 px-6 py-4 rounded-2xl text-xl font-bold">{busy ? 'SAVING…' : 'SAVE AND OPEN THE APP'}</button>
        <button type="button" onClick={() => supabase.auth.signOut()} className="text-sm text-gray-400 underline">Sign out</button>
      </form>
    </main>
  )
}
