// CAR DEALS · ramo vendedor (só LÊ): Client → Tripa Trading de cada deal, com a régua da tela. npx tsx scripts/teste-car-deals-seller.ts
// Caso que pediu (02/12/2026): Compra 21 (RedHot US.042) — o repasse do GZ28 à Tripa (despesa paga) tem de abater o que o cliente
// deve à Tripa, senão o Sidney aparece devendo 1.600,08.
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
const MEM = 'C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/'
async function main() {
  const L = await import('../lib/carDeals')
  const db: any = createClient('https://fvgpkbpqacnqxtrjsmpi.supabase.co', fs.readFileSync(MEM + 'us-service-key.txt', 'utf8').trim(), { auth: { persistSession: false } })
  const [d, ms, o, m, a] = await Promise.all([
    db.from('car_deals').select(L.DEAL_SELECT).neq('status', 'CANCELLED').order('deal_no'),
    db.from('deal_milestones').select('*'), db.from('deal_obligations').select('*'), db.from('deal_movements').select('*'), db.from('deal_allocations').select('*'),
  ])
  const flat = await L.withPurchaseInvoices(db, (d.data || []).map(L.flatDeal))
  const invIds = flat.flatMap(L.dealInvoiceIds)
  const [ch, inc, exp] = await Promise.all([
    db.from('deal_charges').select('*'),
    db.from('invoice_incomes').select(L.POSITION_INCOME_COLS).in('invoice_id', invIds),
    db.from('invoice_expenses').select(L.POSITION_EXPENSE_COLS).in('invoice_id', invIds),
  ])
  const ctx = { charges: ch.data || [], obligations: o.data || [], movements: m.data || [], allocations: a.data || [], milestones: ms.data || [], incomes: inc.data || [], expenses: exp.data || [], exporterIncomes: await L.loadExporterIncomes(db, flat) }
  for (const deal of flat) {
    const p = L.dealPositions(deal, ctx)
    const st = p.find((x: any) => x.key === 'CLIENT>TRIPA_TRADING')!, gt = p.find((x: any) => x.key === 'GZ28US>TRIPA_TRADING')!
    if (!st.owed && !gt.owed) continue
    console.log(`Compra ${deal.deal_no}`.padEnd(11), `C→T owed ${st.owed} paid ${st.paid} open ${st.open}`.padEnd(52), `| G→T owed ${gt.owed} paid ${gt.paid} open ${gt.open}`)
  }
}
main()
