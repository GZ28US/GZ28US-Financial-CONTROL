// ════════════════════════════════════════════════════════════════════════════
// lib/bankBrMatch.server.ts · 03/12/2026, refeito em 09/12/2026 — A LINHA DA REGIONS CASA COM A CONTA CORRENTE BR↔US (SÓ SERVIDOR)
//
// MODELO ÚNICO (Márcio, 09/12/2026: «não pode ter modelo antigo e novo, tem que ser um modelo só… as transações entre US e LEGACY
// tem que computar tudo, e os gastos tem que poder ser casados, nos 2 apps… sem banco de dados novo, sem info duplicada»).
// Um fato mora UMA vez, no livro dele (app BR/LEGACY), e o saldo é a conta de lib/intercompanyLedger.server.ts. A linha da Regions
// aponta para esse fato — nada é copiado para o app US e nada é escrito no app BR.
//
// O QUE CASA (cada membro é um lançamento ATUAL da conta corrente; o valor vem do livro, nunca do pedido):
//   · despesa do app BR com PAID BY GZ28US ............ SAÍDA da Regions   (+)   'br_expense'
//   · a mesma despesa com valor negativo (estorno) .... ENTRADA            (−)
//   · renda do app BR com RECEIVED BY GZ28US .......... ENTRADA            (−)   'br_income'
//   · remessa BR→US (intercompany_transfers) .......... ENTRADA            (−)   'transfer'
//   · remessa US→BR ................................... SAÍDA              (+)
// A conta é o LÍQUIDO: Σ(membros com sinal) = valor da linha (no Plaid débito vem positivo, crédito negativo), ao centavo (±0,011).
// Por isso uma mesma linha pode levar vários fatos (um wire cobrindo três remessas; uma cobrança com compra e estorno).
//
// COMO FICA GRAVADO (só na linha do banco): uma única despesa → matched_table 'br_expense' + o id da linha BR; qualquer outro
// caso → 'br_expense_group' + o id da própria linha do banco, com os membros em matched_members [{ table, id, usd (com sinal),
// src (a tabela real no livro) }]. Remessa casada ganha bank_transaction_id + RECONCILED (a convenção do robô de remessas) e o
// DESFAZER devolve (releaseCrossBook).
//
// GUARDAS: linha NEW/QUEUED e postada; nenhum membro já casado com outra linha viva; remessa em trânsito (SENT) não casa.

import type { SupabaseClient } from '@supabase/supabase-js'
import { intercompanyLedger, type Ledger, type LedgerEntry } from '@/lib/intercompanyLedger.server'
import { crossingDbs } from '@/lib/crossingBalance.server'
import { fetchBankLines, logMatchEvent, MIXED_GROUP, crossMembersOf } from '@/lib/bankReconcile.server'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const BR_EXPENSE = 'br_expense'
export const BR_EXPENSE_GROUP = 'br_expense_group'
export const CROSS_TABLES = [BR_EXPENSE, BR_EXPENSE_GROUP]
export const ENGINE_CROSS = 'crossbook'
type MemberKind = 'br_expense' | 'br_income' | 'transfer'
export type CrossMember = { table: MemberKind; id: string; usd: number; src: string }
export type CrossCandidate = CrossMember & { key: string; date: string | null; book: string; code: string | null; label: string; href: string | null }
const num = (v: unknown) => parseFloat(String(v ?? '')) || 0
const r2 = (n: number) => Math.round(n * 100) / 100
const addDias = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }

export class BrMatchError extends Error { status: number; constructor(msg: string, status = 409) { super(msg); this.status = status } }

// O que da conta corrente pode casar com a Regions, e com que sinal (+ = saiu da Regions, − = entrou).
function kindOf(e: LedgerEntry): MemberKind | null {
  if (e.key.endsWith(':fx')) return null                                   // diferença de câmbio declarada: não é linha de banco
  if (e.app === 'BR' && e.kind === 'EXPENSE') return 'br_expense'
  if (e.app === 'BR' && e.kind === 'INCOME') return 'br_income'
  if (e.table === 'intercompany_transfers' && e.kind === 'TRANSFER') return 'transfer'
  return null                                                              // linha do app US casa pelo Bank Link normal
}
const signed = (e: LedgerEntry) => r2((e.side === 'BR_OWES' ? 1 : -1) * num(e.usd))

