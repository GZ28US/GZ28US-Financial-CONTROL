/* eslint-disable @typescript-eslint/no-explicit-any */
// A quote para o cliente não mostra FL tax (25/12/2026) — npx tsx scripts/test-quote-face.ts [rev.json] [saida.pdf]
import { readFileSync, writeFileSync } from 'node:fs'
import { clientFace, exclFlTax } from '../lib/quoteFace.server'
import { revisionPdf } from '../lib/docPdf.server'
let bad = 0
const ok = (n: string, c: boolean, x: any = '') => { if (!c) bad++; console.log(c ? 'ok ' : 'FAIL', n, x) }
const sum = (d: any) => d.installments.reduce((s: number, i: any) => s + i.amount_cents, 0)
const mk = (inst: any[], o: any = {}) => ({ totals: { parts: 20000, services: 17993.5, subtotal: 37993.5, discount: 0, taxable: true, fl_tax: 2342.11, fl_status: 'TAXABLE', fl_label: 'x', grand: 40335.61, ...o }, installments: inst })
const std = [{ seq: 1, pct: 100, basis: 'ITEMS', amount_cents: 2234211 }, { seq: 2, pct: 50, basis: 'SERVICES', amount_cents: 899675 }, { seq: 3, pct: 50, basis: 'SERVICES', amount_cents: 899675 }]
const a = exclFlTax(mk(std))
ok('total sem imposto', a.totals.grand === 37993.5 && a.totals.fl_tax === 0 && a.totals.excl_fl_tax)
ok('plano fecha no total', sum(a) === 3799350 && a.installments[0].amount_cents === 2000000, a.installments.map((i: any) => i.amount_cents))
ok('nenhum valor com imposto no JSON', !/40335|2342|2234211/.test(JSON.stringify(a)))
const b = exclFlTax(mk([{ seq: 1, pct: 50, basis: null, amount_cents: 1 }, { seq: 2, pct: 50, basis: null, amount_cents: 1 }], { discount: 1000 }))
ok('desconto', b.totals.grand === 36993.5 && sum(b) === 3699350)
const c = exclFlTax(mk([{ seq: 1, pct: null, amount_cents: 1000000 }, { seq: 2, pct: null, amount_cents: 3033561 }]))
ok('valor fixo: última fecha', c.installments[0].amount_cents === 1000000 && sum(c) === 3799350)
const e = exclFlTax(mk([{ seq: 1, pct: null, amount_cents: 3900000 }, { seq: 2, pct: null, amount_cents: 133561 }]))
ok('borda: proporcional e positivo', sum(e) === 3799350 && e.installments.every((i: any) => i.amount_cents > 0))
const ex = mk(std, { taxable: false, fl_tax: 0, fl_status: 'EXPORT' }); ok('isenta: intacta', exclFlTax(ex) === ex)
const rev = { id: 'r', kind: 'QUOTE', document: mk(std) }
const st = (o: any = {}) => ({ live: rev, bundle: { invoice: { hiring_date: null } }, approvals: [], ...o }) as any
ok('quote aberta: sem imposto', !!clientFace(st()).totals.excl_fl_tax)
ok('aprovada: com imposto', clientFace(st({ approvals: [{ revision_id: 'r' }] })) === rev.document)
ok('contratada: com imposto', clientFace(st({ bundle: { invoice: { hiring_date: '2026-12-25' } } })) === rev.document)
ok('aditivo: com imposto', clientFace(st({ live: { ...rev, kind: 'CHANGE_ORDER' } })) === rev.document)
if (process.argv[2]) { const r = JSON.parse(readFileSync(process.argv[2], 'utf8'))[0]; const f = exclFlTax(r.document); console.log('real', f.totals.grand, f.installments.map((i: any) => i.amount_cents)); writeFileSync(process.argv[3], revisionPdf({ document: f, seq: r.seq, sha256: r.sha256, cert: 'none' })) }
process.exit(bad ? 1 : 0)
