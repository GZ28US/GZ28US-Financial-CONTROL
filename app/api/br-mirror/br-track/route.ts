import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/apiAuth.server'
import { supabaseBRService } from '@/lib/supabaseBR.server'

// AS PASSADAS DE PISTA GRAVADAS NO APP DO BR, LIDAS PELO SERVIDOR (Márcio, 22/12/2026: «os apps do BR & US tem que mostrar
// tudo dos 2, igual é no dyno»). O placar /performance do app US lê a track_runs do próprio banco (lista US) e esta (lista BR),
// do mesmo jeito que /api/br-mirror/br-dyno faz com as puxadas. SÓ LEITURA, chave de serviço do BR — nada é gravado no banco
// do outro: carro BR.XXX continua morando só no banco do BR. A conversão para mph / ft é da tela (components/TrackBoard.tsx).
//
// GET  →  { ok, runs: [...] }

export const dynamic = 'force-dynamic'

const falha = (status: number, kind: string, error: string) => NextResponse.json({ ok: false, kind, error }, { status })

export async function GET(req: NextRequest) {
  if (!(await requireUser(req))) return falha(401, 'auth', 'Sessão do app ausente ou vencida — entre de novo.')
  const br = supabaseBRService()
  if (!br) return falha(503, 'service-key', 'SUPABASE_BR_SERVICE_ROLE_KEY não está no ambiente do servidor do US — o banco do BR não pode ser lido.')
  const runs: unknown[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await br.from('track_runs').select('*').order('id').range(a, a + 999)
    if (error) return falha(502, 'db', 'Falha ao ler as passadas de pista no banco do BR: ' + error.message)
    runs.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return NextResponse.json({ ok: true, runs })
}
