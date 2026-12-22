// SERVER-ONLY — ZELLE WATCH (ordem do Márcio, 13/ago/2026: "zelle is a serious
// thing, fix it, so it never happens anymore"). Um Zelle de $875 do Martez caiu
// 12/ago 19:57, o organizer arquivou o aviso do Regions antes da ronda humana e
// o dinheiro passou despercebido: a ronda só enxerga a CAIXA DE ENTRADA, e o
// e-mail já não estava nela.
//
// Correção: este watcher varre a CAIXA INTEIRA (todas as pastas, via /me/messages
// sem folder), não só a inbox — pasta nenhuma esconde dinheiro. Roda a cada 5 min
// no mail-poll.
//
//   ENTRADA ($ recebido)  → lança em invoice_incomes quando o remetente já tem
//                           histórico (mesma invoice do último pagamento dele) e
//                           reporta no WhatsApp; sem histórico → PENDING + alerta.
//   SAÍDA ($ enviado)     → nunca lança sozinho (falta o carro/invoice) — alerta
//                           pra virar expense na mão.
//
// Dedup pelo NÚMERO DE CONFIRMAÇÃO do Zelle, procurado nas duas tabelas — o mesmo
// aviso pode ser reprocessado sem nunca duplicar dinheiro ([[financeiro-learning-order]]:
// o robô só lança o que tem certeza, o resto é PENDING_HUMAN).

import type { SupabaseClient } from '@supabase/supabase-js'
import { waSafeTarget } from '@/lib/waSelfGuard.server'
import { enviaUltra } from '@/lib/waSend.server'
import { semMarcacao } from '@/lib/waMentions'
import { US_CLIENT_GZ28BR } from '@/lib/intercompanyHistory'

const G = 'https://graph.microsoft.com/v1.0'
const SIGNATURE = 'Sent by GZ28US Control App®'
// 31/ago/2026: NÃO pode ser o número da própria instância (13213150973). A
// UltraMsg recusa mensagem pro próprio número e o envio morre calado — 26
// avisos (FILA DE COMPRAS, COMPRA TEMU, VIP MAIL, ZELLE, MAIL WATCH) sumiram
// assim sem ninguém perceber. Todo aviso pessoal vai pro grupo REPORTS.
const MARCIO_US = '120363425950692194@g.us'
const ACCOUNT = 'gz28us@hotmail.com' // Regions escreve só nesta caixa
const FIRST_RUN_MIN = 60

type Hit = {
  direction: 'IN' | 'OUT'
  amount: number
  party: string
  conf: string
  when: string
  memo?: string
}

// Um caminho só até a UltraMsg (lib/waSend.server.ts, 11/set/2026) — é lá que o
// `@numero` do texto vira marcação de verdade, e enviaUltra nunca lança: o aviso
// segue best-effort, o lançamento do Zelle não depende dele.
//
// NOME DE QUEM MANDOU E MEMO SÃO TEXTO DE FORA — quem digita é o outro lado do
// Zelle, e estes avisos vão pro GRUPO. Por isso os dois passam por `semMarcacao`
// (lib/waMentions) antes de entrar no corpo: um memo "paguei @13213150973" não
// pode escolher quem o app marca aqui dentro.
async function wa(to: string, body: string): Promise<void> {
  const dest = waSafeTarget(to) // nunca o próprio número — ver waSelfGuard
  await enviaUltra(dest, `${body}\n\n${SIGNATURE}`)
}

async function msToken(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.from('stream_mail_auth').select('*').eq('account', ACCOUNT).limit(1)
  const auth = data?.[0]
  if (!auth?.refresh_token) return null
  const tk = await fetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: auth.client_id, grant_type: 'refresh_token', refresh_token: auth.refresh_token, scope: 'https://graph.microsoft.com/Mail.ReadWrite offline_access' }),
  }).then(r => r.json()).catch(() => null)
  if (!tk?.access_token) return null
  if (tk.refresh_token && tk.refresh_token !== auth.refresh_token) {
    await db.from('stream_mail_auth').update({ refresh_token: tk.refresh_token }).eq('id', auth.id)
  }
  return tk.access_token
}

const money = (s: string) => Number(String(s).replace(/,/g, ''))
const clean = (h: string) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

