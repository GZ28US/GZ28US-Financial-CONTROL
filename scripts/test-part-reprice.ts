// npx tsx scripts/test-part-reprice.ts — abrir o editor não mexe no preço; margem mudada recalcula; aba velha não regrava
import { loadedOf, repriceParts, priceTouched, dateTouched } from '../lib/partReprice'
const P = [{ id: 'a', unit_price: '2545.38', base_cost: '2288.51' }, { id: 'b', unit_price: '694.00', base_cost: '0' }, { id: 'm', unit_price: '9.00', base_cost: '5', mirror_src: 'x' }, { unit_price: '12.00', base_cost: '12.00' }]
const L = loadedOf(P); let bad = 0
const ok = (n: string, c: boolean) => { console.log(c ? 'ok' : 'FAIL', n); if (!c) bad++ }
ok('abrir (margem 0) não muda nada', repriceParts(P, 0, 0, L) === P)
ok('abrir (margem 20 gravada) mantém o preço gravado', repriceParts(P.slice(0, 3), 20, 20, L)[0].unit_price === '2545.38')
const up = repriceParts(P, 10, 0, L)
ok('margem 10: custo × 1,10', up[0].unit_price === '2517.36' && up[3].unit_price === '13.20')
ok('custo 0 e espelho não mexem', up[1].unit_price === '694.00' && up[2].unit_price === '9.00')
ok('volta à margem gravada = volta o preço gravado', repriceParts(up, 0, 0, L)[0].unit_price === '2545.38')
ok('sem mudança: SAVE não escreve preço nem data', P.slice(0, 3).every(p => !priceTouched(p, L) && !dateTouched(p, L)))
ok('mudou: SAVE escreve', priceTouched(up[0], L))
const ed = { id: 'a', unit_price: '100.00', base_cost: '100.00' }; L.set('a', loadedOf([ed]).get('a')!)
ok('item editado na mão fica no preço digitado', repriceParts([ed], 0, 0, L)[0].unit_price === '100.00')
process.exit(bad ? 1 : 0)
