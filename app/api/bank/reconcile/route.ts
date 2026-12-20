import { NextRequest, NextResponse } from 'next/server'
import { previewUnmatchDeletes, type UnmatchVictim } from '@/lib/bankReconcile.server'
import { matchCrossBook, crossBookCandidates, releaseCrossBook, autoCrossBook, crossPart, claimTransfers, BrMatchError, CROSS_TABLES } from '@/lib/bankBrMatch.server'
import { CROSS_KINDS, crossMembersOf } from '@/lib/bankReconcile.server'
import { pedeConfirmacao, mesmaLista, chavesDe } from '@/lib/bankUndoGate.server'
import { bankDb } from '@/lib/plaid.server'
import { requireUser } from '@/lib/auth.server'
import { receiptHints } from '@/lib/receiptHunt.server'
import { num, setKeyOf, candidatePool, rank, isFee, nameHit, buildPlan, applyPlan, planSummary, newLines, writeMatch, writeUnmatch, writeStatus, logMatchEvent, fetchAll, loadDbAliases, loadRules, itemTwinKeys, acquireRun, finishRun, learnFromMatch, AUTO_BOOK_FLOOR, classify, natureFromKlass, bucketInvoiceId, createBucketRow, bucketReach, seedDefaultRules, supplierNameFor, signedDays, MARKER_BUCKET, MARKER_ASSIGNED, MARKER_ADOPTED, ENGINE_BUCKET, BUCKET_ORIGIN, INPUT_CATEGORIES, ATTRIB_REPORT_DAYS, ADOPT_WINDOW_DAYS, RULE_AGE_DAYS, stmtMerchant, doubtColumnMissing, expensesRows, expenseLinkColumnMissing, probeExpenseLink , adoptScheduled, MIXED_GROUP, MIXED_TABLES, MIXED_IN_TABLES, mixable, mixedNet, mixedFromPool, mixedMembers, pointerKeys, fetchBankLines, mixedLinesWith, memberAmounts, type Backfill, type Pool, type Cand } from '@/lib/bankReconcile.server'
import { lineState, askCount, isMoneyLine } from '@/lib/bankLineState.server'
import { supplierDirectoryFrom } from '@/lib/supplierMatch'
import { groupSupplierDoubts, moneyDoubts, driftRows, spendAnomalies, bounceLines, nearExpenseMatches, adjustTol, type NearCand } from '@/lib/bankDoubt.server'
import { tabelaAtual } from '@/lib/tableRenames'
// PAID TO escondido (onda 10, 14/set/2026): toda linha que o ATRIBUIR/PESSOAL/DIVIDIR CRIA nasce com
// ele GZ28US (lib/payerRule). Só nos inserts — o claim/backfill das adoções e dos casamentos não muda.
import { HOUSE_PAYER } from '@/lib/payerRule'
import { isBR } from '@/lib/books'
import { PARTNER_CODES, isPartnerCode } from '@/lib/partners'
import { isQuote, stageOf } from '@/lib/invoiceStage'

// Rota fina da CONCILIAÇÃO BANCÁRIA — regras, pool e motores vivem em
// lib/bankReconcile.server.ts (v0.3.0). Tudo exige sessão (JWT no header).
// 300 s: o lote roda em fatias de 150 com paralelismo 6 (revisão #12).
export const maxDuration = 300

/* eslint-disable @typescript-eslint/no-explicit-any */
const MIGRATION_RE = /match_engine|match_batch|reviewed_at|backfill|bank_transaction_id|match_rule|bank_auto_runs|pfc_|klass|priority|invoices_bucket|bank_merchant_rules_key|doubt_answered|matched_members/
const todayNY = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
// TO BOOK conta a idade desde a MARCAÇÃO (revisão BL 1.5.0): o diário guarda o QUEUE; sem diário, fica a data do banco.
async function markQueuedAt(db: any, lines: any[]): Promise<void> {
  const ids = lines.filter((l: any) => l.match_status === 'QUEUED').map((l: any) => String(l.id))
  if (!ids.length) return
  try {
    const rows = await fetchAll(db, 'bank_match_log', 'bank_id, at, action', (q: any) => q.eq('action', 'QUEUE').in('bank_id', ids.slice(0, 900)))
    const last = new Map<string, string>()
    for (const r of rows) { const k = String(r.bank_id), at = String(r.at || ''); if (!last.has(k) || at > String(last.get(k))) last.set(k, at) }
    for (const l of lines) { const at = last.get(String(l.id)); if (at) l.queued_at = at }
  } catch { /* sem diário: idade pela data do banco */ }
}
// Valor de uma linha de despesa de invoice (mesma conta do lib/financials).
// item_discount é PERCENTUAL (régua em invoices/edit:1384: amount / (1 - d/100)),
// e `price` já é o custo LÍQUIDO. Subtrair o percentual daqui tirava reais do custo:
// eram 5.880,99 no US e 2.392,96 no BR, em 67 invoices. A conta certa é a mesma do
// expLine de lib/financials.ts — o desconto reconstitui o MAP, nunca abate o custo.
const expLine = (r: any) => num(r.price) * (num(r.quantity) || 1) + num(r.tax) + num(r.extra)
// Linha do banco com tudo que o balde precisa (raw do Plaid em aliases PostgREST).
// Marcador nunca é cortado pelo limite de 200 (revisão 16): corta o rótulo, não a marca.
const mark = (label: string, m: string) => String(label || '').slice(0, 200 - m.length - 1).trim() + ' ' + m
const BSEL = 'id, date, amount, name, merchant, pending, plaid_id, match_status, matched_table, matched_id, matched_note, match_engine, match_rule, match_batch, reviewed_at, backfill, category, entity:raw->>merchant_entity_id, pfc_detailed:raw->personal_finance_category->>detailed, processor:raw->payment_meta->>payment_processor, cps:raw->counterparties'
// Seasons ativas (PESSOAL, lei do Márcio): quem está na equipe hoje, com o nome —
// a compra pessoal paga no cartão da empresa vai pra season da pessoa.
async function activeSeasons(db: any): Promise<{ id: string; staff: string; label: string }[]> {
  const today = todayNY()
  const [seasons, staff] = await Promise.all([
    fetchAll(db, 'seasons', 'id, season_code, staff_id, date_entry, date_conclusion', (q: any) => q.lte('date_entry', today)),
    fetchAll(db, 'staff', 'id, name'),
  ])
  const nameOf = new Map<string, string>(staff.map((x: any) => [x.id, String(x.name || '')]))
  return seasons.filter((x: any) => !x.date_conclusion || String(x.date_conclusion).slice(0, 10) >= today)
    .map((x: any) => { const n = nameOf.get(x.staff_id) || '?'; return { id: x.id, staff: n, label: n + (x.season_code ? ' · ' + x.season_code : '') } })
    .sort((a: any, b: any) => a.label.localeCompare(b.label))
}
// CASAR COM AJUSTE: quem é a season (nome do staff), quais registros da folha já estão
// tomados por ponteiro (EXACT/NAME/humano casam por matched_id, sem elo na coluna), e a
// memória de recusa da linha (NÃO É ESSE).
async function staffNames(db: any): Promise<Map<string, string>> {
  const [seasons, staff] = await Promise.all([fetchAll(db, 'seasons', 'id, staff_id'), fetchAll(db, 'staff', 'id, name')])
  const nameOf = new Map<string, string>(staff.map((x: any) => [String(x.id), String(x.name || '')]))
  return new Map<string, string>(seasons.map((s: any) => [String(s.id), nameOf.get(String(s.staff_id)) || '?']))
}
// Membro da folha num casamento MISTO vivo também está tomado (BL 1.6.0): o misto restaurado sem elo, ou com o DESFAZER falho no
// meio, não pode virar candidato do CASAR COM AJUSTE de outra linha — contaria a passagem duas vezes e reescreveria o valor dela.
async function expenseTaken(db: any): Promise<Set<string>> {
  const rows = await fetchBankLines(db, 'matched_table, matched_id', (q: any) => q.in('matched_table', ['staff_expenses', MIXED_GROUP]).neq('match_status', 'REMOVED').not('matched_id', 'is', null))
  const out = new Set<string>()
  for (const r of rows) { if (r.matched_table === 'staff_expenses') out.add(String(r.matched_id)); else for (const m of mixedMembers(r)) if (m.table === 'staff_expenses') out.add(m.id) }
  return out
}
const rejectedOf = (l: any) => { const da = l && l.doubt_answered && typeof l.doubt_answered === 'object' ? l.doubt_answered : {}; return new Set<string>([...(Array.isArray(da.cands) ? da.cands : []), ...(da.cand ? [da.cand] : [])].map(String)) }
// Folha desde 15 dias antes da abertura da Regions (a régua é ±10 d da LINHA do banco, não de hoje): o backlog de nov/2025 também tem passagem.
const since150 = () => '2025-10-26'
const usdTol = (amt: number) => '$' + adjustTol(amt).toFixed(0)
// Rateio do Δ ao centavo: proporcional, resto no maior (empate: menor id) — determinístico.
function allocate(bank: number, rows: { id: string; amount: number }[]): Map<string, number> {
  const sum = rows.reduce((s, r) => s + r.amount, 0)
  const out = new Map<string, number>()
  let acc = 0
  for (const r of rows) { const v = Math.round(bank * (sum ? r.amount / sum : 1 / rows.length) * 100) / 100; out.set(r.id, v); acc += v }
  const rest = Math.round((bank - acc) * 100) / 100
  if (rest) { const top = [...rows].sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id))[0]; out.set(top.id, Math.round(((out.get(top.id) || 0) + rest) * 100) / 100) }
  return out
}

// PEDIDO DE 1 ITEM (BL 1.7.3, 14/set — achado da sessão Auto Book: banco b4846e8b × grupo dd2f1fd6 levou 409). O pool só lista
// purchase_group com 2+ itens; o pedido de 1 item aparece como a PRÓPRIA linha. Casar pelo grupo cai nessa linha única.
function acharCandidato(arr: Cand[], table: string, rowId: string): Cand | undefined {
  const direto = arr.find(c => c.table === table && c.id === rowId)
  if (direto || table !== 'purchase_group') return direto
  const membros = arr.filter(c => c.table !== 'purchase_group' && c.group === rowId)
  return membros.length === 1 ? membros[0] : undefined
}

