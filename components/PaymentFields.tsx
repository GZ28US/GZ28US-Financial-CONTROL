'use client'

import DatePicker from '@/components/DatePicker'
import { PAYER_RULE, HOUSE_PAYER, hiddenPayers, type PayerMode, type PayerTable } from '@/lib/payerRule'
import { isBR } from '@/lib/books'
import { PARTNERS, PARTNER_CODES } from '@/lib/partners'

// ── UNIVERSAL PAYMENT BLOCK (Márcio, 01/ago/2026) ────────────────────────────
// Every expense/income enrollment area of the system shows THE SAME payment
// fields, in this order: PAYMENT METHOD → PAID FROM → PAID TO → PAID toggle
// (+ PAYMENT DATE). Semantics (dele, com exemplo da American Airlines):
//   PAID FROM = quem pagou (de onde saiu o dinheiro)
//   PAID TO   = de quem é a conta (não confundir com SUPPLIER!)
//   SUPPLIER  = quem recebeu o dinheiro — campo próprio, fora deste bloco
// Quando PAID FROM ≠ PAID TO (ex.: GZ28BR paga conta do GZ28US), a linha entra
// no GZ28US vs GZ28BR FLOW (abate/gera dívida entre as oficinas).
// Default: PAID ON — "when I add an expense, it means it's paid".
// Desde 12/set/2026 a ORDEM continua a mesma, mas nem todo campo aparece: quem
// decide é a tabela (PAYER_RULE, logo abaixo) — nas despesas só PAID FROM, nas
// incomes só PAID TO, e em SUPPLIES / ESTOQUE / CUSTO FIXO nenhum dos dois.

// 'GZ28US Regions DebitCard' (Márcio, 19/ago/2026): o cartão de débito da LLC é
// forma de pagamento própria, SEM número — o final do cartão muda quando o banco
// reemite; o nome não. 'CARD' fica para cartões que não são o débito da Regions.
export const PAYMENT_METHODS = ['CASH', 'ZELLE', 'GZ28US Regions DebitCard', 'WIRE', 'ACH', 'CARD', 'BANK ACCOUNT', 'CHECK', 'PAYPAL', 'STRIPE'] as const   // STRIPE: rows booked by the quote portal (§9 #7)
// Dinheiro que cai numa conta BRASILEIRA se move por meios brasileiros — não
// existe ACH nem Zelle no Brasil, nem PIX nos EUA. Quando PAID TO = GZ28BR, o
// formulário troca a lista (Márcio, 26/ago/2026). São os métodos que de fato
// aparecem nos recebimentos do app do BR.
export const PAYMENT_METHODS_BR = ['PIX', 'TED', 'CASH', 'CHEQUE', 'CARD'] as const
export const methodsFor = (paidTo: string | null | undefined): readonly string[] =>
  isBR(paidTo) ? PAYMENT_METHODS_BR : PAYMENT_METHODS

// DOIS PAGADORES NO APP US, e só (Márcio, 11/set/2026: «no app do US não é pra ter a
// opção do CLIENT, tire»). Saíram CLIENT — o cliente pagando o fornecedor direto é
// regra do app do BR —, RAFA (apelido da conta corrente da BR, nunca usado) e os
// sócios BETO e HERALDO: conta paga do bolso de sócio *"não teve, e quando tiver, vão
// ficar em outra área do app"*. Nenhuma linha do banco usava nenhum dos quatro.
// Valor legado fora desta lista continua aparecendo no seletor como opção-fantasma
// (logo abaixo, no <select>) — a tela nunca esconde o que está gravado.
// + BETO (Márcio, 10/11/2026: «sempre que tiver PAID BY BETO é aporte dele»): a «outra área» chegou — é o fluxo dos SÓCIOS.
// PAID BY sócio = CRÉDITO na conta-corrente dele (lib/contaCorrente.server.ts, 19/12/2026) — nunca capital sozinho, nunca conta corrente BR×US.
// OS 3 SÓCIOS (03/12/2026 — lib/partners.ts): DEMA / CHEFE / BETO no PAID BY (pagou do bolso = crédito na conta-corrente dele) e no
// RECEIVED BY das rendas (o dinheiro ficou com ele = débito). PAID FOR (logo abaixo) diz de quem é a conta: vazio = da empresa.
export const PAID_FROM_OPTIONS: readonly string[] = ['GZ28US', 'GZ28LEGACY', 'GZ28BR', ...PARTNER_CODES]
export const PAID_TO_OPTIONS: readonly string[] = ['GZ28US', 'GZ28LEGACY', 'GZ28BR', ...PARTNER_CODES]
// PAID FOR = o PAID TO (de quem é a conta) — UM campo só (Márcio 04/12/2026: «sem campos duplicados»; a coluna paid_for caiu).
// Nas tabelas de gasto o PAID TO é escondido (GZ28US); o seletor PAID FOR só deixa trocar a empresa por um dos 3 sócios.
// staff_expenses fica de fora: lá «de quem é» já é dado — origin PERSONAL + a season do dono.
const PAID_FOR_TABLES = new Set<string>(['invoice_expenses', 'assets', 'assets_expenses', 'inputs', 'inventory', 'fixed_cost_expenses', 'fixed_cost_marketing'])
export const hasPaidFor = (table: string) => PAID_FOR_TABLES.has(table)

