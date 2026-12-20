// ════════════════════════════════════════════════════════════════════════════
// lib/partners.ts · 03/12/2026 — OS LIVROS DE SÓCIO E PARTE RELACIONADA, UMA LISTA SÓ (módulo PURO: tela, robôs e financeiro leem daqui)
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
// A RÉGUA DA CONTA-CORRENTE (19/12/2026 — decisões do Márcio na auditoria das 5 contas; motor único lib/contaCorrente.server.ts):
//   · PAID BY membro, PAID FOR empresa  → CRÉDITO na CONTA-CORRENTE do membro (pagou conta nossa do bolso = a empresa deve a ele).
//                                          NUNCA é capital. Capital só existe por linha EXPLÍCITA em capital_events (member = CÓDIGO).
//   · PAID FOR membro, PAID BY outro     → DÉBITO na conta-corrente (a empresa — ou outro membro — pagou conta pessoal dele);
//   · PAID BY e PAID FOR o mesmo membro  → não mexe no saldo (é dele com dele; fica no extrato como informação);
//   · renda RECEIVED BY membro           → DÉBITO (dinheiro da empresa ficou com ele);
//   · financing com partner_code         → EMPRÉSTIMO do membro (natureza própria; nunca casado pelo nome do credor);
//   · folha MONTHLY/WEEKLY/DAILY vencida e não paga na season do sócio → REMUNERAÇÃO a pagar (natureza própria).
// Saldo positivo = a empresa deve ao membro; negativo = o membro deve à empresa.
// Conta paga PARA sócio (PAID FOR) não é despesa da empresa: sai do DRE e vira débito na conta-corrente dele.
//
// C2B (C2B Agency LLC) é EMPRESA da qual o Beto é um dos sócios: PARTE RELACIONADA, NÃO sócia da LLC (Márcio 19/12/2026). Tudo o que a
// C2B pagou (US$ 242.497,61: caução, obra Ovation, aluguéis) e emprestou (87.500) é DÍVIDA da GZ28US com a C2B — nunca capital, nunca
// do Beto. Na conta do Beto fica só o que é dele (kit Hellion US.008.1 etc.).
//
// PARTNER_CODES é VOCABULÁRIO DE PAGADOR (dropdown, ~12 robôs e auditorias da conciliação). Fica EXATAMENTE DEMA/CHEFE/BETO/C2B.
// A lista do FLOW (as 5 contas-correntes, com a GZ28BR) é MEMBER_ACCOUNTS — separada, para nenhum robô mudar de comportamento.

export const PARTNERS = [
  { code: 'DEMA', nickname: 'Dema', member: 'Márcio De Maria', relation: 'MEMBER' },
  { code: 'CHEFE', nickname: 'Chefe', member: 'Heraldo Bueno', relation: 'MEMBER' },
  { code: 'BETO', nickname: 'Beto', member: 'Humberto Gonçalves', relation: 'MEMBER' },
  // C2B (Márcio 04/12/2026: «Crie mais um livro, C2B, e separe C2B de Beto … no Beto ficam só as transações do kit Hellion Turbo»):
  // a C2B Agency LLC pagou galpão, caução, obra e mandou os wires do empréstimo. Livro próprio, sem staff. Parte relacionada.
  { code: 'C2B', nickname: 'C2B', member: 'C2B Agency LLC', staffless: true, relation: 'RELATED_PARTY' },
] as const
export type PartnerCode = typeof PARTNERS[number]['code']
export type PartnerRelation = 'MEMBER' | 'RELATED_PARTY'
export const PARTNER_CODES: readonly string[] = PARTNERS.map(p => p.code)

// AS 5 CONTAS-CORRENTES DO FLOW (19/12/2026): cada membro × GZ28US. GZ28BR = os livros GZ28BR + GZ28LEGACY (mostrados à parte, byBook).
export const MEMBER_ACCOUNTS = ['GZ28BR', 'C2B', 'DEMA', 'BETO', 'CHEFE'] as const
export type MemberCode = typeof MEMBER_ACCOUNTS[number]
export const MEMBER_LABEL: Record<MemberCode, { title: string; who: string; relation: PartnerRelation | 'AFFILIATE' }> = {
  GZ28BR: { title: 'GZ28BR vs GZ28US', who: 'GZ28BR (books GZ28BR + GZ28LEGACY)', relation: 'AFFILIATE' },
  C2B: { title: 'C2B vs GZ28US', who: 'C2B Agency LLC — related party, not an LLC member', relation: 'RELATED_PARTY' },
  DEMA: { title: 'Dema vs GZ28US', who: 'Márcio De Maria (Dema) — LLC member', relation: 'MEMBER' },
  BETO: { title: 'Beto vs GZ28US', who: 'Humberto Gonçalves (Beto) — LLC member', relation: 'MEMBER' },
  CHEFE: { title: 'Heraldo (Chefe) vs GZ28US', who: 'Heraldo Bueno (Chefe) — LLC member', relation: 'MEMBER' },
}
export const isMemberCode = (v: unknown): v is MemberCode => (MEMBER_ACCOUNTS as readonly string[]).includes(String(v ?? '').trim().toUpperCase())

// Sócio = POSITION com «Owner» (o campo que já existia). Uma régua só, para tela e financeiro.
export const isOwnerPosition = (position: unknown): boolean => /\bowner\b/i.test(String(position ?? ''))

const up = (v: unknown) => String(v ?? '').trim().toUpperCase()
export const isPartnerCode = (v: unknown): boolean => PARTNER_CODES.includes(up(v))
export const partnerOf = (v: unknown) => PARTNERS.find(p => p.code === up(v)) || null
export const relationOf = (code: unknown): PartnerRelation | null => partnerOf(code)?.relation || null
// capital_events.member e financing.partner_code guardam o CÓDIGO. Casamento EXATO pelo código — nunca por nome ou primeiro nome
// (19/12/2026: a régua antiga casava «Márcio…», «Heraldo…», «Humberto…» de qualquer credor com um sócio).
export const partnerByCode = (code: unknown) => partnerOf(code)
