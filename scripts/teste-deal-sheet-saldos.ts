// PLANILHA DO TRIPA (só LÊ): total, pago e saldo de cada deal, pela mesma função que monta a planilha. npx tsx scripts/teste-deal-sheet-saldos.ts
// Caso que pediu (03/12/2026, Márcio pela CC Sidney): carro pago pelo GZ28 não tem valor do carro na planilha, e as saídas
// Tripa Trading → GZ28US entram no saldo. Esperado: C14 −14.600 · C15 −3.780,88 · C16 −42.400 · C17 +23.281 · C19 0 · C25 −9.468,28.
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
const MEM = 'C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/'
async function main() {
  const { buildDealSheet } = await import('../lib/dealSheet.server')
  const db: any = createClient('https://fvgpkbpqacnqxtrjsmpi.supabase.co', fs.readFileSync(MEM + 'us-service-key.txt', 'utf8').trim(), { auth: { persistSession: false } })
  const { data: deals } = await db.from('car_deals').select('id, deal_no').neq('status', 'CANCELLED').order('deal_no')
  for (const d of deals || []) {
    const s = await buildDealSheet(db, d.id, 'GZ28')
    if (!s) continue
    console.log(String(d.deal_no).padEnd(18), `total ${s.total}`.padEnd(18), `pago ${s.paid}`.padEnd(18), `${s.balanceLabel} ${s.balance}`.padEnd(32), `linhas ${s.payments}`, s.hash.slice(0, 8))
  }
}
main()
