'use client'
// ════════════════════════════════════════════════════════════════════════════
// components/CrossBookPicker.tsx · 09/12/2026 — LIVRO BR na linha da Regions (MODELO ÚNICO US × BR/LEGACY)
//
// Márcio, 09/12/2026: «os gastos tem que poder ser casados, nos 2 apps… um modelo só». A linha do banco casa direto com o FATO do livro
// BR/LEGACY (despesa PAID BY GZ28US, renda RECEIVED BY GZ28US, estorno, remessa) — nada é copiado. A lista vem da conta corrente
// (action 'br_candidates'), o valor de cada fato vem do livro com sinal (saída +, entrada −) e o servidor confere a soma ao centavo
// (lib/bankBrMatch.server.ts). Os fatos de mesmo valor e data perto da linha vêm primeiro.

import { useEffect, useMemo, useState } from 'react'

type Cand = { key: string; table: string; id: string; usd: number; date: string | null; book: string; label: string; href: string | null }
const usd = (n: number) => (n < 0 ? '−' : '') + 'US$ ' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const KIND: Record<string, string> = { br_expense: 'DESPESA PAID BY GZ28US', br_income: 'RENDA RECEIVED BY GZ28US', transfer: 'REMESSA' }
const dayDiff = (a: string | null, b: string) => a ? Math.abs((new Date(a + 'T12:00:00Z').getTime() - new Date(b.slice(0, 10) + 'T12:00:00Z').getTime()) / 86400000) : 999

export default function CrossBookPicker({ line, post, onDone, onClose }: {
  line: { id: string; amount: number; date: string }
  post: (body: Record<string, unknown>) => Promise<any>
  onDone: () => void
  onClose: () => void
}) {
  const [cands, setCands] = useState<Cand[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    post({ action: 'br_candidates' }).then(d => { if (alive) setCands(d.candidates || []) }).catch(e => { if (alive) setErr(String(e?.message || e)) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])   // uma leitura por abertura: `post` nasce a cada render do card

  const amt = Math.round(line.amount * 100) / 100
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (cands || [])
      .filter(c => !s || c.label.toLowerCase().includes(s) || c.usd.toFixed(2).includes(s))
      .sort((a, b) => (Number(Math.abs(a.usd - amt) >= 0.011) - Number(Math.abs(b.usd - amt) >= 0.011)) || (Math.sign(b.usd) === Math.sign(amt) ? 1 : 0) - (Math.sign(a.usd) === Math.sign(amt) ? 1 : 0) || dayDiff(a.date, line.date) - dayDiff(b.date, line.date))
      .slice(0, 60)
  }, [cands, q, amt, line.date])
  const sum = Math.round([...picked].reduce((s, k) => s + (cands?.find(c => c.key === k)?.usd || 0), 0) * 100) / 100
  const ok = picked.size > 0 && Math.abs(sum - amt) < 0.011

  async function casar() {
    setBusy(true)
    try { await post({ action: 'match_br', bank_id: line.id, br_ids: [...picked] }); onDone() }
    catch (e) { const m = String((e as Error)?.message || e); if (m !== 'cancelado') alert(m) }
    finally { setBusy(false) }
  }

  return (
    <div className="mt-2 ml-7 bg-black/40 border border-amber-800 rounded-2xl p-3 text-xs">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <p className="font-bold text-amber-300">📗 LIVRO BR / LEGACY — o fato que esta linha pagou ou recebeu</p>
        <span className="text-gray-500">linha {usd(amt)} ({amt > 0 ? 'saiu' : 'entrou'}) · escolhidos {usd(sum)}{picked.size ? ` · falta ${usd(Math.round((amt - sum) * 100) / 100)}` : ''}</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="buscar (invoice, carro, valor)" className="bg-gray-900 border border-gray-700 rounded-xl px-2 py-1 ml-auto" />
        <button disabled={!ok || busy} onClick={casar} className="bg-amber-700 hover:bg-amber-600 disabled:opacity-40 px-3 py-1.5 rounded-xl font-bold">{busy ? '…' : 'CASAR COM O LIVRO BR'}</button>
        <button onClick={onClose} className="text-gray-400 hover:text-white underline">fechar</button>
      </div>
      {err && <p className="text-red-400">{err}</p>}
      {!cands && !err && <p className="text-gray-500">lendo a conta corrente BR↔US…</p>}
      {cands && !list.length && <p className="text-gray-500">nenhum fato livre do livro BR {q ? 'com essa busca' : ''}</p>}
      <div className="space-y-1 max-h-80 overflow-auto">
        {list.map(c => (
          <label key={c.key} className={`flex items-center gap-2 px-2 py-1 rounded-lg cursor-pointer ${picked.has(c.key) ? 'bg-amber-950' : 'hover:bg-gray-900'}`}>
            <input type="checkbox" checked={picked.has(c.key)} onChange={() => setPicked(s => { const n = new Set(s); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); return n })} />
            <span className={`w-24 text-right font-mono ${Math.abs(c.usd - amt) < 0.011 ? 'text-green-400 font-bold' : c.usd < 0 ? 'text-sky-300' : 'text-gray-200'}`}>{usd(c.usd)}</span>
            <span className="text-gray-500 w-20">{c.date || 'sem data'}</span>
            <span className="text-[10px] text-gray-400 w-40 truncate">{KIND[c.table] || c.table} · {c.book}</span>
            <span className="flex-1 truncate text-gray-300">{c.label}</span>
            {c.href && <a href={c.href} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="text-gray-400 hover:text-white underline">abrir ↗</a>}
          </label>
        ))}
      </div>
      <p className="text-gray-600 mt-2">Saída da Regions = despesa do BR paga pelo US (+) · entrada = renda do BR recebida pelo US, estorno ou remessa (−). Linha que também leva compra do US: use o casamento MISTO.</p>
    </div>
  )
}
