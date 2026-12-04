// ════════════════════════════════════════════════════════════════════════════
// lib/bankBrMatch.server.ts · 03/12/2026 — A LINHA DA REGIONS CASA COM DESPESA DO LIVRO BR/LEGACY PAGA PELO GZ28US (SÓ SERVIDOR)
//
// Pedido da sessão US (Márcio, 03/12/2026): toda despesa do BR/LEGACY paga com dinheiro do US fica PAID BY GZ28US e aumenta a dívida
// BR→US — o fluxo já a lança como FUND_BR («GZ28US bancou conta do BR», lib/financials.ts, pela conta corrente BR↔US). Mas o débito
// na Regions ficava casado com uma linha do balde A ATRIBUIR, que o fluxo conta de novo como OPER/BUCKET: a mesma saída duas vezes.
// Casos: TREPERFORM US$ 9.476 (19/11) = Whipple do DarkHorse; T1 RACE US$ 2.985,44 (24/11) = bicos ID1300 do DarkHorse + do WhiteSnake.
//
// O CASAMENTO: a linha do banco aponta para a(s) linha(s) do app BR — matched_table 'br_expense' + o id da linha BR (uma), ou
// 'br_expense_group' + o id da própria linha do banco, com os membros em matched_members (2 a 10, convenção do misto). Nada é
// escrito no app BR nem no US além da linha do banco: o débito do BR já existe pela conta corrente, e o fluxo do US não lê linha de
// banco — com o balde apagado, a saída conta UMA vez, como FUND_BR.
//
// GUARDAS: linha NEW/QUEUED, postada, SAÍDA (no Plaid o débito vem positivo); cada membro é lançamento ATUAL da conta corrente —
// despesa do app BR com PAID BY GZ28US (lib/intercompanyLedger.server.ts, a mesma régua do saldo); o valor de cada um vem do
// livro, nunca do pedido; a soma bate com o banco ao centavo (±0,011); nenhum membro já casado com outra linha viva.

import type { SupabaseClient } from '@supabase/supabase-js'
import { intercompanyLedger } from '@/lib/intercompanyLedger.server'
import { crossingDbs } from '@/lib/crossingBalance.server'
import { fetchBankLines, logMatchEvent } from '@/lib/bankReconcile.server'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const BR_EXPENSE = 'br_expense'
export const BR_EXPENSE_GROUP = 'br_expense_group'
const num = (v: unknown) => parseFloat(String(v ?? '')) || 0
const r2 = (n: number) => Math.round(n * 100) / 100

export class BrMatchError extends Error { status: number; constructor(msg: string, status = 409) { super(msg); this.status = status } }

