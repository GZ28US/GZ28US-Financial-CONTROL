'use client'

// /staff/book/[code] · 04/12/2026 — LIVRO DE SÓCIO SEM STAFF (C2B Agency LLC). Márcio: «Crie mais um livro, C2B, e separe C2B de Beto».
// Mesmo extrato da conta-corrente do sócio, derivado das linhas PAID BY / PAID TO C2B e do LEDGERS (lender C2B Agency LLC).
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import PartnerAccountView, { type Acc } from '@/components/PartnerAccountView'
import { loadFinancials, partnerAccount } from '@/lib/financials'
import { partnerOf } from '@/lib/partners'

export default function PartnerBookPage() {
  const code = String(useParams().code || '').toUpperCase()
  const p = partnerOf(code)
  const [acc, setAcc] = useState<Acc | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!p) { setLoading(false); return }
    loadFinancials().then(d => setAcc(partnerAccount(d).find(a => a.code === p.code) || null)).catch(e => setError(String(e?.message || e))).finally(() => setLoading(false))
  }, [code]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      <Link href="/staff" className="text-gray-400">← STAFF</Link>
      <h1 className="text-4xl font-bold mt-3 mb-1">CONTA-CORRENTE · {p ? p.code : code}</h1>
      {p && <p className="text-gray-400 mb-6">{p.member}. Saldo positivo: a empresa deve a ela. Negativo: ela deve à empresa.</p>}
      {loading ? <p className="text-2xl text-gray-400">Loading...</p>
        : error ? <p className="text-red-400">{error}</p>
        : !p || !acc ? <p className="text-xl text-amber-300">Livro {code} não existe (lib/partners.ts).</p>
        : <PartnerAccountView acc={acc} />}
    </main>
  )
}