// Um mesmo id pode aparecer em mais de um lançamento (linha + tax/extra): soma por (tipo, id).
function candidatesOf(ledger: Ledger): Map<string, CrossCandidate> {
  const out = new Map<string, CrossCandidate>()
  for (const e of ledger.entries) {
    const k = kindOf(e); if (!k) continue
    const key = k + ':' + e.id, cur = out.get(key)
    if (cur) { cur.usd = r2(cur.usd + signed(e)); continue }
    out.set(key, { key, table: k, id: e.id, usd: signed(e), src: e.table, date: e.date, book: String(e.book || ''), code: e.code, label: `${e.code || ''} ${e.label || ''}`.trim(), href: e.href })
  }
  // PAID FOR SÓCIO pago com dinheiro do US (sessão US, 09/12/2026 — HPTUNER 149,97 dos créditos do Chefe, BR.542.2): a despesa mora no livro
  // BR, quem pagou foi a Regions, mas é conta do SÓCIO, não dívida BR↔US — fica fora do saldo (partnerRows) e mesmo assim tem de poder casar
  // com a linha do banco. Entra como despesa BR de SAÍDA, só paga e só com pagador GZ28US.
  for (const p of ledger.partnerRows || []) {
    if (!p.paid || p.rel !== 'FOR' || String(p.payer || '').toUpperCase() !== 'GZ28US' || p.usd == null || !(p.usd > 0)) continue
    const key = 'br_expense:' + p.id, cur = out.get(key)
    if (cur) continue
    out.set(key, { key, table: 'br_expense', id: p.id, usd: r2(p.usd), src: p.table, date: p.date, book: 'SÓCIO ' + p.partner, code: null, label: `PAID FOR ${p.partner} · ${p.label}`.trim(), href: p.href })
  }
  return out
}

// Membros já presos a uma linha viva do banco (os dois formatos gravados) + remessas já casadas pelo robô.
async function busyKeys(db: SupabaseClient, ledger: Ledger, exceptBankId?: string): Promise<Set<string>> {
  const taken = await fetchBankLines(db as any, 'id, matched_table, matched_id', (q: any) => q.in('matched_table', [...CROSS_TABLES, 'intercompany_transfers', MIXED_GROUP]).neq('match_status', 'REMOVED'))
  const busy = new Set<string>()
  for (const t of taken) {
    if (exceptBankId && String(t.id) === exceptBankId) continue
    if (t.matched_table === BR_EXPENSE) busy.add('br_expense:' + t.matched_id)
    else if (t.matched_table === 'intercompany_transfers') busy.add('transfer:' + t.matched_id)
    else if (t.matched_table === MIXED_GROUP) for (const m of crossMembersOf(t)) busy.add(m.table + ':' + m.id)
    else for (const m of (Array.isArray(t.matched_members) ? t.matched_members : [])) busy.add(String(m?.table || BR_EXPENSE) + ':' + String(m?.id || ''))
  }
  for (const tr of ledger.transfers) if (tr.bank_transaction_id && tr.bank_transaction_id !== exceptBankId) busy.add('transfer:' + tr.id)
  return busy
}

// A LISTA que a tela e as outras sessões leem: tudo da conta corrente que ainda não tem linha da Regions.
export async function crossBookCandidates(db: SupabaseClient, opts: { amount?: number | null } = {}) {
  const ledger = await intercompanyLedger(crossingDbs())
  const busy = await busyKeys(db, ledger)
  const all = [...candidatesOf(ledger).values()].filter(c => !busy.has(c.key) && Math.abs(c.usd) >= 0.005)
  const list = opts.amount != null ? all.filter(c => Math.abs(c.usd - num(opts.amount)) < 0.011) : all
  list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  return { ok: true, n: list.length, open_total: r2(all.reduce((s, c) => s + c.usd, 0)), candidates: list }
}

// Aceita o id cru de uma despesa BR (formato de 03/12) ou a chave 'br_expense:<id>' | 'br_income:<id>' | 'transfer:<id>'.
const toKey = (x: unknown) => { const s = String(x || '').trim(); return !s ? '' : s.includes(':') ? s : 'br_expense:' + s }

