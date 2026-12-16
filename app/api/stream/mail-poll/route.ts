import { NextRequest, NextResponse } from 'next/server'
import { streamDb } from '@/lib/stream.server'
import { cronOk, readKeyOk } from '@/lib/apiAuth.server'
import { getMailAuth, setMailAuth, freshAccessToken, organizeInbox, sweepSpam, sweepMarketing } from '@/lib/streamMail.server'
import { runAppsSweep } from '@/lib/appsMail.server'
import { runStaffTravelSweep } from '@/lib/staffTravel.server'
import { runExpenseReportNet, enforceReceiptPaid } from '@/lib/expenseReportNet.server'
import { runInboxZero, alertVipMail } from '@/lib/inboxZero.server'
import { runZelleWatch } from '@/lib/zelleWatch.server'
import { runDutyWatch } from '@/lib/dutyWatch.server'
import { runMailWatch } from '@/lib/mailWatch.server'
// runStreamAnswers foi SUBSTITUÍDO pela fila de destino (cron purchase-queue,
// 19/ago) — dois leitores no mesmo grupo aplicariam a mesma resposta duas vezes.
import { runStaffPayroll } from '@/lib/staffPayroll.server'
import { runMailToItem } from '@/lib/mailToItem.server'
import type { StreamRow } from '@/lib/stream'

// STREAM mail watcher — scans gz28us@hotmail.com for supplier shipping emails
// and auto-fills tracking numbers on open STREAM rows. Matched rows get the
// tracking registered with 17TRACK and flip to SHIPPED (WhatsApp report fires
// inside applyTrackInfo). Called by the Vercel cron (GET, every 5 min — see
// vercel.json) and by hand with the read key; POST keeps the 10-minute
// server-side throttle. No page of the app calls it any more (checked 11/set/2026).

export const dynamic = 'force-dynamic'
// 300s, não 60 (04/set/2026). Esta rota carrega 15 trabalhos em série e batia no
// teto TODA vez: "Vercel Runtime Timeout Error: Task timed out after 60 seconds",
// 504. Quem estava no fim da fila — mailToItem (rastreio de e-mail na linha do
// item), duty watch, VIP mail, folha e o ping do financeiro BR — simplesmente
// não rodava. O app já usa 300 no apps-sweep, no bank-sync e no whatsapp-sync.
export const maxDuration = 300

const THROTTLE_MIN = 10
const FIRST_RUN_DAYS = 3

