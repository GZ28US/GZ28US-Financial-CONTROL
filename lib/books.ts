// OS TRÊS LIVROS (Márcio, 30/11/2026, pela sessão US): «GZ28LEGACY · GZ28US · GZ28BR. Assim devem ser as nomenclaturas. Paid By
// GZ28LEGACY, etc… Paid For GZ28US, etc…» · «mude toda a movimentação de BR pra LEGACY com o US, pra não confundir quando vierem
// as do BR» · «são 3 livros agora, LEGACY, US e BR; US cruza o flow com LEGACY e BR; LEGACY e BR cruzam o flow entre eles».
//
//   GZ28LEGACY = o livro antigo do Brasil — tudo o que este app chamava de «GZ28BR» até 30/11/2026.
//   GZ28BR     = o livro NOVO do Brasil (nasceu vazio em 26/11/2026).
//   GZ28US     = este app.
//
// No FLOW com o US os dois livros do Brasil devem/pagam do MESMO lado («não são 3 livros do lado do US»): um lado Brasil, com cada
// linha dizendo de qual livro é. Por isso toda régua que perguntava «é o BR?» pergunta isBR(): GZ28LEGACY ou GZ28BR.
export const GZ28US = 'GZ28US'
export const GZ28LEGACY = 'GZ28LEGACY'
export const GZ28BR = 'GZ28BR'
/** Os dois livros do Brasil, na ordem em que as telas os oferecem. */
export const BR_BOOKS = [GZ28LEGACY, GZ28BR] as const
export type BrBook = typeof BR_BOOKS[number]
/** As três empresas / livros que pagam e recebem. */
export const COMPANIES = [GZ28US, GZ28LEGACY, GZ28BR] as const
/** O livro do Brasil que uma régua grava quando não há escolha: LEGACY é o padrão (Márcio 30/11/2026). */
export const BR_DEFAULT: BrBook = GZ28LEGACY
const up = (v: unknown) => String(v ?? '').trim().toUpperCase()
/** É o lado Brasil (qualquer um dos dois livros)? */
export const isBR = (v: unknown): boolean => { const s = up(v); return s === GZ28LEGACY || s === GZ28BR }
/** Qual livro do Brasil a linha cita (null quando não é do lado Brasil). */
export const brBook = (v: unknown): BrBook | null => { const s = up(v); return s === GZ28LEGACY ? GZ28LEGACY : s === GZ28BR ? GZ28BR : null }
/** Filtro do PostgREST para «a coluna cita um dos livros do Brasil» (para .or()). */
export const orBR = (...cols: string[]) => cols.flatMap(c => BR_BOOKS.map(b => `${c}.ilike.${b.toLowerCase()}`)).join(',')
