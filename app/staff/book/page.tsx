'use client'

// /staff/book · 19/12/2026 — CURRENT ACCOUNTS: o índice das 5 contas-correntes, cada membro × GZ28US, do motor único.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import Header from '@/components/Header'
import { Seal } from '@/components/PartnerAccountView'
import { loadContasCorrentes } from '@/lib/financials'
import { owesText, NATURES, NATURE_LABEL, type CcPayload } from '@/lib/contaCorrente'

const usd = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function CurrentAccountsPage() {
  const [data, setData] = useState<CcPayload | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { loadContasCorrentes().then(setData).catch(e => setError(String(e?.message || e))) }, [])
  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      <Link href="/staff" className="text-gray-400">← STAFF</Link>
      <h1 className="text-4xl font-bold mt-3 mb-6">CURRENT ACCOUNTS</h1>
      {error ? <div><p className="inline-block px-4 py-1 rounded-full bg-red-700 font-bold">NOT TRUSTED</p><p className="text-red-400 mt-2">{error}</p></div>
        : !data ? <p className="text-2xl text-gray-400">Loading...</p>
        : (
          <div className="space-y-4 max-w-5xl">
            {data.global.filter(g => g.level === 'RED').map((g, i) => <p key={i} className="text-red-400 text-sm">● RED · {g.rule} — {g.label}</p>)}
            {data.accounts.map(a => (
              <Link key={a.member} href={`/staff/book/${a.member}`} className="block bg-gray-900 border border-gray-800 rounded-3xl p-5 hover:border-gray-600">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-2xl font-bold">{a.title}</p>
                  <Seal acc={a} />
                </div>
                <p className="text-xl mt-2">{a.error || !Number.isFinite(a.balance) ? 'Balance ?' : owesText(a.member, a.balance, usd)}</p>
                <p className="text-sm text-gray-500 mt-1">{NATURES.filter(n => a.totals[n].n).map(n => `${NATURE_LABEL[n]} ${usd(a.totals[n].net)}`).join(' · ') || 'no entries'}</p>
                {a.byBook && <p className="text-sm text-gray-500">{Object.entries(a.byBook).map(([b, t]) => `${b}: ${owesText(b, t.balance, usd)}`).join(' · ')}</p>}
              </Link>
            ))}
          </div>
        )}
    </main>
  )
}
