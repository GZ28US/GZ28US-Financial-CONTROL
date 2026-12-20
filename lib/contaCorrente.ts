// ════════════════════════════════════════════════════════════════════════════
// lib/contaCorrente.ts · 19/12/2026 — OS TIPOS DAS 5 CONTAS-CORRENTES (módulo NEUTRO: a rota devolve, as telas leem)
//
// O motor mora em lib/contaCorrente.server.ts (servidor, chave de serviço). Aqui só o formato do que ele devolve e as palavras de
// cada natureza, para o extrato (/staff/book/[code]), o Balanço, o LEDGERS e o Data Checker falarem a MESMA língua.
// Nada aqui calcula saldo: a tela que somar por conta própria volta a ter dois motores (regra do guardião).

import type { MemberCode, PartnerRelation } from '@/lib/partners'

// AS QUATRO NATUREZAS (Márcio, 19/12/2026 — modelo da auditoria): cada movimento é de UMA, e o Balanço tem uma linha por natureza.
export type Nature = 'CONTA_CORRENTE' | 'EMPRESTIMO' | 'REMUNERACAO' | 'CAPITAL'
export const NATURES: Nature[] = ['CONTA_CORRENTE', 'EMPRESTIMO', 'REMUNERACAO', 'CAPITAL']
export const NATURE_LABEL: Record<Nature, string> = {
  CONTA_CORRENTE: 'Current account',
  EMPRESTIMO: 'Loan',
  REMUNERACAO: 'Pay payable',
  CAPITAL: 'Capital',
}
export const NATURE_HINT: Record<Nature, string> = {
  CONTA_CORRENTE: 'PAID BY / PAID FOR / RECEIVED BY the member — reimbursements and advances (and, for GZ28BR, the BR↔US flow)',
  EMPRESTIMO: 'financing rows with this partner_code: disbursements and principal payments (interest is a company cost)',
  REMUNERACAO: 'MONTHLY / WEEKLY / DAILY pay in the member’s season, past due and unpaid',
  CAPITAL: 'capital_events only (member = code) — equity, NOT part of what the company owes',
}

/** CREDIT = a GZ28US passa a dever mais ao membro; DEBIT = o membro passa a dever mais; INFO = dele com dele (não mexe no saldo). */
export type CcSide = 'CREDIT' | 'DEBIT' | 'INFO'
export type CcMove = {
  key: string
  origin: { app: 'US' | 'BR'; table: string; id: string }
  date: string | null                  // a DATA DO DINHEIRO (payment_date / paid_at / event_date), YYYY-MM-DD no fuso do app
  usd: number
  brl: number | null
  nature: Nature
  side: CcSide
  description: string
  invoiceCode: string | null
  counterparty: string | null          // derivada (quem pagou / quem recebeu) — nunca copiada para outra linha
  book: string | null                  // GZ28BR | GZ28LEGACY (só na conta GZ28BR)
  href: string | null; external: boolean
  receipt: boolean
  flags: string[]
  running: number | null               // saldo corrido (naturezas de dívida); CAPITAL e INFO não andam o saldo
}
export type NatureTotal = { credit: number; debit: number; net: number; n: number }
export type GuardHit = { level: 'RED' | 'YELLOW'; rule: string; label: string; usd?: number | null; href?: string | null; external?: boolean }
export type CcLeftOut = { key: string; app: 'US' | 'BR'; table: string; id: string; label: string; usd: number | null; brl: number | null; reason: string; href: string | null; external: boolean }
export type CcAccount = {
  member: MemberCode
  title: string
  who: string
  relation: PartnerRelation | 'AFFILIATE'
  moves: CcMove[]                       // do mais antigo para o mais novo (o saldo corrido lê nesta ordem)
  totals: Record<Nature, NatureTotal>
  balance: number                       // CONTA_CORRENTE + EMPRESTIMO + REMUNERACAO: > 0 a GZ28US deve ao membro; < 0 o membro deve
  capital: number                       // CAPITAL líquido (patrimônio — fora do saldo devido)
  byBook: Record<string, { brOwes: number; usOwes: number; n: number; balance: number }> | null
  leftOut: CcLeftOut[]
  error: string | null                  // leitura que falhou: o saldo NÃO é confiável (nunca um número menor calado)
  seal: 'TRUSTED' | 'NOT_TRUSTED'
  guardian: GuardHit[]
}
// A amarração do Balanço (regra RED do guardião): cada natureza, somada nas 5 contas, contra a linha que o Balanço lê do dataset.
export type BalanceTie = { line: string; engine: number; balance: number; diff: number; ok: boolean }
export type CcPayload = {
  ok: true
  generatedAt: string
  accounts: CcAccount[]
  global: GuardHit[]                    // RED/YELLOW que não são de um membro só (ledger fora, livro desconhecido, amarração)
  ties: BalanceTie[]
  ledger: { brOwesUs: number; byBook: Record<string, { brOwes: number; usOwes: number; n: number }>; byKind: Record<string, { brOwes: number; usOwes: number; n: number }>; looseEnds: Record<string, number>; leftOut: number; fx: { missingDays: string[]; failure: string | null } } | null
}

export const sealLabel = (s: CcAccount['seal']) => (s === 'TRUSTED' ? 'TRUSTED' : 'NOT TRUSTED')
/** Quem deve a quem, em palavras (positivo = a GZ28US deve ao membro). */
export function owesText(member: string, balance: number, usd: (v: number) => string): string {
  if (Math.abs(balance) < 0.005) return `even — nobody owes`
  return balance > 0 ? `GZ28US owes ${member} ${usd(balance)}` : `${member} owes GZ28US ${usd(-balance)}`
}