async function run(force: boolean): Promise<NextResponse> {
  const db = streamDb()
  const auth = await getMailAuth(db)
  if (!auth?.refresh_token) return NextResponse.json({ ok: false, reason: 'mailbox not connected (run /api/stream/mail-auth)' })

  const now = Date.now()
  if (!force && auth.last_poll && now - new Date(auth.last_poll).getTime() < THROTTLE_MIN * 60_000) {
    return NextResponse.json({ ok: true, skipped: 'throttled', updated: 0 })
  }

  const token = await freshAccessToken(db, auth)
  if (!token) return NextResponse.json({ ok: false, reason: 'token refresh failed — reconnect at /api/stream/mail-auth' })

  // O ACELERADOR VOLTOU A ENGATAR (04/set/2026). Quem gravava `last_poll` eram as
  // linhas da varredura legada, e elas saíram junto no commit que matou o STREAM
  // antigo (28ce52e, 30/ago). Desde então o campo ficou congelado em 31/ago: a
  // condição acima nunca dava verdadeira, o cron de 5 em 5 minutos rodava a
  // batida INTEIRA toda vez e morria no teto de tempo. Marca-se ANTES do trabalho,
  // não depois: se a passada estourar, a próxima ainda respeita a janela em vez
  // de reprocessar tudo de novo.
  await setMailAuth(db, { last_poll: new Date(now).toISOString() }, auth.id || 1)

  // ═══ STREAM LEGADO MORTO, NÃO APAGADO (Márcio, 30/ago/2026): "quero ele
  // totalmente morto, sem mais nenhuma ação... como se tivesse sido apagado." ═══
  // Morreram AQUI, nesta batida (o cron continua — os 13 trabalhos de e-mail e
  // financeiro abaixo seguem vivos): a varredura das 4 caixas para captura de
  // rastreio, o casador tracking↔pedido↔item, a rede de entrega por e-mail, o
  // REFUND WATCH, o refresh do 17TRACK sobre part_streams e a captura de compras
  // por e-mail (a fila do sino/PESCA) — "matar junto, migro depois", decisão dele.
  // O rastreio dos ITENS vive no modelo novo: colunas na própria linha +
  // /api/items/track. O código legado segue em lib/stream*.server.ts e
  // lib/purchase*.server.ts, inerte — nada mais o chama.
  const msgs: { subject: string }[] = []
  const boxes: string[] = []
  const updated = 0
  const trackAsked = 0
  const details: string[] = []
  const refunded: string[] = []
  const trackRefresh: { checked: number; updated: string[]; reRegistered: number; error?: string } = { checked: 0, updated: [], reRegistered: 0 }
  const purchases: { captured: string[] } = { captured: [] }

  // ── inbox organizer — purchase emails file into the car's Outlook folder
  // 10+ min after the user reads them; doubts stay put and get logged.
  let organizer: { moved: string[]; doubts: string[] } = { moved: [], doubts: [] }
  try { organizer = await organizeInbox(db, token) } catch (e) { console.error('[mail-organize]', e) }

  // ── spam auto-clean — toda passada varre as 3 caixas e apaga o marketing
  // conhecido na hora (regra 2026-07-24: "apague logo que chegar").
  //
  // `logFalhou` (11/set/2026) — e-mail que o robô MOVEU e cuja linha de rastro
  // não entrou no banco (migration não rodou, RLS recusou, chave sumiu). Vem na
  // resposta de propósito: até aqui a falha só aparecia num console.error da
  // Vercel, e a resposta seguia dizendo quantos e-mails saíram da caixa como se
  // tudo tivesse ficado registrado — a mesma mentira calada do bug de 03/set.
  let spam: { deleted: string[]; logFalhou: number } = { deleted: [], logFalhou: 0 }
  try { spam = await sweepSpam(db) } catch (e) { console.error('[spam-sweep]', e) }
  let marketing: { deleted: string[]; logFalhou: number } = { deleted: [], logFalhou: 0 }
  try { marketing = await sweepMarketing(db) } catch (e) { console.error('[marketing-sweep]', e) }

  // ── APPS watcher — recibos de assinatura no Gmail viram pagamentos no módulo
  // APPS, arquivados em Apps/<App> e reportados no grupo (2026-07-25).
  let appsPayments = 0
  try { const r = await runAppsSweep(db); appsPayments = r.payments.length } catch (e) { console.error('[apps-sweep]', e) }
  let staffTravel: { opened: string[]; closed: string[] } = { opened: [], closed: [] }
  try { staffTravel = await runStaffTravelSweep(db) } catch (e) { console.error('[staff-travel]', e) }
  // LEI 01/ago: comprovante anexado ⇒ expense PAGA — roda antes da rede de
  // reports para o report de PAGA sair no mesmo ciclo.
  let receiptPaid = 0
  try { receiptPaid = (await enforceReceiptPaid(db)).fixed } catch (e) { console.error('[receipt-paid]', e) }
  let reportNet: { reported: string[] } = { reported: [] }
  try { reportNet = await runExpenseReportNet(db) } catch (e) { console.error('[report-net]', e) }

  // ── inbox zero net — depois de todos os sweeps, o que sobrou (>15 min) ganha
  // destino por regra; sem regra → TRIAGEM (Claudinha) + pergunta no grupo.
  let inboxZero: { actions: string[] } = { actions: [] }
  // ROBÔ HOME (28/11/2026): Luma statement / Zego / Duke do apartamento 01-306 + débitos da Regions — antes do inbox-zero arquivar
  // ROBÔ HP TUNERS (28/11/2026): o feed do Dropbox mantém o índice dos .hpt/.hpl das pastas de carro (tuning_files)
  let tuningFiles: unknown = null
  try { const { syncTuningFiles } = await import('@/lib/hpTuners.server'); tuningFiles = await syncTuningFiles(db) } catch (e) { console.error('[tuning-files]', e) }
  // TUNING CONSOLE (15/12/2026): liga cada puxada ao mapa e ao log, e põe o gráfico na pasta de trabalho
  let tuning: unknown = null
  try { const { runTuningRobot } = await import('@/lib/tuning.server'); tuning = await runTuningRobot() } catch (e) { console.error('[tuning]', e) }
  try { const { autoTuningStatus } = await import('@/lib/tuning.server'); const st = await autoTuningStatus(); if (st.length) console.log('[tuning-status]', st.join(' | ')) } catch (e) { console.error('[tuning-status]', e) }
  if (tuning) console.log('[tuning]', JSON.stringify(tuning))
  let home: unknown = null
  try { const { runHomeRobot } = await import('@/lib/homeRobot.server'); home = await runHomeRobot(db) } catch (e) { console.error('[home-robot]', e) }
  try { inboxZero = await runInboxZero(db) } catch (e) { console.error('[inbox-zero]', e) }
  // ── ZELLE WATCH (LEI 13/ago) — dinheiro que entra/sai por Zelle não pode
  // depender de e-mail parado na inbox: varre a caixa INTEIRA, lança a entrada
  // com histórico e alerta o resto. Roda ANTES do inbox-zero, que arquiva.
  let zelle: { booked: string[]; pending: string[] } = { booked: [], pending: [] }
  try { zelle = await runZelleWatch(db) } catch (e) { console.error('[zelle-watch]', e) }
  // ── MAIL WATCH (27/ago) — resposta que ele está ESPERANDO não pode ficar
  // dormindo na caixa até a ronda humana. As regras moram em `mail_watches`
  // (remetente/assunto), então vigiar um novo interlocutor é um INSERT, não um
  // deploy. Antes do inbox-zero, como os outros watchers.
  let mailWatch: { alerts: string[] } = { alerts: [] }
  try { mailWatch = await runMailWatch(db) } catch (e) { console.error('[mail-watch]', e) }
  // ── E-MAIL → ITEM (31/ago) — a ponte que faltou quando o STREAM legado
  // morreu: /api/items/track só pergunta à transportadora por números JÁ
  // gravados na linha, e quem traz número novo é o e-mail. Sem isto o robô
  // do rastreio nunca começa. Casa pelo NÚMERO DO PEDIDO contra as linhas que
  // já existem (dicionário do banco, nunca regex) e escreve só FATOS na
  // própria linha — tracking, carrier, delivered_at. Status continua sendo
  // derivação. Antes do inbox-zero, como todos os watchers.
  let mailToItem: Awaited<ReturnType<typeof runMailToItem>> = { varridas: 0, rastreios: [], entregas: [], estornos: [], semLinha: [], duvidas: [], caixas: [] }
  try { mailToItem = await runMailToItem(db) } catch (e) { console.error('[mail-to-item]', e) }
  // ── DUTY WATCH (LEI 20/ago, caso BONOSS #207546) — com o de minimis morto,
  // toda importação gera uma 2ª cobrança (imposto + desembaraço) que chega
  // sozinha semanas DEPOIS da caixa. A fatura do carrier bate pelo waybill com
  // a linha do STREAM e o imposto cai na invoice certa, rateado se a remessa
  // serviu mais de um carro. Também antes do inbox-zero, que arquiva.
  let duty: { booked: string[]; pending: string[] } = { booked: [], pending: [] }
  try { duty = await runDutyWatch(db) } catch (e) { console.error('[duty-watch]', e) }
  // ── VIP mail alert — contraparte ativa escreveu ⇒ WhatsApp do Márcio na hora
  // (LEI 04/ago, caso Celina: news de negociação não pode dormir na TRIAGEM).
  let vipMail: { alerted: string[] } = { alerted: [] }
  try { vipMail = await alertVipMail(db) } catch (e) { console.error('[vip-mail]', e) }
  // A resposta do grupo à pergunta "a que carro/invoice pertence?" vira destino
  // no STREAM automaticamente (ordem 27/jul) — inclui acertar app US/BR.
  const streamAnswers: { applied: string[] } = { applied: [] } // legado — ver cron purchase-queue

  // ── Folha recorrente de staff: no dia do pagamento, a linha da semana nasce
  // EM ABERTO e fica visível como pendente até alguém dar baixa.
  let payroll: { created: string[] } = { created: [] }
  try { payroll = await runStaffPayroll(db) } catch (e) { console.error('[staff-payroll]', e) }

  // ── FINANCEIRO 24/7 — o grupo mais importante do BR (ordem 27/jul). O webhook
  // deste app enfileira cada post; quem sabe lançar é o app BR, então esta
  // batida de 5 min acorda o robô de lá. Fila e cadência ficam no mesmo relógio.
  let financeiro: unknown = null
  try {
    financeiro = await fetch(`${process.env.GZ28BR_BASE_URL || 'https://www.gz28br.com/ca'}/api/cron/financeiro`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: process.env.FINANCEIRO_KEY }),
    }).then(r => r.json())
  } catch (e) { console.error('[financeiro-ping]', e) }

  return NextResponse.json({ ok: true, scanned: msgs.length, boxes, updated, trackAsked, details, refunded, trackRefresh, moved: organizer.moved, doubts: organizer.doubts, spamDeleted: spam.deleted, spamLogFalhou: spam.logFalhou, marketingDeleted: marketing.deleted, marketingLogFalhou: marketing.logFalhou, appsPayments, staffTravel, receiptPaid, reportNet, purchases, tuningFiles, home, inboxZero, vipMail, zelle, duty, mailWatch, mailToItem, streamAnswers, financeiro, payroll })
}

// PORTÃO (11/set/2026): esta batida mexe nas caixas de e-mail, lança dinheiro, manda WhatsApp e acorda
// o robô financeiro do BR — e respondia a qualquer pedido anônimo. Só entra o cron da Vercel (Bearer
// CRON_SECRET) ou a chave de leitura (header x-read-key; `?key=` parou de valer em 14/set/2026). Nenhuma
// tela do app chama esta rota (procurado no repositório em 11/set).
export async function POST(req: NextRequest) {
  if (!cronOk(req) && !readKeyOk(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return run(false)
}
// Vercel cron calls GET every 5 min (vercel.json); force past the throttle.
export async function GET(req: NextRequest) {
  if (!cronOk(req) && !readKeyOk(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return run(true)
}
