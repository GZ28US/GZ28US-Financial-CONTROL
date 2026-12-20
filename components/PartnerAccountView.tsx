'use client'
// O EXTRATO de uma conta-corrente (19/12/2026): um membro × GZ28US, lido do motor único (lib/contaCorrente.server.ts via
// /api/conta-corrente). Selo do guardião no topo, totais por natureza, saldo corrido, e o que ficou de fora com o motivo.
// Nada é digitado aqui: para mudar um lançamento, mude a linha de origem.
import { BASE_PATH, formatShortDate } from '@/lib/utils'
const link = (href: string, external: boolean) => (external ? href : BASE_PATH + href)
import { NATURES, NATURE_HINT, NATURE_LABEL, owesText, sealLabel, type CcAccount, type CcMove } from '@/lib/contaCorrente'

export type Acc = CcAccount
const usd = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const brl = (v: number) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const NATURE_CLS: Record<string, string> = { CONTA_CORRENTE: 'bg-sky-950 text-sky-300', EMPRESTIMO: 'bg-violet-950 text-violet-300', REMUNERACAO: 'bg-amber-950 text-amber-300', CAPITAL: 'bg-gray-800 text-gray-300' }

export function Seal({ acc }: { acc: Pick<CcAccount, 'seal' | 'guardian'> }) {
  const red = acc.guardian.filter(h => h.level === 'RED').length, yel = acc.guardian.filter(h => h.level === 'YELLOW').length
  return (
    <span className={`inline-flex items-center gap-2 px-4 py-1 rounded-full font-bold ${acc.seal === 'TRUSTED' ? 'bg-emerald-800 text-white' : 'bg-red-700 text-white'}`}>
      {sealLabel(acc.seal)}<span className="text-xs font-normal">{red} red · {yel} yellow</span>
    </span>
  )
}

function Cell({ m }: { m: CcMove }) {
  const inner = <>{m.description || '—'}</>
  return m.href ? <a href={link(m.href, m.external)} target={m.external ? '_blank' : undefined} rel="noreferrer" className="hover:underline">{inner}</a> : inner
}

