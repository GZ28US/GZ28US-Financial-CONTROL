// SERVER-ONLY — catálogo da SHOP BR para UM carro: as peças do Parts DB do US com fitment daquele carro, já com o preço de
// venda em R$ (lib/shopBr.ts), o ganho estimado e a janela de entrega. É o que a loja (gz28br.com) lê.
//
// O QUE NUNCA SAI DAQUI para o público: custo, desconto, fornecedor, margem. Só nome, part number, categoria, foto, peso,
// preço final em R$, ganho e prazo. O detalhamento do preço (`breakdown`) só sai para quem chama com a chave (uso interno).
//
// Config em shop_config (banco US), tudo opcional:
//   shop_br_nf_pct            alíquota da NF de venda embutida no preço (número, %). Sem ela = 0 (ainda sem emissor de NF).
//   shop_br_import_days_min / _max   prazo da perna de importação (Miami → São Paulo → loja), em dias corridos.
// Cotação: último BID fechado de fx_usd_brl_daily (o mesmo do resto do app).
import type { SupabaseClient } from '@supabase/supabase-js'
import { SHOP_BR_CARS, shopBrCar, partFitsCar, partYearsForCar, shopBrPrice, partGainHp, type ShopBrCarDef, type ShopBrPrice } from './shopBr'

// A foto sai pelo NOSSO endereço (/api/shop-br/img): o link cru do Parts DB é do site do fornecedor.
const IMG = 'https://www.gz28us.com/ca/api/shop-br/img?id='
const COLS = 'id, item, alias, shop_name_pt, part_number, category, image_url, is_kit, kit_items, weight_lbs, unit_price, tax, shipping, handling, extra, quantity, supplier_id, fitment, est_gain_hp, est_gain_by_car, shop_locked, shop_br_hidden, lead_days_min, lead_days_max'
export type ShopBrItem = {
  id: string; name: string; part_number: string | null; category: string | null; image_url: string | null; is_kit: boolean
  price_brl: number | null; gain_hp: number | null; years: number[]; all_years: boolean
  lead_days: { min: number; max: number } | null
  breakdown?: ShopBrPrice | null; supplier?: string | null
}
export type ShopBrCatalog = { car: ShopBrCarDef; rate: number; rate_day: string | null; nf_pct: number; items: ShopBrItem[]; counts: { total: number; priced: number; unpriced: number } }

async function pageAll<T>(q: (a: number, b: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await q(a, a + 999)
    if (error) throw new Error(error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) return out
  }
}
const num = (v: unknown) => { const x = Number(typeof v === 'object' && v !== null ? NaN : v); return Number.isFinite(x) ? x : null }

export async function shopBrCatalog(db: SupabaseClient, slug: string, opts: { internal?: boolean } = {}): Promise<ShopBrCatalog | null> {
  const car = shopBrCar(slug)
  if (!car) return null
  const [parts, fx, cfg, sups] = await Promise.all([
    pageAll<Record<string, unknown>>((a, b) => db.from('parts_database').select(COLS).order('item').range(a, b)),
    db.from('fx_usd_brl_daily').select('dia, bid').order('dia', { ascending: false }).limit(1),
    db.from('shop_config').select('key, value').in('key', ['shop_br_nf_pct', 'shop_br_import_days_min', 'shop_br_import_days_max']),
    pageAll<{ id: string; name: string; lead_days_min: number | null; lead_days_max: number | null }>((a, b) => db.from('suppliers').select('id, name, lead_days_min, lead_days_max').range(a, b)),
  ])
  if (fx.error) throw new Error(fx.error.message)
  const rate = Number(fx.data?.[0]?.bid) || 0
  const conf = new Map((cfg.data || []).map(c => [c.key as string, num(c.value)]))
  const nfPct = conf.get('shop_br_nf_pct') ?? 0
  const impMin = conf.get('shop_br_import_days_min'), impMax = conf.get('shop_br_import_days_max')
  const supBy = new Map(sups.map(s => [s.id, s]))
  const items: ShopBrItem[] = []
  for (const p of parts) {
    if (p.shop_br_hidden === true) continue   // fora da loja BR por decisão de quem cuida do mix (Parts & Packs, 21/12/2026)
    if (!partFitsCar(p.fitment, car)) continue
    const price = shopBrPrice(p as never, rate, nfPct)
    const sup = p.supplier_id ? supBy.get(String(p.supplier_id)) : undefined
    const years = partYearsForCar(p.fitment, car)
    // janela = fornecedor (pedido → forwarder na Flórida) + importação; só aparece quando as DUAS pernas estão preenchidas
    // prazo próprio da PEÇA (feita sob encomenda etc.): preenchidos os DOIS, vencem o do fornecedor (Parts & Packs, 21/12/2026)
    const own = p.lead_days_min != null && p.lead_days_max != null ? { min: Number(p.lead_days_min), max: Number(p.lead_days_max) } : null
    const base = own && Number.isFinite(own.min) && Number.isFinite(own.max) ? own
      : sup && sup.lead_days_min != null && sup.lead_days_max != null ? { min: Number(sup.lead_days_min), max: Number(sup.lead_days_max) } : null
    const lead = base && impMin != null && impMax != null ? { min: base.min + impMin, max: base.max + impMax } : null
    const it: ShopBrItem = {
      id: String(p.id), name: String(p.shop_name_pt || p.alias || p.item || '').trim(), part_number: (p.part_number as string) || null, category: (p.category as string) || null,
      image_url: String(p.image_url || '').toLowerCase().startsWith('https://') ? IMG + String(p.id) : null, is_kit: !!p.is_kit, price_brl: price ? price.brl : null,
      gain_hp: partGainHp(p.est_gain_hp, p.est_gain_by_car, car.version), years, all_years: years.length === car.years.length, lead_days: lead,
    }
    if (opts.internal) { it.breakdown = price; it.supplier = sup?.name || null }
    items.push(it)
  }
  const priced = items.filter(i => i.price_brl != null).length
  return { car, rate, rate_day: (fx.data?.[0]?.dia as string) || null, nf_pct: nfPct, items, counts: { total: items.length, priced, unpriced: items.length - priced } }
}
export const shopBrCars = () => SHOP_BR_CARS