// Os dois avisos do Regions/Zelle, textos estáveis desde 2025.
export function parseZelle(subject: string, body: string): Hit | null {
  const t = clean(body)
  const inMatch = t.match(/deposited the \$([\d,]+\.\d{2}) payment from ([^(]+?)\s*\(confirmation number (\d+)\)/i)
  if (inMatch) return { direction: 'IN', amount: money(inMatch[1]), party: inMatch[2].trim(), conf: inMatch[3], when: '' }
  if (/payment to .+ (is complete|has finished processing)/i.test(`${subject} ${t}`)) {
    const amount = t.match(/Amount \$([\d,]+\.\d{2})/i)
    const conf = t.match(/Confirmation Number (\d+)/i)
    const to = t.match(/To ([A-Za-z0-9 .,&'-]+?) \(/) || subject.match(/payment to (.+?) is complete/i)
    const memo = t.match(/Message ([^]{0,80}?) As of /i)
    if (amount && conf) return { direction: 'OUT', amount: money(amount[1]), party: (to?.[1] || '?').trim(), conf: conf[1], when: '', memo: memo?.[1]?.trim() }
  }
  return null
}

// Já lançado? O número de confirmação é a impressão digital do Zelle, e ele pode
// estar em QUALQUER tabela de dinheiro, não só nas duas de invoice (17/set/2026):
// venda de credencial do SEMA é despesa NEGATIVA em fixed_cost_expenses, reembolso
// de staff mora na folha. Procurar só em invoice_incomes/invoice_expenses deixava
// o resto invisível e o robô lançava de novo.
const ONDE_MORA_O_CONF: Array<[string, string]> = [
  ['invoice_incomes', 'description'], ['invoice_expenses', 'item'], ['fixed_cost_expenses', 'description'],
  ['staff_expenses', 'description'], ['assets_expenses', 'description'], ['assets', 'description'],
  ['inputs', 'description'], ['inventory', 'description'],
]
async function alreadyBooked(db: SupabaseClient, hit: Hit): Promise<boolean> {
  const achou = await Promise.all(ONDE_MORA_O_CONF.map(async ([tabela, coluna]) => {
    const { data } = await db.from(tabela).select('id').ilike(coluna, `%${hit.conf}%`).limit(1)
    return !!data?.length
  }))
  return achou.some(Boolean)
}

// ── ENTRADA JÁ LANÇADA À MÃO COMO DESPESA NEGATIVA (17/set/2026) ───────────
// Caso Wolff Rapchan: o Zelle de US$ 100 (15/set, credencial do SEMA) foi lançado
// à mão às 22:38 como −100 no custo fixo do SEMA, com a confirmação DO BANCO DELE
// — o número do Regions só chega no aviso. Às 22:41 este robô não achou o conf e
// lançou os mesmos US$ 100 como renda. A segunda impressão digital é a da casa:
// linha NEGATIVA de mesmo valor, paga a ±2 dias, com o nome de quem mandou na
// descrição. Bateu → não lança; avisa onde está e pede o conf na linha.
const NEGATIVAS = ['fixed_cost_expenses', 'staff_expenses', 'assets_expenses']
async function negativaJaLancada(db: SupabaseClient, hit: Hit): Promise<{ tabela: string; descricao: string } | null> {
  const words = hit.party.trim().split(/\s+/).filter(w => w.length > 2).map(w => w.toUpperCase())
  if (!words.length) return null
  const dia = (n: number) => { const d = new Date(`${hit.when}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
  for (const tabela of NEGATIVAS) {
    const { data } = await db.from(tabela).select('description, amount, payment_date')
      .gte('amount', -hit.amount - 0.005).lte('amount', -hit.amount + 0.005)
      .gte('payment_date', dia(-2)).lte('payment_date', dia(2))
    const linha = (data || []).find(r => words.every(w => String(r.description || '').toUpperCase().includes(w)))
    if (linha) return { tabela, descricao: String(linha.description || '') }
  }
  return null
}

// ── SAÍDA JÁ LANÇADA (22/dez/2026) ─────────────────────────────────────────
// Caso Revmaster: a despesa de US$ 503,21 foi lançada às 17:35 (balão «EXPENSE PAID») e, um minuto depois, este robô perguntou
// «me diga o carro/invoice» do MESMO Zelle. O aviso do banco chega depois do lançamento e o conf do Regions não está na linha.
// Segunda impressão digital: despesa PAGA pelo GZ28US, de mesmo valor ao centavo, a ±3 dias — uma linha, ou as linhas de um
// mesmo pedido somadas. Bateu → o robô se cala (nada a perguntar, nada a escrever).
async function saidaJaLancada(db: SupabaseClient, hit: Hit): Promise<boolean> {
  const dia = (n: number) => { const d = new Date(`${hit.when}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
  const igual = (v: number) => Math.abs(v - hit.amount) < 0.005
  const { data: pecas } = await db.from('invoice_expenses').select('invoice_id, supplier, order_number, price, quantity, tax, extra, paid_from, cancel_status')
    .gte('payment_date', dia(-3)).lte('payment_date', dia(3))
  const porPedido = new Map<string, number>()
  for (const r of pecas || []) {
    if (String(r.paid_from || '').toUpperCase() !== 'GZ28US' || r.cancel_status) continue
    const v = Number(r.price || 0) * Number(r.quantity ?? 1) + Number(r.tax || 0) + Number(r.extra || 0)
    if (igual(v)) return true
    if (r.order_number) { const k = `${r.invoice_id}|${r.supplier}|${r.order_number}`; porPedido.set(k, (porPedido.get(k) || 0) + v) }
  }
  for (const v of porPedido.values()) if (igual(v)) return true
  for (const tabela of ['fixed_cost_expenses', 'staff_expenses', 'assets_expenses']) {
    const { data } = await db.from(tabela).select('amount, paid_from')
      .gte('amount', hit.amount - 0.005).lte('amount', hit.amount + 0.005).gte('payment_date', dia(-3)).lte('payment_date', dia(3))
    if ((data || []).some(r => String(r.paid_from || '').toUpperCase() === 'GZ28US')) return true
  }
  return false
}

// ── O DESTINO DE UMA ENTRADA — O VALOR MANDA (Márcio, 08/set/2026) ─────────
//   "a primeira coisa que o robô tem que fazer é ver se temos um cliente com
//    este nome, se tiver, ele tem que ver se há alguma invoice dele com um valor
//    próximo, tendo, é isso, ele deve cadastrar o income e apagar a linha
//    anterior de income não paga, se houver, anexando o comprovante."
//
// A regra ANTERIOR era "invoice ABERTA mais nova do cliente" (LEI 13/ago, caso
// Martez). Ela erra de um jeito específico e caro: quando o cliente paga a conta
// de um serviço que ACABOU DE FECHAR, a invoice certa já está concluída — e o
// dinheiro vai parar na única que sobrou aberta.
//
// MEDIDO NO DIA EM QUE A LEI MUDOU (08/set/2026, 19h12): Jesse McGee mandou
// US$ 632,26 por Zelle. A US.023.3 (sondas lambda, concluída horas antes) tinha
// "Pending balance" de EXATAMENTE 632,26. A regra antiga jogou o dinheiro na
// US.023.2 — uma troca de óleo de US$ 179,56 que passou a mostrar US$ 812,26
// recebidos. O valor apontava a invoice certa; a data de conclusão escondeu.
//
// A ordem nova, e ela é a do dono:
//   1. o cliente pelo NOME;
//   2. entre TODAS as invoices dele (concluída inclusive), a linha de income
//      NÃO PAGA (sem payment_date — o "Pending balance") de valor igual;
//   3. igual ao centavo e ÚNICA  → é essa: dá a baixa NA PRÓPRIA pendente que ela quita;
//      perto mas não igual      → é essa invoice, mas a pendente FICA e o aviso
//                                 diz a diferença (nunca apagar recebível por
//                                 aproximação);
//      empate entre duas        → não é resposta, é dúvida: cai no palpite e
//                                 avisa que foi palpite.
type Destino = {
  invoice_id: string
  code: string
  // A linha de "Pending balance" que este dinheiro quita, quando bate exato.
  quita?: { id: string; amount: number }
  // QUOTE PORTAL (§9 #3, 06/11/2026): a PARCELA DO PLANO (installment_id) que bate ao centavo — recebe a baixa NA PRÓPRIA LINHA
  // (income_settle), nunca uma renda nova + apagar: linha do plano não se apaga (trg_plan_row_no_delete), e o par insert+delete
  // deixaria o dinheiro contado duas vezes.
  settle?: { id: string; amount: number }
  // Como se chegou aqui — vai no aviso, para o palpite nunca se passar por certeza.
  via: 'VALOR EXATO' | 'VALOR PROXIMO' | 'PALPITE: invoice aberta mais nova' | 'PALPITE: historico'
  diferenca?: number
}

async function destinoPorValor(db: SupabaseClient, clientId: string, amount: number): Promise<Destino | null> {
  const { data: invs } = await db.from('invoices').select('id, invoice_code')
    .eq('client_id', clientId).not('hiring_date', 'is', null)
  const ids = (invs || []).map(i => String((i as Record<string, unknown>).id))
  if (!ids.length) return null
  const code = new Map((invs || []).map(i => [String((i as Record<string, unknown>).id), String((i as Record<string, unknown>).invoice_code || '?')]))

  // A linha de income NÃO PAGA é a dívida: `payment_date` vazio é o interruptor
  // de caixa do app, e o editor cria essa linha como "Pending balance".
  const { data: abertas } = await db.from('invoice_incomes')
    .select('id, invoice_id, amount, payment_date, description')
    .in('invoice_id', ids).is('payment_date', null).is('installment_id', null)
  const cands = (abertas || []) as Array<Record<string, unknown>>
  // A PARCELA DO PLANO em aberto é paid_at vazio (payment_date dela pode ser a data prevista). Exata e única → baixa nela, primeiro.
  const { data: plano } = await db.from('invoice_incomes').select('id, invoice_id, amount').in('invoice_id', ids).not('installment_id', 'is', null).is('paid_at', null)
  const planoExatas = ((plano || []) as Array<Record<string, unknown>>).filter(p => Math.abs(Number(p.amount) - amount) < 0.005)
  if (planoExatas.length === 1) {
    const p = planoExatas[0]
    return { invoice_id: String(p.invoice_id), code: code.get(String(p.invoice_id)) || '?', settle: { id: String(p.id), amount: Number(p.amount) }, via: 'VALOR EXATO' }
  }
  if (planoExatas.length > 1) return null   // duas parcelas iguais: empate não é resposta

  const exatas = cands.filter(p => Math.abs(Number(p.amount) - amount) < 0.005)
  if (exatas.length === 1) {
    const p = exatas[0]
    return { invoice_id: String(p.invoice_id), code: code.get(String(p.invoice_id)) || '?', quita: { id: String(p.id), amount: Number(p.amount) }, via: 'VALOR EXATO' }
  }
  if (exatas.length > 1) return null  // empate não é resposta

  // "Próximo": 2% ou US$ 25, o que for maior. Serve para achar a INVOICE certa
  // quando entra um sinal ou sobra um troco — nunca para apagar a pendente.
  const tol = Math.max(25, amount * 0.02)
  const perto = cands.filter(p => Math.abs(Number(p.amount) - amount) <= tol)
    .sort((a, b) => Math.abs(Number(a.amount) - amount) - Math.abs(Number(b.amount) - amount))
  if (perto.length === 1) {
    const p = perto[0]
    return { invoice_id: String(p.invoice_id), code: code.get(String(p.invoice_id)) || '?', via: 'VALOR PROXIMO', diferenca: Number(p.amount) - amount }
  }
  return null
}

// ── NUNCA NUMA SHOPPING INVOICE (17/set/2026) ──────────────────────────────
// As 006.N (cliente GZ28BR) são a conta corrente BR×US e quem escreve renda nelas
// é o motor da travessia, a partir do app do BR. O palpite «mesmo remetente, mesma
// invoice» pôs dinheiro de terceiro na 006.37 (Wolff, que tinha um Zelle antigo
// lá) e mexeu na conta entre as empresas. Destino numa 006.N não é destino: vira
// pergunta.
type Recusado = { recusado: string }
export async function targetInvoice(db: SupabaseClient, party: string, amount: number): Promise<Destino | Recusado | null> {
  const words = party.trim().split(/\s+/).filter(w => w.length > 2)
  if (!words.length) return null

  const { data: clients } = await db.from('clients').select('id, name')
  const norm = (s: string) => String(s || '').toUpperCase()
  const client = (clients || []).find(c => words.every(w => norm(c.name).includes(norm(w))))
    || (clients || []).find(c => norm(c.name).includes(norm(words[0])) && words.length === 1)
  if (client && String(client.id) === US_CLIENT_GZ28BR) return { recusado: 'o remetente casa com o cliente GZ28BR, e shopping invoice (006.N) é da travessia' }
  if (client) {
    // O VALOR PRIMEIRO — a dívida em aberto diz a invoice melhor que a data.
    const porValor = await destinoPorValor(db, String(client.id), amount)
    if (porValor) return porValor
    // QUOTE PORTAL: cliente com parcela do plano em aberto e nenhum valor exato — NUNCA palpite (renda solta num documento com plano
    // desmontaria o plano); vira pergunta, e a baixa é RECORD PAYMENT no /doc.
    const { data: suas } = await db.from('invoices').select('id').eq('client_id', client.id).not('hiring_date', 'is', null)
    const suasIds = (suas || []).map(i => String((i as Record<string, unknown>).id))
    if (suasIds.length) {
      const { count } = await db.from('invoice_incomes').select('id', { count: 'exact', head: true }).in('invoice_id', suasIds).not('installment_id', 'is', null).is('paid_at', null)
      if ((count || 0) > 0) return { recusado: 'o cliente tem parcela do plano de pagamento em aberto e o valor não bate exato com nenhuma — dê a baixa em RECORD PAYMENT no /doc (QUOTES v2)' }
    }

    // Sem dívida que case: aí sim o palpite antigo — invoice viva mais recente
    // (nunca quote, nunca concluída). Vai rotulado como palpite no aviso.
    const { data: invs } = await db.from('invoices').select('id, invoice_code, conclusion_date, created_at')
      .eq('client_id', client.id).not('hiring_date', 'is', null).is('conclusion_date', null).is('lost_date', null)
      .order('created_at', { ascending: false }).limit(1)
    if (invs?.[0]) return { invoice_id: invs[0].id, code: invs[0].invoice_code || '?', via: 'PALPITE: invoice aberta mais nova' }
  }

  const { data } = await db.from('invoice_incomes').select('invoice_id, payment_date').ilike('description', `%${words[0]}%`).not('invoice_id', 'is', null).order('payment_date', { ascending: false }).limit(1)
  const invoice_id = data?.[0]?.invoice_id
  if (!invoice_id) return null
  const { data: inv } = await db.from('invoices').select('invoice_code, client_id').eq('id', invoice_id).limit(1)
  if (String(inv?.[0]?.client_id || '') === US_CLIENT_GZ28BR) return { recusado: `o último pagamento deste remetente está na ${inv?.[0]?.invoice_code || '006.N'}, shopping invoice do GZ28BR, e ali quem lança é a travessia` }
  return { invoice_id, code: inv?.[0]?.invoice_code || '?', via: 'PALPITE: historico' }
}

// ── O COMPROVANTE (ordem dele: "anexando o comprovante") ───────────────────
// O Zelle não manda PDF: o comprovante É o aviso do Regions. Guardo o e-mail
// inteiro, como chegou, no mesmo bucket dos outros recibos e sob a invoice que
// recebeu o dinheiro — assim a linha de income abre o papel igual a qualquer
// outra. Falhar aqui não pode desfazer o lançamento: dinheiro lançado sem papel
// é problema pequeno; dinheiro não lançado é o problema que este robô existe
// para não deixar acontecer.
async function guardaComprovante(db: SupabaseClient, invoiceId: string, hit: Hit, html: string): Promise<string | null> {
  try {
    const path = `invoices/${invoiceId}/incomes/zelle-${hit.conf}.html`
    const corpo = `<!doctype html><meta charset="utf-8"><title>Zelle ${hit.conf}</title>`
      + `<p style="font:13px system-ui;color:#555">Comprovante capturado do aviso do Regions Bank pelo GZ28US Control App — `
      + `${hit.direction === 'IN' ? 'recebido de' : 'enviado para'} ${hit.party}, US$ ${hit.amount.toFixed(2)}, confirmação ${hit.conf}, ${hit.when}.</p><hr>${html}`
    const { error } = await db.storage.from('expense-receipts')
      .upload(path, new Blob([corpo], { type: 'text/html' }), { upsert: true, contentType: 'text/html' })
    if (error) return null
    return db.storage.from('expense-receipts').getPublicUrl(path).data.publicUrl
  } catch { return null }
}

export async function runZelleWatch(db: SupabaseClient): Promise<{ booked: string[]; pending: string[] }> {
  const runStart = new Date().toISOString()
  const booked: string[] = [], pending: string[] = []
  const token = await msToken(db)
  if (!token) return { booked, pending }

  const { data: st } = await db.from('whatsapp_polling_state').select('*').eq('id', 'zelle-watch').limit(1)
  const cursor = st?.[0]?.last_message_id || new Date(Date.now() - FIRST_RUN_MIN * 60_000).toISOString()

  // CAIXA INTEIRA, não só a inbox — o organizer arquiva em minutos.
  const url = `${G}/me/messages?$filter=receivedDateTime gt ${cursor}&$top=100&$select=subject,from,receivedDateTime,body`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()).catch(() => null)

  for (const m of res?.value || []) {
    const from = m.from?.emailAddress?.address || ''
    if (!/regions\.com$/i.test(from)) continue
    const hit = parseZelle(String(m.subject || ''), m.body?.content || '')
    if (!hit) continue
    // O DIA É O DE ORLANDO (lei O RELÓGIO, 16/set/2026): receivedDateTime vem em UTC, e o recorte cru jogava para o dia
    // seguinte todo Zelle chegado depois das 20h — o do Wolff (15/09 22:41) foi lançado em 16/09.
    hit.when = new Date(m.receivedDateTime || runStart).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
    if (await alreadyBooked(db, hit)) continue

    if (hit.direction === 'IN') {
      const negativa = await negativaJaLancada(db, hit)
      if (negativa) {
        pending.push(`${hit.party} $${hit.amount} (já lançado em ${negativa.tabela})`)
        await wa(MARCIO_US, `💰 *ZELLE RECEBIDO — JÁ ESTAVA LANÇADO*\n$${hit.amount.toFixed(2)} de ${semMarcacao(hit.party)}\nConf ${hit.conf} · Regions •9336\n\nNão lancei: já existe a linha negativa de mesmo valor em ${negativa.tabela} — "${semMarcacao(negativa.descricao.slice(0, 120))}". Falta só escrever o conf ${hit.conf} nela.`)
        continue
      }
      const alvo = await targetInvoice(db, hit.party, hit.amount)
      const target = alvo && !('recusado' in alvo) ? alvo : null
      if (target) {
        const recibo = await guardaComprovante(db, target.invoice_id, hit, String(m.body?.content || ''))
        if (target.settle) {
          // a parcela do plano recebe a baixa na própria linha; nasce REPORTED (o balão abaixo É o report), descrição intacta
          const { error: se } = await db.rpc('income_settle', { p_income: target.settle.id, p_attempt: null, p_muted: true, p_money: {
            paid_on: hit.when, amount_cents: Math.round(hit.amount * 100), source: 'ZELLE', paid_to: 'GZ28US', receipt_url: recibo || undefined,
            payment_reference: `zelle:${hit.conf}` } })
          if (se) {
            pending.push(`${hit.party} ${hit.amount} (parcela do plano: ${se.message})`)
            await wa(MARCIO_US, `⚠️ *ZELLE RECEBIDO — PARCELA NÃO BAIXADA*\n${hit.amount.toFixed(2)} de ${semMarcacao(hit.party)}\nInvoice ${target.code}\nConf ${hit.conf} · Regions •9336\n\nA parcela do plano não aceitou a baixa (${semMarcacao(se.message).slice(0, 120)}). Dê a baixa em RECORD PAYMENT no /doc.`)
            continue
          }
          booked.push(`${hit.party} ${hit.amount} → ${target.code} (parcela do plano)`)
          await wa(MARCIO_US, `💰 *ZELLE RECEBIDO — LANÇADO*\n${hit.amount.toFixed(2)} de ${semMarcacao(hit.party)}\nInvoice ${target.code}\n✅ baixa na parcela do plano de ${target.settle.amount.toFixed(2)}\nConf ${hit.conf} · Regions •9336${recibo ? '\n📎 comprovante anexado' : '\n⚠️ sem comprovante anexado'}`)
          continue
        }
        // PORTEIRO ANTI-DUPLICADO (Márcio 05/12/2026: «never write anything before checking if it's already there»): a pendência
        // que este dinheiro quita AO CENTAVO recebe a baixa NA PRÓPRIA LINHA — antes nascia uma linha paga ao lado e a pendente era
        // apagada depois, e o banco agora recusa a paga ao lado da pendente (MIGRATION_porteiro_duplicados.sql). Erro não passa calado.
        const pago = {
          amount: hit.amount, payment_date: hit.when, source: 'ZELLE', paid_to: 'GZ28US',
          description: `Zelle from ${hit.party} — conf ${hit.conf} (Regions •9336)`,
          payment_reference: `zelle:${hit.conf}`,
          ...(recibo ? { receipt_url: recibo } : {}),
          paid_at: `${hit.when}T12:00:00-04:00`,
          reported_at: new Date().toISOString(),
        }
        const { error: ie } = target.quita
          ? await db.from('invoice_incomes').update(pago).eq('id', target.quita.id)
          : await db.from('invoice_incomes').insert({ invoice_id: target.invoice_id, ...pago })
        if (ie) {
          pending.push(`${hit.party} $${hit.amount} (não lançado: ${ie.message.slice(0, 80)})`)
          await wa(MARCIO_US, `⚠️ *ZELLE RECEBIDO — NÃO LANÇADO*\n$${hit.amount.toFixed(2)} de ${semMarcacao(hit.party)}\nInvoice ${target.code}\nConf ${hit.conf} · Regions •9336\n\n${/^DUPLICADO/.test(ie.message) ? 'O banco diz que este recebimento JÁ ESTÁ lançado nesta invoice — confira antes de lançar de novo.' : 'O banco recusou: ' + semMarcacao(ie.message).slice(0, 120)}`)
          continue
        }
        // A BAIXA É paid_at, NÃO payment_date (Márcio 08/set/2026): payment_date é só a data PREVISTA; caixa é paid_at, meio-dia
        // de Orlando para a data não escorregar de fuso. Nasce REPORTED: o balão «ZELLE RECEBIDO — LANÇADO» abaixo É o report.
        // A pendente que este dinheiro quita (só ao centavo) é a PRÓPRIA linha que recebeu a baixa acima — nada é apagado.
        const nota = target.via === 'VALOR EXATO' ? `✅ quitou a pendência de $${target.quita?.amount.toFixed(2)} (baixa na própria linha)`
          : target.via === 'VALOR PROXIMO' ? `⚠️ pendência de $${(hit.amount + (target.diferenca || 0)).toFixed(2)} — ${target.diferenca && target.diferenca > 0 ? `ainda faltam $${target.diferenca.toFixed(2)}` : `sobraram $${Math.abs(target.diferenca || 0).toFixed(2)}`}; a linha pendente FICOU`
          : `⚠️ ${target.via} — nenhuma pendência bateu com este valor, confira`
        booked.push(`${hit.party} $${hit.amount} → ${target.code} (${target.via})`)
        await wa(MARCIO_US, `💰 *ZELLE RECEBIDO — LANÇADO*\n$${hit.amount.toFixed(2)} de ${semMarcacao(hit.party)}\nInvoice ${target.code}\n${nota}\nConf ${hit.conf} · Regions •9336${recibo ? '\n📎 comprovante anexado' : '\n⚠️ sem comprovante anexado'}`)
      } else {
        pending.push(`${hit.party} $${hit.amount}`)
        await wa(MARCIO_US, `⚠️ *ZELLE RECEBIDO — SEM DESTINO*\n$${hit.amount.toFixed(2)} de ${semMarcacao(hit.party)}\nConf ${hit.conf} · Regions •9336\n\n${alvo && 'recusado' in alvo ? `Não lancei sozinho: ${alvo.recusado}.` : 'Primeiro pagamento deste remetente.'} Me diga a invoice e eu lanço.`)
      }
    } else {
      if (await saidaJaLancada(db, hit)) { booked.push(`OUT ${hit.party} $${hit.amount} (despesa já lançada)`); continue }
      pending.push(`OUT ${hit.party} $${hit.amount}`)
      await wa(MARCIO_US, `💸 *ZELLE ENVIADO*\n$${hit.amount.toFixed(2)} para ${semMarcacao(hit.party)}${hit.memo ? `\n"${semMarcacao(hit.memo)}"` : ''}\nConf ${hit.conf} · Regions •9336\n\nMe diga o carro/invoice e eu lanço a despesa.`)
    }
  }

  await db.from('whatsapp_polling_state').upsert({ id: 'zelle-watch', last_message_id: runStart, updated_at: runStart })
  return { booked, pending }
}
