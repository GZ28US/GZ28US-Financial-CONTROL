// ════════════════════════════════════════════════════════════════════════════
// lib/partners.ts · 03/12/2026 — OS 3 SÓCIOS DA LLC, UMA LISTA SÓ (módulo PURO: tela, robôs e financeiro leem daqui)
//
// Márcio, 03/12/2026: «CONTA-CORRENTE para os 3 sócios: todos os incomes e expenses têm que ter as opções de paid by
// and paid for Beto, Chefe e Dema, onde haverá o controle de quanto cada sócio tem de $ ou deve à empresa» ·
// «deixam de existir as despesas pessoais dos sócios, elas passam pra esta conta-corrente».
//
// O CÓDIGO é o APELIDO do cadastro do staff em maiúsculas (staff.nickname). QUEM É SÓCIO já estava no cadastro: o POSITION
// diz «… - Owner» (CEO/CFO/CTO - Owner). O is_partner que nasceu ao lado era campo duplicado e caiu (Márcio 04/12/2026:
// «LIMPE TODOS OS CAMPOS DUPLICADOS»; MIGRATION_limpa_duplicados_socios.sql).
// Esta lista é o espelho do cadastro para o código que roda sem banco (régua de pagador, robôs da conciliação):
// sócio novo ou apelido trocado no cadastro = mudar AQUI também (a tela da conta-corrente avisa quando não acha o apelido).
//
// A RÉGUA DA CONTA-CORRENTE (lib/financials.ts partnerAccount):
//   · PAID BY sócio, PAID FOR empresa  → CRÉDITO do sócio (pagou conta nossa do bolso = aporte em espécie);
//   · PAID FOR sócio, PAID BY outro     → DÉBITO do sócio (a empresa — ou outro sócio — pagou conta pessoal dele);
//   · PAID BY e PAID FOR o mesmo sócio  → não mexe no saldo (é dele com dele; fica no extrato como informação);
//   · renda RECEIVED BY sócio           → DÉBITO do sócio (dinheiro da empresa ficou com ele);
//   · livro de capital (LEDGERS)        → aporte = crédito, retirada = débito.
// Saldo positivo = a empresa deve ao sócio; negativo = o sócio deve à empresa.
// Conta paga PARA sócio (PAID FOR) não é despesa da empresa: sai do DRE e vira retirada no DFC e no Balanço.

export const PARTNERS = [
  { code: 'DEMA', nickname: 'Dema', member: 'Márcio De Maria' },
  { code: 'CHEFE', nickname: 'Chefe', member: 'Heraldo Bueno' },
  { code: 'BETO', nickname: 'Beto', member: 'Humberto Gonçalves' },
  // C2B (Márcio 04/12/2026: «Crie mais um livro, C2B, e separe C2B de Beto … no Beto ficam só as transações do kit Hellion Turbo»):
  // a C2B Agency LLC, empresa do Humberto, que pagou galpão, caução, obra e mandou os wires do empréstimo. Livro próprio, sem staff.
  { code: 'C2B', nickname: 'C2B', member: 'C2B Agency LLC', staffless: true },
] as const
export type PartnerCode = typeof PARTNERS[number]['code']
export const PARTNER_CODES: readonly string[] = PARTNERS.map(p => p.code)

// Sócio = POSITION com «Owner» (o campo que já existia). Uma régua só, para tela e financeiro.
export const isOwnerPosition = (position: unknown): boolean => /\bowner\b/i.test(String(position ?? ''))

const up = (v: unknown) => String(v ?? '').trim().toUpperCase()
export const isPartnerCode = (v: unknown): boolean => PARTNER_CODES.includes(up(v))
export const partnerOf = (v: unknown) => PARTNERS.find(p => p.code === up(v)) || null
// capital_events.member guarda o NOME (dropdown do LEDGERS); aceita nome, primeiro nome ou apelido.
export function partnerFromMember(member: unknown) {
  const m = String(member ?? '').trim().toLowerCase()
  if (!m) return null
  return PARTNERS.find(p => p.member.toLowerCase() === m || p.nickname.toLowerCase() === m || p.member.toLowerCase().split(' ')[0] === m.split(' ')[0]) || null
}
