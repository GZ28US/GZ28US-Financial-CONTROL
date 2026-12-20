// AS ETAPAS DA INVOICE (Márcio, 19/12/2026) — a régua ÚNICA do app inteiro. Nenhum status é escrito: tudo sai dos fatos.
//   «o app tem que ser o mais automatizado possível, sem redundância; se existem as datas e elas definem os status,
//    são elas que definem os status»
//
// TRÊS EIXOS, independentes:
//   1. ETAPA (onde está o trabalho) — coluna GERADA `invoices.stage`, calculada pelo banco a partir das datas
//      (MIGRATION_etapas_da_invoice_A_1912.sql). Ninguém a escreve; para mudar a etapa, muda-se a data:
//        LOST_DATE → LOST · CONCLUSION DATE → DONE · ENTRY DATE → IN_PROGRESS · HIRING DATE → APPROVED · nenhuma → QUOTE
//      QUOTE = nunca contratada = sem HIRING DATE (o banco trava: carro não entra nem conclui sem HIRING DATE, e
//      contratada nunca perde a HIRING DATE). Quote não é dinheiro de ninguém.
//   2. CLIENTE (a receber) — calculado: grand total da invoice − incomes recebidos (paid_at).
//   3. NÓS (a pagar) — calculado: despesas da invoice que contam (lib/estorno.ts) e ainda não têm data de pagamento.
// CLOSED não é etapa nem botão: é a soma — DONE + cliente PAID + nós SETTLED + todo income datado. Falhou um, reabre sozinha.
//
// Antes (até 19/12/2026): is_quote, live_status (INCOMPLETE/ONLINE/CLOSED), feed_status e client_hiring_date — todos fora.

export const STAGES = ['QUOTE', 'APPROVED', 'IN_PROGRESS', 'DONE', 'LOST'] as const
export type InvoiceStage = (typeof STAGES)[number]

export type StageDates = {
  stage?: string | null
  hiring_date?: string | null
  entry_date?: string | null
  conclusion_date?: string | null
  lost_date?: string | null
}

const has = (d: unknown) => /^\d{4}-\d{2}-\d{2}/.test(String(d ?? ''))

// A MESMA expressão da coluna gerada — só para a tela de edição mostrar a etapa ANTES de salvar.
export function stageFromDates(d: StageDates): InvoiceStage {
  if (has(d.lost_date)) return 'LOST'
  if (has(d.conclusion_date)) return 'DONE'
  if (has(d.entry_date)) return 'IN_PROGRESS'
  if (has(d.hiring_date)) return 'APPROVED'
  return 'QUOTE'
}

// A etapa de uma linha lida do banco (prefere a coluna gerada; sem ela, a mesma conta pelas datas).
export function stageOf(inv: StageDates | null | undefined): InvoiceStage {
  if (!inv) return 'QUOTE'
  const s = String(inv.stage || '')
  return (STAGES as readonly string[]).includes(s) ? (s as InvoiceStage) : stageFromDates(inv)
}

// Quote = nunca contratada. Precisa de `hiring_date` no select.
export const isQuote = (inv: { hiring_date?: string | null } | null | undefined): boolean => !!inv && !has(inv.hiring_date)
export const isHired = (inv: { hiring_date?: string | null } | null | undefined): boolean => !!inv && has(inv.hiring_date)
// Trabalho em andamento (WIP): contratada e ainda não concluída nem perdida.
export const isWip = (inv: StageDates | null | undefined): boolean => { const s = stageOf(inv); return s === 'APPROVED' || s === 'IN_PROGRESS' }

export const STAGE_LABEL: Record<InvoiceStage, string> = {
  QUOTE: 'QUOTE', APPROVED: 'APPROVED', IN_PROGRESS: 'IN PROGRESS', DONE: 'DONE', LOST: 'LOST',
}
export const STAGE_HINT: Record<InvoiceStage, string> = {
  QUOTE: 'quote — no HIRING DATE yet',
  APPROVED: 'hired (HIRING DATE) — car not in yet',
  IN_PROGRESS: 'car in (ENTRY DATE) — being worked on',
  DONE: 'concluded (CONCLUSION DATE)',
  LOST: 'lost / cancelled (LOST DATE)',
}
export const STAGE_CLASS: Record<InvoiceStage, string> = {
  QUOTE: 'bg-purple-900 text-purple-200',
  APPROVED: 'bg-blue-900 text-blue-200',
  IN_PROGRESS: 'bg-amber-800 text-amber-100',
  DONE: 'bg-green-900 text-green-200',
  LOST: 'bg-gray-800 text-gray-400 line-through',
}

// O chip da etapa, igual em toda lista. DONE com DELIVERY DATE diz DELIVERED (o carro já foi devolvido).
export function stageBadge(inv: (StageDates & { delivery_date?: string | null }) | null | undefined): { stage: InvoiceStage; label: string; cls: string; hint: string } {
  const s = stageOf(inv)
  const delivered = s === 'DONE' && has(inv?.delivery_date)
  return { stage: s, label: delivered ? 'DONE · DELIVERED' : STAGE_LABEL[s], cls: STAGE_CLASS[s], hint: STAGE_HINT[s] }
}

// ── dinheiro ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ClientMoney = 'TO_RECEIVE' | 'PAID' | 'CREDIT'
export type OurMoney = 'TO_PAY' | 'SETTLED'
const r2 = (n: number) => Math.round(n * 100) / 100

// grand = total da invoice; received = Σ incomes com paid_at.
export function clientMoney(grand: number, received: number): { status: ClientMoney; amount: number } {
  const open = r2(grand - received)
  if (open > 0.009) return { status: 'TO_RECEIVE', amount: open }
  if (open < -0.009) return { status: 'CREDIT', amount: -open }
  return { status: 'PAID', amount: 0 }
}
// unpaid = Σ despesas da invoice que contam e não têm data de pagamento.
export function ourMoney(unpaid: number): { status: OurMoney; amount: number } {
  const u = r2(unpaid)
  return u > 0.009 ? { status: 'TO_PAY', amount: u } : { status: 'SETTLED', amount: 0 }
}
export const CLIENT_MONEY_LABEL: Record<ClientMoney, string> = { TO_RECEIVE: 'TO RECEIVE', PAID: 'PAID', CREDIT: 'CREDIT' }
export const CLIENT_MONEY_CLASS: Record<ClientMoney, string> = { TO_RECEIVE: 'bg-red-900 text-red-200', PAID: 'bg-green-900 text-green-200', CREDIT: 'bg-cyan-900 text-cyan-200' }
export const OUR_MONEY_LABEL: Record<OurMoney, string> = { TO_PAY: 'TO PAY', SETTLED: 'SETTLED' }
export const OUR_MONEY_CLASS: Record<OurMoney, string> = { TO_PAY: 'bg-orange-900 text-orange-200', SETTLED: 'bg-green-900 text-green-200' }

// CLOSED = consequência: concluída, cliente quitado, nós quitados, todo income com data.
export function isClosed(stage: InvoiceStage, client: ClientMoney, ours: OurMoney, allIncomesDated: boolean): boolean {
  return stage === 'DONE' && client !== 'TO_RECEIVE' && ours === 'SETTLED' && allIncomesDated
}
