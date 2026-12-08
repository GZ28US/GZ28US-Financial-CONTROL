// SHOP BR (gz28br.com) — a régua de PREÇO e de FITMENT da loja do Brasil. Puro: sem banco, sem rede.
// Spec: docs/SPEC-SHOP-BR-GZ28BR-COM-C8-2026-12-08.md (Márcio, 07–08/12/2026, via Parts & Packs).
//
// PREÇO de uma peça comprada nos EUA (§4 do spec), por UNIDADE:
//   1. custo US  = tudo que o US paga: peça (unit_price) + imposto + frete US + handling + extra da linha (÷ quantidade)
//   2. × 1,05    = lucro líquido do US → é o CUSTO DO BR pela peça (e o valor da invoice US→BR)
//   3. + importação por peso: lbs → kg × US$ 50/kg (PowerTrade Miami → São Paulo) — fica como despesa do BR
//   4. × 1,30    = markup do BR sobre o custo posto no Brasil
//   5. imposto da NF de venda EMBUTIDO, por dentro: preço ÷ (1 − alíquota). A alíquota vem do emissor de NF (config), 0 até existir.
//   6. × cotação do dia → R$
// Peça sem peso não tem custo de importação → não tem preço (a loja mostra «sob consulta»).
import type { FitCar } from './fitment'
import { fitCars } from './fitment'

export const SHOP_BR_US_PROFIT = 0.05
export const SHOP_BR_IMPORT_USD_PER_KG = 50
export const SHOP_BR_MARKUP = 0.30
export const LBS_PER_KG = 2.2046

export type ShopBrCar = { brand: string; model: string; version: string; year: number }
export type ShopBrCarDef = { slug: string; brand: string; model: string; version: string; label: string; engine: string; years: number[]; stockHp: number }
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
// Os carros da loja. Hoje só os Corvette C8 (lib/carData.ts). Potência de fábrica em hp SAE (GM): Stingray 495 (com escape
// de performance; 490 sem), Z06 670, E-Ray 655 (495 do V8 + 160 do motor elétrico), ZR1 1.064.
export const SHOP_BR_CARS: ShopBrCarDef[] = [
  { slug: 'corvette-c8-stingray', brand: 'CHEVROLET', model: 'CORVETTE', version: 'Stingray 6.2', label: 'Corvette C8 Stingray', engine: '6.2 V8 LT2', years: range(2020, 2026), stockHp: 495 },
  { slug: 'corvette-c8-z06', brand: 'CHEVROLET', model: 'CORVETTE', version: 'Z06 5.5', label: 'Corvette C8 Z06', engine: '5.5 V8 LT6', years: range(2023, 2026), stockHp: 670 },
  { slug: 'corvette-c8-e-ray', brand: 'CHEVROLET', model: 'CORVETTE', version: 'E-Ray 6.2', label: 'Corvette C8 E-Ray', engine: '6.2 V8 LT2 + elétrico', years: range(2024, 2026), stockHp: 655 },
  { slug: 'corvette-c8-zr1', brand: 'CHEVROLET', model: 'CORVETTE', version: 'ZR1 5.5TT', label: 'Corvette C8 ZR1', engine: '5.5 V8 biturbo LT7', years: range(2025, 2026), stockHp: 1064 },
]
export const shopBrCar = (slug: string) => SHOP_BR_CARS.find(c => c.slug === slug) || null

const up = (s: unknown) => String(s ?? '').trim().toUpperCase()
// Uma entrada de fitment serve ao carro? version '' = todas as versões; years [] = todos os anos. Sem `year`: qualquer ano do carro.
export function fitEntryMatches(f: FitCar, car: { brand: string; model: string; version: string; years: number[] }, year?: number): boolean {
  if (up(f.model) !== up(car.model)) return false
  if (f.brand && up(f.brand) !== up(car.brand)) return false
  if (f.version && up(f.version) !== up(car.version)) return false
  const ys = Array.isArray(f.years) ? f.years.map(Number) : []
  if (!ys.length) return true
  return year != null ? ys.includes(year) : ys.some(y => car.years.includes(y))
}
// Peça universal NÃO entra: a página do carro lista o que tem fitment DAQUELE carro.
export const partFitsCar = (fitment: unknown, car: ShopBrCarDef, year?: number) => fitCars(fitment).some(f => fitEntryMatches(f, car, year))
// Anos do carro que a peça atende (para o aviso «só 2023–2026» na peça).
export const partYearsForCar = (fitment: unknown, car: ShopBrCarDef): number[] => car.years.filter(y => fitCars(fitment).some(f => fitEntryMatches(f, car, y)))

export type PartCostRow = { unit_price: number | string | null; tax: number | string | null; shipping: number | string | null; handling: number | string | null; extra: number | string | null; quantity: number | string | null; weight_lbs: number | string | null }
export type ShopBrPrice = { usCostUsd: number; brCostUsd: number; weightKg: number; importUsd: number; landedUsd: number; retailUsd: number; nfPct: number; finalUsd: number; rate: number; brl: number }
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const r2 = (v: number) => Math.round(v * 100) / 100

// null = não dá para precificar (sem custo, sem peso ou sem cotação).
export function shopBrPrice(p: PartCostRow, rate: number, nfPct = 0): ShopBrPrice | null {
  const qty = n(p.quantity) > 0 ? n(p.quantity) : 1
  const unit = n(p.unit_price), lbs = n(p.weight_lbs)
  if (!(unit > 0) || !(lbs > 0) || !(rate > 0) || !(nfPct >= 0 && nfPct < 100)) return null
  const usCostUsd = unit + (n(p.tax) + n(p.shipping) + n(p.handling) + n(p.extra)) / qty
  const brCostUsd = usCostUsd * (1 + SHOP_BR_US_PROFIT)
  const weightKg = lbs / LBS_PER_KG
  const importUsd = weightKg * SHOP_BR_IMPORT_USD_PER_KG
  const landedUsd = brCostUsd + importUsd
  const retailUsd = landedUsd * (1 + SHOP_BR_MARKUP)
  const finalUsd = retailUsd / (1 - nfPct / 100)
  return { usCostUsd: r2(usCostUsd), brCostUsd: r2(brCostUsd), weightKg: Math.round(weightKg * 1000) / 1000, importUsd: r2(importUsd), landedUsd: r2(landedUsd), retailUsd: r2(retailUsd), nfPct, finalUsd: r2(finalUsd), rate, brl: r2(finalUsd * rate) }
}

// Ganho estimado da peça NAQUELE carro, em hp SAE: a exceção por versão ganha do valor geral.
export function partGainHp(estGainHp: unknown, estGainByCar: unknown, version: string): number | null {
  const by = estGainByCar && typeof estGainByCar === 'object' ? (estGainByCar as Record<string, unknown>) : {}
  const k = Object.keys(by).find(x => up(x) === up(version))
  const v = k != null ? by[k] : estGainHp
  const x = Number(v)
  return v == null || v === '' || !Number.isFinite(x) || x === 0 ? null : x
}
