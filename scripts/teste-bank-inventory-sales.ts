// Bank Link × venda avulsa do estoque (só LÊ): as pernas de inventory_sales entram no pool, o repasse da Stripe aparece como candidato
// e a conta do misto fecha com a linha da Regions. npx tsx scripts/teste-bank-inventory-sales.ts
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
const MEM = 'C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/'
async function main() {
  const { candidatePool, memberAmounts, mixedNet, mixedFromPool, mixable } = await import('../lib/bankReconcile.server')
  const db: any = createClient('https://fvgpkbpqacnqxtrjsmpi.supabase.co', fs.readFileSync(MEM + 'us-service-key.txt', 'utf8').trim(), { auth: { persistSession: false } })
  const pool: any = await candidatePool(db)
  const inn = pool.inn.filter((c: any) => c.table === 'inventory_sales'), out = pool.out.filter((c: any) => c.table === 'inventory_sales')
  console.log('pool: vendas (ENTRA)', inn.map((c: any) => `${c.id.slice(0, 8)} ${c.amount} ${c.date}`), '· custos (SAI)', out.map((c: any) => `${c.id.slice(0, 8)} ${c.amount} ${c.date}`))
  const po = (pool.payouts || []).filter((p: any) => p.members.some((m: any) => m.table === 'inventory_sales'))
  console.log('repasses com venda do estoque:', JSON.stringify(po))
  const members = [{ table: 'inventory_sales', id: '4ee9ad37-77a2-4f2f-b81c-4428fb169016' }, { table: 'inventory_sales', id: '73514dcb-b876-4016-ba53-d148a224eef8' }]
  console.log('mixable:', mixable('inventory_sales'))
  const amts = await memberAmounts(db, members)
  console.log('valores gravados (com sinal):', [...amts.entries()])
  const { data: line } = await db.from('bank_transactions').select('id, amount, date, name, match_status').eq('id', '3917d6a9-7275-477a-af38-061e607e903a').single()
  console.log('linha da Regions:', line)
  console.log('misto pelo valor gravado:', JSON.stringify(mixedNet(Number(line.amount), members.map(m => ({ ...m, amount: amts.get(m.table + ':' + m.id)! })))))
  const fp = mixedFromPool(pool, Number(line.amount), members)
  console.log('misto pelo pool: missing', fp.missing, 'both', fp.both, 'ok', fp.net.ok, 'net', fp.net.net)
}
main()