export async function matchCrossBook(db: SupabaseClient, bankId: string, rawKeys: unknown[], note?: string | null, opts: { engine?: string | null; ledger?: Ledger } = {}) {
  const keys = [...new Set((rawKeys || []).map(toKey).filter(Boolean))]
  if (!bankId || !keys.length) throw new BrMatchError('bank_id/br_ids required', 400)
  if (keys.length > 10) throw new BrMatchError('casamento entre livros pede de 1 a 10 linhas', 400)
  const { data: line, error: lErr } = await db.from('bank_transactions').select('id, date, amount, name, merchant, pending, match_status, matched_table, matched_id').eq('id', bankId).maybeSingle()
  if (lErr) throw new BrMatchError('bank_transactions: ' + lErr.message, 500)
  if (!line) throw new BrMatchError('bank line not found', 404)
  if (!['NEW', 'QUEUED'].includes(String(line.match_status))) throw new BrMatchError('linha do banco já decidida — DESFAZER antes (linha do balde: DESFAZER/DESATRIBUIR) e recarregue')
  if (line.pending) throw new BrMatchError('linha ainda PENDING no banco — espere postar')
  const amt = r2(num(line.amount))
  if (!amt) throw new BrMatchError('linha do banco com valor zero')

  const ledger = opts.ledger || await intercompanyLedger(crossingDbs())
  const cands = candidatesOf(ledger)
  const missing = keys.filter(k => !cands.has(k))
  if (missing.length) throw new BrMatchError(`fora da conta corrente BR↔US (não é despesa PAID BY GZ28US / renda RECEIVED BY GZ28US do app BR nem remessa que já chegou, ou está estornada/sem valor): ${missing.join(', ')}`)
  const picked = keys.map(k => cands.get(k)!)
  const soma = r2(picked.reduce((s, c) => s + c.usd, 0))
  if (Math.abs(soma - amt) >= 0.011) throw new BrMatchError(`as linhas somam US$ ${soma.toFixed(2)} (saída +, entrada −) e o banco US$ ${amt.toFixed(2)} — tem de somar exatamente`)
  const busy = await busyKeys(db, ledger, bankId)
  const dup = keys.filter(k => busy.has(k))
  if (dup.length) throw new BrMatchError(`já casada com outra linha do banco: ${dup.join(', ')}`)

  const single = picked.length === 1 && picked[0].table === 'br_expense'
  const members: CrossMember[] = picked.map(c => ({ table: c.table, id: c.id, usd: c.usd, src: c.src }))
  const tag = (c: CrossCandidate) => c.table === 'br_expense' ? 'PAID BY GZ28US' : c.table === 'br_income' ? 'RECEIVED BY GZ28US' : 'REMESSA'
  const matched_note = (String(note || '').trim() || `LIVRO ${[...new Set(picked.map(c => c.book))].join('/')} · ` + picked.map(c => `${tag(c)} ${c.label} US$ ${c.usd.toFixed(2)}`).join(' + ')).slice(0, 300)
  const patch: Record<string, unknown> = {
    match_status: 'MATCHED', matched_table: single ? BR_EXPENSE : BR_EXPENSE_GROUP, matched_id: single ? picked[0].id : bankId,
    matched_members: single ? null : members, matched_note, match_engine: opts.engine || null, match_batch: null, match_rule: null,
    reviewed_at: new Date().toISOString(), backfill: [],
  }
  const { data: claimed, error: cErr } = await db.from('bank_transactions').update(patch).eq('id', bankId).in('match_status', ['NEW', 'QUEUED']).select('id')
  if (cErr) throw new BrMatchError('bank_transactions: ' + cErr.message, 500)
  if (!claimed?.length) throw new BrMatchError('linha do banco já decidida (outra aba ou sync) — recarregue')
  // Remessa: a mesma marca que o robô de remessas põe (bank_transaction_id + RECONCILED). Falhou → devolve a linha do banco.
  const trIds = picked.filter(c => c.table === 'transfer').map(c => c.id)
  if (trIds.length) {
    const { data: upd, error: tErr } = await db.from('intercompany_transfers').update({ bank_transaction_id: bankId, status: 'RECONCILED', updated_at: new Date().toISOString() }).in('id', trIds).is('bank_transaction_id', null).select('id')
    if (tErr || (upd || []).length !== trIds.length) {
      await db.from('intercompany_transfers').update({ bank_transaction_id: null, status: 'ARRIVED' }).in('id', trIds).eq('bank_transaction_id', bankId)
      await db.from('bank_transactions').update({ match_status: line.match_status, matched_table: null, matched_id: null, matched_members: null, matched_note: null, match_engine: null, reviewed_at: null }).eq('id', bankId).eq('matched_table', patch.matched_table as string)
      throw new BrMatchError('remessa já presa a outra linha do banco (ou falhou ao gravar) — nada foi casado: ' + (tErr?.message || trIds.join(', ')))
    }
  }
  await logMatchEvent(db, line, 'MATCH', { matched_table: patch.matched_table as string, matched_id: patch.matched_id as string, note: matched_note, engine: opts.engine || undefined, members: single ? undefined : members })
  await db.from('data_fixes').insert({ check_key: 'bank-reconcile', table_name: 'bank_transactions', row_id: bankId, field: 'match_status', old_value: line.match_status, new_value: 'MATCHED',
    label: (`CASOU ENTRE LIVROS${opts.engine ? ' (robô)' : ''} · ${line.date} ${line.merchant || line.name || ''} US$ ${amt.toFixed(2)} → ` + picked.map(c => c.label).join(' + ')).slice(0, 200) }).then(() => undefined, () => undefined)
  return { ok: true, status: 'MATCHED', matched_table: patch.matched_table, matched_id: patch.matched_id, members }
}
// MISTO COM O LIVRO BR (09/12/2026): a parte BR de uma cobrança que também leva linha do app US. Valida os fatos (conta corrente, livres)
// e devolve os membros com o US$ COM SINAL; a rota soma com os membros do US no match_mixed. Nada é gravado aqui.
export async function crossPart(db: SupabaseClient, bankId: string, rawKeys: unknown[]) {
  const keys = [...new Set((rawKeys || []).map(toKey).filter(Boolean))]
  if (!keys.length) return { members: [] as CrossMember[], net: 0, labels: [] as string[] }
  const ledger = await intercompanyLedger(crossingDbs())
  const cands = candidatesOf(ledger)
  const missing = keys.filter(k => !cands.has(k))
  if (missing.length) throw new BrMatchError(`fora da conta corrente BR↔US: ${missing.join(', ')}`)
  const busy = await busyKeys(db, ledger, bankId)
  const dup = keys.filter(k => busy.has(k))
  if (dup.length) throw new BrMatchError(`já casada com outra linha do banco: ${dup.join(', ')}`)
  const picked = keys.map(k => cands.get(k)!)
  return { members: picked.map(c => ({ table: c.table, id: c.id, usd: c.usd, src: c.src })), net: r2(picked.reduce((s, c) => s + c.usd, 0)), labels: picked.map(c => c.label) }
}
// Remessa dentro de casamento (simples ou misto): a marca do robô de remessas. Devolve false se alguma já estava presa a outra linha.
export async function claimTransfers(db: SupabaseClient, bankId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true
  const { data, error } = await db.from('intercompany_transfers').update({ bank_transaction_id: bankId, status: 'RECONCILED', updated_at: new Date().toISOString() }).in('id', ids).is('bank_transaction_id', null).select('id')
  if (error || (data || []).length !== ids.length) { await releaseCrossBook(db, bankId); return false }
  return true
}

