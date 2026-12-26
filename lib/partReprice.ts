// PREÇO DO ITEM NO EDITOR (25/12/2026). O preço gravado manda: abrir a tela nunca mexe nele. Antes, ao abrir, todo item com base_cost
// virava base_cost × (1 + margem) — com o preço negociado diferente disso (US.QT.035.1, margem 0), a tela mostrava o CUSTO como venda e o
// SAVE gravava. Só a MARGEM mudada na tela recalcula; voltou para a margem gravada → volta o preço gravado.
// E o SAVE só escreve o que mudou NESTA tela: uma aba velha não regrava por cima do que outra tela ou sessão gravou depois.
export type PartPrice = { id?: string; unit_price: string; base_cost?: string | null; payment_date?: string | null; mirror_src?: unknown }
export type LoadedParts = Map<string, { unit_price: string; base_cost: string; payment_date: string }>

const s = (v: unknown) => v == null ? '' : String(v)
export const loadedOf = (parts: PartPrice[]): LoadedParts =>
  new Map(parts.filter(p => p.id).map(p => [p.id!, { unit_price: s(p.unit_price), base_cost: s(p.base_cost), payment_date: s(p.payment_date) }]))

export function repriceParts<T extends PartPrice>(parts: T[], margin: number, savedMargin: number, loaded: LoadedParts): T[] {
  let changed = false
  const next = parts.map(p => {
    if (p.base_cost == null || p.base_cost === '' || p.mirror_src) return p   // item espelho da travessia: o valor é o da origem
    const base = parseFloat(p.base_cost) || 0
    if (!(base > 0)) return p   // donated stock (cost 0) is priced at MSRP, not by margin
    const l = p.id ? loaded.get(p.id) : undefined
    const price = l && margin === savedMargin && l.base_cost === s(p.base_cost) ? l.unit_price : (base * (1 + margin / 100)).toFixed(2)
    if (price === p.unit_price) return p
    changed = true
    return { ...p, unit_price: price }
  })
  return changed ? next : parts
}

export const priceTouched = (p: PartPrice, loaded: LoadedParts) => {
  const l = p.id ? loaded.get(p.id) : undefined
  return !l || l.unit_price !== s(p.unit_price) || l.base_cost !== s(p.base_cost)
}
export const dateTouched = (p: PartPrice, loaded: LoadedParts) => { const l = p.id ? loaded.get(p.id) : undefined; return !l || l.payment_date !== s(p.payment_date) }