export async function GET(req: NextRequest) {
  if (!(await requireUser(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  try {
    const db = bankDb()
    // ?matched=1 — só os pares (tabela, id) do app já casados com linha da Regions.
    // O Data Checker usa pra cravar paid_from = GZ28US: o banco provou quem pagou.
    if (req.nextUrl.searchParams.get('matched') === '1') {
      // Todo par MATCHED é prova (BL 0.10.0, lei do silêncio): o motor casou e a
      // correção é DESFAZER, não «conferir». reviewed_at ficou só como «visto». O
      // valor do banco acompanha pra conferir grupos (total mudou = não é mais certo).
      const acc: { table: string; id: string; amount: number; n: string }[] = []
      // Linha MISTA (BL 1.6.0): além do ponteiro, cada MEMBRO sai como par casado — o banco provou quem pagou cada um. O `amount`
      // de um membro é o valor da linha INTEIRA (o Data Checker só usa `amount` pra conferir purchase_group). Renda da ENTRADA mista sai
      // igual ('invoice_incomes:<id>'): casada é casada — o Data Checker não a lê como pagador (renda não tem PAID FROM).
      const matchedRows = await fetchBankLines(db, 'id, matched_table, matched_id, amount, match_engine, reviewed_at, name, merchant', (q: any) => q.eq('match_status', 'MATCHED').not('matched_id', 'is', null))
      for (const r of matchedRows) for (const k of pointerKeys(r)) { const i = k.indexOf(':'); acc.push({ table: k.slice(0, i), id: k.slice(i + 1), amount: Math.abs(num(r.amount)), n: String(r.merchant || r.name || '').slice(0, 60) }) }   // n: o comerciante — prova pro «sem fornecedor»
      // Saídas da Regions (data, valor) — o Data Checker testa "consta na Regions?"
      // pra sugerir quem pagou. A conta abriu em 2025-11-10 com $0: antes disso,
      // nada foi GZ28US.
      // ENTRADAS também (DC 1.55.1): «Paga no app, sem linha no banco» julga a renda PAID TO GZ28US contra o que ENTROU na Regions.
      // Mesma leitura, sinal separado: `outflows` segue só com as saídas (a = valor positivo); `inflows` leva o valor ABSOLUTO da entrada.
      const outs: { d: string; a: number; id: string; n: string; s: string }[] = []
      const ins: { d: string; a: number; id: string; n: string; s: string }[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from('bank_transactions').select('id, date, amount, name, merchant, match_status').neq('amount', 0).eq('pending', false).neq('match_status', 'REMOVED').order('id').range(from, from + 999)
        if (error) throw new Error(error.message)
        for (const r of data || []) { const a = num(r.amount); (a > 0 ? outs : ins).push({ d: r.date, a: Math.round(Math.abs(a) * 100) / 100, id: r.id, n: String(r.merchant || r.name || '').slice(0, 60), s: String(r.match_status) }) }
        if (!data || data.length < 1000) break
      }
      return NextResponse.json({ ok: true, matched: acc, outflows: outs, inflows: ins, account_opened: '2025-11-10' })
    }
    // AUTO-BOOK (BL 0.8.0) — sinal pro Data Checker: rodadas, registradas por
    // motor (24h/7d), NEW restantes desde o piso, erros, ÓRFÃOS (lançamento do
    // motor sem linha casada apontando) e DUPLAS (lançamento do motor com gêmeo
    // humano de mesmo valor até 14 dias — o humano lançou depois do banco).
    if (req.nextUrl.searchParams.get('autobook') === '1') {
      const runsQ = await db.from('bank_auto_runs').select('*').order('started_at', { ascending: false }).limit(200)
      if (runsQ.error) return NextResponse.json({ ok: true, needs_migration: true, floor: AUTO_BOOK_FLOOR, runs: [], booked_24h: {}, booked_7d: {}, remaining: 0, errors: [], orphans: [], dups: [], bucket: { total: 0, balance: 0, older_7d: 0 }, dead_pointers: [], amount_drift: [], seed: { skipped: [] } })
      const runs = runsQ.data || []
      const since7 = new Date(Date.now() - 7 * 864e5).toISOString(), since1 = new Date(Date.now() - 864e5).toISOString()
      const logs = await fetchAll(db, 'bank_match_log', 'at, action, engine', (q: any) => q.gte('at', since7).not('engine', 'is', null).in('action', ['MATCH', 'TRANSFER']))
      // ADJUST é gente (CASAR COM AJUSTE), não «sozinho».
      const by = (since: string) => logs.filter((r: any) => r.at >= since && r.engine !== 'ADJUST').reduce((m: Record<string, number>, r: any) => { m[r.engine] = (m[r.engine] || 0) + 1; return m }, {})
      const { count: remaining } = await db.from('bank_transactions').select('id', { count: 'exact', head: true }).in('match_status', ['NEW', 'QUEUED']).eq('pending', false).gte('date', AUTO_BOOK_FLOOR)
      const errors = [...new Set(runs.filter((r: any) => r.started_at >= since7).flatMap((r: any) => Array.isArray(r.errors) ? r.errors : []))].slice(0, 10)
      // órfãos: linha criada pelo motor (marcador + elo) sem linha MATCHED apontando pra ela
      const fxAuto = await fetchAll(db, 'fixed_cost_expenses', 'id, description, amount, bank_transaction_id, payment_date, supplier_id', (q: any) => q.not('bank_transaction_id', 'is', null).ilike('description', '%Bank Link)%'))
      const inAuto = await fetchAll(db, 'inputs', 'id, description, unit_price, quantity, order_number, payment_date, category', (q: any) => q.like('order_number', 'bank:%'))
      const exAuto = await fetchAll(db, 'staff_expenses', 'id, description, amount, payment_reference', (q: any) => q.like('payment_reference', 'bank:%').eq('origin', 'PERSONAL').ilike('description', '%Bank Link)%'))
      const bankIds = [...new Set([...fxAuto.map((r: any) => String(r.bank_transaction_id)), ...inAuto.map((r: any) => String(r.order_number).slice(5)), ...exAuto.map((r: any) => String(r.payment_reference).slice(5))])]
      const lineById = new Map<string, any>()
      for (let i = 0; i < bankIds.length; i += 200) { const { data } = await db.from('bank_transactions').select('id, name, merchant, amount, match_status, matched_table, matched_id').in('id', bankIds.slice(i, i + 200)); for (const l of data || []) lineById.set(String(l.id), l) }
      const pointsAt = (bankId: string, table: string, id: string) => { const l = lineById.get(bankId); return !!l && l.match_status === 'MATCHED' && l.matched_table === table && String(l.matched_id) === String(id) }
      // Linha REMOVED pelo Plaid (pending → posted com outro id): a linha do app
      // não é órfã de verdade — a substituta vai casá-la (o pool a solta). Sai
      // como SUBSTITUÍDA, sem PURGAR.
      const codeFor = (bankId: string) => (lineById.get(bankId)?.match_status === 'REMOVED' ? 'SUBSTITUÍDA' : 'ÓRFÃO')
      const orphans = [
        ...fxAuto.filter((r: any) => !pointsAt(String(r.bank_transaction_id), 'fixed_cost_expenses', r.id)).map((r: any) => ({ table: 'fixed_cost_expenses', id: r.id, label: r.description, amount: num(r.amount), bank_id: r.bank_transaction_id, code: codeFor(String(r.bank_transaction_id)) })),
        ...inAuto.filter((r: any) => !pointsAt(String(r.order_number).slice(5), 'inputs', r.id)).map((r: any) => ({ table: 'inputs', id: r.id, label: r.description, amount: num(r.unit_price) * (num(r.quantity) || 1), bank_id: String(r.order_number).slice(5), code: codeFor(String(r.order_number).slice(5)) })),
        ...exAuto.filter((r: any) => !pointsAt(String(r.payment_reference).slice(5), 'staff_expenses', r.id)).map((r: any) => ({ table: 'staff_expenses', id: r.id, label: 'PESSOAL · ' + r.description, amount: num(r.amount), bank_id: String(r.payment_reference).slice(5), code: codeFor(String(r.payment_reference).slice(5)) })),
      ]
      // DUPLAS (revisão do diff: prova no nível dos motores, não menos): só
      // lançamentos criados por REGRA (tarifas fora), gêmeo na MESMA tabela e
      // com afinidade (mesmo fornecedor / mesma categoria), mesmo valor, ±14d,
      // e o NOME do banco batendo no rótulo — igual ao EXACT exige.
      const pool = await candidatePool(db)
      const dayDiff = (a: string, b: string) => Math.abs(Math.round((Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) / 864e5))
      const isRule = (desc: any) => /\((regra|auto) · Bank Link/.test(String(desc || ''))   // regra (MARKER_CREATED) e a tarifa que o FEE cria («(auto · Bank Link)») — tudo que o motor criou
      const autoRows = [
        ...fxAuto.filter((r: any) => isRule(r.description) && pointsAt(String(r.bank_transaction_id), 'fixed_cost_expenses', r.id)).map((r: any) => ({ table: 'fixed_cost_expenses', id: r.id, amount: num(r.amount), date: r.payment_date, bank_id: String(r.bank_transaction_id), label: r.description, supplier_id: r.supplier_id || null, category: null as string | null })),
        ...inAuto.filter((r: any) => isRule(r.description) && pointsAt(String(r.order_number).slice(5), 'inputs', r.id)).map((r: any) => ({ table: 'inputs', id: r.id, amount: num(r.unit_price) * (num(r.quantity) || 1), date: r.payment_date, bank_id: String(r.order_number).slice(5), label: r.description, supplier_id: null as string | null, category: r.category || null })),
      ]
      const dups = autoRows.flatMap(a => {
        const line = lineById.get(a.bank_id); if (!line) return []
        return pool.out.filter(c => c.table === a.table && c.id !== a.id && Math.abs(c.amount - a.amount) < 0.011 && c.date && a.date && dayDiff(c.date, a.date) <= 14
            && (a.table !== 'fixed_cost_expenses' || (c.supplier_id || null) === a.supplier_id)
            && (a.table !== 'inputs' || !a.category || new RegExp('SUPPLY · ' + a.category + ' ·', 'i').test(c.label))
            && nameHit(line, c))
          .slice(0, 1).map(c => ({ auto_table: a.table, auto_id: a.id, auto_label: a.label, bank_id: a.bank_id, twin_table: c.table, twin_id: c.id, twin_label: c.label, amount: a.amount, days: dayDiff(c.date!, a.date) }))
      })
      // ── BALDE (fase B): saldo, órfãos do balde, duplas do balde, ponteiro morto, valor mudado, PADRÃO pulado ──
      let bucketSig: any = { total: 0, balance: 0, older_7d: 0 }
      const deadPointers: any[] = [], amountDrift: any[] = []
      let seedSkipped: string[] = []
      try {
        const bucketId = await bucketInvoiceId(db)
        const brows = await fetchAll(db, 'invoice_expenses', 'id, item, supplier, price, quantity, tax, extra, item_discount, payment_date, purchase_group', (q: any) => q.eq('invoice_id', bucketId))
        const today = todayNY()
        bucketSig = { total: brows.length, balance: Math.round(brows.reduce((a: number, r: any) => a + expLine(r), 0) * 100) / 100, older_7d: brows.filter((r: any) => r.payment_date && signedDays(String(r.payment_date), today) > 7).length }
        // linhas do banco do balde (por id e por grupo) — pra órfão, dupla, ponteiro morto e valor
        const blines = await fetchBankLines(db, 'id, name, merchant, amount, match_status, matched_table, matched_id, reviewed_at, match_engine', (q: any) => q.eq('match_status', 'MATCHED').in('matched_table', ['invoice_expenses', 'purchase_group', 'staff_expenses', 'expense_group', MIXED_GROUP]))
        // Órfão = NENHUMA linha casada apontando, de qualquer motor (a substituta do Plaid casa por EXACT — revisão 19).
        const byRow = new Map<string, any>(), byGroup = new Map<string, any>()
        // Membro de casamento MISTO vivo tem dono (BL 1.6.0): não é ÓRFÃO, e o valor dele é só parte da linha (o VALOR MUDOU do misto é conferido abaixo, pela soma).
        for (const l of blines) { if (l.matched_table === 'invoice_expenses') byRow.set(String(l.matched_id), l); else if (l.matched_table === 'purchase_group') byGroup.set(String(l.matched_id), l); else if (l.matched_table === MIXED_GROUP) { for (const m of mixedMembers(l)) if (m.table === 'invoice_expenses' && !byRow.has(m.id)) byRow.set(m.id, l) } }
        for (const r of brows) {
          const l = byRow.get(String(r.id)) || (r.purchase_group ? byGroup.get(String(r.purchase_group)) : null)
          if (!l) { if (/Bank Link\)/.test(String(r.item || ''))) orphans.push({ table: 'invoice_expenses', id: r.id, label: [r.supplier, r.item].filter(Boolean).join(' · '), amount: expLine(r), bank_id: r.purchase_group || null, code: 'ÓRFÃO' }); continue }
          if (l.matched_table !== MIXED_GROUP && Math.abs(expLine(r) - Math.abs(num(l.amount))) >= 0.011) amountDrift.push({ bank_id: l.id, row_id: r.id, bank_amount: Math.abs(num(l.amount)), row_amount: expLine(r), label: [r.supplier, r.item].filter(Boolean).join(' · ') })
          // dupla do balde: gêmeo humano em QUALQUER tabela, valor na faixa do imposto, ±14d, nome batendo
          if (!l.reviewed_at && r.payment_date && l.matched_table !== MIXED_GROUP) {
            const tw = pool.out.filter(c => !(c.table === 'invoice_expenses' && c.id === r.id) && c.amount >= expLine(r) / 1.10 && c.amount <= expLine(r) + 2 && c.date && dayDiff(c.date, r.payment_date) <= 14 && nameHit(l, c)).slice(0, 1)
            for (const c of tw) dups.push({ auto_table: 'invoice_expenses', auto_id: r.id, auto_label: [r.supplier, r.item].filter(Boolean).join(' · '), bank_id: l.id, twin_table: c.table, twin_id: c.id, twin_label: c.label, amount: expLine(r), days: dayDiff(c.date!, r.payment_date) })
          }
        }
        // insumo/estoque atribuído pelo balde (elo purchase_group = id do banco) sem ponteiro
        for (const t of ['inputs', 'inventory'] as const) {
          const rows = await fetchAll(db, t, 'id, description, unit_price, quantity, purchase_group', (q: any) => q.ilike('description', '%' + MARKER_ASSIGNED + '%').not('purchase_group', 'is', null))
          const ids = [...new Set(rows.map((r: any) => String(r.purchase_group)))]
          const ptr = new Map<string, any>()
          for (let i = 0; i < ids.length; i += 200) { const { data } = await db.from('bank_transactions').select('id, match_status, matched_table, matched_id').in('id', ids.slice(i, i + 200)); for (const l of data || []) ptr.set(String(l.id), l) }
          for (const r of rows) { const l = ptr.get(String(r.purchase_group)); const ok = l && l.match_status === 'MATCHED' && ((l.matched_table === t && String(l.matched_id) === String(r.id)) || (l.matched_table === 'purchase_group' && String(l.matched_id) === String(r.purchase_group))); if (!ok) orphans.push({ table: t, id: r.id, label: r.description, amount: num(r.unit_price) * (num(r.quantity) || 1), bank_id: r.purchase_group, code: l && l.match_status === 'REMOVED' ? 'SUBSTITUÍDA' : 'ÓRFÃO' }) }
        }
        // ELO SOLTO (CASAR COM AJUSTE): passagem da folha ligada a uma linha do banco que não a aponta mais.
        try {
          const linkedRows = await expensesRows(db, 'id, description, amount', (q: any) => q.not('bank_transaction_id', 'is', null))
          const lids = [...new Set(linkedRows.map((r: any) => String(r.bank_transaction_id)))]
          const lptr = new Map<string, any>()
          for (let i = 0; i < lids.length; i += 200) { const chunk = lids.slice(i, i + 200); for (const x of await fetchBankLines(db, 'id, match_status, matched_table, matched_id', (q: any) => q.in('id', chunk))) lptr.set(String(x.id), x) }
          for (const r of linkedRows) {
            const x = lptr.get(String(r.bank_transaction_id))
            // Casamento MISTO (BL 1.6.0): o elo vale enquanto a passagem é MEMBRO gravado da linha.
            const ok = x && x.match_status === 'MATCHED' && ((x.matched_table === 'staff_expenses' && String(x.matched_id) === String(r.id)) || (x.matched_table === 'expense_group' && String(x.matched_id) === String(x.id)) || (x.matched_table === MIXED_GROUP && String(x.matched_id) === String(x.id) && mixedMembers(x).some(m => m.table === 'staff_expenses' && m.id === String(r.id))))
            if (!ok) orphans.push({ table: 'staff_expenses', id: r.id, label: 'FOLHA · ' + String(r.description || '').slice(0, 80), amount: num(r.amount), bank_id: String(r.bank_transaction_id), code: x && x.match_status === 'REMOVED' ? 'SUBSTITUÍDA' : 'ELO SOLTO' })
          }
        } catch (e) { const m = String((e as Error).message || e); if (!/bank_transaction_id/.test(m)) errors.push('elo solto: ' + m.slice(0, 160)) }
        // ponteiro morto: linha do banco (BUCKET) apontando pra registro que sumiu
        const rowIds = new Set(brows.map((r: any) => String(r.id)))
        // Folha casada por id (EXACT/NAME/humano/ADJUST): existência em lote, não uma query por linha.
        const expIds = new Set<string>()
        { const ids = blines.filter((l: any) => l.matched_table === 'staff_expenses').map((l: any) => String(l.matched_id)); for (let i = 0; i < ids.length; i += 200) { const { data } = await db.from('staff_expenses').select('id').in('id', ids.slice(i, i + 200)); for (const r of data || []) expIds.add(String(r.id)) } }
        for (const l of blines) {
          if (l.match_engine !== ENGINE_BUCKET && !['staff_expenses', 'expense_group', MIXED_GROUP].includes(String(l.matched_table))) continue
          if (l.matched_table === MIXED_GROUP) {
            // CASAMENTO MISTO (BL 1.6.0): membro que sumiu = ponteiro morto (DESFAZER devolve a linha); membros cujo líquido dá outro valor = VALOR MUDOU.
            const ms = mixedMembers(l)
            const amts = await memberAmounts(db, ms)
            const gone = ms.filter(m => !amts.has(m.table + ':' + m.id))
            if (!ms.length || gone.length) deadPointers.push({ bank_id: l.id, table: MIXED_GROUP, id: l.matched_id, label: (l.merchant || l.name || '') + ' · misto: ' + (ms.length ? gone.map(m => m.table).join(', ') + ' sumiu' : 'sem membros gravados'), amount: Math.abs(num(l.amount)) })
            // A soma é COM SINAL (BL 1.6.1, mixedNet — a régua do match_mixed): o registro do lado oposto da linha desconta (o repasse
            // da Stripe = créditos das credenciais − a tarifa). Soma crua em valor absoluto chamava o casamento líquido certo de VALOR MUDOU.
            else if (crossMembersOf(l).length) { /* misto com o livro BR: a parte BR é conferida pelo valor gravado na conta corrente (lib/bankBrMatch) */ }
            else { const mn = mixedNet(num(l.amount), ms.map(m => ({ table: m.table, id: m.id, amount: amts.get(m.table + ':' + m.id) || 0 }))); if (!mn.ok) amountDrift.push({ bank_id: l.id, row_id: ms[0].id, bank_amount: Math.abs(num(l.amount)), row_amount: mn.net, label: (l.merchant || l.name || '') + ' · misto ×' + ms.length }) }
            continue
          }
          if (l.matched_table === 'staff_expenses') { if (!expIds.has(String(l.matched_id))) deadPointers.push({ bank_id: l.id, table: 'staff_expenses', id: l.matched_id, label: l.merchant || l.name || '', amount: Math.abs(num(l.amount)) }); continue }   // ponteiro morto: balde + folha casada (CASAR COM AJUSTE)
          if (l.matched_table === 'invoice_expenses') {
            if (rowIds.has(String(l.matched_id))) continue
            const { data } = await db.from('invoice_expenses').select('id').eq('id', l.matched_id).maybeSingle()
            if (!data) deadPointers.push({ bank_id: l.id, table: 'invoice_expenses', id: l.matched_id, label: l.merchant || l.name || '', amount: Math.abs(num(l.amount)) })
          } else if (['inputs', 'inventory', 'fixed_cost_expenses', 'staff_expenses'].includes(String(l.matched_table))) {
            const { data } = await (db.from(l.matched_table) as any).select('id').eq('id', l.matched_id).maybeSingle()
            if (!data) deadPointers.push({ bank_id: l.id, table: l.matched_table, id: l.matched_id, label: l.merchant || l.name || '', amount: Math.abs(num(l.amount)) })
          } else if (l.matched_table === 'expense_group') {
            // CASAR COM AJUSTE em par/trio: elo pela coluna; soma das passagens tem que bater com o banco.
            if (expenseLinkColumnMissing()) continue
            const { data: rows } = await db.from('staff_expenses').select('id, amount').eq('bank_transaction_id', l.id)
            if (!rows || !rows.length) deadPointers.push({ bank_id: l.id, table: 'expense_group', id: l.matched_id, label: l.merchant || l.name || '', amount: Math.abs(num(l.amount)) })
            else { const s = Math.round(rows.reduce((a: number, r: any) => a + num(r.amount), 0) * 100) / 100; if (Math.abs(s - Math.abs(num(l.amount))) >= 0.011) amountDrift.push({ bank_id: l.id, row_id: rows[0].id, bank_amount: Math.abs(num(l.amount)), row_amount: s, label: (l.merchant || l.name || '') + ' · folha ×' + rows.length }) }
          } else if (l.matched_table === 'purchase_group') {
            const cnt = (await Promise.all(['invoice_expenses', 'inputs', 'inventory'].map(async t => { const { count } = await (db.from(t) as any).select('id', { count: 'exact', head: true }).eq('purchase_group', l.matched_id); return count || 0 }))).reduce((a, b) => a + b, 0)
            if (!cnt) deadPointers.push({ bank_id: l.id, table: 'purchase_group', id: l.matched_id, label: l.merchant || l.name || '', amount: Math.abs(num(l.amount)) })
          }
        }
        try { seedSkipped = (await seedDefaultRules(db, { dryRun: true })).skipped } catch { /* sem migration */ }
      } catch { /* balde sem migration: sinal vazio, o card avisa */ }
      // ── SILÊNCIO (BL 0.10.0): deriva das três datas, fora do padrão, linha quicando,
      // perguntas do motor — tudo que estava parado calado vira número no Data Checker.
      let drift: any[] = [], anomalies: any[] = [], bounce: any[] = []
      let questions: any = { suppliers: 0, supplier_total: 0, money: 0, twins: 0, caps: 0, maturity: 0, other: 0, lines: 0 }
      let silenceError: string | null = null
      try {
        const supsAll = await fetchAll(db, 'fixed_cost_suppliers', 'id, company, description, cost_type, date_conclusion, mail_match, late_fee_fixed, late_fee_percent, late_fee_daily')
        const openFixed = await fetchAll(db, 'fixed_cost_expenses', 'id, supplier_id, amount, expense_date, description', (q: any) => q.is('payment_date', null).is('bank_transaction_id', null))
        await loadDbAliases(db)
        const live = await newLines(db, 5000)
        drift = driftRows(openFixed, live.filter((l: any) => num(l.amount) > 0), supsAll)
        const fxAll = await fetchAll(db, 'fixed_cost_expenses', 'supplier_id, amount, expense_date, payment_date', (q: any) => q.gte('expense_date', new Date(Date.now() - 150 * 864e5).toISOString().slice(0, 10)))
        anomalies = spendAnomalies(fxAll, supsAll)
        const diary = await fetchAll(db, 'bank_match_log', 'bank_id, at, action', (q: any) => q.gte('at', new Date(Date.now() - 14 * 864e5).toISOString()))
        bounce = bounceLines(diary)
        // BL 1.5.0: o mesmo plano do cron (pendentes fora; irmã pendente trava) — o chip BANK conta o que o cron deixaria perguntando.
        const p = buildPlan(live.filter((l: any) => !l.pending), pool, await loadRules(db), { itemTwins: await itemTwinKeys(db), minCreateAge: RULE_AGE_DAYS, pendingKeys: new Set<string>(live.filter((l: any) => l.pending).map(setKeyOf)) })
        const byId = new Map<string, any>(live.map((l: any) => [String(l.id), l]))
        const dirQ = supplierDirectoryFrom(await fetchAll(db, 'suppliers', 'id, name, aliases, is_dealership'))
        const supLines = Object.entries(p.doubts).filter(([, d]: any) => d.kind === 'SUPPLIER').map(([id]) => byId.get(id)).filter((l: any) => l && l.match_status !== 'QUEUED')
        const sq = groupSupplierDoubts(supLines, supsAll, dirQ)
        const cnt = (k: string) => Object.values(p.doubts).filter((d: any) => d.kind === k).length
        await markQueuedAt(db, live)
        // ESTADO POR LINHA (BL 1.5.0): pergunta linha a linha + UMA por fornecedor; pendente, «vai casar», maturando e teto esperam e não contam.
        const itemOfQ = new Map<string, any>(p.items.map((it: any) => [String(it.line.id), it]))
        const todayQ = todayNY()
        const statesQ = live.map((l: any) => lineState(l, rank(l, pool), p.doubts[String(l.id)] || null, itemOfQ.get(String(l.id)) || null, null, todayQ))
        questions = { suppliers: sq.length, supplier_total: Math.round(sq.reduce((a: number, x: any) => a + x.total, 0) * 100) / 100, money: cnt('MONEY'), twins: cnt('TWIN'), caps: cnt('CAP'), maturity: cnt('MATURITY'), other: cnt('OTHER'), lines: Object.keys(p.doubts).length, ask: askCount(statesQ, sq.length), waiting: statesQ.filter(s => !s.ask).length }
      } catch (e) { silenceError = String((e as Error).message || e).slice(0, 200); questions = null; errors.push('silêncio: ' + silenceError) }
      return NextResponse.json({ ok: true, floor: AUTO_BOOK_FLOOR, runs: runs.slice(0, 10), booked_24h: by(since1), booked_7d: by(since7), remaining: remaining || 0, errors, orphans, dups, bucket: bucketSig, dead_pointers: deadPointers, amount_drift: amountDrift, seed: { skipped: seedSkipped }, drift, anomalies, bounce, questions, silence_error: silenceError, runs_7d: { n: runs.filter((r: any) => r.started_at >= since7).length, errors: runs.filter((r: any) => r.started_at >= since7 && (['ERROR', 'ABORTED'].includes(r.status) || (Array.isArray(r.errors) && r.errors.length))).length } })
    }
    // A ATRIBUIR (fase B): a fila do balde — o saldo da conta de suspensão É a
    // lista de linhas; cada uma vem com classe, idade, gêmeo (guarda contra
    // duplicata) e sugestões de carro (fornecedor, última atribuição, data, job único).
    if (req.nextUrl.searchParams.get('bucket') === '1') {
      let bucketId = ''
      try { bucketId = await bucketInvoiceId(db) } catch (e) { return NextResponse.json({ ok: true, needs_migration: true, error: String((e as Error).message || e).slice(0, 200), total: 0, balance: 0, older_7d: 0, rows: [], attributed: [], invoices: [], fixed_suppliers: [], invariants: null }) }
      const today = todayNY()
      const [brows, invRow] = await Promise.all([
        fetchAll(db, 'invoice_expenses', 'id, item, supplier, price, quantity, tax, extra, item_discount, payment_date, expense_date, purchase_group, created_at', (q: any) => q.eq('invoice_id', bucketId)),
        db.from('invoices').select('id, invoice_code, ride_id, client_id, hiring_date, stage, origin').eq('id', bucketId).maybeSingle().then((x: any) => x.data),
      ])
      const rowIds = brows.map((r: any) => String(r.id)), groups = [...new Set(brows.map((r: any) => r.purchase_group).filter(Boolean).map(String))]
      const byRow = new Map<string, any>(), byGroup = new Map<string, any>()
      for (let i = 0; i < rowIds.length; i += 200) { const { data } = await db.from('bank_transactions').select(BSEL).eq('match_engine', ENGINE_BUCKET).eq('match_status', 'MATCHED').eq('matched_table', 'invoice_expenses').in('matched_id', rowIds.slice(i, i + 200)); for (const l of data || []) byRow.set(String(l.matched_id), l) }
      for (let i = 0; i < groups.length; i += 200) { const { data } = await db.from('bank_transactions').select(BSEL).eq('match_engine', ENGINE_BUCKET).eq('match_status', 'MATCHED').eq('matched_table', 'purchase_group').in('matched_id', groups.slice(i, i + 200)); for (const l of data || []) byGroup.set(String(l.matched_id), l) }
      // CASAMENTO MISTO (BL 1.6.0): linha do balde que é membro de misto vivo tem dono (casamento de gente, sem motor) — não é ÓRFÃ.
      { const inBucket = new Set(rowIds); for (const l of await fetchBankLines(db, BSEL, (q: any) => q.eq('match_status', 'MATCHED').eq('matched_table', MIXED_GROUP))) for (const m of mixedMembers(l)) if (m.table === 'invoice_expenses' && inBucket.has(m.id) && !byRow.has(m.id)) byRow.set(m.id, l) }
      const since60 = new Date(Date.now() - 60 * 864e5).toISOString()
      const attribLines = await fetchAll(db, 'bank_transactions', BSEL, (q: any) => q.eq('match_engine', ENGINE_BUCKET).eq('match_status', 'MATCHED').gte('reviewed_at', since60))
      const pool = await candidatePool(db)
      const [invoices, rides, fixedSups, seasons] = await Promise.all([
        fetchAll(db, 'invoices', 'id, invoice_code, ride_id, stage, hiring_date, origin', (q: any) => q.not('hiring_date', 'is', null).not('ride_id', 'is', null).neq('origin', BUCKET_ORIGIN).in('stage', ['APPROVED', 'IN_PROGRESS', 'DONE'])),
        fetchAll(db, 'rides', 'id, project_code, project_name'),
        fetchAll(db, 'fixed_cost_suppliers', 'id, company, cost_type', (q: any) => q.neq('cost_type', 'BANK').or('date_conclusion.is.null,date_conclusion.gte.' + today)),
        activeSeasons(db),
      ])
      const rideById = new Map(rides.map((r: any) => [r.id, r]))
      const invList = invoices.map((i: any) => { const r = rideById.get(i.ride_id); return { id: i.id, code: i.invoice_code, ride_id: i.ride_id, ride_code: r?.project_code || '', ride_name: r?.project_name || '', closed: i.stage === 'DONE' || i.stage === 'LOST' } })
        .sort((a: any, b: any) => Number(a.closed) - Number(b.closed) || String(a.ride_code).localeCompare(String(b.ride_code)) || String(a.code).localeCompare(String(b.code)))
      const openIds = invList.filter((i: any) => !i.closed).map((i: any) => i.id)
      // afinidade por fornecedor + última atribuição + mesma data — só invoices abertas
      const normSup = (x: string) => String(x || '').toLowerCase().replace(/&/g, 'and').replace(/\b(inc|llc|ltd|corp|incorporated|company)\b\.?/g, '').replace(/[^a-z0-9]/g, '')
      const openExp: any[] = []
      for (let i = 0; i < openIds.length; i += 100) openExp.push(...await fetchAll(db, 'invoice_expenses', 'invoice_id, supplier, payment_date, expense_date, item, updated_at', (q: any) => q.in('invoice_id', openIds.slice(i, i + 100))))
      const bySup = new Map<string, Map<string, number>>()
      const lastAssign = new Map<string, { invoice_id: string; at: string }>()
      const byDate = new Map<string, Set<string>>()
      for (const e of openExp) {
        const k = normSup(e.supplier); if (k) { if (!bySup.has(k)) bySup.set(k, new Map()); const m = bySup.get(k)!; m.set(e.invoice_id, (m.get(e.invoice_id) || 0) + 1) }
        if (k && String(e.item || '').includes(MARKER_ASSIGNED)) { const prev = lastAssign.get(k); if (!prev || String(e.updated_at || '') > prev.at) lastAssign.set(k, { invoice_id: e.invoice_id, at: String(e.updated_at || '') }) }
        const d = String(e.payment_date || e.expense_date || '').slice(0, 10); if (d) { if (!byDate.has(d)) byDate.set(d, new Set()); byDate.get(d)!.add(e.invoice_id) }
      }
      const invMeta = new Map(invList.map((i: any) => [i.id, i]))
      const dayDiff2 = (a: string, b: string) => Math.abs(Math.round((Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) / 864e5))
      const suggest = (row: any, line: any) => {
        const sug: any[] = []
        if (line && row.payment_date) {
          const tw = pool.out.filter(c => !(c.table === 'invoice_expenses' && c.id === row.id) && c.amount >= expLine(row) / 1.10 && c.amount <= expLine(row) + 2 && c.date && dayDiff2(c.date, row.payment_date) <= 14 && nameHit(line, c)).slice(0, 1)
          for (const c of tw) sug.push({ kind: 'TWIN', table: c.table, id: c.id, label: c.label, days: dayDiff2(c.date!, row.payment_date) })
        }
        const scores = new Map<string, { score: number; why: string }>()
        const bump = (inv: string, score: number, why: string) => { const cur = scores.get(inv); if (!cur || cur.score < score) scores.set(inv, { score, why }) }
        const k = normSup(row.supplier)
        const m = k ? bySup.get(k) : null
        if (m) m.forEach((n, inv) => bump(inv, Math.min(90, 60 + 10 * n), 'já comprou ' + n + '× deste fornecedor'))
        const la = k ? lastAssign.get(k) : null
        if (la && invMeta.has(la.invoice_id)) bump(la.invoice_id, 70, 'você atribuiu aqui da última vez')
        const d = String(row.payment_date || '').slice(0, 10)
        if (d && Number.isFinite(Date.parse(d))) for (const dd of [-1, 0, 1]) { const dt = new Date(Date.parse(d) + dd * 864e5).toISOString().slice(0, 10); const set = byDate.get(dt); if (set) set.forEach(inv => bump(inv, 8, 'compras do mesmo dia')) }
        if (openIds.length === 1) bump(openIds[0], 50, 'único job aberto')
        const cars = [...scores.entries()].filter(([inv]) => invMeta.has(inv)).sort((a, b) => b[1].score - a[1].score).slice(0, 3)
          .map(([inv, x]) => { const i = invMeta.get(inv)!; return { kind: 'CAR', invoice_id: inv, code: i.code, car: (i.ride_code + ' ' + i.ride_name).trim(), why: x.why, score: x.score } })
        return [...sug, ...cars]
      }
      const dir = supplierDirectoryFrom(await fetchAll(db, 'suppliers', 'id, name, aliases, is_dealership'))
      void dir
      const batchIds = [...new Set([...byRow.values(), ...byGroup.values()].map((l: any) => l.match_batch).filter(Boolean))]
      const runMeta = new Map<string, any>()
      for (let i = 0; i < batchIds.length; i += 200) { const { data } = await db.from('bank_auto_runs').select('id, trigger, started_at').in('id', batchIds.slice(i, i + 200)).then((x: any) => x, () => ({ data: [] })); for (const r of data || []) runMeta.set(r.id, r) }
      const rowsOut = brows.map((r: any) => {
        const l = byRow.get(String(r.id)) || (r.purchase_group ? byGroup.get(String(r.purchase_group)) : null)
        const cls = l ? classify(l) : null
        const run = l ? runMeta.get(l.match_batch) : null
        return {
          row_id: r.id, bank_id: l?.id || null, date: r.payment_date, amount: expLine(r), name: l ? (l.merchant || l.name || '') : (r.supplier || ''), raw_name: l?.name || '', source: l ? (String(l.plaid_id || '').startsWith('stmt:') ? 'STATEMENT' : 'PLAID') : '—',
          supplier: r.supplier || '', item: String(r.item || '').replace(MARKER_BUCKET, '').trim(), klass: cls?.klass || null, via: cls?.via || null, mcc: cls?.mcc || null,
          age_days: r.payment_date ? signedDays(String(r.payment_date), today) : null, batch: l?.match_batch || null, trigger: run?.trigger || null, started_at: run?.started_at || null,
          orphan: !l, suggestions: suggest(r, l && l.matched_table === MIXED_GROUP ? null : l),
          // ACIMA DO TETO: o motor entendeu o fornecedor e recusou o valor — o motivo vem na nota da linha.
          reason: l ? ((/(acima do teto[^·]*)/i.exec(String(l.matched_note || '')) || [])[1] || null) : null,
        }
      }).sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.row_id).localeCompare(String(a.row_id))).slice(0, 2000)
      // ATRIBUÍDAS (60 dias): destino pelo ponteiro
      const carRowIds = attribLines.filter((l: any) => l.matched_table === 'invoice_expenses').map((l: any) => String(l.matched_id))
      const carInv = new Map<string, string>()
      for (let i = 0; i < carRowIds.length; i += 200) { const { data } = await db.from('invoice_expenses').select('id, invoice_id').in('id', carRowIds.slice(i, i + 200)); for (const r of data || []) carInv.set(String(r.id), r.invoice_id) }
      const invAll = new Map(invoices.map((i: any) => [i.id, i]))
      const attributed = attribLines.sort((a: any, b: any) => String(b.reviewed_at).localeCompare(String(a.reviewed_at))).map((l: any) => {
        const t = String(l.matched_table || '')
        const dest = t === 'invoice_expenses' ? 'CAR' : t === 'inventory' ? 'STOCK' : t === 'inputs' ? 'SUPPLIES' : t === 'fixed_cost_expenses' ? 'FIXO' : t === 'purchase_group' ? 'SPLIT' : t === 'staff_expenses' ? 'PESSOAL' : '?'
        const inv = t === 'invoice_expenses' ? invAll.get(carInv.get(String(l.matched_id)) || '') : null
        const href = inv && inv.ride_id ? '/rides/' + inv.ride_id + '/invoices/' + inv.id : dest === 'STOCK' ? '/inventory' : dest === 'SUPPLIES' ? '/supplies' : dest === 'FIXO' ? '/costs/fixed' : dest === 'PESSOAL' ? '/staff' : '/adm/bank#a-atribuir'
        return { bank_id: l.id, date: l.date, amount: Math.abs(num(l.amount)), name: l.merchant || l.name || '', dest, label: String(l.matched_note || ''), href, reviewed_at: l.reviewed_at }
      })
      const balance = Math.round(brows.reduce((a: number, r: any) => a + expLine(r), 0) * 100) / 100
      return NextResponse.json({ ok: true, total: brows.length, balance, older_7d: rowsOut.filter((r: any) => (r.age_days || 0) > 7).length,
        invariants: invRow ? { id: invRow.id, invoice_code: invRow.invoice_code, ride_id: invRow.ride_id, client_id: invRow.client_id, hiring_date: invRow.hiring_date, stage: invRow.stage } : null,
        invoices: invList, seasons, fixed_suppliers: fixedSups.sort((a: any, b: any) => String(a.company).localeCompare(String(b.company))).map((x: any) => ({ id: x.id, company: x.company, cost_type: x.cost_type })),
        rows: rowsOut, attributed })
    }
    // PERGUNTAS DO MOTOR (BL 0.10.0): o que o motor NÃO resolveu, agrupado do jeito
    // que se responde — por FORNECEDOR (uma resposta = uma regra = todas as linhas,
    // hoje e sempre), dinheiro andando (invoice/sócio/conta) e gêmeos (é este?).
    // Só linhas que o plano deixou paradas: o que a regra já lança não pergunta.
    if (req.nextUrl.searchParams.get('questions') === '1') {
      await loadDbAliases(db)
      const [lines, pool, rules, twins] = await Promise.all([newLines(db, 5000), candidatePool(db), loadRules(db), itemTwinKeys(db)])
      // BL 1.5.0: o plano da pergunta é o plano do cron — pendente fora, irmã pendente trava a série.
      const plan = buildPlan(lines.filter((l: any) => !l.pending), pool, rules, { itemTwins: twins, minCreateAge: RULE_AGE_DAYS, pendingKeys: new Set<string>(lines.filter((l: any) => l.pending).map(setKeyOf)) })
      const byId = new Map<string, any>(lines.map((l: any) => [String(l.id), l]))
      const of = (kind: string) => Object.entries(plan.doubts).filter(([, d]: any) => d.kind === kind).map(([id]) => byId.get(id)).filter(Boolean)
      const [sups, dirRows, seasons] = await Promise.all([
        fetchAll(db, 'fixed_cost_suppliers', 'id, company, description, cost_type, date_conclusion, mail_match'),
        fetchAll(db, 'suppliers', 'id, name, aliases, is_dealership'),
        activeSeasons(db),
      ])
      const dir = supplierDirectoryFrom(dirRows)
      const suppliers: any[] = groupSupplierDoubts(of('SUPPLIER').filter((l: any) => l.match_status !== 'QUEUED'), sups, dir)   // TO BOOK fica fora do grupo (revisão BL 1.5.0)
      // CASAR COM AJUSTE: o que a folha JÁ tem deste fornecedor e, por linha do banco, a
      // passagem com deriva que casa (nome, ±10 d, tolerância) — a resposta certa pra Copa
      // não é uma regra, é o casamento.
      try {
        const [expRows, staffOf, takenExp] = await Promise.all([expensesRows(db, undefined, (q: any) => q.gte('expense_date', since150())), staffNames(db), expenseTaken(db)])
        const expFree = expRows.filter((r: any) => !takenExp.has(String(r.id)))
        const labelOf = (r: any) => [r.description, r.source && !/auto-captura/i.test(String(r.source)) ? r.source : '', r.type].filter(Boolean).join(' · ')
        for (const g of suppliers) {
          const first = byId.get(g.line_ids[0])
          g.app_rows = first ? expFree.filter((r: any) => nameHit(first, { table: 'staff_expenses', id: r.id, label: labelOf(r), date: r.expense_date, amount: num(r.amount), undated: false } as any)).sort((a: any, b: any) => String(b.expense_date).localeCompare(String(a.expense_date))).slice(0, 8).map((r: any) => ({ id: r.id, date: String(r.payment_date || r.expense_date || '').slice(0, 10), amount: num(r.amount), paid_from: r.paid_from || null, staff: staffOf.get(String(r.season_id)) || '?', desc: String(r.description || '').slice(0, 70), linked: !!r.bank_transaction_id })) : []
          g.near = g.line_ids.map((id: string) => { const l = byId.get(id); const cands = l ? nearExpenseMatches(l, expFree, staffOf, rejectedOf(l)) : []; return { line_id: id, date: l?.date, amount: Math.abs(num(l?.amount)), cands } }).filter((x: any) => x.cands.length)
        }
      } catch (e) { for (const g of suppliers) { g.app_rows = []; g.near = []; g.near_error = String((e as Error).message || e).slice(0, 120) } }
      const money = moneyDoubts(of('MONEY')).map(m => ({ ...m, cands: rank(byId.get(m.id), pool).slice(0, 3) }))
      const twinsQ = Object.entries(plan.doubts).filter(([, d]: any) => d.kind === 'TWIN').map(([id, d]: any) => { const l = byId.get(id); return l ? { id, date: l.date, amount: num(l.amount), name: l.merchant || l.name || '', reason: d.reason, cands: d.cands || [] } : null }).filter(Boolean)
      const today = todayNY()
      return NextResponse.json({ ok: true, suppliers, money, twins: twinsQ, link_migration: expenseLinkColumnMissing(), caps: of('CAP').length, maturity: of('MATURITY').length, other: of('OTHER').length, seasons, categories: INPUT_CATEGORIES,
        fixed_suppliers: sups.filter((x: any) => x.cost_type !== 'BANK' && (!x.date_conclusion || String(x.date_conclusion).slice(0, 10) >= today)).map((x: any) => ({ id: x.id, company: x.company, cost_type: x.cost_type })).sort((a: any, b: any) => String(a.company).localeCompare(String(b.company))) })
    }
    // TO BOOK (João, 31/ago): a fila da TRIAGEM inteira, com nota — pra ver só
    // o que está marcado "a lançar" e destriar linha a linha.
    if (req.nextUrl.searchParams.get('queued') === '1') {
      const rows = await fetchAll(db, 'bank_transactions', 'id, date, amount, name, merchant, matched_note', (q: any) => q.eq('match_status', 'QUEUED').order('date', { ascending: false }))
      return NextResponse.json({ ok: true, queued: rows.map((r: any) => ({ id: r.id, date: r.date, amount: num(r.amount), name: r.merchant || r.name || '', note: r.matched_note || '' })) })
    }
    const limit = Math.min(5000, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '3000', 10) || 3000))
    // PAINEL DO AUTO-LINK (Bank Link, revisão BL 1.5.0): só rodada e casadas a conferir — sem pool, plano e estados por linha.
    const engineOnly = req.nextUrl.searchParams.get('engine') === '1'
    await loadDbAliases(db)
    const [lines, pool]: [any[], any] = engineOnly ? [[], null] : await Promise.all([newLines(db, limit), candidatePool(db)])
    const { count: totalNew } = await db.from('bank_transactions').select('id', { count: 'exact', head: true }).in('match_status', ['NEW', 'QUEUED'])
    // SILÊNCIO (BL 0.10.0): o plano roda SEMPRE — cada linha parada leva a dúvida do
    // motor (tipo, motivo, candidato) e a tela pergunta em vez de calar. QUEUED (TO BOOK)
    // voltou a ser linha viva: o motor pode lançar, o humano pode casar.
    const rulesNow = engineOnly ? [] : await loadRules(db), twinsNow = engineOnly ? new Set<string>() : await itemTwinKeys(db)
    // o que o CRON faria — a dúvida mostrada é a dúvida real. BL 1.5.0: como o cron, pendentes ficam FORA do plano e a irmã
    // pendente trava a série (antes a tela contava «pendente» como dúvida e nunca via «irmã pendente»).
    const planNow = engineOnly ? ({ items: [], skipped: {}, doubts: {} } as any) : buildPlan(lines.filter((l: any) => !l.pending), pool, rulesNow, { itemTwins: twinsNow, minCreateAge: RULE_AGE_DAYS, pendingKeys: new Set<string>(lines.filter((l: any) => l.pending).map(setKeyOf)) })
    // CASAR COM AJUSTE: pra cada linha parada, a passagem da folha que casa com deriva.
    const nearOf = new Map<string, NearCand[]>()
    try {
      const doubtIds = Object.keys(planNow.doubts)
      if (doubtIds.length) {
        const [expRows, staffOf, takenExp] = await Promise.all([expensesRows(db, undefined, (q: any) => q.gte('expense_date', since150())), staffNames(db), expenseTaken(db)])
        const expFree = expRows.filter((r: any) => !takenExp.has(String(r.id)))
        for (const l of lines) { if (!planNow.doubts[String(l.id)] || !(num(l.amount) > 0)) continue; const c = nearExpenseMatches(l, expFree, staffOf, rejectedOf(l)); if (c.length) nearOf.set(String(l.id), c) }
      }
    } catch { /* sem folha/elo: a linha fica sem near; o card segue */ }
    await markQueuedAt(db, lines)
    // ESTADO DA LINHA (BL 1.5.0 · DC 1.50.0): uma frase por linha, do mesmo plano do cron — PERGUNTA, FORNECEDOR ou ESPERANDO.
    const itemOfNow = new Map<string, any>(planNow.items.map((it: any) => [String(it.line.id), it]))
    const todayNow = todayNY()
    // RECIBO DO GRUPO (16/10/2026): a foto que o time postou para esta linha e por que o robô não lançou sozinho.
    const hintOf = await receiptHints(db, lines.map((l: any) => String(l.id)))
    const enriched = lines.map((l: any) => {
      const candidates = rank(l, pool)
      const doubt = planNow.doubts[String(l.id)] || null, near = nearOf.get(String(l.id)) || null
      return {
        id: l.id, date: l.date, amount: num(l.amount), name: l.merchant || l.name || '', raw_name: l.name || '', pending: !!l.pending,
        source: String(l.plaid_id || '').startsWith('stmt:') ? 'STATEMENT' : 'PLAID', fee: isFee(l), money: isMoneyLine(l), candidates,
        queued: l.match_status === 'QUEUED', doubt, near,
        state: lineState(l, candidates, doubt, itemOfNow.get(String(l.id)) || null, near, todayNow),
        receipt: hintOf.get(String(l.id)) || null,
      }
    })
    // A CONFERIR: o que o motor casou e o Márcio ainda não viu. Sem a migration
    // (colunas match_engine/match_batch/reviewed_at/backfill) o card avisa e segue vivo.
    let auto: any = null, needsMigration = false
    const { data: autoRows, error: autoErr } = await db.from('bank_transactions')
      .select('id, date, amount, name, merchant, match_status, matched_table, matched_id, matched_note, match_engine, match_batch, match_rule, reviewed_at, plaid_id, backfill')
      .not('match_engine', 'is', null).in('match_status', ['MATCHED', 'TRANSFER', 'IGNORED']).order('date', { ascending: false }).range(0, 1999)
    if (autoErr) needsMigration = MIGRATION_RE.test(autoErr.message)
    else {
      // CONFERIR também no A CONFERIR (UX #1, João 25/ago): cada casamento do motor
      // ganha o link que abre o registro real — conferir sem link é obstáculo.
      const pend = (autoRows || []).filter((r: any) => !r.reviewed_at)
      const hrefOf = new Map<string, string>()
      const want = (t: string) => [...new Set(pend.filter((r: any) => r.matched_table === t).map((r: any) => String(r.matched_id)))]
      const grab = async (t: string, sel: string) => { const ids = want(t); if (!ids.length) return []; const { data } = await (db.from(t) as any).select(sel).in('id', ids); return data || [] }
      const [hIe, hIp, hPay, hFx, hKg] = await Promise.all([
        grab('invoice_expenses', 'id, invoice_id'), grab('invoice_items', 'id, invoice_id'), grab('invoice_incomes', 'id, invoice_id'),
        grab('fixed_cost_expenses', 'id, supplier_id'),
        (async () => { const ids = want('kit_group'); if (!ids.length) return []; const { data } = await db.from('invoice_items').select('kit_group, invoice_id').in('kit_group', ids); return data || [] })(),
      ])
      const invNeed = new Map<string, string>()
      for (const r of hIe as any[]) invNeed.set('invoice_expenses:' + r.id, r.invoice_id)
      for (const r of hIp as any[]) invNeed.set('invoice_items:' + r.id, r.invoice_id)
      for (const r of hPay as any[]) invNeed.set('invoice_incomes:' + r.id, r.invoice_id)
      for (const r of hKg as any[]) if (!invNeed.has('kit_group:' + r.kit_group)) invNeed.set('kit_group:' + r.kit_group, r.invoice_id)
      const invIds = [...new Set([...invNeed.values()])].filter(Boolean)
      const rideOf = new Map<string, string>()
      const bucketInvs = new Set<string>()
      if (invIds.length) { const { data } = await db.from('invoices').select('id, ride_id, origin').in('id', invIds); for (const i of data || []) { if (i.origin === BUCKET_ORIGIN) bucketInvs.add(i.id); else if (i.ride_id) rideOf.set(i.id, i.ride_id) } }
      invNeed.forEach((inv, key) => { if (bucketInvs.has(inv)) { hrefOf.set(key, '/adm/bank#a-atribuir'); return } const ride = rideOf.get(inv); if (ride) hrefOf.set(key, `/rides/${ride}/invoices/${inv}`) })
      for (const r of pend) if (r.match_engine === ENGINE_BUCKET && r.matched_table === 'purchase_group') hrefOf.set(r.matched_table + ':' + r.matched_id, '/adm/bank#a-atribuir')
      const fxSupIds = [...new Set((hFx as any[]).map((r: any) => r.supplier_id).filter(Boolean))]
      const bankSups = new Set<string>()
      if (fxSupIds.length) { const { data: bs } = await db.from('fixed_cost_suppliers').select('id, cost_type').in('id', fxSupIds); for (const s of bs || []) if (s.cost_type === 'BANK') bankSups.add(s.id) }
      for (const r of hFx as any[]) hrefOf.set('fixed_cost_expenses:' + r.id, r.supplier_id ? (bankSups.has(r.supplier_id) ? '/costs/bank' : '/costs/fixed/' + r.supplier_id) : '/costs/fixed')
      const staticHref: Record<string, string> = { assets: '/goods', assets_expenses: '/goods', inputs: '/supplies', inventory: '/inventory', staff_expenses: '/staff', expense_group: '/staff', capital_events: '/adm/financials', financing_events: '/adm/financials' }
      for (const r of pend) { const k = r.matched_table + ':' + r.matched_id; if (!hrefOf.has(k) && staticHref[r.matched_table]) hrefOf.set(k, staticHref[r.matched_table]) }
      const batches = new Map<string, { batch: string; n: number; pending: number; fee: number; exact: number; name: number; rule: number; learn: number; transfer: number; bucket: number; from: string; to: string; trigger?: string | null; started_at?: string | null }>()
      for (const r of autoRows || []) {
        if (!r.match_batch) continue   // atribuída pela fila (batch nulo): trabalho humano, fora dos lotes
        const b = batches.get(r.match_batch) || { batch: r.match_batch, n: 0, pending: 0, fee: 0, exact: 0, name: 0, rule: 0, learn: 0, transfer: 0, bucket: 0, from: r.date, to: r.date }
        b.n++; if (!r.reviewed_at) b.pending++
        if (r.match_status === 'TRANSFER') b.transfer++
        else if (r.match_engine === 'FEE') b.fee++; else if (r.match_engine === 'NAME') b.name++; else if (r.match_engine === 'RULE') b.rule++; else if (r.match_engine === 'LEARN') b.learn++; else if (r.match_engine === ENGINE_BUCKET) b.bucket++; else b.exact++
        if (r.date < b.from) b.from = r.date; if (r.date > b.to) b.to = r.date
        batches.set(r.match_batch, b)
      }
      // Rodadas do AUTO-BOOK: o lote da rodada automática vira "AUTO · cron 03/09" no card.
      let runs: any[] = []
      try {
        const ids = [...batches.keys()].filter(Boolean)
        const { data: rr } = ids.length ? await db.from('bank_auto_runs').select('id, trigger, status, started_at, finished_at, counts, errors, remaining').in('id', ids) : { data: [] }
        for (const r of rr || []) { const b = batches.get(r.id); if (b) { b.trigger = r.trigger; b.started_at = r.started_at } }
        const { data: last } = await db.from('bank_auto_runs').select('id, trigger, status, started_at, finished_at, counts, errors, remaining').order('started_at', { ascending: false }).limit(10)
        runs = last || []
      } catch { /* sem migration do AUTO-BOOK ainda */ }
      auto = {
        pending: pend.map((r: any) => ({
          id: r.id, date: r.date, amount: num(r.amount), name: r.merchant || r.name || '', raw_name: r.name || '', engine: r.match_engine, batch: r.match_batch,
          status: r.match_status, rule: r.match_rule || null,
          note: String(r.matched_note || '').replace(/^AUTO · (FEE|EXACT|NAME|RULE|LEARN|BUCKET) · /, ''), source: String(r.plaid_id || '').startsWith('stmt:') ? 'STATEMENT' : 'PLAID',
          backfilled: Array.isArray(r.backfill) && r.backfill.length > 0, href: r.matched_table ? (hrefOf.get(r.matched_table + ':' + r.matched_id) || null) : null,
        })),
        reviewed: (autoRows || []).filter((r: any) => r.reviewed_at).length,
        batches: [...batches.values()],
        runs,
      }
    }
    // Plano a seco (GET ?plan=1): quantas linhas os motores casariam agora.
    // ?plan=1 (PLANEJAR/APLICAR humano): sem maturidade, igual ao POST que confere o hash.
    const plan = req.nextUrl.searchParams.get('plan') === '1' ? planSummary(buildPlan(lines, pool, rulesNow, { itemTwins: twinsNow })) : null
    return NextResponse.json({ ok: true, total_new: totalNew || 0, lines: enriched, auto, needs_migration: needsMigration || doubtColumnMissing(), plan })
  } catch (e) {
    const msg = String((e as Error).message || e)
    return NextResponse.json({ error: msg.slice(0, 300), needs_migration: MIGRATION_RE.test(msg) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!(await requireUser(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const action = String(body.action || '')
  const db = bankDb()
  try {
    // LINHA PENDENTE DO PLAID NÃO SE CASA (LIVRO 14.29 · RECADO da AutoBook GZ28US, 10/10/2026). A pendente e a postada são DUAS linhas com
    // transaction_id diferente: quando a compra liquida, o Plaid devolve a pendente em `removed` e o casamento dela vira REMOVED — morre
    // calado. O motor automático já pula pendente (buildPlan filtra); aqui fecha o caminho à mão (tela, Data Checker, script): espere postar.
    if (['match', 'rematch', 'match_wire', 'match_adjust', 'match_mixed'].includes(action) && body.bank_id) {
      const { data: pl } = await db.from('bank_transactions').select('pending, date, amount').eq('id', String(body.bank_id)).maybeSingle()
      if (pl?.pending) return NextResponse.json({ error: `esta linha ainda está PENDENTE no banco (${pl.date}, US$ ${pl.amount}) — quando ela liquidar, o Plaid troca por outra linha e o casamento se perderia. Lance a despesa/renda pelo e-mail e case depois que ela POSTAR (LIVRO 14.29).`, pending: true }, { status: 409 })
    }
    /* ── ações de lote (motores) ── */
    if (action === 'auto') {
      // Sem a migration o motor não roda (revisão #17): sonda barata antes de qualquer escrita.
      const { error: probe } = await db.from('bank_transactions').select('match_engine, backfill, match_rule').limit(1)
      if (probe) return NextResponse.json({ error: 'rode MIGRATION_bank_reconcile_v030.sql antes: ' + probe.message, needs_migration: true }, { status: 409 })
      // BL 0.7.0/0.8.0: apelidos do banco (desempate NAME) + regras (humanas e
      // aprendidas) + assinatura do feed duplicado — o MESMO plano do autoBook,
      // só que sem maturidade: o humano vê o plano antes de aplicar.
      // Fase B: semeia as regras PADRÃO que faltam antes de planejar — o PLANEJAR já mostra o balde.
      let seedNote: string | null = null
      try { const sd = await seedDefaultRules(db); if (sd.inserted.length || sd.skipped.length) seedNote = sd.inserted.length + ' padrão(ões) semeado(s)' + (sd.skipped.length ? ' · pulados: ' + sd.skipped.join(' · ').slice(0, 200) : '') } catch (e) { seedNote = 'semear PADRÃO: ' + String((e as Error).message || e).slice(0, 120) }
      await loadDbAliases(db)
      const [rules, itemTwins] = await Promise.all([loadRules(db), itemTwinKeys(db)])
      const [lines, pool] = await Promise.all([newLines(db, 5000), candidatePool(db)])
      const plan = buildPlan(lines, pool, rules, { itemTwins })
      const summary = { ...planSummary(plan), seed: seedNote }
      if (body.plan) return NextResponse.json({ ok: true, plan: summary })
      // APLICAR roda o plano que foi MOSTRADO (hash); continuação de fatia passa batch.
      if (!body.batch && body.hash !== summary.hash) return NextResponse.json({ error: 'o plano mudou desde o PLANEJAR — planeje de novo', plan: summary }, { status: 409 })
      // Trava de rodada única (bank_auto_runs): APLICAR humano não corre junto com
      // o motor automático. Continuação de fatia reaproveita a rodada (batch = id).
      let batch = body.batch ? String(body.batch) : ''
      if (!batch) {
        let run: string | null = null
        try { run = await acquireRun(db, 'human') } catch (e) { return NextResponse.json({ error: 'trava de rodada falhou: ' + String((e as Error).message || e).slice(0, 200), needs_migration: MIGRATION_RE.test(String((e as Error).message || e)) }, { status: 500 }) }
        if (!run) return NextResponse.json({ error: 'motor automático rodando — tente em 1 min', plan: summary }, { status: 409 })
        batch = run
      } else {
        // Continuação de fatia: a rodada tem que estar VIVA (RUNNING) — a trava
        // segue nossa entre fatias; encerrada pelo tempo (15 min) ou por outro
        // motor ⇒ replaneje. Também rejeita batch forjado/velho.
        const { data: r } = await db.from('bank_auto_runs').select('status').eq('id', batch).maybeSingle()
        if (!r || r.status !== 'RUNNING') return NextResponse.json({ error: 'rodada encerrada (tempo ou outro motor) — planeje de novo', plan: summary }, { status: 409 })
      }
      let res
      try { res = await applyPlan(db, plan, { max: 150, batch }) }
      catch (e) { await finishRun(db, batch, { status: 'ERROR', errors: [String((e as Error).message || e).slice(0, 300)], note: 'APLICAR humano · exceção' }); throw e }
      const done = res.fee_create + res.fee_match + res.exact + res.name + res.rule_create + res.rule_adopt + res.transfer + res.bucket + (res.payout || 0)
      // Mesma condição do loop do card: enquanto ele vai mandar outra fatia, a rodada fica RUNNING (trava mantida).
      const cont = res.remaining > 0 && !res.errors.length
      await finishRun(db, batch, { status: cont ? 'RUNNING' : (res.remaining ? 'PARTIAL' : 'DONE'), counts: { fee_create: res.fee_create, fee_match: res.fee_match, exact: res.exact, name: res.name, rule_create: res.rule_create, rule_adopt: res.rule_adopt, learn: res.learn, transfer: res.transfer, bucket: res.bucket }, errors: res.errors, remaining: res.remaining, note: `APLICAR humano · ${done} nesta fatia` })
      return NextResponse.json({ ok: true, applied: res, plan: summary })
    }
    // SEMEAR PADRÕES (⚙, fase B): semeia o que falta; desligada nunca renasce.
    if (action === 'seed_defaults') {
      const r = await seedDefaultRules(db)
      await db.from('data_fixes').insert({ check_key: 'bank-bucket', table_name: 'bank_merchant_rules', row_id: 'seed', field: 'PADRÃO', old_value: null, new_value: String(r.inserted.length), label: ('SEMEAR PADRÕES · ' + r.inserted.length + ' novas · ' + r.skipped.length + ' puladas').slice(0, 200) }).then(() => undefined, () => undefined)
      return NextResponse.json({ ok: true, ...r })
    }
    // ── CASAR COM AJUSTE (BL 1.1.0): a linha do banco casa com a(s) passagem(ns) da folha ──
    // O banco é o fato: valor ao centavo, pagador GZ28US, elo na coluna. Cada mudança vira
    // backfill (DESFAZER em A CONFERIR devolve tudo); linha vai pra A CONFERIR como ADJUST.
    // WIRE + TAXA (BL 1.4.1 — João, 9/set): a linha da invoice traz a taxa do wire dentro ($100.023) e o banco mostra o
    // wire limpo ($100.000) — o casamento exato falhava por $23 e o card chamava de «ausente». Casa por ADJUST: a linha
    // vai ao valor do banco (a taxa é tarifa bancária, não custo do carro — o FEE cuida da linha da taxa), data e pagador
    // vêm do banco, tudo no backfill (DESFAZER devolve). Só invoice_expenses, só WIRE, só taxa ≤ $60, só linha única.
    if (action === 'match_wire') {
      const bankId2 = String(body.bank_id || ''), rowId = String(body.row_id || '')
      if (!bankId2 || !rowId) return NextResponse.json({ error: 'bank_id/row_id required' }, { status: 400 })
      const { data: lineW } = await db.from('bank_transactions').select(BSEL + ', doubt_answered').eq('id', bankId2).maybeSingle()
      const line: any = lineW   // select composto: o tipo do supabase-js não resolve a string concatenada (mesmo truque do match_adjust)
      if (!line || !['NEW', 'QUEUED'].includes(String(line.match_status))) return NextResponse.json({ error: 'linha do banco já decidida — recarregue' }, { status: 409 })
      if (line.pending) return NextResponse.json({ error: 'linha ainda PENDING no banco — espere postar' }, { status: 409 })
      if (!(num(line.amount) > 0) || !/WIRE/i.test(String(line.merchant || line.name || ''))) return NextResponse.json({ error: 'só saída de WIRE casa com taxa' }, { status: 409 })
      const { data: e } = await db.from('invoice_expenses').select('id, item, price, quantity, tax, extra, payment_date, paid_from, source, expense_date').eq('id', rowId).maybeSingle()
      if (!e) return NextResponse.json({ error: 'linha da invoice não existe mais' }, { status: 409 })
      const { data: taken } = await db.from('bank_transactions').select('id').eq('matched_table', 'invoice_expenses').eq('matched_id', rowId).eq('match_status', 'MATCHED').limit(1)
      if (taken && taken.length) return NextResponse.json({ error: 'linha da invoice já casada com outra linha do banco' }, { status: 409 })
      const auto = body.engine === 'AUTO'
      // Par já recusado por gente (NÃO É ESSE) não volta sozinho (revisão de 9/set).
      if (auto && rejectedOf(line).has('invoice_expenses:' + rowId)) return NextResponse.json({ error: 'par já recusado por gente (NÃO É ESSE) — o app não insiste' }, { status: 409 })
      const bank = Math.round(Math.abs(num(line.amount)) * 100) / 100
      const lineAmt = Math.round((num(e.price) * (num(e.quantity) || 1) + num(e.tax) + num(e.extra)) * 100) / 100
      const fee = Math.round((lineAmt - bank) * 100) / 100
      if (fee <= 0 || fee > 60) return NextResponse.json({ error: 'a diferença não é taxa de wire (' + fee.toFixed(2) + ')' }, { status: 409 })
      // A taxa sai de onde estava: de extra quando cabe, senão do preço (quantidade 1).
      const patch: any = {}
      const backfill: any[] = []
      if (num(e.extra) >= fee) { patch.extra = Math.round((num(e.extra) - fee) * 100) / 100; backfill.push({ t: 'invoice_expenses', id: e.id, f: 'extra', v: String(patch.extra), o: String(num(e.extra)) }) }
      else if ((num(e.quantity) || 1) === 1) { patch.price = Math.round((num(e.price) - fee) * 100) / 100; backfill.push({ t: 'invoice_expenses', id: e.id, f: 'price', v: String(patch.price), o: String(num(e.price)) }) }
      else return NextResponse.json({ error: 'linha com quantidade > 1 e sem extra — ajuste a taxa à mão' }, { status: 409 })
      if (!e.payment_date) { patch.payment_date = line.date; backfill.push({ t: 'invoice_expenses', id: e.id, f: 'payment_date', v: String(line.date), o: null }) }
      if (!e.paid_from) { patch.paid_from = 'GZ28US'; backfill.push({ t: 'invoice_expenses', id: e.id, f: 'paid_from', v: 'GZ28US', o: null }) }
      const { data: claimed, error: cErr } = await db.from('invoice_expenses').update(patch).eq('id', e.id).eq('price', e.price).select('id')
      if (cErr) return NextResponse.json({ error: cErr.message }, { status: 500 })
      if (!claimed || !claimed.length) return NextResponse.json({ error: 'linha da invoice mudou — recarregue' }, { status: 409 })
      // AUTO nasce visto (prova do Data Checker: wire limpo + taxa, linha única); fora do AUTO cai em A CONFERIR.
      try { await writeMatch(db, line, { table: 'invoice_expenses', id: e.id }, { matched_note: ((auto ? 'AUTO · ' : '') + 'ADJUST · wire + taxa $' + fee.toFixed(2) + ' · ' + String(e.item || '')).slice(0, 150), match_engine: 'ADJUST', match_batch: null, match_rule: null, reviewed_at: auto ? new Date().toISOString() : null }, backfill) }
      catch (err) {
        // Revisão de 9/set: se o casamento já gravou e só o passo seguinte falhou (ledger, diário), o banco aponta pra linha — mantém; senão devolve o backfill.
        const { data: now } = await db.from('bank_transactions').select('match_status, matched_table, matched_id').eq('id', line.id).maybeSingle()
        const landed = !!now && now.match_status === 'MATCHED' && now.matched_table === 'invoice_expenses' && String(now.matched_id) === String(e.id)
        if (!landed) { for (const x of backfill) await (db.from('invoice_expenses') as any).update({ [x.f]: x.o == null ? null : (x.f === 'price' || x.f === 'extra' ? Number(x.o) : x.o) }).eq('id', x.id); return NextResponse.json({ error: String((err as Error).message || err).slice(0, 200) }, { status: 409 }) }
      }
      await db.from('data_fixes').insert({ check_key: 'paid-from', table_name: 'bank_transactions', row_id: line.id, field: 'match_status', old_value: String(line.match_status), new_value: 'MATCHED', label: ((auto ? 'AUTO · ' : '') + 'wire + taxa: ' + line.date + ' $' + bank.toFixed(2) + ' ⇄ «' + String(e.item || '').slice(0, 50) + '» $' + lineAmt.toFixed(2) + ' (taxa $' + fee.toFixed(2) + ' vira tarifa; pagou GZ28US)').slice(0, 200) }).then(() => undefined, () => undefined)
      return NextResponse.json({ ok: true, fee, bank, line_amount: lineAmt })
    }
    if (action === 'match_adjust') {
      if (await probeExpenseLink(db)) return NextResponse.json({ error: 'rode MIGRATION_expenses_bank_link.sql antes (coluna expenses.bank_transaction_id)', needs_link_migration: true }, { status: 409 })
      const bankId2 = String(body.bank_id || '')
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String))].slice(0, 3)
      if (!bankId2 || !ids.length) return NextResponse.json({ error: 'bank_id/ids required' }, { status: 400 })
      const { data: line0, error: lErr } = await db.from('bank_transactions').select(BSEL + ', doubt_answered').eq('id', bankId2).maybeSingle()
      const line: any = line0
      if (lErr) return NextResponse.json({ error: lErr.message, needs_migration: MIGRATION_RE.test(lErr.message) }, { status: 500 })
      if (!line || !['NEW', 'QUEUED'].includes(String(line.match_status))) return NextResponse.json({ error: 'linha do banco já decidida — recarregue' }, { status: 409 })
      if (line.pending) return NextResponse.json({ error: 'linha ainda PENDING no banco — espere postar' }, { status: 409 })
      if (!(num(line.amount) > 0)) return NextResponse.json({ error: 'só saída casa com passagem' }, { status: 409 })
      const bank = Math.round(Math.abs(num(line.amount)) * 100) / 100
      const [rows0, staffOf, takenExp] = await Promise.all([expensesRows(db, undefined, (q: any) => q.in('id', ids)), staffNames(db), expenseTaken(db)])
      if (rows0.length !== ids.length) return NextResponse.json({ error: 'registro da folha não existe mais — recarregue' }, { status: 409 })
      if (rows0.some((r: any) => r.bank_transaction_id || String(r.payment_reference || '').startsWith('bank:') || takenExp.has(String(r.id)))) return NextResponse.json({ error: 'registro da folha já casado com outra linha — recarregue' }, { status: 409 })
      // A mesma régua da tela (nome, datas, tolerância): o pedido tem que ser um candidato válido.
      const cand = nearExpenseMatches(line, rows0, staffOf, rejectedOf(line)).find(c => c.ids.length === ids.length && c.ids.every(i => ids.includes(i)))
      if (!cand) return NextResponse.json({ error: 'candidato não vale: nome, datas ou valor fora da régua (tolerância ' + usdTol(bank) + ')' }, { status: 409 })
      const shares = allocate(bank, rows0.map((r: any) => ({ id: String(r.id), amount: num(r.amount) })))
      const backfill: any[] = []
      const claimed: string[] = []
      const rollback = async () => { for (const id of claimed) { const r0 = rows0.find((r: any) => String(r.id) === id); if (r0) await db.from('staff_expenses').update({ bank_transaction_id: null, amount: r0.amount, paid_from: r0.paid_from ?? null, source: r0.source ?? null }).eq('id', id).eq('bank_transaction_id', line.id) } }
      const fixes: any[] = []
      for (const r of rows0.slice().sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)))) {
        const newAmt = shares.get(String(r.id))!
        const oldAmt = Math.round(num(r.amount) * 100) / 100
        const patch: Record<string, unknown> = { bank_transaction_id: line.id }
        if (Math.abs(newAmt - oldAmt) >= 0.005) patch.amount = newAmt
        // Pagador ESCRITO e diferente (GZ28BR no papel, a Regions provou GZ28US): a correção é daqui, com trilha própria. Pagador VAZIO
        // não é correção, é a lei do Plaid (BL 1.7.0): o funil (writeMatch) crava depois do claim, com a trilha CERTO (Regions) que o
        // DESFAZER lê — uma escrita e uma trilha por campo, nunca as duas.
        if (r.paid_from && String(r.paid_from) !== 'GZ28US') patch.paid_from = 'GZ28US'
        if (r.paid_from && r.source === r.paid_from) patch.source = 'GZ28US'
        // Uma escrita por registro, guardada pelo elo vazio e pelo valor antigo: 0 linhas = alguém mexeu.
        const { data: ok, error } = await db.from('staff_expenses').update(patch).eq('id', r.id).is('bank_transaction_id', null).eq('amount', r.amount).select('id')
        if (error) { await rollback(); return NextResponse.json({ error: 'staff_expenses: ' + error.message }, { status: 500 }) }
        if (!ok || !ok.length) { await rollback(); return NextResponse.json({ error: 'registro da folha mudou enquanto você olhava — recarregue' }, { status: 409 }) }
        claimed.push(String(r.id))
        backfill.push({ t: 'staff_expenses', id: r.id, f: 'bank_transaction_id', v: String(line.id), o: null })
        if (patch.amount !== undefined) { backfill.push({ t: 'staff_expenses', id: r.id, f: 'amount', v: newAmt.toFixed(2), o: oldAmt.toFixed(2) }); fixes.push({ check_key: 'engine-questions', table_name: 'staff_expenses', row_id: r.id, field: 'amount', old_value: oldAmt.toFixed(2), new_value: newAmt.toFixed(2), label: ('CASAR COM AJUSTE · valor ' + oldAmt.toFixed(2) + ' → ' + newAmt.toFixed(2) + ' (banco) · ' + String(r.description || '').slice(0, 80)).slice(0, 200) }) }
        if (patch.paid_from !== undefined) { backfill.push({ t: 'staff_expenses', id: r.id, f: 'paid_from', v: 'GZ28US', o: r.paid_from ?? null }); fixes.push({ check_key: 'engine-questions', table_name: 'staff_expenses', row_id: r.id, field: 'paid_from', old_value: r.paid_from ?? null, new_value: 'GZ28US', label: ('CASAR COM AJUSTE · quem pagou ' + (r.paid_from || '—') + ' → GZ28US (o banco prova; sai da conta corrente/empréstimo de ' + (r.paid_from || '—') + ') · ' + String(r.description || '').slice(0, 60)).slice(0, 200) }) }
        if (patch.source !== undefined) backfill.push({ t: 'staff_expenses', id: r.id, f: 'source', v: 'GZ28US', o: r.source ?? null })
      }
      // Recheca o ponteiro DEPOIS do claim das linhas (EXACT/NAME/humano casam por matched_id, sem elo).
      // Leitura que falha depois das escritas devolve tudo (revisão da BL 1.6.0): senão o elo e o valor ficavam reescritos com a linha NEW.
      let takenNow: Set<string>
      try { takenNow = await expenseTaken(db) } catch (e) { await rollback(); return NextResponse.json({ error: String((e as Error).message || e).slice(0, 200) }, { status: 500 }) }
      if (ids.some(i => takenNow.has(String(i)))) { await rollback(); return NextResponse.json({ error: 'registro da folha acabou de ser casado por outra linha — recarregue' }, { status: 409 }) }
      const cnd = rows0.length === 1 ? { table: 'staff_expenses', id: String(rows0[0].id) } : { table: 'expense_group', id: String(line.id), members: rows0.map((r: any) => ({ table: 'staff_expenses', id: String(r.id) })) }
      const sign = cand.delta < 0 ? '−' : '+'
      const note = ('CASADA COM AJUSTE · Δ ' + sign + '$' + Math.abs(cand.delta).toFixed(2) + ' (' + cand.pct + '%) · ' + rows0.length + ' da folha · ' + cand.staff.join(', ') + (cand.paid_from_mismatch ? ' · pagador ' + cand.paid_from.join('/') + ' → GZ28US' : '')).slice(0, 150)
      try { await writeMatch(db, line, cnd, { matched_note: note, match_engine: 'ADJUST', match_batch: null, match_rule: null, reviewed_at: null }, backfill) }
      catch (e) {
        // Se a linha já aponta pra nós, o casamento venceu (falhou depois do claim): não desfaz.
        const { data: now0 } = await db.from('bank_transactions').select('matched_table, matched_id').eq('id', line.id).maybeSingle()
        // Casou (falhou depois do claim): nada a regravar — o claim já gravou o backfill da rota (writeMatch grava `pre` no claim)
        // e as datas que preencheu antes de relançar; sobrescrever aqui perderia essas datas do registro.
        if (!(now0 && now0.matched_table === cnd.table && String(now0.matched_id) === cnd.id)) await rollback()
        return NextResponse.json({ error: String((e as Error).message || e).slice(0, 200) }, { status: 409 })
      }
      fixes.push({ check_key: 'engine-questions', table_name: 'bank_transactions', row_id: line.id, field: 'match_status', old_value: line.match_status, new_value: 'MATCHED', label: (note + ' · ' + line.date + ' · ' + (line.merchant || line.name || '')).slice(0, 200) })
      await db.from('data_fixes').insert(fixes).then(() => undefined, () => undefined)
      return NextResponse.json({ ok: true, engine: 'ADJUST', delta: cand.delta, rows: rows0.length, note })
    }
    // ── CASAMENTO MISTO (BL 1.6.0 — Márcio, 13/set/2026): UMA linha do banco ⇄ registros de TABELAS DIFERENTES ──
    // O cupom do posto que cobrou cigarro PESSOAL e cerveja de insumo juntos (Wawa 5205, 10/set: $115,44 = PESSOAL $90,15 + insumo $25,29).
    // Decisão HUMANA: nasce vista (como o match à mão), sem motor, e NÃO ensina regra — um cupom misto não diz o fornecedor de nada.
    // Nada no registro muda (valor, pagador, origem, descrição): o banco só prova quem pagou. Escreve o elo da folha (reversível,
    // no backfill) e a data de pagamento onde falta; o DESFAZER em CASADAS/Bank Link devolve exatamente isso e nunca apaga membro.
    // ENTRADA mista (mesma BL, mesmo dia): a linha que ENTROU paga rendas de várias invoices — o wire da Tamiami de 04/set, −$128.000
    // = US.049.1 $119.084,75 + US.050.1 $8.915,25. Na renda o casamento só preenche a BAIXA (paid_at) onde falta, nunca o previsto.
    // MISTO COM SINAL (BL 1.6.1, 13/set): o repasse da Stripe de 11/ago, −$1.318,84 = 4 vendas de credencial SEMA (créditos em
    // fixed_cost_expenses, +$1.375,00) − a tarifa da Stripe ($56,16) — registro do lado oposto da linha DESCONTA (mixedNet).
    if (action === 'match_mixed') {
      const bankId2 = String(body.bank_id || '')
      const raw: any[] | null = Array.isArray(body.members) ? body.members : null
      if (!bankId2 || !raw) return NextResponse.json({ error: 'bank_id/members required' }, { status: 400 })
      const { data: line0, error: lErr } = await db.from('bank_transactions').select(BSEL + ', matched_members').eq('id', bankId2).maybeSingle()
      const line: any = line0   // select composto: o tipo do supabase-js não resolve a string concatenada (mesmo truque do match_adjust)
      if (lErr) return NextResponse.json({ error: lErr.message, needs_migration: MIGRATION_RE.test(lErr.message) }, { status: 500 })
      if (!line) return NextResponse.json({ error: 'bank line not found' }, { status: 404 })
      // Qualquer linha em aberto (NEW/QUEUED); linha do balde casada pelo motor BUCKET não entra — DESFAZER/DESATRIBUIR primeiro.
      if (!['NEW', 'QUEUED'].includes(String(line.match_status))) return NextResponse.json({ error: 'linha do banco já decidida — recarregue' + (line.match_engine === ENGINE_BUCKET ? ' (linha do balde: DESFAZER antes de casar misto)' : '') }, { status: 409 })
      if (line.pending) return NextResponse.json({ error: 'linha ainda PENDING no banco — espere postar' }, { status: 409 })
      // A DIREÇÃO da linha decide o SINAL de cada membro, não a tabela (BL 1.6.1, misto com sinal — o repasse da Stripe, 13/set; na
      // BL 1.6.0 a saída só aceitava MIXED_TABLES do pool.out e a entrada só rendas do pool.inn). Tabela: qualquer uma de mixable()
      // (as sete de gasto e a renda) — nada de aporte, empréstimo, pedido ou invoice_items. Cada membro é procurado nos DOIS pools:
      // do lado da linha soma, do lado oposto desconta (mixedNet, a régua única): o crédito de gasto (valor negativo, pool.inn) entra
      // numa linha que ENTROU, a despesa comum (pool.out) desconta numa entrada, a renda desconta numa saída.
      const amt0 = num(line.amount)
      if (Math.abs(amt0) < 0.005) return NextResponse.json({ error: 'linha do banco de valor zero não casa' }, { status: 409 })
      const inflow = amt0 < 0
      if (raw.length < 2 || raw.length > 10) return NextResponse.json({ error: 'casamento misto pede de 2 a 10 registros' }, { status: 400 })
      // MODELO ÚNICO (09/12/2026): membro do LIVRO BR ({ table: 'br_expense' | 'br_income' | 'transfer', id }) entra junto com os do US.
      // A parte BR é validada pela conta corrente (crossPart) e o seu US$ com sinal sai da linha antes da conta dos membros do US.
      const crossRaw = raw.filter((m: any) => CROSS_KINDS.has(String(m?.table || '')))
      let cross: { members: any[]; net: number; labels: string[] } = { members: [], net: 0, labels: [] }
      if (crossRaw.length) {
        try { cross = await crossPart(db, String(line.id), crossRaw.map((m: any) => String(m.table) + ':' + String(m.id))) }
        catch (e) { return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: e instanceof BrMatchError ? e.status : 500 }) }
        if (crossRaw.length === raw.length) return NextResponse.json({ error: 'só fatos do livro BR: use match_br' }, { status: 400 })
      }
      const usAmt = Math.round((amt0 - cross.net) * 100) / 100
      if (crossRaw.length && Math.abs(usAmt) < 0.005) return NextResponse.json({ error: 'a parte BR já dá o valor inteiro da linha — use match_br' }, { status: 400 })
      const members = raw.filter((m: any) => !CROSS_KINDS.has(String(m?.table || ''))).map((m: any) => ({ table: tabelaAtual(String(m?.table || '')), id: String(m?.id || '') }))
      if (members.some(m => !m.table || !m.id)) return NextResponse.json({ error: 'membro sem table/id' }, { status: 400 })
      const keys = members.map(m => m.table + ':' + m.id)
      if (new Set(keys).size !== keys.length) return NextResponse.json({ error: 'registro repetido na lista de membros' }, { status: 400 })
      const badT = [...new Set(members.filter(m => !mixable(m.table)).map(m => m.table))]
      if (badT.length) return NextResponse.json({ error: 'tabela fora do casamento misto: ' + badT.join(', ') + ' (vale ' + [...MIXED_TABLES, ...MIXED_IN_TABLES].join(', ') + ')' }, { status: 400 })
      // Cada membro tem de ser candidato LIVRE do pool AGORA, em um dos dois lados: livre de linha viva (inclusive como membro de outro
      // misto), não paga pela GZ28BR (renda: não caída na GZ28BR), não espelho de despesa, não datada no futuro, valor não zero, estoque
      // só PURCHASED, invoice só real (não orçamento). O valor sai do pool (absoluto) — nunca do pedido.
      const pool = await candidatePool(db)
      const found = mixedFromPool(pool, crossRaw.length ? usAmt : amt0, members)
      if (found.missing.length) return NextResponse.json({ error: 'registro não é candidato livre (já casado — inclusive como membro de outro misto —, pago pela GZ28BR ou renda caída na GZ28BR, espelho de despesa, datado no futuro, valor zero, estoque não comprado ou invoice orçamento) — recarregue: ' + found.missing.join(', ') }, { status: 409 })
      if (found.both.length) return NextResponse.json({ error: 'registro aparece nos dois lados do pool (entrada e saída) — recarregue: ' + found.both.join(', ') }, { status: 409 })
      const cands = found.cands, mn = found.net
      const bank = Math.round(Math.abs(crossRaw.length ? usAmt : amt0) * 100) / 100
      const dirTxt = inflow ? 'ENTRADA ($' + bank.toFixed(2) + ' que entrou)' : 'SAÍDA ($' + bank.toFixed(2) + ' que saiu)'
      if (!mn.onSide || !(mn.plus > 0.005)) return NextResponse.json({ error: 'a linha do banco é ' + dirTxt + ' e nenhum registro está do lado dela — todos são ' + (inflow ? 'SAÍDA (gasto, ou estorno de renda)' : 'ENTRADA (renda, ou crédito/estorno de gasto)') + '; o lado oposto só desconta, então o misto precisa de pelo menos um registro que ' + (inflow ? 'entrou' : 'saiu') }, { status: 409 })
      if (Math.abs(mn.net - bank) >= 0.011) return NextResponse.json({ error: 'os registros dão, com sinal, +$' + mn.plus.toFixed(2) + (mn.minus ? ' −$' + mn.minus.toFixed(2) : '') + ' = $' + mn.net.toFixed(2) + ' e o banco ' + (inflow ? 'recebeu' : 'cobrou') + ' $' + bank.toFixed(2) + ' — o líquido tem que bater exatamente com o valor da linha' }, { status: 409 })
      // O LADO QUE DESCONTA É MENOR QUE A LINHA (cético da BL 1.6.1, 13/set): sem esta trava, dinheiro sem relação se cancela
      // e passa — $115,44 = pessoal 90,15 + cerveja 25,29 + despesa $50.000 − renda $50.000 casava, a renda ganhava baixa e as
      // duas saíam do pool pra sempre. A Stripe passa (desconta 56,16 numa linha de 1.318,84). Custo aceito: fatura netada por
      // crédito MAIOR que a linha (US$ 1.000 − 900) é recusada — casa cada uma com a sua linha.
      if (mn.minus >= bank - 0.005) return NextResponse.json({ error: 'o lado que desconta ($' + mn.minus.toFixed(2) + ') não pode ser maior ou igual ao valor da linha ($' + bank.toFixed(2) + ') — isso cancela dinheiro sem relação; case os registros grandes com as linhas deles' }, { status: 409 })
      // FOLHA/PESSOAL: elo gravado (bank_transaction_id) com QUALQUER linha recusa — a outra ponta pode ser um CASAR COM AJUSTE no meio
      // (linha ainda NEW, elo escrito antes do claim), e sobrescrever um elo "morto" contaria o registro duas vezes. Elo velho de linha
      // removida/resetada se limpa no SOLTAR do Data Checker (ELO SOLTO / SUBSTITUÍDA). payment_reference bank: segue a régua do pool (linha viva).
      const staffIds = members.filter(m => m.table === 'staff_expenses').map(m => m.id)
      let staffRows: any[] = []
      if (staffIds.length) {
        if (await probeExpenseLink(db)) return NextResponse.json({ error: 'rode MIGRATION_expenses_bank_link.sql antes (coluna expenses.bank_transaction_id)', needs_link_migration: true }, { status: 409 })
        staffRows = await expensesRows(db, 'id, description, amount, payment_reference', (q: any) => q.in('id', staffIds))
        if (staffRows.length !== staffIds.length) return NextResponse.json({ error: 'registro da folha não existe mais — recarregue' }, { status: 409 })
        const withLink = staffRows.filter((r: any) => r.bank_transaction_id)
        if (withLink.length) return NextResponse.json({ error: 'registro da folha já tem elo com uma linha do banco (linha morta: SOLTAR no Data Checker) — recarregue: ' + withLink.map((r: any) => 'staff_expenses:' + r.id).join(', ') }, { status: 409 })
        const refs = [...new Set(staffRows.map((r: any) => String(r.payment_reference || '').startsWith('bank:') ? String(r.payment_reference).slice(5) : '').filter(Boolean))]
        const refLines = refs.length ? await fetchBankLines(db, 'id, match_status, matched_id', (q: any) => q.in('id', refs)) : []
        const liveRef = new Set(refLines.filter((x: any) => x.match_status !== 'REMOVED' && x.matched_id).map((x: any) => String(x.id)))   // a régua do linkedLines do pool
        const linked = staffRows.filter((r: any) => String(r.payment_reference || '').startsWith('bank:') && liveRef.has(String(r.payment_reference).slice(5)))
        if (linked.length) return NextResponse.json({ error: 'registro da folha já ligado a outra linha do banco — recarregue: ' + linked.map((r: any) => 'staff_expenses:' + r.id).join(', ') }, { status: 409 })
      }
      // O elo da folha ANTES do claim (a mesma ordem do CASAR COM AJUSTE), guardado pelo elo VAZIO; entra no backfill como `pre`.
      const pre: Backfill[] = []
      const claimedStaff: any[] = []
      const rollback = async () => { for (const r of claimedStaff) await db.from('staff_expenses').update({ bank_transaction_id: null }).eq('id', r.id).eq('bank_transaction_id', line.id) }
      for (const r of staffRows.slice().sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)))) {
        const { data: ok, error } = await db.from('staff_expenses').update({ bank_transaction_id: line.id }).eq('id', r.id).is('bank_transaction_id', null).select('id')
        if (error) { await rollback(); return NextResponse.json({ error: 'staff_expenses: ' + error.message }, { status: 500 }) }
        if (!ok || !ok.length) { await rollback(); return NextResponse.json({ error: 'registro da folha mudou enquanto você olhava — recarregue' }, { status: 409 }) }
        claimedStaff.push(r)
        pre.push({ t: 'staff_expenses', id: String(r.id), f: 'bank_transaction_id', v: String(line.id), o: null })
      }
      // Recheca o ponteiro da folha DEPOIS do elo (EXACT/NAME/humano casam por matched_id, sem elo na coluna).
      // Leitura que falha aqui devolve o elo (revisão da BL 1.6.0): nunca fica elo escrito com a linha NEW.
      if (staffIds.length) {
        let takenNow: Set<string>
        try { takenNow = await expenseTaken(db) } catch (e) { await rollback(); return NextResponse.json({ error: String((e as Error).message || e).slice(0, 200) }, { status: 500 }) }
        if (staffIds.some(i => takenNow.has(i))) { await rollback(); return NextResponse.json({ error: 'registro da folha acabou de ser casado por outra linha — recarregue' }, { status: 409 }) }
      }
      // Nota com o LÍQUIDO na frente (BL 1.6.1): «MISTO · 5 registros · +1375,00 −56,16 · …» — o que soma e o que desconta, depois os registros.
      const brl = (v: number) => v.toFixed(2).replace('.', ',')
      const short = (c: any, sign: number) => { const seg = String(c.label || '').split(' · '); return (sign < 0 ? '−' : '+') + seg[0] + (seg[1] ? ' ' + seg[1].slice(0, 22) : '') + ' $' + num(c.amount).toFixed(2) }
      const note = (String(body.note || '').trim() || ('MISTO · ' + members.length + ' registros · +' + brl(mn.plus) + (mn.minus ? ' −' + brl(mn.minus) : '') + ' · ' + cands.map((c: any, i: number) => short(c, mn.parts[i].sign)).join(' '))).slice(0, 150)
      const cnd = { table: MIXED_GROUP, id: String(line.id), members }
      const allMembers = [...members, ...cross.members]
      const note2 = cross.members.length ? (note + ' · LIVRO BR ' + cross.net.toFixed(2) + ' (' + cross.labels.join(' + ') + ')').slice(0, 300) : note
      try { await writeMatch(db, line, cnd, { matched_members: allMembers, matched_note: note2, match_engine: null, match_batch: null, match_rule: null, reviewed_at: new Date().toISOString() }, pre) }
      catch (e) {
        // Só devolve o elo se o casamento NÃO pegou (relê a linha); releitura que falha não prova nada — nada é revertido às cegas.
        const { data: now0, error: rErr } = await db.from('bank_transactions').select('match_status, matched_table, matched_id, matched_members').eq('id', line.id).maybeSingle()
        if (rErr) return NextResponse.json({ error: 'confira no Bank Link: o casamento misto falhou no meio e a linha não pôde ser relida — ' + String((e as Error).message || e).slice(0, 120) }, { status: 500 })
        // Pegou só se a linha guarda ESTES membros: outro misto na mesma linha (outra aba, reenvio com lista corrigida) não é o nosso
        // — aí o elo que ESTE pedido escreveu volta, senão ficava ELO SOLTO preso numa linha que não o lista.
        const mine = new Set(keys), got = mixedMembers(now0).map(m => m.table + ':' + m.id)
        const landed = !!now0 && now0.match_status === 'MATCHED' && now0.matched_table === MIXED_GROUP && String(now0.matched_id) === String(line.id) && got.length === mine.size && got.every(k => mine.has(k))
        if (!landed) await rollback()
        const msg = String((e as Error).message || e)
        return NextResponse.json({ error: msg.slice(0, 200), needs_migration: MIGRATION_RE.test(msg) }, { status: 409 })
      }
      if (!(await claimTransfers(db, String(line.id), cross.members.filter((m: any) => m.table === 'transfer').map((m: any) => m.id)))) {
        await writeUnmatch(db, { ...line, match_status: 'MATCHED', matched_table: MIXED_GROUP, matched_id: line.id, matched_members: allMembers }, [], { refuse: false, approved: [] }).catch(() => undefined)
        await rollback()
        return NextResponse.json({ error: 'remessa já presa a outra linha do banco — nada foi casado' }, { status: 409 })
      }
      const parts = mn.parts.map((p, i) => (i ? (p.sign > 0 ? ' + ' : ' − ') : (p.sign > 0 ? '' : '−')) + p.table + ' $' + p.amount.toFixed(2)).join('')
      await db.from('data_fixes').insert({ check_key: 'bank-reconcile', table_name: 'bank_transactions', row_id: line.id, field: 'match_status', old_value: String(line.match_status), new_value: 'MATCHED', label: ('MISTO · ' + line.date + ' · ' + (line.merchant || line.name || '') + ' · $' + bank.toFixed(2) + ' = ' + parts).slice(0, 200) }).then(() => undefined, () => undefined)
      // `sum` é o LÍQUIDO (plus − minus); cada membro diz o sinal com que entrou na conta (+1 do lado da linha, −1 do lado oposto).
      return NextResponse.json({ ok: true, status: 'MATCHED', bank, sum: mn.net, plus: mn.plus, minus: mn.minus, note, members: cands.map((c: any, i: number) => ({ table: c.table, id: c.id, amount: num(c.amount), sign: mn.parts[i].sign, label: c.label })) })
    }
    // CASAR ENTRE LIVROS (03/12/2026, sessão US): saída da Regions = despesa(s) do app BR/LEGACY com PAID BY GZ28US.
    // POST { action: 'match_br', bank_id, br_ids: [id da linha BR, ...], note? } — regras em lib/bankBrMatch.server.ts. DESFAZER = unmatch.
    // MODELO ÚNICO (09/12/2026): br_ids aceita o id cru de uma despesa BR ou chaves 'br_expense:<id>' | 'br_income:<id>' | 'transfer:<id>'
    // (saída +, entrada −; a soma líquida tem de bater com a linha). { action: 'br_candidates', amount? } lista o que ainda não tem linha da
    // Regions; { action: 'auto_br', dry? } roda o robô (o mesmo do cron de hora em hora).
    if (action === 'br_candidates' || action === 'auto_br') {
      try { return NextResponse.json(action === 'auto_br' ? { ok: true, ...(await autoCrossBook(db, { gravar: body.dry !== true })) } : await crossBookCandidates(db, { amount: body.amount != null && body.amount !== '' ? Number(body.amount) : null })) }
      catch (e) { return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: e instanceof BrMatchError ? e.status : 500 }) }
    }
    if (action === 'match_br') {
      try { return NextResponse.json(await matchCrossBook(db, String(body.bank_id || ''), Array.isArray(body.br_ids) ? body.br_ids : [], body.note ? String(body.note) : null)) }
      catch (e) { return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: e instanceof BrMatchError ? e.status : 500 }) }
    }
    // SOLTAR (Data Checker · ELO SOLTO): a passagem diz que casou, a linha do banco não a aponta — só limpa o elo.
    if (action === 'unlink_expense') {
      const rowId = String(body.row_id || '')
      if (!rowId) return NextResponse.json({ error: 'row_id required' }, { status: 400 })
      const { data: r0 } = await db.from('staff_expenses').select('id, description, bank_transaction_id').eq('id', rowId).maybeSingle()
      if (!r0 || !r0.bank_transaction_id) return NextResponse.json({ error: 'registro sem elo — recarregue' }, { status: 409 })
      const { data: l0 } = await db.from('bank_transactions').select('id, match_status, matched_table, matched_id').eq('id', r0.bank_transaction_id).maybeSingle()
      const mixedOwner = l0 && l0.matched_table === MIXED_GROUP ? (await fetchBankLines(db, 'id, matched_table', (q: any) => q.eq('id', l0.id)))[0] : null   // os membros moram na coluna nova
      if (l0 && l0.match_status === 'MATCHED' && ((l0.matched_table === 'staff_expenses' && String(l0.matched_id) === rowId) || (l0.matched_table === 'expense_group' && String(l0.matched_id) === String(l0.id)) || (l0.matched_table === MIXED_GROUP && mixedMembers(mixedOwner).some(m => m.table === 'staff_expenses' && m.id === rowId)))) return NextResponse.json({ error: 'a linha do banco ainda aponta pra este registro — DESFAZER no Bank Link' }, { status: 409 })
      const { error } = await db.from('staff_expenses').update({ bank_transaction_id: null }).eq('id', rowId).eq('bank_transaction_id', r0.bank_transaction_id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      await db.from('data_fixes').insert({ check_key: 'auto-book', table_name: 'staff_expenses', row_id: rowId, field: 'bank_transaction_id', old_value: String(r0.bank_transaction_id), new_value: null, label: ('ELO SOLTO · ' + String(r0.description || '').slice(0, 120)).slice(0, 200) }).then(() => undefined, () => undefined)
      return NextResponse.json({ ok: true })
    }
    // ── PERGUNTAS DO MOTOR (BL 0.10.0): responder por fornecedor ──
    // Uma resposta = UMA regra HUMANA com padrão (o motor lança agora e pra sempre);
    // PESSOAL e IGNORAR não viram regra (são por pessoa / por linha) — decidem as linhas de hoje.
    if (action === 'answer_supplier') {
      const ids = (Array.isArray(body.line_ids) ? body.line_ids : []).map(String).slice(0, 500)
      const target = String(body.target || '')
      const name = String(body.name || '').trim().slice(0, 80)
      if (!ids.length || !name) return NextResponse.json({ error: 'line_ids/name required' }, { status: 400 })
      const lines0 = await fetchAll(db, 'bank_transactions', BSEL + ', doubt_answered', (q: any) => q.in('id', ids).in('match_status', ['NEW']))   // TO BOOK não entra: alguém prometeu lançar (revisão BL 1.5.0)
      if (!lines0.length) return NextResponse.json({ error: 'nenhuma linha ainda em aberto — recarregue' }, { status: 409 })
      const errors: string[] = []
      let booked = 0, rule: string | null = null
      // Linha com registro parecido na FOLHA (passagem com deriva, paga pela BR no papel) não entra
      // em regra nem em PESSOAL — CASAR COM AJUSTE decide; senão a mesma passagem vira custo duas vezes.
      let held: any[] = []
      try {
        const [expRowsA, staffA, takenA] = await Promise.all([expensesRows(db, undefined, (q: any) => q.gte('expense_date', since150())), staffNames(db), expenseTaken(db)])
        const expFreeA = expRowsA.filter((r: any) => !takenA.has(String(r.id)))
        held = lines0.filter((l: any) => nearExpenseMatches(l, expFreeA, staffA, rejectedOf(l)).length > 0)
      } catch (e) { errors.push('folha não conferida: ' + String((e as Error).message || e).slice(0, 120)) }
      if (held.length) errors.push(held.length + ' linha(s) têm registro parecido na folha — CASAR COM AJUSTE decide; ficaram de fora')
      const lines0Free = lines0.filter((l: any) => !held.includes(l))
      const ignoreLines = async () => { for (const l of lines0Free) { try { await writeStatus(db, l, 'IGNORED', { note: ('PERGUNTA · ignorar ' + name).slice(0, 150), engine: null, rule: rule || null }); booked++ } catch (e) { errors.push(String((e as Error).message || e).slice(0, 120)) } } }
      const fixQ = (label: string, field: string, v: string) => db.from('data_fixes').insert({ check_key: 'engine-questions', table_name: 'bank_merchant_rules', row_id: String(body.key || name).slice(0, 80), field, old_value: null, new_value: v.slice(0, 200), label: label.slice(0, 200) }).then(() => undefined, () => undefined)
      // IGNORAR que ensina (BL 1.2.0): marca as linhas de hoje E vira regra HUMANA alvo IGNORE (o padrão é montado abaixo).
      const ignoreNow = target === 'IGNORE'
      if (target === 'PERSONAL') {
        const seasonId = String(body.season_id || '')
        const { data: se } = await db.from('seasons').select('id, staff_id, season_code').eq('id', seasonId).maybeSingle()
        if (!se) return NextResponse.json({ error: 'season inválida' }, { status: 400 })
        for (const l of lines0Free) {
          try {
            if (!(num(l.amount) > 0)) throw new Error('só saída vira despesa pessoal')
            const amt = Math.abs(num(l.amount))
            const desc = mark(name + ' · ' + String(l.name || ''), MARKER_ASSIGNED)
            // Retry idempotente: UMA despesa pessoal por linha do banco (elo payment_reference).
            const { data: prevE } = await db.from('staff_expenses').select('id').eq('payment_reference', 'bank:' + l.id).eq('origin', 'PERSONAL').maybeSingle()
            let c: any = prevE || null
            if (!c) { const { data: ins, error } = await db.from('staff_expenses').insert({ season_id: se.id, type: 'SINGLE', origin: 'PERSONAL', description: desc, amount: amt, source: String(l.merchant || l.name || name).slice(0, 120), expense_date: l.date, payment_date: l.date, paid_from: 'GZ28US', paid_to: HOUSE_PAYER, payment_reference: 'bank:' + l.id }).select('id').single(); if (error || !ins) throw new Error('staff_expenses: ' + (error?.message || 'insert falhou')); c = ins }
            try { await writeMatch(db, l, { table: 'staff_expenses', id: c.id }, { matched_note: ('PESSOAL · ' + name + ' · season ' + (se.season_code || String(se.id).slice(0, 6))).slice(0, 150), match_engine: null, match_batch: null, match_rule: null, reviewed_at: new Date().toISOString() }) }
            catch (e) { await db.from('staff_expenses').delete().eq('id', c.id).eq('payment_reference', 'bank:' + l.id); throw e }
            booked++
          } catch (e) { errors.push(String((e as Error).message || e).slice(0, 120)) }
        }
        await fixQ('PERGUNTA · PESSOAL ' + name + ' → season ' + (se.season_code || String(se.id).slice(0, 6)) + ' · ' + booked + ' linhas', 'PERSONAL', seasonId)
        return NextResponse.json({ ok: true, booked, rule, errors, href: '/staff/' + se.staff_id + '/seasons/' + se.id + '/expenses' })
      }
      let supplierId: string | null = null, category: string | null = null, ruleTarget = ''
      if (target === 'FIXED') {
        supplierId = String(body.supplier_id || '') || null
        if (!supplierId && body.new_supplier && body.new_supplier.company) {
          const ns = body.new_supplier
          const { data: created, error } = await db.from('fixed_cost_suppliers').insert({ company: String(ns.company).slice(0, 120), cost_type: String(ns.cost_type || 'FIXED'), description: 'criado pela pergunta do AUTO-LINK (' + todayNY() + ')' }).select('id').single()
          if (error || !created) return NextResponse.json({ error: 'fixed_cost_suppliers: ' + (error?.message || 'insert falhou') }, { status: 500 })
          supplierId = String((created as any).id)
        }
        if (!supplierId) return NextResponse.json({ error: 'escolha ou crie o prestador' }, { status: 400 })
        const { data: sup } = await db.from('fixed_cost_suppliers').select('id, cost_type').eq('id', supplierId).maybeSingle()
        if (!sup || sup.cost_type === 'BANK') return NextResponse.json({ error: 'prestador inválido' }, { status: 400 })
        ruleTarget = 'FIXED_EXPENSE'
      } else if (target === 'SUPPLIES') { ruleTarget = 'INPUT'; category = INPUT_CATEGORIES.includes(String(body.category)) ? String(body.category) : 'CONSUMPTION' }
      else if (target === 'BUCKET') ruleTarget = 'BUCKET'
      else if (target === 'IGNORE') ruleTarget = 'IGNORE'
      else if (target === 'TRIP') {
        // VIAGEM A TRABALHO: um prestador da casa («Viagens a trabalho», FIXED) — achado ou criado uma vez.
        const { data: trip } = await db.from('fixed_cost_suppliers').select('id').ilike('company', 'Viagens a trabalho%').limit(1).maybeSingle()
        if (trip?.id) supplierId = String(trip.id)
        else { const { data: created, error } = await db.from('fixed_cost_suppliers').insert({ company: 'Viagens a trabalho', cost_type: 'FIXED', description: 'viagens da equipe a trabalho (hotel, passagem, transporte) — criado pela pergunta do AUTO-LINK (' + todayNY() + ')' }).select('id').single(); if (error || !created) return NextResponse.json({ error: 'fixed_cost_suppliers: ' + (error?.message || 'insert falhou') }, { status: 500 }); supplierId = String(created.id) }
        ruleTarget = 'FIXED_EXPENSE'
      }
      else return NextResponse.json({ error: 'target inválido' }, { status: 400 })
      // O padrão: o nome canônico + as variações do banco que ele não cobre, testado linha a linha
      // (o motor testa o regex em merchant+name, name e merchant — mesmo teste aqui).
      // Vocabulário do BANCO nunca vira padrão (revisão 4/set: «RECURRING\W*CARD» lançaria T-Mobile,
      // Spectrum e todo débito recorrente no prestador errado, pra sempre). Token = 2 palavras do
      // COMERCIANTE (stmtMerchant tira o prefixo do extrato), com fronteira de palavra na frente.
      const STOPW = new Set(['THE', 'CARD', 'PIN', 'PURCHASE', 'RECURRING', 'TRANSACTION', 'PAYPAL', 'INST', 'XFER', 'ECHECK', 'STORE', 'INC', 'LLC', 'COM', 'WWW', 'USA', 'ORLANDO', 'KISSIMMEE', 'FLORIDA', 'ONLINE', 'SHOP', 'BILL', 'SALE', 'PAYMENT', 'DEBIT', 'CREDIT', 'FROM', 'TRANSFER', 'DEPOSIT', 'REGIONS', 'WIRE', 'GZ28', 'SPEEDS', 'SPEEDSHOP', 'REF', 'CHECK', 'BANK', 'FEE', 'FEES', 'AND', 'WITH', 'FOR', 'BILLPAY', 'AUTOPAY', 'WEB', 'POS', 'ACH', 'ZELLE', 'TST', 'PPD', 'CCD'])
      const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const tok = (x: string) => { const w = String(x || '').toUpperCase().replace(/PP\*|TST\*|SQ\s*\*|SP\s*\*/g, ' ').split(/[^A-Z]+/).filter(t => t.length >= 3 && !STOPW.has(t)).slice(0, 2); return w.length ? '\\b' + w.map(esc).join('\\W*') : '' }
      const hit = (l: any, re: RegExp) => re.test((l.merchant || '') + ' ' + (l.name || '')) || re.test(l.name || '') || re.test(l.merchant || '')
      const alts = new Set<string>()
      const canon = tok(name); if (canon) alts.add(canon)
      for (const l of lines0) { const re = alts.size ? new RegExp([...alts].join('|'), 'i') : null; if (re && hit(l, re)) continue; const t = tok(l.merchant || '') || tok(stmtMerchant(l.name || '')); if (t) alts.add(t) }
      if (!alts.size) { if (ignoreNow) { errors.push('sem padrão possível (só vocabulário do banco) — as linhas de hoje foram ignoradas, sem regra'); await ignoreLines(); return NextResponse.json({ ok: true, booked, rule, errors }) } return NextResponse.json({ error: 'não deu pra montar o padrão — só sobrou vocabulário do banco; case na mão' }, { status: 400 }) }
      const pattern = [...alts].slice(0, 8).join('|')
      const misses = lines0.filter((l: any) => !hit(l, new RegExp(pattern, 'i')))
      if (misses.length === lines0.length) { if (ignoreNow) { errors.push('o padrão não bate em nenhuma linha — as linhas de hoje foram ignoradas, sem regra'); await ignoreLines(); return NextResponse.json({ ok: true, booked, rule, errors }) } return NextResponse.json({ error: 'o padrão «' + pattern.slice(0, 60) + '» não bate em nenhuma linha do grupo — nomes fora do padrão; case na mão' }, { status: 400 }) }
      const amtMax = Math.round(Math.max(...lines0.map((l: any) => Math.abs(num(l.amount)))) * 3 * 100) / 100
      const { data: r, error: rErr } = await db.from('bank_merchant_rules').insert({
        origin: 'HUMAN', active: true, direction: 'OUT', klass: null, target: ruleTarget, priority: 50, supplier_id: supplierId, category, amount_max: ruleTarget === 'IGNORE' ? null : amtMax, pattern,
        label: ('pergunta · ' + name).slice(0, 80), key: ('q:' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + ':' + Date.now().toString(36)),
      }).select('id').single()
      if (ignoreNow) {
        if (rErr || !r) errors.push('regra IGNORE não criada (' + String(rErr?.message || '').slice(0, 80) + ') — rode MIGRATION_bank_rules_ignore.sql; as linhas de hoje foram ignoradas mesmo assim')
        else { rule = r.id; await fixQ('PERGUNTA · IGNORAR ' + name + ' · regra /' + pattern.slice(0, 60) + '/', 'IGNORE', String(r.id)) }
        await ignoreLines()
        return NextResponse.json({ ok: true, booked, rule, errors })
      }
      if (rErr || !r) return NextResponse.json({ error: 'bank_merchant_rules: ' + (rErr?.message || 'insert falhou') }, { status: 500 })
      rule = r.id
      if (misses.length) errors.push(misses.length + ' linha(s) do grupo ficam fora do padrão (nome diferente) — seguem como dúvida')
      await fixQ('PERGUNTA · ' + target + ' ' + name + ' · regra /' + pattern.slice(0, 60) + '/', target, String(r.id))
      // Lança AGORA as linhas do grupo com a regra nova (maturidade normal: o que é
      // recente espera os 7 dias e mostra a dúvida MATURITY; o cron pega).
      await loadDbAliases(db)
      const [pool, rules, twins] = await Promise.all([candidatePool(db), loadRules(db), itemTwinKeys(db)])
      // Revisão BL 1.5.0: a resposta respeita a maturidade do cron (o recente espera os 7 dias) e planeja com TODAS as linhas
      // vivas (a unicidade do banco vê o conjunto), aplicando só as do grupo. Linha com registro de MESMO nome e valor longe no
      // tempo fica de fora agora e é dita — confira na lista do grupo antes que a regra a lance.
      const longeHeld = lines0Free.filter((l: any) => rank(l, pool).some((c: any) => c.tier === 'LONGE'))
      if (longeHeld.length) errors.push(longeHeld.length + ' linha(s) têm registro de mesmo nome e valor longe no tempo — ficaram de fora agora; confira na lista do grupo (a regra lança na próxima rodada se ninguém casar)')
      const allLive = await newLines(db, 5000)
      const groupIds = new Set<string>(lines0Free.filter((l: any) => !longeHeld.includes(l)).map((l: any) => String(l.id)))
      const planAll = buildPlan(allLive.filter((l: any) => !l.pending), pool, rules, { itemTwins: twins, minCreateAge: RULE_AGE_DAYS, pendingKeys: new Set<string>(allLive.filter((l: any) => l.pending).map(setKeyOf)) })
      const plan = { items: planAll.items.filter((i: any) => groupIds.has(String(i.line.id))), skipped: planAll.skipped, doubts: Object.fromEntries(Object.entries(planAll.doubts).filter(([id]) => groupIds.has(id))) }
      let run: string | null = null
      try { run = await acquireRun(db, 'human') } catch { run = null }
      if (run) {
        try {
          const res = await applyPlan(db, plan, { max: 500, batch: run })
          booked = res.rule_create + res.rule_adopt + res.bucket + res.exact + res.name
          errors.push(...res.errors.slice(0, 5))
          await finishRun(db, run, { status: res.errors.length ? 'PARTIAL' : 'DONE', counts: { rule_create: res.rule_create, rule_adopt: res.rule_adopt, bucket: res.bucket }, errors: res.errors, remaining: 0, note: ('PERGUNTA · ' + target + ' ' + name).slice(0, 150) })
        } catch (e) { await finishRun(db, run, { status: 'ERROR', errors: [String((e as Error).message || e).slice(0, 300)], note: 'PERGUNTA · exceção' }); errors.push(String((e as Error).message || e).slice(0, 120)) }
      } else errors.push('motor rodando — a regra ficou salva; as linhas entram na próxima rodada')
      return NextResponse.json({ ok: true, booked, rule, errors, waiting: Object.keys(plan.doubts).length, doubts: plan.skipped })
    }
    // NÃO É ESSE (gêmeo): a linha guarda o candidato recusado (doubt_answered) e o
    // motor decide na hora sem ele — regra ou balde — ou diz por que ainda não.
    if (action === 'reject_twin') {
      const bankId2 = String(body.bank_id || ''), cand = String(body.cand || '')
      const candList = (Array.isArray(body.cands) ? body.cands.map(String) : []).filter((x: string) => /^[a-z_]+:.+/.test(x))
      if (!bankId2 || (!candList.length && !/^[a-z_]+:.+/.test(cand))) return NextResponse.json({ error: 'bank_id/cand required' }, { status: 400 })
      const { data: cur0, error: e0 } = await db.from('bank_transactions').select('doubt_answered').eq('id', bankId2).maybeSingle()
      if (e0) return NextResponse.json({ error: e0.message, needs_migration: MIGRATION_RE.test(e0.message) }, { status: 500 })
      const da0: any = (cur0 && cur0.doubt_answered && typeof cur0.doubt_answered === 'object') ? cur0.doubt_answered : {}
      const cands = [...new Set([...(Array.isArray(da0.cands) ? da0.cands : []), ...(da0.cand ? [da0.cand] : []), ...(cand ? [cand] : []), ...candList].map(String))].slice(-20)
      const { data: upd, error } = await db.from('bank_transactions').update({ doubt_answered: { cands, at: new Date().toISOString() } }).eq('id', bankId2).in('match_status', ['NEW', 'QUEUED']).select('id')
      if (error) return NextResponse.json({ error: error.message, needs_migration: MIGRATION_RE.test(error.message) }, { status: 500 })
      if (!upd || !upd.length) return NextResponse.json({ error: 'linha já decidida — recarregue' }, { status: 409 })
      await db.from('data_fixes').insert({ check_key: 'engine-questions', table_name: 'bank_transactions', row_id: bankId2, field: 'doubt_answered', old_value: null, new_value: cand.slice(0, 200), label: ('PERGUNTA · NÃO É ESSE · ' + (cand || candList.join(','))).slice(0, 200) }).then(() => undefined, () => undefined)
      await loadDbAliases(db)
      const [all, pool, rules, twins] = await Promise.all([newLines(db, 5000), candidatePool(db), loadRules(db), itemTwinKeys(db)])
      const l2 = all.find((x: any) => String(x.id) === bankId2) || null
      // Replaneja o CONJUNTO (valor repetido no banco, série): só a linha alvo entra no aplicar.
      const planAll = buildPlan(all, pool, rules, { itemTwins: twins, minCreateAge: RULE_AGE_DAYS })
      const plan = { items: planAll.items.filter(i => String(i.line.id) === bankId2), skipped: planAll.skipped, doubts: planAll.doubts }
      let booked = 0; const errors: string[] = []
      if (plan.items.length) {
        let run: string | null = null
        try { run = await acquireRun(db, 'human') } catch { run = null }
        if (run) {
          try { const res = await applyPlan(db, plan, { max: 5, batch: run }); booked = res.rule_create + res.rule_adopt + res.bucket + res.exact + res.name; errors.push(...res.errors); await finishRun(db, run, { status: 'DONE', counts: { bucket: res.bucket, rule_create: res.rule_create, exact: res.exact }, errors: res.errors, remaining: 0, note: 'PERGUNTA · não é esse' }) }
          catch (e) { await finishRun(db, run, { status: 'ERROR', errors: [String((e as Error).message || e).slice(0, 300)], note: 'PERGUNTA · exceção' }); errors.push(String((e as Error).message || e).slice(0, 120)) }
        } else errors.push('motor rodando — entra na próxima rodada')
      }
      return NextResponse.json({ ok: true, booked, errors, doubt: l2 ? plan.doubts[String((l2 as any).id)] || null : null })
    }
    // ADOTAR (deriva das três datas, Data Checker): a agendada aberta que o banco já
    // pagou recebe a linha — payment_date = data do banco, elo, valor; DESFAZER volta tudo
    // (AUTO: card verde do Data Checker; gente: CASADAS A CONFERIR no Bank Link).
    if (action === 'adopt_scheduled') {
      const bankId2 = String(body.bank_id || ''), rowId = String(body.row_id || '')
      if (!bankId2 || !rowId) return NextResponse.json({ error: 'bank_id/row_id required' }, { status: 400 })
      const { data: line0 } = await db.from('bank_transactions').select(BSEL + ', doubt_answered').eq('id', bankId2).maybeSingle()
      const line: any = line0   // select composto: o tipo do supabase-js não resolve a string concatenada (mesmo truque do match_wire)
      if (!line || !['NEW', 'QUEUED'].includes(String(line.match_status))) return NextResponse.json({ error: 'linha do banco já decidida — recarregue' }, { status: 409 })
      if (line.pending) return NextResponse.json({ error: 'linha ainda PENDING no banco — espere postar' }, { status: 409 })
      if (!(num(line.amount) > 0)) return NextResponse.json({ error: 'linha de entrada não paga conta' }, { status: 409 })
      const { data: a } = await db.from('fixed_cost_expenses').select('id, supplier_id, expense_date, amount, description, paid_from, payment_method, payment_date, bank_transaction_id').eq('id', rowId).maybeSingle()
      if (!a || a.payment_date || a.bank_transaction_id) return NextResponse.json({ error: 'agendada já paga ou já ligada — recarregue' }, { status: 409 })
      // A máquina respeita o NÃO (DESFAZER / NÃO É ESSE): par recusado não é adotado sozinho — gente ainda pode ADOTAR à mão.
      if (body.engine === 'AUTO' && rejectedOf(line).has('fixed_cost_expenses:' + rowId)) return NextResponse.json({ error: 'par recusado antes (DESFAZER / NÃO É ESSE) — o app não adota sozinho' }, { status: 409 })
      // BL 1.3.0: a adoção mora no motor (adoptScheduled) — a rota só valida a linha e chama.
      let days = 0
      try { days = (await adoptScheduled(db, line, a, { engine: body.engine === 'AUTO' ? 'AUTO' : null, via: 'Data Checker' })).days }
      catch (e) { return NextResponse.json({ error: String((e as Error).message || e).slice(0, 200) }, { status: 409 }) }
      return NextResponse.json({ ok: true, row_id: a.id, days })
    }
    // ── A FILA DO BALDE (fase B): atribuir / desatribuir ──
    if (action === 'assign' || action === 'assign_bulk' || action === 'unassign') {
      const bucketId = await bucketInvoiceId(db)
      const nowIso = () => new Date().toISOString()
      const today = todayNY()
      // A linha do banco do balde: por bank_id ou pelo row_id (caminho do Data Checker).
      const bucketLine = async (b: any) => {
        let bankId2 = String(b.bank_id || '')
        if (!bankId2 && b.row_id) { const { data } = await db.from('bank_transactions').select('id').eq('matched_table', 'invoice_expenses').eq('matched_id', String(b.row_id)).eq('match_engine', ENGINE_BUCKET).maybeSingle(); bankId2 = data?.id || '' }
        if (!bankId2) throw new Error('linha não está no balde — recarregue')
        const { data: line, error } = await db.from('bank_transactions').select(BSEL).eq('id', bankId2).maybeSingle()
        if (error) throw new Error(error.message)
        if (!line) throw new Error('linha não está no balde — recarregue')
        return line
      }
      const fixRow = (line: any, field: string, oldV: string | null, newV: string | null, label: string) => db.from('data_fixes').insert({ check_key: 'bank-bucket', table_name: 'bank_transactions', row_id: line.id, field, old_value: oldV, new_value: newV, label: label.slice(0, 200) }).then(() => undefined, () => undefined)
      const dir = supplierDirectoryFrom(await fetchAll(db, 'suppliers', 'id, name, aliases, is_dealership'))
      // Balão «EXPENSE PAID» só pra compra recente; backlog em silêncio (marca).
      const report = async (line: any, invoice: any, row: any): Promise<boolean> => {
        try {
          const mod: any = await import('@/lib/expenseReportNet.server')
          if (typeof mod.reportAttributedExpense !== 'function') return false
          const recent = signedDays(String(line.date), today) <= ATTRIB_REPORT_DAYS
          if (!recent) { if (typeof mod.markAttributedExpenseSilently === 'function' && row?.id) await mod.markAttributedExpenseSilently(db, row.id); return false }
          const r = await mod.reportAttributedExpense(db, { invoice, row, line })
          return !!(r && r.reported)
        } catch { return false }
      }

      const doAssign = async (b: any, bulk: boolean) => {
        const line = await bucketLine(b)
        if (line.match_status !== 'MATCHED' || line.match_engine !== ENGINE_BUCKET || line.reviewed_at || line.matched_table !== 'invoice_expenses') throw new Error('linha não está no balde — recarregue')
        const { data: row } = await db.from('invoice_expenses').select('*').eq('id', line.matched_id).maybeSingle()
        if (!row || row.invoice_id !== bucketId || String(row.purchase_group) !== String(line.id) || !String(row.item || '').includes(MARKER_BUCKET)) throw new Error('linha não está no balde — recarregue')
        // LEI DO PLAID (BL 1.7.0): a linha do balde nasce GZ28US; se alguém a marcou GZ28BR no editor, ela não sai do balde casada com a Regions.
        if (['GZ28LEGACY', 'GZ28BR', ...PARTNER_CODES].includes(String(row.paid_from || '')) || isBR(String(row.paid_to || ''))) throw new Error('recusado: a linha do balde diz que quem pagou foi ' + (isPartnerCode(row.paid_from) ? `o ${String(row.paid_from).toUpperCase()} (aporte do sócio)` : 'a GZ28BR') + ' — isso nunca passa na Regions; corrija o pagador ou DESFAZER')
        const amt = Math.abs(num(line.amount))
        if (Math.abs(expLine(row) - amt) >= 0.011) throw new Error('valor da linha mudou (Plaid) — DESFAZER e deixe o motor recriar')
        const clean = String(row.item || '').replace(MARKER_BUCKET, '').trim()
        const label = String(b.item || '').trim() || clean
        const cls = classify(line)
        const supplier = String(b.supplier || '').trim() || row.supplier || supplierNameFor(line, cls, dir)
        // O QUE É ESTA LINHA (04/set/2026): a MESMA classe que já nomeia o
        // fornecedor também diz a natureza. Vale para as linhas que a atribuição
        // CRIA (insumo, estoque, partes da divisão); o destino CARRO reaproveita a
        // linha do balde, que já nasceu classificada em bucketRowShape.
        const nature = natureFromKlass(cls.klass)
        const dest = String(b.dest || '')
        const lineLabel = line.date + ' · ' + (line.merchant || line.name || '') + ' · ' + amt
        // Re-aponta a linha do banco (guardado pelo ponteiro atual e por reviewed_at nulo).
        const repoint = async (table: string, id: string, note: string, extra: Record<string, unknown> = {}) => {
          const { data } = await db.from('bank_transactions').update({ matched_table: table, matched_id: id, matched_note: note.slice(0, 150), reviewed_at: nowIso(), match_batch: null, ...extra })
            .eq('id', line.id).eq('match_status', 'MATCHED').eq('matched_table', 'invoice_expenses').eq('matched_id', row.id).is('reviewed_at', null).select('id')
          return !!(data && data.length)
        }
        const unpoint = async (table: string, id: string) => { await db.from('bank_transactions').update({ matched_table: 'invoice_expenses', matched_id: row.id, reviewed_at: null, match_batch: line.match_batch || null }).eq('id', line.id).eq('matched_table', table).eq('matched_id', id) }
        // Apaga a linha do balde (marcador + elo); 0 linhas = alguém mexeu.
        const dropBucketRow = async () => {
          const { data } = await db.from('invoice_expenses').delete().eq('id', row.id).eq('invoice_id', bucketId).eq('purchase_group', line.id).ilike('item', '%Bank Link)%').select('id')
          if (data && data.length) return true
          // 0 linhas: alguém mexeu (volta) ou a purga levou a linha no meio (o dinheiro já está no destino — segue).
          const { data: still } = await db.from('invoice_expenses').select('id').eq('id', row.id).maybeSingle()
          return !still
        }
        let learned: string | null = null, reported = false, href = '/adm/bank#a-atribuir', newId = ''
        if (dest === 'CAR') {
          const target = String(b.invoice_id || '')
          // rides/clients embutidos: o balão «EXPENSE PAID» diz o DONO do carro (revisão).
          const qi: any = db.from('invoices')
          const { data: inv } = await qi.select('id, invoice_code, ride_id, stage, hiring_date, origin, rides(project_name, project_code), clients(name)').eq('id', target).maybeSingle()
          if (!inv || isQuote(inv) || inv.origin === BUCKET_ORIGIN) throw new Error('invoice de destino inválida')
          const closed = stageOf(inv) === 'DONE' || stageOf(inv) === 'LOST'
          if (closed && !b.force_closed) throw new Error('invoice fechada — confirme «reabre o período» ou escolha outra')
          const { data: moved } = await db.from('invoice_expenses').update({ invoice_id: target, item: mark(label, MARKER_ASSIGNED), supplier: supplier.slice(0, 120), position: null, updated_at: nowIso() }).eq('id', row.id).eq('invoice_id', bucketId).select('id')
          if (!moved || !moved.length) throw new Error('linha não está no balde — recarregue')
          const note = 'ATRIBUÍDA · CARRO ' + (inv.invoice_code || '') + (closed ? ' · JOB FECHADO · reabre período' : '') + ' · ' + label
          const ok = await repoint('invoice_expenses', row.id, note, { backfill: [{ t: 'invoice_expenses', id: row.id, f: 'invoice_id', v: target, o: bucketId }] })
          if (!ok) { await db.from('invoice_expenses').update({ invoice_id: bucketId, item: row.item, supplier: row.supplier, position: row.position }).eq('id', row.id).eq('invoice_id', target); throw new Error('linha do banco já decidida — recarregue') }
          await logMatchEvent(db, line, 'MATCH', { matched_table: 'invoice_expenses', matched_id: row.id, note, engine: ENGINE_BUCKET })
          if (!bulk) reported = await report(line, inv, { ...row, invoice_id: target, item: label, supplier })
          href = inv.ride_id ? '/rides/' + inv.ride_id + '/invoices/' + inv.id : '/adm/reports'
          newId = row.id
          await fixRow(line, 'assign', 'A ATRIBUIR', 'CAR ' + (inv.invoice_code || ''), 'CARRO · ' + lineLabel + ' → ' + (inv.invoice_code || '') + (closed ? ' (FECHADA)' : ''))
        } else if (dest === 'STOCK' || dest === 'SUPPLIES') {
          const table = dest === 'STOCK' ? 'inventory' : 'inputs'
          const category = dest === 'STOCK' ? 'STOCK' : (INPUT_CATEGORIES.includes(String(b.category)) ? String(b.category) : 'CONSUMPTION')
          const ins: any = { description: mark(label, MARKER_ASSIGNED), category, quantity: 1, unit_price: amt, supplier: supplier.slice(0, 120), purchase_date: line.date, payment_date: line.date, paid_from: 'GZ28US', paid_to: HOUSE_PAYER, payment_method: 'BANK ACCOUNT', source: 'GZ28US', purchase_group: line.id, order_number: b.order_number ? String(b.order_number).slice(0, 120) : null, picked_up: false, nature }
          if (dest === 'STOCK') { ins.source_type = 'PURCHASED'; ins.part_id = null }
          const { data: created, error } = await (db.from(table) as any).insert(ins).select('id').single()
          if (error || !created) throw new Error(table + ': ' + (error?.message || 'insert falhou'))
          newId = created.id
          const note = 'ATRIBUÍDA · ' + (dest === 'STOCK' ? 'ESTOQUE' : 'SUPPLIES ' + category) + ' · ' + label
          if (!await repoint(table, newId, note)) { await (db.from(table) as any).delete().eq('id', newId).eq('purchase_group', line.id); throw new Error('linha do banco já decidida — recarregue') }
          if (!await dropBucketRow()) { await unpoint(table, newId); await (db.from(table) as any).delete().eq('id', newId).eq('purchase_group', line.id); throw new Error('linha não está no balde — recarregue') }
          await logMatchEvent(db, line, 'MATCH', { matched_table: table, matched_id: newId, note, engine: ENGINE_BUCKET })
          if (dest === 'SUPPLIES') learned = await learnFromMatch(db, line, { table: 'inputs', id: newId })
          href = dest === 'STOCK' ? '/inventory' : '/supplies'
          await fixRow(line, 'assign', 'A ATRIBUIR', dest, (dest === 'STOCK' ? 'ESTOQUE' : 'SUPPLIES ' + category) + ' · ' + lineLabel)
        } else if (dest === 'PERSONAL') {
          // PESSOAL (lei do Márcio): compra de alguém da equipe no cartão da empresa —
          // sai do custo (expenses, origin PERSONAL, season da pessoa); elo = payment_reference bank:<id>.
          const seasonId = String(b.season_id || '')
          const { data: se } = await db.from('seasons').select('id, staff_id, season_code').eq('id', seasonId).maybeSingle()
          if (!se) throw new Error('season inválida')
          const { data: created, error } = await db.from('staff_expenses').insert({ season_id: se.id, type: 'SINGLE', origin: 'PERSONAL', description: mark(label, MARKER_ASSIGNED), amount: amt, source: supplier.slice(0, 120), expense_date: line.date, payment_date: line.date, paid_from: 'GZ28US', paid_to: HOUSE_PAYER, payment_reference: 'bank:' + line.id }).select('id').single()
          if (error || !created) throw new Error('staff_expenses: ' + (error?.message || 'insert falhou'))
          newId = created.id
          const note = 'ATRIBUÍDA · PESSOAL ' + (se.season_code || '') + ' · ' + label
          const dropPersonal = () => db.from('staff_expenses').delete().eq('id', newId).eq('payment_reference', 'bank:' + line.id)
          if (!await repoint('staff_expenses', newId, note)) { await dropPersonal(); throw new Error('linha do banco já decidida — recarregue') }
          if (!await dropBucketRow()) { await unpoint('staff_expenses', newId); await dropPersonal(); throw new Error('linha não está no balde — recarregue') }
          await logMatchEvent(db, line, 'MATCH', { matched_table: 'staff_expenses', matched_id: newId, note, engine: ENGINE_BUCKET })
          href = '/staff/' + se.staff_id + '/seasons/' + se.id + '/expenses'
          await fixRow(line, 'assign', 'A ATRIBUIR', 'PERSONAL', 'PESSOAL ' + (se.season_code || '') + ' · ' + lineLabel)
        } else if (dest === 'FIXO') {
          const supplierId = String(b.supplier_id || '')
          const { data: sup } = await db.from('fixed_cost_suppliers').select('id, company, cost_type').eq('id', supplierId).maybeSingle()
          if (!sup || sup.cost_type === 'BANK') throw new Error('fornecedor de custo fixo inválido')
          // ADOTA a agendada do mês (±20 d, ±50% ou ≤ $100) ou cria SINGLE paga.
          const { data: open } = await db.from('fixed_cost_expenses').select('id, expense_date, amount, description, paid_from, paid_to').eq('supplier_id', supplierId).is('payment_date', null).is('bank_transaction_id', null)
          // Agendada paga pela GZ28BR nunca é adotada pela Regions (BL 1.7.0 — a régua do sched/brPaid do pool): sobrescrever o pagador era casar registro da BR.
          const near = (open || []).filter((a: any) => !['GZ28LEGACY', 'GZ28BR', ...PARTNER_CODES].includes(String(a.paid_from || '')) && !isBR(String(a.paid_to || '')) && a.expense_date && Math.abs(signedDays(String(a.expense_date), String(line.date))) <= ADOPT_WINDOW_DAYS && Math.abs(num(a.amount) - amt) <= Math.max(100, 0.5 * num(a.amount)))
            .sort((a: any, x: any) => Math.abs(signedDays(String(a.expense_date), String(line.date))) - Math.abs(signedDays(String(x.expense_date), String(line.date))))
          let backfill: any[] | null = null
          if (near.length) {
            const a = near[0]
            const newDesc = (String(a.description || label) + ' ' + MARKER_ADOPTED).slice(0, 200)
            const { data: claimed } = await db.from('fixed_cost_expenses').update({ amount: amt, paid_from: 'GZ28US', payment_method: 'BANK ACCOUNT', bank_transaction_id: line.id, description: newDesc, payment_date: line.date }).eq('id', a.id).is('payment_date', null).is('bank_transaction_id', null).select('id')
            if (claimed && claimed.length) {
              newId = a.id
              backfill = [
                { t: 'fixed_cost_expenses', id: a.id, f: 'amount', v: String(amt), o: String(a.amount) }, { t: 'fixed_cost_expenses', id: a.id, f: 'paid_from', v: 'GZ28US', o: a.paid_from ?? null },
                { t: 'fixed_cost_expenses', id: a.id, f: 'payment_method', v: 'BANK ACCOUNT', o: null }, { t: 'fixed_cost_expenses', id: a.id, f: 'bank_transaction_id', v: String(line.id), o: null },
                { t: 'fixed_cost_expenses', id: a.id, f: 'description', v: newDesc, o: a.description ?? null }, { t: 'fixed_cost_expenses', id: a.id, f: 'payment_date', v: String(line.date), o: null },
              ]
            }
          }
          if (!newId) {
            const { data: created, error } = await db.from('fixed_cost_expenses').insert({ supplier_id: supplierId, type: 'SINGLE', description: mark(label, MARKER_ASSIGNED), amount: amt, source: 'GZ28US', expense_date: line.date, payment_date: line.date, paid_from: 'GZ28US', paid_to: HOUSE_PAYER, payment_method: 'BANK ACCOUNT', bank_transaction_id: line.id }).select('id').single()
            if (error || !created) throw new Error('fixed_cost_expenses: ' + (error?.message || 'insert falhou'))
            newId = created.id
          }
          const note = 'ATRIBUÍDA · FIXO ' + (sup.company || '') + (backfill ? ' · ADOTOU agendada' : '') + ' · ' + label
          const revertFixed = async () => { if (backfill) { for (const x of backfill) await (db.from('fixed_cost_expenses') as any).update({ [x.f]: x.o ?? null }).eq('id', x.id).eq(x.f, x.v) } else await db.from('fixed_cost_expenses').delete().eq('id', newId).eq('bank_transaction_id', line.id) }
          if (!await repoint('fixed_cost_expenses', newId, note, backfill ? { backfill } : {})) { await revertFixed(); throw new Error('linha do banco já decidida — recarregue') }
          if (!await dropBucketRow()) { await unpoint('fixed_cost_expenses', newId); await revertFixed(); throw new Error('linha não está no balde — recarregue') }
          await logMatchEvent(db, line, 'MATCH', { matched_table: 'fixed_cost_expenses', matched_id: newId, note, engine: ENGINE_BUCKET })
          learned = await learnFromMatch(db, line, { table: 'fixed_cost_expenses', id: newId, supplier_id: supplierId })
          if (!bulk) reported = await report(line, { invoice_code: 'FIXO', owner: sup.company }, { id: newId, item: label, supplier: sup.company, price: amt, payment_date: line.date })
          href = '/costs/fixed/' + supplierId
          await fixRow(line, 'assign', 'A ATRIBUIR', 'FIXO', 'FIXO ' + (sup.company || '') + ' · ' + lineLabel)
        } else if (dest === 'SPLIT') {
          const parts = Array.isArray(b.parts) ? b.parts : []
          if (parts.length < 2 || parts.length > 10) throw new Error('DIVIDIR pede de 2 a 10 partes')
          const sum = parts.reduce((a: number, x: any) => a + num(x.amount), 0)
          if (parts.some((x: any) => !(num(x.amount) > 0)) || Math.abs(sum - amt) >= 0.011) throw new Error('as partes têm que somar exatamente o valor da linha')
          const invCache = new Map<string, any>()
          for (const x of parts) {
            if (x.dest === 'CAR') { const { data: inv } = await db.from('invoices').select('id, invoice_code, ride_id, stage, hiring_date, origin').eq('id', String(x.invoice_id || '')).maybeSingle(); if (!inv || isQuote(inv) || inv.origin === BUCKET_ORIGIN) throw new Error('invoice de destino inválida numa parte'); if ((stageOf(inv) === 'DONE' || stageOf(inv) === 'LOST') && !x.force_closed) throw new Error('invoice fechada numa parte — confirme «reabre o período»'); invCache.set(inv.id, inv) }
            else if (!['STOCK', 'SUPPLIES'].includes(String(x.dest))) throw new Error('parte só pode ir pra CARRO, ESTOQUE ou SUPPLIES (FIXO é ação da linha inteira — revisão C7: custo fixo não tem purchase_group)')
          }
          const members: { table: string; id: string }[] = []
          const undoParts = async () => { for (const m of members) await (db.from(m.table) as any).delete().eq('id', m.id).eq(m.table === 'fixed_cost_expenses' ? 'bank_transaction_id' : 'purchase_group', line.id) }
          try {
            for (const x of parts) {
              const pl = String(x.item || '').trim() || label
              const pa = Math.round(num(x.amount) * 100) / 100
              if (x.dest === 'CAR') {
                const { data: c, error } = await db.from('invoice_expenses').insert({ invoice_id: String(x.invoice_id), item: mark(pl, MARKER_ASSIGNED), supplier: supplier.slice(0, 120), price: pa, quantity: 1, tax: 0, extra: 0, item_discount: 0, expense_date: line.date, payment_date: line.date, paid_from: 'GZ28US', paid_to: 'GZ28US', payment_method: 'BANK ACCOUNT', source: 'GZ28US', purchase_group: line.id, export_status: 'FRESH', picked_up: false, receipt_proves_payment: false, nature }).select('id').single()
                if (error || !c) throw new Error('invoice_expenses: ' + (error?.message || 'insert falhou')); members.push({ table: 'invoice_expenses', id: c.id })
              } else if (x.dest === 'STOCK' || x.dest === 'SUPPLIES') {
                const table = x.dest === 'STOCK' ? 'inventory' : 'inputs'
                const category = x.dest === 'STOCK' ? 'STOCK' : (INPUT_CATEGORIES.includes(String(x.category)) ? String(x.category) : 'CONSUMPTION')
                const ins: any = { description: mark(pl, MARKER_ASSIGNED), category, quantity: 1, unit_price: pa, supplier: supplier.slice(0, 120), purchase_date: line.date, payment_date: line.date, paid_from: 'GZ28US', paid_to: HOUSE_PAYER, payment_method: 'BANK ACCOUNT', source: 'GZ28US', purchase_group: line.id, picked_up: false, nature }
                if (x.dest === 'STOCK') { ins.source_type = 'PURCHASED'; ins.part_id = null }
                const { data: c, error } = await (db.from(table) as any).insert(ins).select('id').single()
                if (error || !c) throw new Error(table + ': ' + (error?.message || 'insert falhou')); members.push({ table, id: c.id })
              } else {
                const { data: c, error } = await db.from('fixed_cost_expenses').insert({ supplier_id: String(x.supplier_id), type: 'SINGLE', description: mark(pl, MARKER_ASSIGNED), amount: pa, source: 'GZ28US', expense_date: line.date, payment_date: line.date, paid_from: 'GZ28US', paid_to: HOUSE_PAYER, payment_method: 'BANK ACCOUNT', bank_transaction_id: line.id }).select('id').single()
                if (error || !c) throw new Error('fixed_cost_expenses: ' + (error?.message || 'insert falhou')); members.push({ table: 'fixed_cost_expenses', id: c.id })
              }
            }
            const note = 'ATRIBUÍDA · DIVIDIDA em ' + parts.length + ' · ' + label
            if (!await repoint('purchase_group', String(line.id), note)) throw new Error('linha do banco já decidida — recarregue')
            if (!await dropBucketRow()) { await unpoint('purchase_group', String(line.id)); throw new Error('linha não está no balde — recarregue') }
            await logMatchEvent(db, line, 'MATCH', { matched_table: 'purchase_group', matched_id: String(line.id), note, engine: ENGINE_BUCKET, members })
            await fixRow(line, 'assign', 'A ATRIBUIR', 'SPLIT ' + parts.length, 'DIVIDIR ' + parts.length + ' · ' + lineLabel)
          } catch (e) { await undoParts(); throw e }
          newId = String(line.id)
        } else throw new Error('destino inválido')
        return { dest, row_id: newId, href, learned, reported }
      }

      if (action === 'assign_bulk') {
        const ids = (Array.isArray(body.ids) ? body.ids : []).map((x: any) => String(x)).filter(Boolean).slice(0, 400)
        let n = 0; const errors: string[] = []
        for (const id of ids) { try { await doAssign({ ...body, bank_id: id, ids: undefined }, true); n++ } catch (e) { errors.push(id.slice(0, 8) + ': ' + String((e as Error).message || e).slice(0, 120)) } }
        return NextResponse.json({ ok: true, n, errors })
      }
      if (action === 'assign') {
        const r = await doAssign(body, false)
        return NextResponse.json({ ok: true, ...r })
      }
      // DESATRIBUIR (nível 1): a atribuição volta; o dinheiro continua lançado no balde.
      const line = await bucketLine(body)
      if (line.match_status !== 'MATCHED' || line.match_engine !== ENGINE_BUCKET || !line.reviewed_at) throw new Error('linha não está atribuída — recarregue')
      const reach = await bucketReach(db, line, bucketId)
      const dirty = reach.filter(r => !/Bank Link/.test(r.text))
      if (dirty.length) throw new Error('parte editada por gente — desfaça na invoice (' + [...new Set(dirty.map(r => r.table))].join(', ') + ')')
      const changed: string[] = []
      const bf: any[] = Array.isArray(line.backfill) ? line.backfill : []
      const carEntry = bf.find((x: any) => x.t === 'invoice_expenses' && x.f === 'invoice_id')
      let supplierBack = ''
      if (line.matched_table === 'invoice_expenses' && carEntry) {
        const { data: cur } = await db.from('invoice_expenses').select('id, item, supplier').eq('id', carEntry.id).maybeSingle()
        const clean = String(cur?.item || '').replace(MARKER_ASSIGNED, '').trim()
        const { data: r } = await db.from('invoice_expenses').update({ invoice_id: bucketId, item: mark(clean, MARKER_BUCKET), order_number: null, updated_at: nowIso() }).eq('id', carEntry.id).eq('invoice_id', carEntry.v).select('id')
        if (!r || !r.length) throw new Error('a linha já mudou de carro — desfaça lá')
        // PESCA desfeita: a linha do balde não é pedido vivo — solta o elo com o STREAM.
        await db.from('part_stream_items').delete().eq('source_table', 'invoice_expenses').eq('source_id', carEntry.id).then(() => undefined, () => undefined)
        supplierBack = cur?.supplier || ''
        changed.push('voltou pro balde')
        const { data: ok } = await db.from('bank_transactions').update({ reviewed_at: null, match_batch: null, backfill: null, matched_note: ('A ATRIBUIR (devolvida) · ' + supplierBack).slice(0, 150) }).eq('id', line.id).eq('matched_table', 'invoice_expenses').eq('matched_id', carEntry.id).not('reviewed_at', 'is', null).select('id')
        if (!ok || !ok.length) { await db.from('invoice_expenses').update({ invoice_id: carEntry.v, item: cur?.item || null }).eq('id', carEntry.id).eq('invoice_id', bucketId); throw new Error('linha do banco já decidida — recarregue') }
        await logMatchEvent(db, line, 'MATCH', { matched_table: 'invoice_expenses', matched_id: carEntry.id, note: 'DESATRIBUÍDA · ' + supplierBack, engine: ENGINE_BUCKET })
      } else {
        // ESTOQUE/SUPPLIES/FIXO/DIVIDIDA: nasce uma linha nova no balde, o ponteiro
        // volta pra ela, e os destinos (marcador + elo) morrem; adotada volta pelo backfill.
        // «CONFIRM FIRST» (Márcio, 04/10/2026 — «Yes, list them first»): antes de escrever qualquer coisa, a lista dos destinos
        // «atribuída · Bank Link» que este DESATRIBUIR apaga (espelho dos 5 deletes abaixo, com o revert do custo fixo adotado
        // já contado). Sem o sim da tela (a mesma lista de volta) só pergunta; com o sim, cada delete é limitado aos ids mostrados.
        const victims: UnmatchVictim[] = []
        {
          const n2 = (x: unknown) => Math.round((Number(x) || 0) * 100) / 100
          const pv = (table: string, r: any, label: unknown, amount: number, where: string) => victims.push({ key: table + ':' + r.id, table, id: String(r.id), label: String(label || '—').slice(0, 160), amount, where })
          const rd = async (table: string, f: (q: any) => any): Promise<any[]> => { const { data, error } = await f((db.from(table) as any).select('*')); if (error) throw new Error('prévia do DESATRIBUIR · ' + table + ': ' + error.message); return data || [] }
          const tag = '%' + MARKER_ASSIGNED + '%'
          for (const r of await rd('inputs', q => q.eq('purchase_group', line.id).ilike('description', tag))) pv('inputs', r, r.description, n2((Number(r.unit_price) || 0) * (Number(r.quantity) || 1)), 'Supplies' + (r.category ? ' · ' + r.category : ''))
          for (const r of await rd('inventory', q => q.eq('purchase_group', line.id).ilike('description', tag))) pv('inventory', r, r.description, n2((Number(r.unit_price) || 0) * (Number(r.quantity) || 1)), 'Stock')
          const parts = await rd('invoice_expenses', q => q.eq('purchase_group', line.id).ilike('item', tag).neq('invoice_id', bucketId))
          if (parts.length) {
            const { data: invs } = await db.from('invoices').select('id, invoice_code').in('id', [...new Set(parts.map((r: any) => String(r.invoice_id)))])
            const code = new Map<string, string>((invs || []).map((i: any) => [String(i.id), String(i.invoice_code || '')]))
            for (const r of parts) pv('invoice_expenses', r, [r.supplier, r.item].filter(Boolean).join(' · '), n2((Number(r.price) || 0) * (Number(r.quantity) || 1) + (Number(r.tax) || 0) + (Number(r.extra) || 0)), code.get(String(r.invoice_id)) || 'invoice')
          }
          for (const r of await rd('fixed_cost_expenses', q => q.eq('bank_transaction_id', line.id).ilike('description', tag))) {
            // O backfill do custo fixo volta ANTES do delete (a adotada solta o elo / recupera a descrição): conta o estado depois.
            const depois = (f: string) => { let v = r[f]; for (const x of bf) if (x.t === 'fixed_cost_expenses' && String(x.id) === String(r.id) && x.f === f && x.v != null && v != null && String(v) === String(x.v)) v = x.o ?? null; return v }
            if (String(depois('bank_transaction_id') ?? '') === String(line.id) && String(depois('description') ?? '').toLowerCase().includes(MARKER_ASSIGNED.toLowerCase())) pv('fixed_cost_expenses', r, r.description, n2(r.amount), 'Fixed cost')
          }
          for (const r of await rd('staff_expenses', q => q.eq('payment_reference', 'bank:' + line.id).eq('origin', 'PERSONAL').ilike('description', tag))) pv('staff_expenses', r, r.description, n2(r.amount), 'Season / staff · PERSONAL')
        }
        if (victims.length && !mesmaLista(body.confirm_delete, victims)) return pedeConfirmacao(victims, chavesDe(victims), { acao: 'DESATRIBUIR', nota: 'A compra volta pro balde em UMA linha — o dinheiro continua lançado.' })
        const only = (q: any, table: string) => { const ids = victims.filter(v => v.table === table).map(v => v.id); return q.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']) }
        const made = await createBucketRow(db, line, dir)
        supplierBack = made.supplier
        const { data: ok } = await db.from('bank_transactions').update({ matched_table: 'invoice_expenses', matched_id: made.id, reviewed_at: null, match_batch: null, backfill: null, matched_note: ('A ATRIBUIR (devolvida) · ' + made.supplier).slice(0, 150) })
          .eq('id', line.id).eq('match_status', 'MATCHED').eq('matched_table', line.matched_table).eq('matched_id', line.matched_id).not('reviewed_at', 'is', null).select('id')
        if (!ok || !ok.length) { await db.from('invoice_expenses').delete().eq('id', made.id).eq('invoice_id', bucketId); throw new Error('linha do banco já decidida — recarregue') }
        for (const x of bf) { if (x.t === 'fixed_cost_expenses') { const q1: any = db.from('fixed_cost_expenses'); const { data: r } = await q1.update({ [x.f]: x.o ?? null }).eq('id', x.id).eq(x.f, x.v).select('id'); if (r && r.length) changed.push(x.f + '→' + (x.o ?? 'null')) } }
        const del = async (table: string, col: string, f: (q: any) => any, msg: string) => { const q0: any = (db.from(table) as any).delete().eq('purchase_group', line.id).ilike(col, '%' + MARKER_ASSIGNED + '%'); const { data: r } = await only(f(q0), table).select('id'); if (r && r.length) changed.push(msg + (r.length > 1 ? ' ×' + r.length : '')) }
        await del('inputs', 'description', q => q, 'insumo apagado'); await del('inventory', 'description', q => q, 'estoque apagado'); await del('invoice_expenses', 'item', q => q.neq('invoice_id', bucketId), 'parte apagada')
        { const { data: r } = await only(db.from('fixed_cost_expenses').delete().eq('bank_transaction_id', line.id).ilike('description', '%' + MARKER_ASSIGNED + '%'), 'fixed_cost_expenses').select('id'); if (r && r.length) changed.push('custo fixo apagado') }
        { const { data: r } = await only(db.from('staff_expenses').delete().eq('payment_reference', 'bank:' + line.id).eq('origin', 'PERSONAL').ilike('description', '%' + MARKER_ASSIGNED + '%'), 'staff_expenses').select('id'); if (r && r.length) changed.push('despesa pessoal apagada') }
        await logMatchEvent(db, line, 'MATCH', { matched_table: 'invoice_expenses', matched_id: made.id, note: 'DESATRIBUÍDA · ' + made.supplier, engine: ENGINE_BUCKET })
      }
      await fixRow(line, 'unassign', String(line.matched_table), 'A ATRIBUIR', ('DESATRIBUIR · ' + line.date + ' · ' + (line.merchant || line.name || '') + (changed.length ? ' → ' + changed.join(', ') : '')))
      return NextResponse.json({ ok: true, changed })
    }
    // TRIAGEM POR FAMÍLIA (João, 25/ago): EXPLAIN em massa — NEW → QUEUED (TO
    // BOOK) com a nota da família. Guarda NEW+não-pendente no WHERE: linha já
    // decidida ou pendente não é tocada. Reverter: unqueue (abaixo).
    if (action === 'bulk_explain') {
      const ids = (Array.isArray(body.ids) ? body.ids : []).map((x: any) => String(x)).filter(Boolean).slice(0, 800)
      const note = String(body.note || '').trim().slice(0, 120)
      if (!ids.length || !note) return NextResponse.json({ error: 'ids e note obrigatórios' }, { status: 400 })
      const { data, error } = await db.from('bank_transactions').update({ match_status: 'QUEUED', matched_note: 'TRIAGEM · ' + note, matched_table: null, matched_id: null }).in('id', ids).eq('match_status', 'NEW').eq('pending', false).select('id, date, name, merchant, amount')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      for (const r of data || []) await logMatchEvent(db, r, 'QUEUE', { note: 'TRIAGEM · ' + note })
      await db.from('data_fixes').insert({
        check_key: 'bank-reconcile', table_name: 'bank_transactions', row_id: ids[0], field: 'match_status',
        old_value: 'NEW', new_value: 'QUEUED', label: ('TRIAGEM · ' + note + ' · ' + (data || []).length + ' linhas').slice(0, 200),
      }).then(() => undefined, () => undefined)
      return NextResponse.json({ ok: true, n: (data || []).length })
    }
    if (action === 'unqueue') {
      const bankId2 = String(body.bank_id || '')
      if (!bankId2) return NextResponse.json({ error: 'bank_id required' }, { status: 400 })
      const { data, error } = await db.from('bank_transactions').update({ match_status: 'NEW', matched_note: null }).eq('id', bankId2).eq('match_status', 'QUEUED').select('id, date, name, merchant, amount')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      if (!data || !data.length) return NextResponse.json({ error: 'linha não está em TO BOOK — recarregue' }, { status: 409 })
      await logMatchEvent(db, data[0], 'UNQUEUE', {})
      return NextResponse.json({ ok: true })
    }
    // RESTAURAR DIÁRIO (31/ago, pós-reset do Márcio): reencena o ESTADO FINAL
    // de cada linha NEW a partir do bank_match_log — MATCH refaz o casamento
    // (com backfill) se o alvo ainda existe; TRANSFER/IGNORE/QUEUE reescrevem o
    // status. UNMATCH/UNQUEUE como último registro = linha fica NEW mesmo.
    // Idempotente: rodar duas vezes não muda nada.
    if (action === 'restore_log') {
      const { error: probeL } = await db.from('bank_match_log').select('id').limit(1)
      if (probeL) return NextResponse.json({ error: 'rode MIGRATION_bank_match_log.sql antes: ' + probeL.message, needs_migration: true }, { status: 409 })
      const logs = await fetchAll(db, 'bank_match_log', '*', (q: any) => q.order('at', { ascending: false }))
      const latest = new Map<string, any>()
      for (const r of logs) if (!latest.has(r.bank_id)) latest.set(r.bank_id, r)
      const lines2 = await fetchAll(db, 'bank_transactions', '*', (q: any) => q.eq('match_status', 'NEW'))
      let matched = 0, statused = 0, gone = 0, errors2 = 0
      let mixedPool: Pool | null = null   // o pool (saídas e entradas livres), lido uma vez e só se houver misto a restaurar (o writeMatch confere o resto)
      for (const l of lines2) {
        const r = latest.get(String(l.id)); if (!r) continue
        try {
          if (r.action === 'MATCH' && r.matched_table && r.matched_id) {
            if (!['purchase_group', 'kit_group', 'expense_group', MIXED_GROUP].includes(r.matched_table)) {
              const { data: tgt } = await (db.from(r.matched_table) as any).select('id').eq('id', r.matched_id).maybeSingle()
              if (!tgt) { gone++; continue }
            }
            // Linha do balde ATRIBUÍDA volta atribuída (reviewed_at = quando foi) — senão fica presa em A CONFERIR sem ação (revisão 23).
            const attributed = r.engine === ENGINE_BUCKET && /^ATRIBUÍDA/.test(String(r.note || ''))
            // `members` é JSON `[{table,id}]` GRAVADO no diário, com NOME DE TABELA
            // DENTRO, e é a única coisa que diz em quais linhas repor a data de
            // pagamento — o writeMatch faz db.from(<table do JSON>) com ele. A
            // migration da onda 2 reescreve a COLUNA matched_table do diário e NÃO
            // toca neste JSON. Medido pela REST na noite de 11/set/2026, antes dos renames:
            // 1.253 registros, 28 com members, 2 deles com 'goods' dentro (8
            // entradas) — e esses 2 são justamente o ÚLTIMO registro da sua linha do
            // banco, que é o que este laço reencena. tabelaAtual() traduz na LEITURA,
            // como writeUnmatch já faz com bank_transactions.backfill; idempotente, e
            // o MATCH que o restore grava de volta já sai com o nome de hoje.
            const members = (Array.isArray(r.members) ? r.members : []).map((m: any) => ({ ...m, table: tabelaAtual(m?.table) }))
            // CASAMENTO MISTO (BL 1.6.0): membro não tem índice único — cada um tem de ser candidato livre do pool AGORA (a régua do match_mixed:
            // livre de linha viva, não GZ28BR, não futura, estoque comprado, invoice real); senão o alvo sumiu ou foi tomado e a linha fica NEW.
            // O elo da folha volta junto (guardado pelo elo vazio, no `pre`): sem ele o CASAR COM AJUSTE de outra linha oferecia a passagem.
            const pre: Backfill[] = [], relinked: string[] = []
            const unlink = async () => { for (const id of relinked) await db.from('staff_expenses').update({ bank_transaction_id: null }).eq('id', id).eq('bank_transaction_id', l.id) }
            // MISTO COM SINAL (BL 1.6.1): a régua do match_mixed inteira — tabela de mixable(), 2 a 10 sem repetido, cada membro livre em
            // UM dos dois pools, pelo menos um do lado da linha e o LÍQUIDO (mixedNet: do lado da linha soma, do oposto desconta) batendo
            // com |valor da linha|. Qualquer falha = o diário não vale mais pra esta linha — fica NEW, como alvo sumido.
            if (r.matched_table === MIXED_GROUP) {
              if (!mixedPool) mixedPool = await candidatePool(db)
              const mkeys = members.map((m: any) => m.table + ':' + String(m?.id || ''))
              const shapeOk = members.length >= 2 && members.length <= 10 && new Set(mkeys).size === mkeys.length && Math.abs(num(l.amount)) >= 0.005 && members.every((m: any) => m.table && m.id && mixable(m.table))
              const fp = shapeOk ? mixedFromPool(mixedPool, num(l.amount), members.map((m: any) => ({ table: m.table, id: String(m.id) }))) : null
              // Líquido que deixou de bater NÃO derruba o restauro (cético, 13/set): o casamento volta e o «VALOR MUDOU» do
              // ?autobook=1 acusa a diferença, como já faz no casamento simples. Largar a linha NEW deixava a regra do motor
              // lançá-la de novo — gasto em dobro. Só não volta sem registro do lado da linha.
              if (!fp || fp.missing.length || fp.both.length || !fp.net.onSide || !(fp.net.plus > 0.005)) { gone++; continue }
              for (const m of members.filter((x: any) => x.table === 'staff_expenses')) {
                const { data: ok, error } = await db.from('staff_expenses').update({ bank_transaction_id: l.id }).eq('id', m.id).is('bank_transaction_id', null).select('id')
                if (error || !ok || !ok.length) { await unlink(); throw new Error('elo da folha') }
                relinked.push(String(m.id))
                pre.push({ t: 'staff_expenses', id: String(m.id), f: 'bank_transaction_id', v: String(l.id), o: null })
              }
            }
            try { await writeMatch(db, l, { table: r.matched_table, id: r.matched_id, members }, { matched_note: r.note || null, match_engine: r.engine || null, match_batch: attributed ? null : (r.batch || null), reviewed_at: attributed || r.matched_table === MIXED_GROUP ? r.at : null }, pre) }
            catch (e) {
              // Só devolve o elo se o misto NÃO pegou com estes membros; releitura que falha não prova nada — nada é revertido às cegas.
              if (relinked.length) {
                const { data: now1, error: nErr } = await db.from('bank_transactions').select('match_status, matched_table, matched_id, matched_members').eq('id', l.id).maybeSingle()
                const want = new Set(members.map((m: any) => m.table + ':' + m.id)), got = mixedMembers(now1).map(m => m.table + ':' + m.id)
                if (!nErr && !(now1 && now1.match_status === 'MATCHED' && now1.matched_table === MIXED_GROUP && got.length === want.size && got.every(k => want.has(k)))) await unlink()
              }
              throw e
            }
            matched++
          } else if (['TRANSFER', 'IGNORE', 'QUEUE'].includes(r.action)) {
            const st = r.action === 'QUEUE' ? 'QUEUED' : r.action === 'IGNORE' ? 'IGNORED' : 'TRANSFER'
            await writeStatus(db, l, st, { note: r.note || null, engine: r.engine || null, batch: r.batch || null })
            statused++
          }
        } catch { errors2++ }
      }
      await db.from('data_fixes').insert({
        check_key: 'bank-reconcile', table_name: 'bank_transactions', row_id: 'restore_log', field: 'match_status',
        old_value: 'NEW', new_value: 'RESTORED', label: `RESTAURAR DIÁRIO · ${matched} casadas · ${statused} status · ${gone} alvos sumidos · ${errors2} erros`.slice(0, 200),
      }).then(() => undefined, () => undefined)
      return NextResponse.json({ ok: true, matched, statused, gone, errors: errors2 })
    }
    if (action === 'undo_batch') {
      const batch = String(body.batch || '')
      if (!batch) return NextResponse.json({ error: 'batch required' }, { status: 400 })
      // Rodada ainda VIVA não se desfaz (a próxima fatia recasaria em silêncio).
      const { data: runRow } = await db.from('bank_auto_runs').select('status').eq('id', batch).maybeSingle().then((x: any) => x, () => ({ data: null }))
      if (runRow && runRow.status === 'RUNNING') return NextResponse.json({ error: 'rodada em andamento — espere terminar (ou 15 min) antes de desfazer' }, { status: 409 })
      // Fase B: lotes de centenas de linhas — desfaz em fatias de 200 (o card repete enquanto remaining > 0).
      const { data: rows, error } = await db.from('bank_transactions').select('id, date, amount, name, merchant, match_status, matched_table, matched_id, match_engine, match_rule, backfill, reviewed_at, match_batch').eq('match_batch', batch).in('match_status', ['MATCHED', 'TRANSFER', 'IGNORED']).order('date').limit(200)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      const { count: totalInBatch } = await db.from('bank_transactions').select('id', { count: 'exact', head: true }).eq('match_batch', batch).in('match_status', ['MATCHED', 'TRANSFER', 'IGNORED'])
      // «CONFIRM FIRST» (Márcio, 04/10/2026): sem o sim, a rota mostra o que a rodada INTEIRA apagaria (todas as fatias) e não
      // escreve nada. Com o sim (`confirm_delete: true`), cada fatia só apaga o que a prévia DELA lista (writeUnmatch · approved).
      let aprovados: Awaited<ReturnType<typeof previewUnmatchDeletes>>
      try {
        if (body.confirm_delete !== true) {
          const todas: any[] = []
          for (let from = 0; ; from += 1000) {
            const { data: pg, error: ePg } = await db.from('bank_transactions').select('id, match_status, matched_table, matched_id, match_engine, backfill').eq('match_batch', batch).eq('match_status', 'MATCHED').order('id').range(from, from + 999)
            if (ePg) return NextResponse.json({ error: ePg.message }, { status: 500 })
            todas.push(...(pg || [])); if (!pg || pg.length < 1000) break
          }
          const vs = [...(await previewUnmatchDeletes(db, todas)).values()].flat()
          if (vs.length) return pedeConfirmacao(vs, true)
        }
        // Sem o sim, NADA é apagado nesta fatia (lista vazia); sobra aparece na afirmação logo abaixo, nunca some sem ser vista.
        aprovados = body.confirm_delete === true ? await previewUnmatchDeletes(db, rows || []) : new Map()
      } catch (e) { return NextResponse.json({ error: String((e as Error).message || e).slice(0, 300) }, { status: 500 }) }
      let n = 0; const errors: string[] = []; const fixes: any[] = []; const undone: string[] = []
      for (const r of rows || []) {
        try {
          const changed: string[] = []; await writeUnmatch(db, r, changed, { unlearn: false, refuse: false, approved: aprovados.get(String(r.id)) || [] }); n++; undone.push(String(r.id))   // DESFAZER LOTE é rollback, não juízo: sem memória de recusa
          await logMatchEvent(db, r, 'UNMATCH', { batch })
          fixes.push({ check_key: 'bank-auto', table_name: 'bank_transactions', row_id: r.id, field: 'match_status', old_value: r.match_status, new_value: 'NEW', label: (`DESFAZER LOTE · ${r.date} · ${r.merchant || r.name || ''} · ${num(r.amount)}` + (changed.length ? ' → ' + changed.join(', ') : '')).slice(0, 200) })
        } catch (e) { errors.push(`${r.date} ${r.merchant || r.name}: ` + String((e as Error).message || e)) }
      }
      // AFIRMA que nada criado pelo motor sobrou pendurado no lote (revisão #2) —
      // só nas linhas de fato desfeitas (as que falharam continuam casadas, de propósito).
      const ids = undone
      if (ids.length) {
        // Afirmação em blocos de 200 (revisão 22): erro de consulta é FALHA da afirmação, nunca «zero sobras».
        let left = 0, probeErr = 0
        const cnt = async (table: string, f: (q: any, chunk: string[]) => any) => { for (let i = 0; i < ids.length; i += 200) { const q0: any = db.from(table).select('id'); const { data, error: e2 } = await f(q0, ids.slice(i, i + 200)); if (e2) probeErr++; else left += (data || []).length } }
        await cnt('fixed_cost_expenses', (q, c) => q.in('bank_transaction_id', c).ilike('description', '%Bank Link)%').not('description', 'ilike', '%agendada)%'))
        await cnt('inputs', (q, c) => q.in('order_number', c.map((i: string) => ('bank:' + i).slice(0, 120))))
        try { const bId = await bucketInvoiceId(db); await cnt('invoice_expenses', (q, c) => q.in('purchase_group', c).eq('invoice_id', bId)); await cnt('inputs', (q, c) => q.in('purchase_group', c).ilike('description', '%Bank Link)%')); await cnt('inventory', (q, c) => q.in('purchase_group', c).ilike('description', '%Bank Link)%')) } catch { /* sem balde */ }
        if (left) errors.push(`sobrou lançamento criado pelo motor: ${left} linha(s) — veja o card «AUTO-LINK» no Data Checker`)
        if (probeErr) errors.push(`afirmação de sobras falhou em ${probeErr} consulta(s) — confira o card «AUTO-LINK» no Data Checker`)
      }
      for (let i = 0; i < fixes.length; i += 100) await db.from('data_fixes').insert(fixes.slice(i, i + 100)).then(() => undefined, () => undefined)
      const remaining = Math.max(0, (totalInBatch || 0) - n)
      return NextResponse.json({ ok: true, undone: n, errors, remaining, ...(body.confirm_delete === true ? { confirmed_delete: true } : {}) })
    }
    if (action === 'review_all') {
      // OK TODOS: só tarifas (FEE) — o que o motor EXACT casou passa linha a linha.
      const batch = body.batch ? String(body.batch) : null
      let q = db.from('bank_transactions').update({ reviewed_at: new Date().toISOString() }).eq('match_engine', 'FEE').eq('match_status', 'MATCHED').is('reviewed_at', null)
      if (batch) q = q.eq('match_batch', batch)
      const { data, error } = await q.select('id')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true, reviewed: (data || []).length })
    }

    // PURGE ÓRFÃO (Data Checker · card AUTO-BOOK): apaga lançamento criado pelo
    // motor (marcador obrigatório) que ficou sem linha casada apontando pra ele.
    if (action === 'purge_orphan') {
      const table = String(body.table || ''), rowId = String(body.row_id || '')
      if (!['fixed_cost_expenses', 'inputs', 'inventory', 'invoice_expenses', 'staff_expenses'].includes(table) || !rowId) return NextResponse.json({ error: 'table/row_id inválidos' }, { status: 400 })
      const { data: row } = await (db.from(table) as any).select('*').eq('id', rowId).maybeSingle()
      if (!row) return NextResponse.json({ error: 'linha não existe mais' }, { status: 404 })
      const marker = String(table === 'invoice_expenses' ? row.item : row.description || '')
      const bankRef = table === 'fixed_cost_expenses' ? String(row.bank_transaction_id || '') : table === 'staff_expenses' ? (String(row.payment_reference || '').startsWith('bank:') && row.origin === 'PERSONAL' ? String(row.payment_reference).slice(5) : '') : table === 'inputs' && String(row.order_number || '').startsWith('bank:') ? String(row.order_number || '').slice(5) : String(row.purchase_group || '')
      if (!bankRef || !/Bank Link\)/.test(marker)) return NextResponse.json({ error: 'não é lançamento do motor — nunca apago linha de gente' }, { status: 409 })
      if (table === 'invoice_expenses') { const bId = await bucketInvoiceId(db); if (row.invoice_id !== bId) return NextResponse.json({ error: 'linha de invoice fora do balde — nunca apago linha de gente' }, { status: 409 }) }
      // QUALQUER linha casada apontando (motor ou humano, por id ou por grupo) = não é órfão (revisão 19).
      const { data: ptr } = await db.from('bank_transactions').select('id').eq('match_status', 'MATCHED').or('and(matched_table.eq.' + table + ',matched_id.eq.' + rowId + ')' + (row.purchase_group ? ',and(matched_table.eq.purchase_group,matched_id.eq.' + String(row.purchase_group) + ')' : '')).limit(1)
      if (ptr && ptr.length) return NextResponse.json({ error: 'uma linha do banco ainda aponta pra este lançamento — não é órfão' }, { status: 409 })
      if ((await mixedLinesWith(db, table, rowId)).length) return NextResponse.json({ error: 'o lançamento é membro de um casamento MISTO vivo — não é órfão' }, { status: 409 })
      const { data: l } = await db.from('bank_transactions').select('match_status, matched_table, matched_id').eq('id', bankRef).maybeSingle()
      if (l && l.match_status === 'MATCHED' && ((l.matched_table === table && String(l.matched_id) === rowId) || (l.matched_table === 'purchase_group' && String(l.matched_id) === String(row.purchase_group || '')))) return NextResponse.json({ error: 'a linha do banco ainda aponta pra este lançamento — não é órfão' }, { status: 409 })
      const { error } = await (db.from(table) as any).delete().eq('id', rowId)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      await db.from('data_fixes').insert({ check_key: 'auto-book', table_name: table, row_id: rowId, field: 'DELETED', old_value: marker.slice(0, 180), new_value: null, label: ('ÓRFÃO do motor apagado · ' + marker).slice(0, 200) }).then(() => undefined, () => undefined)
      return NextResponse.json({ ok: true })
    }

    /* ── ações por linha ── */
    const bankId = String(body.bank_id || '')
    if (!bankId || !['match', 'transfer', 'ignore', 'explain', 'unmatch', 'review', 'rematch'].includes(action)) return NextResponse.json({ error: 'bad request' }, { status: 400 })
    const LINE_SEL = BSEL
    const { data: line, error: lineErr } = await db.from('bank_transactions').select(LINE_SEL).eq('id', bankId).maybeSingle()
    if (lineErr) return NextResponse.json({ error: lineErr.message, needs_migration: MIGRATION_RE.test(lineErr.message) }, { status: 500 })
    if (!line) return NextResponse.json({ error: 'bank line not found' }, { status: 404 })
    const label = `${line.date} · ${line.merchant || line.name || ''} · ${num(line.amount)}`
    let status = ''
    let learned: string | null = null
    const changed: string[] = []
    if (action === 'review') {
      if (line.match_engine === ENGINE_BUCKET) return NextResponse.json({ error: 'linha do balde se revisa atribuindo — use a fila A ATRIBUIR' }, { status: 409 })
      const { error } = await db.from('bank_transactions').update({ reviewed_at: new Date().toISOString() }).eq('id', bankId).in('match_status', ['MATCHED', 'TRANSFER', 'IGNORED'])
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true })
    }
    // Casa a linha com o candidato (table,row_id) re-derivado no servidor: cobre
    // linha do app já casada por outra linha do banco, valor alterado, sinal
    // trocado, item de grupo já casado. Decisão HUMANA ⇒ o motor APRENDE.
    const humanMatch = async (cur: any) => {
      if (cur.pending) throw new Error('linha ainda PENDING no banco — espere postar (o Plaid troca o id ao postar)')
      const table = String(body.table || ''), rowId = String(body.row_id || '')
      if (!table || !rowId) throw new Error('table/row_id required')
      const pool = await candidatePool(db)
      const arr = num(cur.amount) > 0 ? pool.out : pool.inn
      const cand = acharCandidato(arr, table, rowId)
      if (!cand || Math.abs(cand.amount - Math.abs(num(cur.amount))) >= 0.011) throw new Error('candidato não vale mais (já casado, valor mudou ou direção errada) — recarregue')
      // Data Checker autossuficiente: casamento por PROVA (valor exato + nome + linha única) vem com engine NAME — cai em A CONFERIR com DESFAZER, nota «AUTO ·».
      const autoMatch = body.engine === 'AUTO'
      // A máquina respeita o NÃO: par recusado (doubt_answered — inclusive o DESFAZER de um AUTO anterior) não casa sozinho.
      if (autoMatch) { const { data: daRow } = await db.from('bank_transactions').select('doubt_answered').eq('id', cur.id).maybeSingle(); if (rejectedOf(daRow || {}).has(cand.table + ':' + cand.id)) throw new Error('par recusado antes (NÃO É ESSE / DESFAZER) — não casa sozinho') }
      const { backfill } = await writeMatch(db, cur, cand, { matched_note: (autoMatch ? 'AUTO · Data Checker · ' : '') + (String(body.note || '') || (autoMatch ? 'valor exato + nome + linha única' : '')) || null, match_engine: autoMatch ? 'NAME' : null, /* BL 1.4.0: nasce visto (o DESFAZER mora no card verde) */ match_batch: null, match_rule: null, reviewed_at: new Date().toISOString() })
      for (const b of backfill) changed.push(`${b.t}.${b.f}=${b.v.slice(0, 10)}`)
      if (!autoMatch) learned = await learnFromMatch(db, cur, cand)   // máquina não ensina regra: aprender é decisão de gente
    }
    if (action === 'unmatch') {
      // «CONFIRM FIRST»: o que este DESFAZER apagaria — sem o sim da tela (a mesma lista de volta), só pergunta.
      const victims = (await previewUnmatchDeletes(db, [line])).get(String(line.id)) || []
      if (victims.length && !mesmaLista(body.confirm_delete, victims)) return pedeConfirmacao(victims, chavesDe(victims))
      await writeUnmatch(db, line, changed, { unlearn: true, refuse: true, approved: victims }); status = 'NEW'
      // Casamento entre livros / remessa: a remessa que esta linha provava volta a ARRIVED (lib/bankBrMatch.server.ts)
      if ([...CROSS_TABLES, 'intercompany_transfers', MIXED_GROUP].includes(String(line.matched_table))) await releaseCrossBook(db, String(line.id))
      await logMatchEvent(db, line, 'UNMATCH', {})
    } else if (action === 'rematch') {
      // TROCAR (Data Checker · DUPLA): desfaz o lançamento do motor e casa a linha
      // com o registro humano — um clique, com trilha dos dois passos.
      if (line.match_status !== 'MATCHED' || !['RULE', 'LEARN', 'FEE', ENGINE_BUCKET].includes(String(line.match_engine))) return NextResponse.json({ error: 'só linha casada pelo motor pode ser trocada' }, { status: 409 })
      if (line.match_engine === ENGINE_BUCKET && line.reviewed_at) return NextResponse.json({ error: 'linha já atribuída por gente — DESATRIBUIR primeiro' }, { status: 409 })
      // Valida o registro humano ANTES de desfazer o do motor (revisão do diff):
      // se o gêmeo não vale mais, nada é tocado.
      {
        const table = String(body.table || ''), rowId = String(body.row_id || '')
        const pool0 = await candidatePool(db)
        const arr0 = num(line.amount) > 0 ? pool0.out : pool0.inn
        const c0 = acharCandidato(arr0, table, rowId)
        if (!c0 || Math.abs(c0.amount - Math.abs(num(line.amount))) >= 0.011) return NextResponse.json({ error: 'registro humano não vale mais (já casado, valor mudou ou direção errada) — recarregue' }, { status: 409 })
      }
      // «CONFIRM FIRST»: o TROCAR desfaz o lançamento do motor — mostra o que sai antes de trocar.
      const victims = (await previewUnmatchDeletes(db, [line])).get(String(line.id)) || []
      if (victims.length && !mesmaLista(body.confirm_delete, victims)) return pedeConfirmacao(victims, chavesDe(victims))
      await writeUnmatch(db, line, changed, { unlearn: false, refuse: true, approved: victims })   // o lançamento do motor não era esse: a máquina não o refaz
      await logMatchEvent(db, line, 'UNMATCH', { note: 'REMATCH · troca por registro humano' })
      const { data: fresh } = await db.from('bank_transactions').select(LINE_SEL).eq('id', bankId).maybeSingle()
      await humanMatch(fresh || { ...line, match_status: 'NEW' })
      status = 'MATCHED'
    } else {
      // Toda decisão humana parte de NEW (revisão #9/#20): linha já casada precisa de DESFAZER antes.
      if (!['NEW', 'QUEUED'].includes(String(line.match_status))) return NextResponse.json({ error: 'linha do banco já decidida — recarregue' }, { status: 409 })
      if (action === 'match') {
        await humanMatch(line)
        status = 'MATCHED'
      } else {
        const st = action === 'transfer' ? 'TRANSFER' : action === 'ignore' ? 'IGNORED' : 'QUEUED'
        const note = action === 'transfer' ? String(body.note || 'transferência') : action === 'ignore' ? (String(body.note || '') || null) : (String(body.note || '').trim() || 'a lançar')
        await writeStatus(db, line, st, { note })
        status = st
      }
    }
    await db.from('data_fixes').insert({
      check_key: 'bank-reconcile', table_name: 'bank_transactions', row_id: bankId, field: 'match_status',
      old_value: line.match_status, new_value: status, label: (label + (changed.length ? ' → ' + changed.join(', ') : '') + (action === 'rematch' ? ' · REMATCH' : '')).slice(0, 200),
    }).then(() => undefined, () => undefined)
    return NextResponse.json({ ok: true, status, changed, learned })
  } catch (e) {
    const msg = String((e as Error).message || e)
    return NextResponse.json({ error: msg.slice(0, 300), needs_migration: MIGRATION_RE.test(msg) }, { status: /já decidida|mudou|recarregue|editada por gente|fechada|inválid|somar exatamente|pede de 2|parte só pode|não é órfão|recusado/.test(msg) ? 409 : 500 })
  }
}