// O nome de 03/12 continua valendo (a rota e as outras sessões o chamam).
export const matchBrExpenses = matchCrossBook

// DESFAZER: a linha do banco voltou a NEW — a remessa que ela provava volta a ARRIVED, sem linha. Idempotente.
export async function releaseCrossBook(db: SupabaseClient, bankId: string) {
  await db.from('intercompany_transfers').update({ bank_transaction_id: null, status: 'ARRIVED', updated_at: new Date().toISOString() }).eq('bank_transaction_id', bankId).eq('status', 'RECONCILED')
}

// O ROBÔ (cron da conta BR↔US, de hora em hora): linha NEW postada da Regions que tem UM só lançamento livre da conta corrente
// com o mesmo valor e sinal, a até 4 dias, e esse lançamento só serve a ESSA linha → casa (match_engine 'crossbook').
// Duas candidatas de qualquer lado = não casa: fica para a tela. Nunca inventa; o DESFAZER é o de sempre.
export async function autoCrossBook(db: SupabaseClient, opts: { gravar?: boolean; ledger?: Ledger } = {}) {
  const gravar = opts.gravar !== false
  const ledger = opts.ledger || await intercompanyLedger(crossingDbs())
  const busy = await busyKeys(db, ledger)
  const free = [...candidatesOf(ledger).values()].filter(c => !busy.has(c.key) && Math.abs(c.usd) >= 0.005 && c.date)
  const lines = await fetchBankLines(db as any, 'id, date, amount, name, merchant, pending, match_status', (q: any) => q.eq('match_status', 'NEW'))
  const near = (c: CrossCandidate, l: any) => Math.abs(c.usd - r2(num(l.amount))) < 0.011 && String(c.date) >= addDias(String(l.date).slice(0, 10), -4) && String(c.date) <= addDias(String(l.date).slice(0, 10), 4)
  const out = { conferidas: 0, casadas: [] as { bank_id: string; key: string; usd: number; label: string }[], ambiguas: 0, erros: [] as string[] }
  for (const l of lines) {
    if (l.pending || !num(l.amount) || !l.date) continue
    const cs = free.filter(c => near(c, l)); if (!cs.length) continue
    out.conferidas++
    if (cs.length > 1 || lines.filter((x: any) => !x.pending && x.date && near(cs[0], x)).length > 1) { out.ambiguas++; continue }
    const c = cs[0]
    if (gravar) {
      try { await matchCrossBook(db, String(l.id), [c.key], null, { engine: ENGINE_CROSS, ledger }) }
      catch (e) { out.erros.push(String((e as Error).message || e).slice(0, 160)); continue }
    }
    free.splice(free.indexOf(c), 1)
    out.casadas.push({ bank_id: String(l.id), key: c.key, usd: c.usd, label: c.label })
  }
  return out
}

