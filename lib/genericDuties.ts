// DUTIES GENÉRICAS — cartões FIXOS no topo da página /duties/self de TODO mundo. Não têm linha em invoice_duties: cada toque vai
// para duty_events com duty_id null e a descrição abaixo (é ela que separa uma da outra nos relatórios e na folha por hora).
// DONE zera o cronômetro e o cartão fica. O cronômetro corre no celular (localStorage).
//   MANOBRAS — Márcio, 02/ago/2026.
//   SHOP / PARTS RUN / MEETING — Márcio, 07/12/2026 (via Processos & Legais 2): «arrumação/limpeza da oficina e ferramentas ·
//   saída pra busca/compra de peças/ferramentas · reunião/programação de trabalho».
// As descrições são CHAVE do histórico: mudar o texto abre um banco novo. Não mexa sem acertar os eventos antigos.
export const GENERIC_DUTIES = [
  { id: 'MANOBRAS', desc: 'MANOBRAS — cars OUT (morning) / cars IN (end of day)', hint: 'Any member, any time — whoever does it gets the credit.' },
  { id: 'SHOP', desc: 'SHOP — cleaning & organizing the shop and tools', hint: 'Cleaning the shop, putting tools back in place.' },
  { id: 'PARTS_RUN', desc: 'PARTS RUN — going out to pick up / buy parts & tools', hint: 'Leaving the shop to pick up or buy parts and tools.' },
  { id: 'MEETING', desc: 'MEETING — work planning & schedule', hint: 'Meeting / planning the work with the shop.' },
] as const
export type GenericId = typeof GENERIC_DUTIES[number]['id']
export const GENERIC_IDS: readonly string[] = GENERIC_DUTIES.map(g => g.id)
export const isGenericId = (id: string): id is GenericId => GENERIC_IDS.includes(id)
export const genericDesc = (id: string) => GENERIC_DUTIES.find(g => g.id === id)?.desc || ''
export const genericShort = (id: string) => genericDesc(id).split(' — ')[0] || id
