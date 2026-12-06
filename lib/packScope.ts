// SCOPE DA LINHA DO PACK (Márcio, 07/10/2026: «all the info to be in the packs in packs db»; gravado pela sessão Parts & Packs).
// Cada linha de `parts`, `services`, `expenses` e `notes` diz em qual modo de venda ela vale:
//   BOTH      → nos dois (sem a chave = BOTH)
//   SHIPPED   → só no 📦 PACK SHIPPED (peças enviadas ao cliente)
//   IN_HOUSE  → só no 🚗 IN-HOUSE BUILD (o carro vem até a oficina)
//   APP_ONLY  → só no Control App (nunca aparece na loja — ex.: a nota do CatBack)
// A loja gz28us.com/shop recorta por aqui: SHIPPED = BOTH+SHIPPED · IN-HOUSE = BOTH+IN_HOUSE.
export const PACK_SCOPES = ['BOTH', 'SHIPPED', 'IN_HOUSE', 'APP_ONLY'] as const
export type PackScope = typeof PACK_SCOPES[number]

export function scopeOf(line: { scope?: unknown } | null | undefined): PackScope {
  const s = String(line?.scope || '').toUpperCase()
  return (PACK_SCOPES as readonly string[]).includes(s) ? (s as PackScope) : 'BOTH'
}

export const SCOPE_LABEL: Record<PackScope, string> = {
  BOTH: '📦🚗 BOTH',
  SHIPPED: '📦 SHIPPED',
  IN_HOUSE: '🚗 IN-HOUSE',
  APP_ONLY: '🔧 APP ONLY',
}
export const SCOPE_CLS: Record<PackScope, string> = {
  BOTH: 'bg-gray-700 text-gray-200',
  SHIPPED: 'bg-sky-800 text-sky-100',
  IN_HOUSE: 'bg-emerald-800 text-emerald-100',
  APP_ONLY: 'bg-amber-700 text-amber-50',
}

// O que a linha leva para o banco: a chave `scope` só quando a linha já tinha uma, ou quando alguém escolheu um modo que
// não é o padrão — linha antiga sem a chave continua sem ela (BOTH implícito) e não vira diff à toa.
export function scopeKey(line: { scope?: unknown } | null | undefined): { scope?: PackScope } {
  if (line == null || line.scope == null || line.scope === '') return {}
  return { scope: scopeOf(line) }
}

// VISTA DO PACK (Márcio 06/12/2026, via Parts & Packs): seletor «Tudo / In-House / Shipped» na página e no editor do pack.
// Só VISUALIZAÇÃO — nada muda no banco. In-House = BOTH + IN_HOUSE (+ sem scope); Shipped = BOTH + SHIPPED (+ sem scope);
// APP_ONLY só aparece em «Tudo». É o mesmo recorte da loja.
export const PACK_VIEWS = ['ALL', 'IN_HOUSE', 'SHIPPED'] as const
export type PackView = typeof PACK_VIEWS[number]
export const PACK_VIEW_LABEL: Record<PackView, string> = { ALL: 'ALL', IN_HOUSE: '🚗 IN-HOUSE', SHIPPED: '📦 SHIPPED' }
export function inPackView(line: { scope?: unknown } | null | undefined, view: PackView): boolean {
  if (view === 'ALL') return true
  const s = scopeOf(line)
  return s === 'BOTH' || s === view
}