export async function matchBrExpenses(db: SupabaseClient, bankId: string, rawIds: unknown[], note?: string | null) {
  const ids = [...new Set((rawIds || []).map(x => String(x || '').trim()).filter(Boolean))]
  if (!bankId || !ids.length) throw new BrMatchError('bank_id/br_ids required', 400)
  if (ids.length > 10) throw new BrMatchError('casamento entre livros pede de 1 a 10 linhas BR', 400)
  const { data: line, error: lErr } = await db.from('bank_transactions').select('id, date, amount, name, merchant, pending, match_status, matched_table, matched_id').eq('id', bankId).maybeSingle()
  if (lErr) throw new BrMatchError('bank_transactions: ' + lErr.message, 500)
  if (!line) throw new BrMatchError('bank line not found', 404)
  if (!['NEW', 'QUEUED'].includes(String(line.match_status))) throw new BrMatchError('linha do banco já decidida — DESFAZER antes (linha do balde: DESFAZER/DESATRIBUIR) e recarregue')
  if (line.pending) throw new BrMatchError('linha ainda PENDING no banco — espere postar')
  const amt = num(line.amount)
  if (!(amt > 0)) throw new BrMatchError('só SAÍDA da Regions paga despesa do BR (esta linha é entrada ou zero)')

  // A régua do saldo BR↔US: só despesa do app BR com PAID BY GZ28US, no valor em US$ que a conta corrente usa.
  const ledger = await intercompanyLedger(crossingDbs())
  const usdOf = new Map<string, { usd: number; label: string; book: string }>()
  for (const e of ledger.entries) {
    if (e.app !== 'BR' || e.kind !== 'EXPENSE' || !ids.includes(e.id)) continue
    const cur = usdOf.get(e.id)
    usdOf.set(e.id, { usd: r2((cur?.usd || 0) + num(e.usd)), label: `${e.code || ''} ${e.label || ''}`.trim(), book: String(e.book || '') })
  }
  const missing = ids.filter(i => !usdOf.has(i))
  if (missing.length) throw new BrMatchError(`linha BR fora da conta corrente (não é despesa do app BR PAID BY GZ28US, ou está estornada/sem valor): ${missing.join(', ')}`)
  const soma = r2(ids.reduce((s, i) => s + usdOf.get(i)!.usd, 0))
  if (Math.abs(soma - amt) >= 0.011) throw new BrMatchError(`as linhas BR somam US$ ${soma.toFixed(2)} e o banco US$ ${amt.toFixed(2)} — tem de somar exatamente`)

  // Nenhum membro já casado com outra linha viva do banco.
  const taken = await fetchBankLines(db, 'id, matched_table, matched_id, matched_members', (q: any) => q.in('matched_table', [BR_EXPENSE, BR_EXPENSE_GROUP]).neq('match_status', 'REMOVED').neq('id', bankId))
  const busy = new Set<string>()
  for (const t of taken) {
    if (t.matched_table === BR_EXPENSE) busy.add(String(t.matched_id))
    else for (const m of (Array.isArray(t.matched_members) ? t.matched_members : [])) busy.add(String(m?.id || ''))
  }
  const dup = ids.filter(i => busy.has(i))
  if (dup.length) throw new BrMatchError(`linha BR já casada com outra linha do banco: ${dup.join(', ')}`)

  const single = ids.length === 1
  const members = ids.map(i => ({ table: BR_EXPENSE, id: i, usd: usdOf.get(i)!.usd }))
  const matched_note = (String(note || '').trim() || `LIVRO ${[...new Set(ids.map(i => usdOf.get(i)!.book))].join('/')} · PAID BY GZ28US · ` + ids.map(i => `${usdOf.get(i)!.label} US$ ${usdOf.get(i)!.usd.toFixed(2)}`).join(' + ')).slice(0, 300)
  const patch: Record<string, unknown> = {
    match_status: 'MATCHED', matched_table: single ? BR_EXPENSE : BR_EXPENSE_GROUP, matched_id: single ? ids[0] : bankId,
    matched_members: single ? null : members, matched_note, match_engine: null, match_batch: null, match_rule: null,
    reviewed_at: new Date().toISOString(), backfill: [],
  }
  const { data: claimed, error: cErr } = await db.from('bank_transactions').update(patch).eq('id', bankId).in('match_status', ['NEW', 'QUEUED']).select('id')
  if (cErr) throw new BrMatchError('bank_transactions: ' + cErr.message, 500)
  if (!claimed?.length) throw new BrMatchError('linha do banco já decidida (outra aba ou sync) — recarregue')
  await logMatchEvent(db, line, 'MATCH', { matched_table: patch.matched_table as string, matched_id: patch.matched_id as string, note: matched_note, members: single ? undefined : members })
  await db.from('data_fixes').insert({ check_key: 'bank-reconcile', table_name: 'bank_transactions', row_id: bankId, field: 'match_status', old_value: line.match_status, new_value: 'MATCHED',
    label: (`CASOU ENTRE LIVROS · ${line.date} ${line.merchant || line.name || ''} US$ ${amt.toFixed(2)} → ` + ids.map(i => usdOf.get(i)!.label).join(' + ')).slice(0, 200) }).then(() => undefined, () => undefined)
  return { ok: true, status: 'MATCHED', matched_table: patch.matched_table, matched_id: patch.matched_id, members }
}