// ── QUEM PAGA E QUEM RECEBE, TABELA POR TABELA (Márcio, 11/set/2026) ─────────
// A régua mora em lib/payerRule.ts (módulo puro, lido também pelos robôs do servidor).
// A tela e a gravação leem a MESMA linha dela: por isso o componente e o paymentToRow
// pedem o nome da tabela, e não dois booleanos soltos que uma página poderia esconder
// de um lado e esquecer do outro.
export { PAYER_RULE, HOUSE_PAYER, hiddenPayers, stockPayerTable, fixedCostPayerTable, fillHiddenPayers, type PayerMode, type PayerTable } from '@/lib/payerRule'

export type PaymentInfo = {
  method: string
  paidFrom: string
  paidTo: string
  paid: boolean
  paymentDate: string // YYYY-MM-DD; meaningful when paid
  // Como a linha estava ANTES do formulário: null = linha nova (defaultPayment);
  // true/false = linha do banco com ou sem payment_date (paymentFromRow). Com o
  // paidFrom/paidTo carregados, é o que decide quando o campo escondido grava
  // (hiddenPayers, em lib/payerRule.ts).
  wasPaid: boolean | null
  // PAID FOR (03/12/2026) = paid_to quando é sócio: '' = conta da empresa; DEMA/CHEFE/BETO = conta pessoal do sócio.
  // undefined = o formulário não carregou o paid_to — aí nada vai no payload.
  paidFor?: string
}

// Só as colunas de pagador, pela régua da tabela. `paidNow` = o registro sai deste
// salvamento com payment_date. Use direto nos modais que montam o update à mão
// (RECORD PAYMENT); os formulários comuns passam pelo paymentToRow, que chama isto.
// Escolha grava o que a tela mostra; escondido segue hiddenPayers (linha nova, ou
// pagamento nascendo agora com o campo vazio — nunca por cima de um valor gravado).
export function payerToRow(p: PaymentInfo, table: PayerTable, paidNow: boolean): { paid_from?: string | null; paid_to?: string | null } {
  const rule: { paidFrom: PayerMode; paidTo: PayerMode } = PAYER_RULE[table]
  const out: { paid_from?: string | null; paid_to?: string | null } = {
    ...hiddenPayers(table, p.wasPaid === null ? null : { paid: p.wasPaid, paid_from: p.paidFrom, paid_to: p.paidTo }, paidNow),
  }
  if (rule.paidFrom === 'choice') out.paid_from = p.paidFrom || null
  // house_choice: o escolhido vale; vazio fica com o escondido do hiddenPayers (GZ28US).
  if (rule.paidFrom === 'house_choice' && p.paidFrom) out.paid_from = p.paidFrom
  if (rule.paidTo === 'choice') out.paid_to = p.paidTo || null
  if (hasPaidFor(table) && p.paidFor !== undefined) {
    if (p.paidFor) out.paid_to = p.paidFor
    else if (PARTNER_CODES.includes(String(p.paidTo || '').toUpperCase())) out.paid_to = HOUSE_PAYER   // voltou a ser da empresa
  }
  return out
}

