'use client'

// ════════════════════════════════════════════════════════════════════════════
// /staff/[id]/account · 03/12/2026 — CONTA-CORRENTE DO SÓCIO (Márcio: «CONTA-CORRENTE para os 3 sócios … onde haverá o
// controle de quanto cada sócio tem de $ ou deve à empresa» · «acho que isso deve ser feito na área staff, onde já estamos
// cadastrados e listados»).
// Nada é digitado aqui: o extrato é DERIVADO das próprias linhas (PAID BY / PAID FOR / RECEIVED BY sócio) e do livro de capital
// do LEDGERS — a régua mora em lib/financials.ts partnerAccount. Para mudar um lançamento, mude a linha de origem.
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import { supabase } from '@/lib/supabase'
import PartnerAccountView, { type Acc } from '@/components/PartnerAccountView'
import { loadFinancials, partnerAccount } from '@/lib/financials'
import { isOwnerPosition, partnerOf } from '@/lib/partners'


export default function PartnerAccountPage() {
  const staffId = String(useParams().id)
  const [staff, setStaff] = useState<{ name: string; nickname: string | null; position: string | null } | null>(null)
  const [acc, setAcc] = useState<Acc | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    (async () => {
      try {
        const { data, error: e } = await supabase.from('staff').select('name, nickname, position').eq('id', staffId).maybeSingle()
        if (e) throw new Error(e.message)
        setStaff(data as any)
        const p = isOwnerPosition(data?.position) ? partnerOf(data?.nickname) : null
        if (p) {
          const [d, se] = await Promise.all([loadFinancials(), supabase.from('seasons').select('id').eq('staff_id', staffId)])
          if (se.error) throw new Error(se.error.message)
          const seasonsByPartner = { [p.code]: (se.data || []).map((x: { id: string }) => x.id) }
          setAcc(partnerAccount(d, { seasonsByPartner }).find(a => a.code === p.code) || null)
        }
      } catch (e: any) { setError(String(e?.message || e)) }
      setLoading(false)
    })()
  }, [staffId])

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      <Link href="/staff" className="text-gray-400">← STAFF</Link>
      <h1 className="text-4xl font-bold mt-3 mb-1">CONTA-CORRENTE {staff ? `· ${staff.nickname || staff.name}` : ''}</h1>
      {staff && <p className="text-gray-400 mb-6">{staff.name} — sócio da LLC. Saldo positivo: a empresa deve a ele. Negativo: ele deve à empresa.</p>}
      {staff && String(staff.nickname || '').toUpperCase() === 'BETO' && <p className="mb-6"><Link href="/staff/book/C2B" className="text-sky-400 underline">Livro C2B (C2B Agency LLC, empresa do Beto) →</Link></p>}

      {loading ? <p className="text-2xl text-gray-400">Loading...</p>
        : error ? <p className="text-red-400">{error}</p>
        : !isOwnerPosition(staff?.position) || !acc ? (
          <p className="text-xl text-amber-300">Este membro não é sócio (POSITION com «Owner») com apelido (STAFF → EDIT). A conta-corrente existe só para sócio.</p>
        ) : (
          <>
            <PartnerAccountView acc={acc} />
          </>
        )}
    </main>
  )
}
