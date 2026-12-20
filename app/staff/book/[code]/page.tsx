'use client'

// /staff/book/[code] · 19/12/2026 — O EXTRATO ÚNICO DE CADA CONTA-CORRENTE (GZ28BR, C2B, DEMA, BETO, CHEFE), cada um × GZ28US.
// Márcio: «uma conta-corrente sagrada por membro, registrada de forma impecável». Lido do motor único (/api/conta-corrente);
// /staff/[id]/account manda para cá. Sem código: o índice CURRENT ACCOUNTS.
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import PartnerAccountView from '@/components/PartnerAccountView'
import { loadContasCorrentes } from '@/lib/financials'
import { MEMBER_LABEL, isMemberCode } from '@/lib/partners'
import type { CcPayload } from '@/lib/contaCorrente'

export default function MemberStatementPage() {
  const code = String(useParams().code || '').toUpperCase()
  const [data, setData] = useState<CcPayload | null>(null)
  const [error, setError] = useState('')
  const valid = isMemberCode(code)
  const [loading, setLoading] = useState(valid)   // código inválido: decidido no render, o efeito só busca (react-hooks/set-state-in-effect)

  useEffect(() => {
    if (!valid) return
    loadContasCorrentes(code).then(setData).catch(e => setError(String(e?.message || e))).finally(() => setLoading(false))
  }, [code, valid])

  const acc = data?.accounts[0]
  const L = isMemberCode(code) ? MEMBER_LABEL[code] : null
  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      <Link href="/staff/book" className="text-gray-400">← CURRENT ACCOUNTS</Link>
      <h1 className="text-4xl font-bold mt-3 mb-1">CURRENT ACCOUNT · {L ? L.title : code}</h1>
      {L && <p className="text-gray-400 mb-6">{L.who}. Positive balance: GZ28US owes {code}. Negative: {code} owes GZ28US.</p>}
      {loading ? <p className="text-2xl text-gray-400">Loading...</p>
        : error ? <div><p className="text-2xl font-bold">BALANCE ?</p><p className="inline-block mt-2 px-4 py-1 rounded-full bg-red-700 font-bold">NOT TRUSTED</p><p className="text-red-400 mt-2">{error}</p></div>
        : !L || !acc ? <p className="text-xl text-amber-300">Account {code} does not exist (GZ28BR, C2B, DEMA, BETO, CHEFE).</p>
        : <PartnerAccountView acc={acc} global={data?.global || []} />}
    </main>
  )
}
