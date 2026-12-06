// FITMENT DA PEÇA (Márcio 06/12/2026: «add the fitment field and fill it in. all the parts must have it's fitment»).
// parts_database.fitment = lista dos carros em que a peça serve, no MESMO formato dos carros do pack:
//   { manufacturer, brand, model, version, years[] }   version '' = todas as versões · years [] = todos os anos
//   [{ universal: true }]                              peça universal (fluido, conexão, ferramenta…)
//   []                                                 ainda sem fitment — a tela de Parts avisa
export type FitCar = { manufacturer: string; brand: string; model: string; version: string; years: number[] }
export type FitEntry = FitCar | { universal: true }

export const isUniversal = (f: unknown): boolean => Array.isArray(f) && f.some((e: any) => e?.universal === true)
export const hasFitment = (f: unknown): boolean => Array.isArray(f) && f.length > 0

export function fitCars(f: unknown): FitCar[] {
  if (!Array.isArray(f)) return []
  return f.filter((e: any) => e && !e.universal && e.model).map((e: any) => ({
    manufacturer: String(e.manufacturer || ''), brand: String(e.brand || ''), model: String(e.model || ''),
    version: String(e.version || ''), years: Array.isArray(e.years) ? e.years.map(Number).filter(Number.isFinite).sort((a: number, b: number) => a - b) : [],
  }))
}

// 2015,2016,2017,2019 → "2015–17, 2019"
export function yearsLabel(ys: number[]): string {
  if (!ys.length) return 'all years'
  const s = [...new Set(ys)].sort((a, b) => a - b), out: string[] = []
  for (let i = 0; i < s.length;) {
    let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++
    out.push(j === i ? String(s[i]) : `${s[i]}–${String(s[j]).slice(-2)}`); i = j + 1
  }
  return out.join(', ')
}

export const fitCarLabel = (c: FitCar): string => `${[c.brand, c.model, c.version].filter(Boolean).join(' ')} · ${yearsLabel(c.years)}`

// Texto corrido para a busca da tela de Parts («trx» acha as peças que servem no TRX).
export function fitmentSearchText(f: unknown): string {
  if (isUniversal(f)) return 'universal'
  return fitCars(f).map(c => `${c.brand} ${c.model} ${c.version} ${c.years.join(' ')}`).join(' ').toLowerCase()
}