export default function PartnerAccountView({ acc, global = [] }: { acc: Acc; global?: { level: string; rule: string; label: string }[] }) {
  const broken = acc.error != null || !Number.isFinite(acc.balance)
  const hits = [...global.map(g => ({ ...g, scope: 'global' })), ...acc.guardian.map(g => ({ ...g, scope: acc.member }))]
  return (
    <>
      <div className="flex items-center gap-4 mb-4"><Seal acc={acc} />{broken && <span className="text-red-400 font-bold">Engine read failed: {acc.error}</span>}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6 max-w-6xl">
        {NATURES.map(n => {
          const t = acc.totals[n]
          return (
            <div key={n} className="bg-gray-900 border border-gray-800 rounded-3xl p-5" title={NATURE_HINT[n]}>
              <p className="text-sm text-gray-400 font-bold">{NATURE_LABEL[n].toUpperCase()}{n === 'CAPITAL' ? ' (equity)' : ''}</p>
              <p className="text-2xl font-bold tabular-nums">{broken ? '?' : usd(t.net)}</p>
              <p className="text-xs text-gray-500">credit {usd(t.credit)} · debit {usd(t.debit)} · {t.n} lines</p>
            </div>
          )
        })}
        <div className={`rounded-3xl p-5 ${broken ? 'bg-red-900' : acc.balance >= 0 ? 'bg-emerald-800' : 'bg-red-800'}`}>
          <p className="text-sm font-bold">BALANCE</p>
          <p className="text-3xl font-bold tabular-nums">{broken ? '?' : usd(acc.balance)}</p>
          <p className="text-sm">{broken ? 'not trusted — read failed' : owesText(acc.member, acc.balance, usd)}</p>
        </div>
      </div>
      {acc.byBook && (
        <div className="flex flex-wrap gap-4 mb-6">
          {Object.entries(acc.byBook).map(([b, t]) => (
            <div key={b} className="bg-gray-900 border border-gray-800 rounded-2xl px-5 py-3">
              <p className="text-sm text-gray-400 font-bold">BOOK {b}</p>
              <p className="text-xl font-bold tabular-nums">{owesText(b, t.balance, usd)}</p>
              <p className="text-xs text-gray-500">{t.n} lines · {b} paid for US {usd(t.usOwes)} · US paid for {b} {usd(t.brOwes)}</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-sm text-gray-500 mb-3 max-w-5xl">
        CREDIT = GZ28US owes {acc.member} more (the member paid for the company, lent money, or has pay due). DEBIT = {acc.member} owes more (the company paid
        for the member, or the member kept company money). The running balance walks Current account + Loan + Pay payable; Capital is equity and does not walk it.
        Money date = payment date.
      </p>
      {hits.length > 0 && (
        <div className="bg-gray-950 border border-gray-800 rounded-2xl p-4 mb-6 max-w-6xl">
          <p className="font-bold mb-2">GUARDIAN</p>
          {hits.map((h, i) => (
            <p key={i} className={`text-sm ${h.level === 'RED' ? 'text-red-400' : 'text-amber-300'}`}>● {h.level} · {h.rule}{h.scope === 'global' ? ' (all accounts)' : ''} — {h.label}</p>
          ))}
        </div>
      )}
      {acc.moves.length === 0 ? <p className="text-gray-400">No entries yet.</p> : (
        <div className="bg-gray-900 border border-gray-800 rounded-3xl overflow-x-auto max-w-7xl">
          <table className="w-full text-sm">
            <thead className="text-gray-400 text-left">
              <tr><th className="p-3">DATE</th><th className="p-3">APP</th><th className="p-3">INVOICE</th><th className="p-3">DESCRIPTION</th><th className="p-3">NATURE</th><th className="p-3 text-right">DEBIT</th><th className="p-3 text-right">CREDIT</th><th className="p-3 text-right">BALANCE</th><th className="p-3">RECEIPT</th></tr>
            </thead>
            <tbody>
              {acc.moves.map(m => (
                <tr key={m.key} className={`border-t border-gray-800 ${m.side === 'INFO' ? 'text-gray-500' : ''}`}>
                  <td className="p-3 whitespace-nowrap">{m.date ? formatShortDate(m.date) : '—'}</td>
                  <td className="p-3">{m.origin.app}{m.book ? ' · ' + m.book : ''}</td>
                  <td className="p-3 whitespace-nowrap">{m.invoiceCode || ''}</td>
                  <td className="p-3 break-words"><Cell m={m} />{m.brl != null && m.origin.app === 'BR' ? <span className="text-gray-500"> · {brl(m.brl)}</span> : null}{m.flags.length ? <span className="text-amber-300"> · {m.flags.join(' · ')}</span> : null}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-xs font-bold ${NATURE_CLS[m.nature]}`}>{NATURE_LABEL[m.nature]}</span>{m.side === 'INFO' ? <span className="text-xs"> (own bill, own money)</span> : null}</td>
                  <td className="p-3 text-right tabular-nums text-red-400">{m.side === 'DEBIT' ? usd(m.usd) : ''}</td>
                  <td className="p-3 text-right tabular-nums text-emerald-400">{m.side === 'CREDIT' ? usd(m.usd) : m.side === 'INFO' ? usd(m.usd) : ''}</td>
                  <td className="p-3 text-right tabular-nums">{m.running == null ? '' : usd(m.running)}</td>
                  <td className="p-3">{m.receipt ? 'yes' : <span className="text-amber-400">no</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {acc.leftOut.length > 0 && (
        <details className="mt-6 max-w-6xl">
          <summary className="cursor-pointer text-gray-400 font-bold">LEFT OUT OF THE BALANCE ({acc.leftOut.length}) — read, with the reason</summary>
          <div className="mt-2 bg-gray-950 border border-gray-800 rounded-2xl p-4 text-sm">
            {acc.leftOut.map(l => (
              <p key={l.key} className="py-1 border-t border-gray-900 first:border-t-0">
                <span className="text-gray-500">{l.app} · {l.table}</span> · {l.href ? <a href={link(l.href, l.external)} target={l.external ? '_blank' : undefined} rel="noreferrer" className="hover:underline">{l.label}</a> : l.label}
                {l.usd != null ? ' · ' + usd(l.usd) : ''}{l.brl != null ? ' · ' + brl(l.brl) : ''} — <span className="text-amber-300">{l.reason}</span>
              </p>
            ))}
          </div>
        </details>
      )}
    </>
  )
}
