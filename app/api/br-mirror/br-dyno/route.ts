import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/apiAuth.server'
import { supabaseBRService } from '@/lib/supabaseBR.server'

// AS PUXADAS GRAVADAS NO APP DO BR, LIDAS PELO SERVIDOR (Márcio, 17/12/2026: «show all BR cars in STD and all american defaults» ·
// «whats defines if the car is shown in BR or US is not where it was tested, is in wich app the pull is in»).
// O placar /performance do app US lê o próprio banco (lista US) e este (lista BR). Só leitura, chave de serviço do BR; a conversão
// pra STD / lb·ft é da tela (toLocalDialect), igual às puxadas do banco US.
//
// GET  →  { ok, pulls: [...] }

export const dynamic = 'force-dynamic'

const falha = (status: number, kind: string, error: string) => NextResponse.json({ ok: false, kind, error }, { status })

export async function GET(req: NextRequest) {
  if (!(await requireUser(req))) return falha(401, 'auth', 'Sessão do app ausente ou vencida — entre de novo.')
  const br = supabaseBRService()
  if (!br) return falha(503, 'service-key', 'SUPABASE_BR_SERVICE_ROLE_KEY não está no ambiente do servidor do US — o banco do BR não pode ser lido.')
  const pulls: unknown[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await br.from('dyno_pulls')
      .select('id, ride_code, build_no, pack, whp, wnm, loss_pct, correction_factor, bhp, bnm, pull_date, dyno, origin, document_url')
      .order('id').range(a, a + 999)
    if (error) return falha(502, 'db', 'Falha ao ler as puxadas no banco do BR: ' + error.message)
    pulls.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return NextResponse.json({ ok: true, pulls })
}