// ── SAÚDE DOS ELOS (09/12/2026): casamento entre livros apontando para fato que sumiu do livro BR, saiu da conta corrente (estornado,
// virou PAID BY outro) ou mudou de valor. A conta é refeita do zero contra o livro; nada é escrito — o DESFAZER é decisão de gente.
export async function crossBookHealth(db: SupabaseClient, opts: { ledger?: Ledger } = {}) {
  const ledger = opts.ledger || await intercompanyLedger(crossingDbs())
  const cands = candidatesOf(ledger)
  const lines = await fetchBankLines(db as any, 'id, date, amount, name, merchant, matched_table, matched_id', (q: any) => q.eq('match_status', 'MATCHED').in('matched_table', [...CROSS_TABLES, MIXED_GROUP]))
  const broken: { bank_id: string; date: string; amount: number; name: string; key: string; why: string; recorded: number | null; now: number | null }[] = []
  for (const l of lines) {
    const mem: { table: string; id: string; usd: number | null }[] = l.matched_table === BR_EXPENSE ? [{ table: BR_EXPENSE, id: String(l.matched_id), usd: null }] : crossMembersOf(l).map(m => ({ ...m, usd: m.usd }))
    for (const m of mem) {
      const key = m.table + ':' + m.id, c = cands.get(key)
      const base = { bank_id: String(l.id), date: String(l.date), amount: num(l.amount), name: String(l.merchant || l.name || ''), key, recorded: m.usd }
      if (!c) broken.push({ ...base, why: 'o fato não está mais na conta corrente (apagado, estornado ou mudou de pagador)', now: null })
      else if (m.usd != null && Math.abs(c.usd - m.usd) >= 0.011) broken.push({ ...base, why: 'o valor no livro BR mudou', now: c.usd })
      else if (m.usd == null && Math.abs(c.usd - num(l.amount)) >= 0.011) broken.push({ ...base, why: 'o valor no livro BR não bate mais com a linha', now: c.usd })
    }
  }
  return { checked: lines.length, broken }
}

// ── O OUTRO LADO VÊ (09/12/2026, «casados nos 2 apps»): para cada fato do livro BR, a linha da Regions que o casou. Lido pelo app BR.
export async function crossBookLinks(db: SupabaseClient) {
  const lines = await fetchBankLines(db as any, 'id, date, amount, name, merchant, matched_table, matched_id, reviewed_at', (q: any) => q.eq('match_status', 'MATCHED').in('matched_table', [...CROSS_TABLES, MIXED_GROUP, 'intercompany_transfers']))
  const out: Record<string, { bank_id: string; date: string; amount: number; name: string; matched_at: string | null; usd: number | null }> = {}
  for (const l of lines) {
    const info = { bank_id: String(l.id), date: String(l.date), amount: num(l.amount), name: String(l.merchant || l.name || ''), matched_at: l.reviewed_at || null }
    if (l.matched_table === BR_EXPENSE) out[String(l.matched_id)] = { ...info, usd: num(l.amount) }
    else if (l.matched_table === 'intercompany_transfers') out['transfer:' + l.matched_id] = { ...info, usd: null }
    else for (const m of crossMembersOf(l)) out[m.table === 'transfer' ? 'transfer:' + m.id : m.id] = { ...info, usd: m.usd }
  }
  return out
}
