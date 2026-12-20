// ════════════════════════════════════════════════════════════════════════════
// lib/crossingBalance.server.ts · OS DOIS BANCOS COM CHAVE DE SERVIÇO (SÓ SERVIDOR)
//
// 19/12/2026 (auditoria das 5 contas-correntes, plano passo 3): o espelho antigo (readCrossingRows + computeCrossingBalance,
// o saldo das shopping invoices 006.N/085.N) saiu — era a TERCEIRA fórmula do mesmo saldo e só a rota /api/crossing/balance
// ainda o devolvia, em `legacy`, sem ninguém somar. O saldo BR↔US é UM: lib/intercompanyLedger.server.ts, lido pelo motor
// único das contas-correntes (lib/contaCorrente.server.ts). Ficam aqui só a conexão e o erro tipado, usados pelo ledger,
// pelas rotas e pelo casamento com a Regions (bankBrMatch).
//
// FALHA FECHA: chave ausente lança erro — nunca devolve saldo parcial.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseBRService } from '@/lib/supabaseBR.server'

export type CrossingDbs = { us: SupabaseClient; br: SupabaseClient }

export class CrossingReadError extends Error {
  kind: 'service-key' | 'db'
  constructor(kind: CrossingReadError['kind'], message: string) { super(message); this.name = 'CrossingReadError'; this.kind = kind }
}

/** Os dois bancos com chave de serviço — sem fallback para a anon (bankDb() cai na anon e o RLS devolveria [] calado). */
export function crossingDbs(): CrossingDbs {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new CrossingReadError('service-key', 'NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY fora do ambiente do servidor — o banco do US não pode ser lido.')
  const br = supabaseBRService()
  if (!br) throw new CrossingReadError('service-key', 'SUPABASE_BR_SERVICE_ROLE_KEY fora do ambiente do servidor — o banco do BR não pode ser lido.')
  return { us: createClient(url, key, { auth: { persistSession: false } }), br }
}
