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
import { formatShortDate } from '@/lib/utils'
import { loadFinancials, partnerAccount } from '@/lib/financials'
import { isOwnerPosition, partnerOf } from '@/lib/partners'

const usd = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
type Acc = ReturnType<typeof partnerAccount>[number]

const KIND = {
  CREDIT: { tag: 'CRÉDITO', cls: 'bg-emerald-950 text-emerald-400', sign: 1 },
  DEBIT: { tag: 'DÉBITO', cls: 'bg-red-950 text-red-400', sign: -1 },
  INFO: { tag: 'DELE·DELE', cls: 'bg-gray-800 text-gray-400', sign: 0 },
} as const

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

      {loading ? <p className="text-2xl text-gray-400">Loading...</p>
        : error ? <p className="text-red-400">{error}</p>
        : !isOwnerPosition(staff?.position) || !acc ? (
          <p className="text-xl text-amber-300">Este membro não é sócio (POSITION com «Owner») com apelido (STAFF → EDIT). A conta-corrente existe só para sócio.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8 max-w-4xl">
              <div className="bg-gray-900 border border-gray-800 rounded-3xl p-5"><p className="text-sm text-gray-400 font-bold">CRÉDITOS (pôs na empresa)</p><p className="text-3xl font-bold text-emerald-400">{usd(acc.credit)}</p></div>
              <div className="bg-gray-900 border border-gray-800 rounded-3xl p-5"><p className="text-sm text-gray-400 font-bold">DÉBITOS (a empresa pagou por ele)</p><p className="text-3xl font-bold text-red-400">{usd(acc.debit)}</p></div>
              <div className={`rounded-3xl p-5 ${acc.balance >= 0 ? 'bg-emerald-800' : 'bg-red-800'}`}><p className="text-sm font-bold">SALDO</p><p className="text-3xl font-bold">{usd(acc.balance)}</p><p className="text-sm">{acc.balance >= 0 ? 'a empresa deve a ele' : 'ele deve à empresa'}</p></div>
            </div>
            <p className="text-sm text-gray-500 mb-3 max-w-4xl">
              Só lista o que já existe nos apps US e BR. CRÉDITO = PAID BY {acc.code} em conta que não é dele, aporte ou empréstimo dele no LEDGERS. DÉBITO = PAID TO {acc.code} pago por outro (despesa pessoal dele, ou renda que ficou com ele),
              retirada ou amortização no LEDGERS. REMUNERAÇÃO EM ABERTO = dia de pagamento da season dele (STAFF) que passou sem baixa: vira crédito e sai sozinha quando o pagamento é lançado. DELE·DELE = PAID BY e PAID TO ele mesmo: não mexe no saldo.
            </p>
            {acc.moves.length === 0 ? <p className="text-gray-400">Nenhum lançamento ainda.</p> : (
              <div className="bg-gray-900 border border-gray-800 rounded-3xl overflow-hidden max-w-5xl">
                {acc.moves.map((m, i) => (
                  <div key={(m.table || '') + (m.id || i)} className="px-5 py-3 flex items-start gap-4 border-t border-gray-800 first:border-t-0">
                    <span className="text-gray-400 text-sm w-24 shrink-0">{m.date ? formatShortDate(m.date) : '—'}</span>
                    <span className={`px-3 py-1 rounded-full text-sm font-bold shrink-0 ${KIND[m.kind].cls}`}>{KIND[m.kind].tag}</span>
                    <span className="flex-1 break-words">{m.line || m.label || '—'}</span>
                    <span className={`text-xl font-bold tabular-nums whitespace-nowrap ${m.kind === 'INFO' ? 'text-gray-500' : ''}`}>{usd(KIND[m.kind].sign === -1 ? -m.amount : m.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
    </main>
  )
}
