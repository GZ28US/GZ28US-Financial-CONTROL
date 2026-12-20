'use client'

// FINANCIAL STATEMENTS — o carregador do NAVEGADOR (DRE / DFC / Balanço / Data Checker).
// 19/12/2026: as réguas e o dataset moram em lib/finCore.ts (módulo neutro, também usado pelo servidor — lib/contaCorrente.server.ts).
// Aqui fica só o que é do navegador: o cliente anon com sessão, a revisão aprovada (lib/money primeApproved) e o ledger BR↔US,
// que vem da rota do servidor (/api/intercompany/ledger).
// As contas-correntes dos 5 membros (GZ28BR, C2B, DEMA, BETO, CHEFE) NÃO são calculadas aqui: rota /api/conta-corrente.
import { supabase } from '@/lib/supabase'
import { primeApproved } from '@/lib/money'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { BASE_PATH } from '@/lib/utils'
import { assembleFinData, finFetchFrom, type FinData } from '@/lib/finCore'
import type { CcPayload } from '@/lib/contaCorrente'

export * from '@/lib/finCore'

export async function loadFinancials(opts: { withFixes?: boolean } = {}): Promise<FinData> {
  await primeApproved(supabase)   // signed documents: the approved revision is the money (lib/money.ts, M3)
  const [d, ic] = await Promise.all([
    assembleFinData(finFetchFrom(supabase), opts),
    // FALHA NÃO É NULL CALADO (19/12/2026, auditoria — financials.ts:163 engolia o erro): sem o ledger o DFC perdia FUND_BR sem aviso.
    // Agora o motivo volta em intercompanyError e a tela diz «NÃO CONFIÁVEL».
    (async (): Promise<{ data: FinData['intercompany']; error: string | null }> => {
      try {
        const r = await fetch(BASE_PATH + '/api/intercompany/ledger', { headers: await sessionHeaders(), cache: 'no-store' })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.ok) return { data: null, error: String(j.error || `HTTP ${r.status}`) }
        // 19/12/2026 (verificação): falha do câmbio NÃO é falha do ledger — o US$ do número só leva valor gravado (linha do BR sem
        // amount_usd sai para o leftOut); o bid só preenche o R$ informativo. O DFC usa só entries, que já têm US$.
        return { data: { entries: j.entries || [], transfers: j.transfers || [] }, error: null }
      } catch (e) { return { data: null, error: String((e as Error)?.message || e) } }
    })(),
  ])
  return { ...d, intercompany: ic.data, intercompanyError: ic.error }
}

// As 5 contas-correntes, do motor único do servidor (lib/contaCorrente.server.ts). Erro LANÇA: a tela mostra «?» e o selo vermelho,
// nunca um número parcial.
export async function loadContasCorrentes(member?: string): Promise<CcPayload> {
  const r = await fetch(BASE_PATH + '/api/conta-corrente' + (member ? '?member=' + encodeURIComponent(member) : ''), { headers: await sessionHeaders(), cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.ok) throw new Error(String(j.error || `HTTP ${r.status}`))
  return j as CcPayload
}