export function todayYmd(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function defaultPayment(overrides?: Partial<PaymentInfo>): PaymentInfo {
  return { method: 'CASH', paidFrom: 'GZ28US', paidTo: 'GZ28US', paid: true, paymentDate: todayYmd(), wasPaid: null, paidFor: '', ...overrides }
}

// Row → PaymentInfo (for edit pages). paid = payment_date present.
// Caso Drácula (João, 25/ago): linha EXISTENTE com paid_from NULL aparecia como
// "GZ28US" no formulário — parecia preenchida (o Data Checker dizia que não, e o
// Data Checker estava certo) e qualquer salvamento gravava o default fabricado.
// Editar mostra a VERDADE: vazio = "— quem pagou? —" (o default GZ28US continua
// só no defaultPayment, pra lançamento NOVO).
export function paymentFromRow(row: { payment_method?: string | null; paid_from?: string | null; paid_to?: string | null; payment_date?: string | null }): PaymentInfo {
  return {
    method: row.payment_method || 'CASH',
    paidFrom: row.paid_from || '',
    paidTo: row.paid_to || '',
    paid: !!row.payment_date,
    paymentDate: row.payment_date || todayYmd(),
    wasPaid: !!row.payment_date,
    paidFor: row.paid_to === undefined ? undefined : (PARTNER_CODES.includes(String(row.paid_to || '').toUpperCase()) ? String(row.paid_to).toUpperCase() : ''),
  }
}

// PaymentInfo → DB columns. `expenseDate` (when given and valid) wins over the
// picker as the paid date ("lancei = paguei na data da despesa").
// Os pagadores saem pela régua da tabela (payerToRow): escolha grava o que a tela
// mostra; escondido grava GZ28US na linha nova, ou quando o pagamento nasce com o
// campo vazio, e fora disso não entra.
// Quem precisa de linha SEM pagamento passa `paid: false` — nunca anula o
// payment_date depois, senão a régua já teria decidido achando que pagou.
export function paymentToRow(p: PaymentInfo, table: PayerTable, expenseDate?: string | null) {
  const date = p.paid ? ((expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) ? expenseDate : p.paymentDate) : null
  return {
    payment_method: p.method || null,
    ...payerToRow(p, table, date !== null),
    payment_date: date,
  }
}

const selectClass = 'w-full bg-gray-900 border border-gray-700 rounded-2xl px-5 py-4 text-xl'
// Classes inteiras escritas à mão: o Tailwind só gera o que acha LITERAL no código.
const GRID_COLS: Record<number, string> = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' }

export default function PaymentFields({ value, onChange, table, hidePaidToggle }: {
  value: PaymentInfo
  onChange: (v: PaymentInfo) => void
  table: PayerTable
  hidePaidToggle?: boolean
}) {
  const set = (patch: Partial<PaymentInfo>) => onChange({ ...value, ...patch })
  const rule: { paidFrom: PayerMode; paidTo: PayerMode } = PAYER_RULE[table]
  const showFrom = rule.paidFrom === 'choice' || rule.paidFrom === 'house_choice'
  const showTo = rule.paidTo === 'choice'
  const showFor = hasPaidFor(table) && value.paidFor !== undefined
  // A tela nunca esconde o que está gravado FORA da régua: campo escondido com valor
  // que não é GZ28US (nem vazio) ganha uma linha dizendo o que está lá — o mesmo
  // espírito da opção-fantasma dos seletores. Salvar não o troca (hiddenPayers só
  // preenche vazio): mudar um pagador fora da régua é conversa com o Márcio.
  const offRule = (mode: PayerMode, stored: string, label: string) => (
    mode !== 'choice' && mode !== 'house_choice' && stored && stored !== HOUSE_PAYER
      ? (
        <p className="sm:col-span-full text-sm text-amber-300">
          {label} gravado nesta linha: {stored} — fora da régua desta tabela ({mode === 'house' ? `aqui é sempre ${HOUSE_PAYER}` : 'aqui não há pagador'}). O campo não aparece e salvar não o muda.
        </p>
      )
      : null
  )
  return (
    <div className={`grid grid-cols-1 ${GRID_COLS[1 + Number(showFrom) + Number(showTo) + Number(showFor)]} gap-4`}>
      <div>
        <label className="block mb-2 text-lg font-bold">PAYMENT METHOD</label>
        <select value={value.method} onChange={(e) => set({ method: e.target.value })} className={selectClass}>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          {value.method && !PAYMENT_METHODS.includes(value.method as any) && <option value={value.method}>{value.method}</option>}
        </select>
      </div>
      {showFrom && (
        <div>
          <label className="block mb-2 text-lg font-bold">PAID BY</label>
          <select value={value.paidFrom} onChange={(e) => set({ paidFrom: e.target.value })} className={selectClass + (!value.paidFrom && rule.paidFrom === 'choice' ? ' border-amber-500 text-amber-300' : '')}>
            {!value.paidFrom && <option value="">{rule.paidFrom === 'house_choice' ? `— ${HOUSE_PAYER} (padrão) —` : '— quem pagou? —'}</option>}
            {PAID_FROM_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            {value.paidFrom && !PAID_FROM_OPTIONS.includes(value.paidFrom as any) && <option value={value.paidFrom}>{value.paidFrom}</option>}
          </select>
        </div>
      )}
      {showTo && (
        <div>
          <label className="block mb-2 text-lg font-bold">PAID TO</label>
          <select value={value.paidTo} onChange={(e) => set({ paidTo: e.target.value })} className={selectClass + (!value.paidTo ? ' border-amber-500 text-amber-300' : '')}>
            {!value.paidTo && <option value="">— de quem é a conta? —</option>}
            {PAID_TO_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            {value.paidTo && !PAID_TO_OPTIONS.includes(value.paidTo as any) && <option value={value.paidTo}>{value.paidTo}</option>}
          </select>
        </div>
      )}
      {showFor && (
        <div>
          <label className="block mb-2 text-lg font-bold">PAID TO</label>
          <select value={value.paidFor || ''} onChange={(e) => set({ paidFor: e.target.value })} className={selectClass + (value.paidFor ? ' border-yellow-500 text-yellow-300' : '')}>
            <option value="">GZ28US</option>
            {PARTNERS.map((p) => <option key={p.code} value={p.code}>{p.code}</option>)}
            {value.paidFor && !PARTNER_CODES.includes(value.paidFor) && <option value={value.paidFor}>{value.paidFor}</option>}
          </select>
        </div>
      )}
      {offRule(rule.paidFrom, value.paidFrom, 'PAID BY')}
      {!(showFor && PARTNER_CODES.includes(String(value.paidTo || '').toUpperCase())) && offRule(rule.paidTo, value.paidTo, "PAID TO")}
      {!hidePaidToggle && (
        <div className="sm:col-span-full flex items-start gap-4 flex-wrap">
          {/* Invisible label keeps the button on the same line as the date selects
              (the DatePicker carries its own label + a "Clear date" line below). */}
          <div>
            <label className="block mb-2 text-lg font-bold">&nbsp;</label>
            <button
              type="button"
              onClick={() => set({ paid: !value.paid })}
              className={`px-6 py-4 rounded-2xl text-xl font-bold ${value.paid ? 'bg-green-700 hover:bg-green-600' : 'bg-gray-700 hover:bg-gray-600 text-gray-300'}`}
            >
              {value.paid ? 'PAID ✓' : 'NOT PAID'}
            </button>
          </div>
          {value.paid && (
            <div className="flex-1 min-w-[14rem]">
              <DatePicker label="PAYMENT DATE" value={value.paymentDate} onChange={(d) => set({ paymentDate: d })} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// O SELETOR DE PAID FROM DAS LINHAS SOLTAS (14/set/2026) — diálogos e sub-formulários
// que não usam o bloco inteiro (despesa extra de asset, REVIEW/EDIT PURCHASE). É o
// MESMO seletor do bloco: dois pagadores, opção-fantasma para valor legado e, na linha
// que já existe, vazio aparece «— quem pagou? —» em âmbar (Caso Drácula). O antigo
// SourceSelect mostrava GZ28US no lugar do vazio e gravava só o SOURCE: o paid_from, que
// é o campo que o Data Checker e a conta corrente leem, ficava de fora. Quem usa este
// seletor grava o valor em paid_from (e espelha no SOURCE legado) — e, com ele vazio,
// não grava pagador nenhum.
export function PaidFromSelect({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={(className || selectClass) + (!value ? ' border-amber-500 text-amber-300' : '')}>
      {!value && <option value="">— quem pagou? —</option>}
      {PAID_FROM_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
      {value && !(PAID_FROM_OPTIONS as readonly string[]).includes(value) && <option value={value}>{value}</option>}
    </select>
  )
}
