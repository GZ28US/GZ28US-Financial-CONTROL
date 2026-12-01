// Conferência dos TRÊS LIVROS (só LÊ os dois bancos): o saldo do GZ-FLOW, por tipo, por era e por livro do Brasil — para comparar
// com docs/FLOW-BASELINE-ANTES-GZ28LEGACY-2026-11-30.json antes e depois da troca GZ28BR → GZ28LEGACY. npx tsx scripts/teste-tres-livros.ts
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
const MEM = 'C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/'
const key = (f: string) => fs.readFileSync(MEM + f, 'utf8').trim()
async function main() {
  const { intercompanyLedger } = await import('../lib/intercompanyLedger.server')
  const { readCrossingRows } = await import('../lib/crossingBalance.server')
  const { computeCrossingBalance } = await import('../lib/crossingBalance')
  const us = createClient('https://fvgpkbpqacnqxtrjsmpi.supabase.co', key('us-service-key.txt'), { auth: { persistSession: false } })
  const br = createClient('https://saaowriaptbvfoqoykrh.supabase.co', key('br-service-key.txt'), { auth: { persistSession: false } })
  const L = await intercompanyLedger({ us, br } as any)
  const loose: Record<string, number> = {}
  for (const l of L.looseEnds) loose[l.kind] = (loose[l.kind] || 0) + 1
  const out = {
    brOwesUs: L.brOwesUs, ledger: { brOwes: L.totals.brOwes, usOwes: L.totals.usOwes, byKind: L.totals.byKind, byBook: L.totals.byBook, eras: L.eras, entries: L.entries.length, transfers: L.transfers.length, looseEnds: loose },
    espelhoAntigo: computeCrossingBalance(await readCrossingRows({ us, br } as any)).brOwesUs,
  }
  console.log(JSON.stringify(out, null, 1))
  const base = JSON.parse(fs.readFileSync('docs/FLOW-BASELINE-ANTES-GZ28LEGACY-2026-11-30.json', 'utf8')).flowAoVivo
  const same = (a: number, b: number) => Math.abs(a - b) < 0.005
  console.log('\nvs baseline:', same(out.brOwesUs, base.brOwesUs) ? 'SALDO IGUAL ao centavo' : `SALDO DIFERENTE: ${out.brOwesUs} × ${base.brOwesUs}`,
    '·', same(out.ledger.brOwes, base.ledger.brOwes) && same(out.ledger.usOwes, base.ledger.usOwes) ? 'lados iguais' : `lados: ${out.ledger.brOwes}/${out.ledger.usOwes} × ${base.ledger.brOwes}/${base.ledger.usOwes}`,
    '·', out.ledger.entries === base.ledger.entries ? `${out.ledger.entries} lançamentos` : `lançamentos ${out.ledger.entries} × ${base.ledger.entries}`,
    '·', same(out.espelhoAntigo, base.espelhoAntigo.brOwesUs) ? 'espelho igual' : `espelho ${out.espelhoAntigo} × ${base.espelhoAntigo.brOwesUs}`)
}
main()
