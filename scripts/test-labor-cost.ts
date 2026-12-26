// npx tsx scripts/test-labor-cost.ts [dir com se/st/su/ro.json] — hora real do staff, custo fixo mensal e os dois markups
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'x'
import { readFileSync } from 'node:fs'
async function main() {
  const { staffHourly, fixedMonthly, markups, HOURS_PER_MONTH } = await import('../lib/laborCost')
  let bad = 0
  const eq = (name: string, got: unknown, want: unknown) => { const g = typeof got === 'number' ? Math.round(got * 100) / 100 : got, ok = JSON.stringify(g) === JSON.stringify(want); if (!ok) bad++; console.log(ok ? 'ok' : 'FAIL', name, ok ? '' : `${JSON.stringify(g)} != ${JSON.stringify(want)}`) }
  // números FICTÍCIOS: folha e fornecedor reais nunca entram no repositório
  const T = '2026-12-25', S = { id: 's', staff_id: 'a', pay_type: 'HOURLY', pay_rate: 10 }
  const wk = (id: string, to: string, hours: number, amount: number, paid: string | null = to) => ({ id, season_id: 's', amount, hours, payment_date: paid, hours_detail: { to } })
  const ln = (w: string, kind: string, amount: number) => ({ id: w + kind, season_id: 's', amount, hours: null, payment_date: T, hours_detail: JSON.stringify({ gusto_ref: { kind, wage_line: w } }) })
  const R = [wk('a', '2026-12-13', 45, 300), ln('a', 'net2', 20), ln('a', 'tax', 80), wk('b', '2026-12-20', 41, 380), ln('b', 'tax', 60), wk('c', '2026-12-27', 32, 320, null)]
  eq('custo da semana ÷ 40 h (hora extra não dilui), semana aberta fora', staffHourly([S], R, T), 10.5)
  eq('semana sem imposto lançado não conta', staffHourly([S], [...R, wk('d', '2026-12-06', 40, 900)], T), 10.5)
  eq('média por homem (mensalista 3.466,67 = 20/h)', staffHourly([{ ...S, staff_id: 'x' }, { id: 'm', staff_id: 'y', pay_type: 'MONTHLY', pay_rate: 3466.67 }], R, T), 15.25)
  eq('sem ninguém pago = null, nunca zero', staffHourly([S], [], T), null)
  const sup = (id: string, o: object) => ({ id, cost_type: 'FIXED', periodicity: 'MONTHLY', date_conclusion: null, amount_1: null, amount_2: null, ...o })
  const due = (supplier_id: string, amount: number, ms: string[]) => ms.map(m => ({ supplier_id, amount, expense_date: m + '-01', payment_date: null }))
  const Q = ['2027-01', '2027-02', '2027-03']
  const f = fixedMonthly([sup('rent', { amount_1: 1000 }), sup('apt', { amount_1: 100 }), sup('sem', { periodicity: 'SEMIANNUAL', amount_1: 600 }), sup('yr', { periodicity: 'ANNUAL', amount_1: 120 }), sup('gas', { cost_type: 'FLEET', periodicity: 'SINGLE' }), sup('sema', { cost_type: 'MARKETING', amount_1: 9999 }), sup('old', { amount_1: 50, date_conclusion: '2026-11-09' }), sup('one', { periodicity: 'SINGLE' })],
    [...due('rent', 1000, Q), ...due('apt', 145, Q), ...due('yr', 120, ['2027-02']), { supplier_id: 'gas', amount: 600, expense_date: null, payment_date: '2026-07-02' }, { supplier_id: 'gas', amount: 600, expense_date: null, payment_date: '2026-12-02' }], T)
  eq('custo fixo por fornecedor', Object.fromEntries(f.bySupplier), { rent: 1000, apt: 145, sem: 100, yr: 10, gas: 100 })
  const m = { name: '', hourly: 10, fixedHourly: 50 }, X = { income: 10600, flTax: 600, expenses: 4000, seconds: 20 * 3600 }
  eq('markup sem estrutura', markups({ ...X, member: m }).lean!.profit, 5800)
  eq('markup com estrutura', markups({ ...X, member: m }).full!.profit, 4800)
  eq('% sobre o custo sem imposto', markups({ ...X, member: m }).lean!.pct, 138.1)
  eq('margem sobre o subtotal', markups({ ...X, member: m }).lean!.margin, 58)
  eq('sem taxa: avisa, não zera', markups({ ...X, member: null }), { lean: null, full: null })
  eq('sem duties: só despesas', markups({ ...X, seconds: 0, member: null }).full!.profit, 6000)
  const dir = process.argv[2]
  if (dir) { const j = (x: string) => JSON.parse(readFileSync(`${dir}/${x}.json`, 'utf8')); const F = fixedMonthly(j('su'), j('ro'), T), nm = new Map(j('su').map((s: any) => [s.id, s.d.slice(0, 40)])); console.log('REAL staff', staffHourly(j('se'), j('st'), T)?.toFixed(4), '| fixo', F.total.toFixed(2), (F.total / HOURS_PER_MONTH).toFixed(2)); [...F.bySupplier].forEach(([k, v]) => console.log('  ', nm.get(k), v.toFixed(2))) }
  process.exit(bad ? 1 : 0)
}
main()
