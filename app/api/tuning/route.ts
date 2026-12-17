/* eslint-disable @typescript-eslint/no-explicit-any */
// TUNING CONSOLE — a única porta do console (15/12/2026). Entra a tela logada (/tuning) ou o link pessoal do Heraldo
// (/tuning/self/<token>, header x-tuning-key). O link abre SÓ isto aqui: nenhum valor de invoice, nenhum contato de cliente sai nesta rota.
import { NextRequest, NextResponse } from 'next/server'
import { requireUserRole, requireStaff } from '@/lib/auth.server'
import { selfCallHeaders } from '@/lib/apiAuth.server'
import { supabaseBRService } from '@/lib/supabaseBR.server'
import { syncTuningFiles } from '@/lib/hpTuners.server'
import { PRIORITY_RANK, SHEET_KEYS, notesOf } from '@/lib/tuning'
import { logOf, sortLog } from '@/lib/tuningStatus'
import { board, ensureBaseline, addBuild, uploadLink, copyStockToRepo, fileLink, addPull, renameBuild, tokenOk, tuningToken, usDb, perfDb } from '@/lib/tuning.server'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const DAY = /^\d{4}-\d{2}-\d{2}$/
const CODE = /^US\.\d{3,4}$/   // só carro US (Márcio, 15/12/2026)
const DYNOS = ['GZ28US DynoJet', 'DynoSolutions DynoJet', 'GZ28BR ServiTec', 'ArteCarros ServiTec', 'Absoluto']
const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status })

async function who(req: NextRequest): Promise<{ by: string; staff: boolean } | null> {
  if (await tokenOk(req.headers.get('x-tuning-key'))) return { by: 'heraldo-link', staff: false }
  const s = await requireStaff(req)
  return s ? { by: s.email, staff: true } : null
}

export async function GET(req: NextRequest) {
  const w = await who(req)
  if (!w && !(await requireUserRole(req))) return fail('unauthorized', 401)
  try { return NextResponse.json({ ok: true, ...(await board()) }) } catch (e) { console.error('[tuning]', e); return fail(String(e instanceof Error ? e.message : e), 500) }
}

export async function POST(req: NextRequest) {
  const w = await who(req)
  if (!w) return fail('unauthorized', 401)
  const b: any = await req.json().catch(() => ({}))
  const code = String(b.code || '')
  const needsCar = !['fileLink', 'link', 'status'].includes(b.action)
  if (needsCar && !CODE.test(code)) return fail('Bad car code')
  try {
    switch (b.action) {
      // a prioridade mora na duty: muda nela
      case 'priority': {
        if (!(String(b.priority) in PRIORITY_RANK)) return fail('Bad priority')
        const car = (await board()).cars.find(c => c.code === code)
        if (!car) return fail('This car has no open calibration duty', 404)
        for (const app of ['US', 'BR'] as const) {
          const ids = car.duties.filter(d => d.app === app).map(d => d.id)
          if (!ids.length) continue
          const { error } = await (app === 'US' ? usDb() : supabaseBRService()!).from('invoice_duties').update({ priority: String(b.priority) }).in('id', ids)
          if (error) throw new Error(error.message)
        }
        return NextResponse.json({ ok: true })
      }
      // o status da calibração mora na duty (tuning_log); o gatilho do banco acompanha o DONE dela
      case 'status': {
        const car = (await board()).cars.find(c => c.dutyId === b.id)
        if (!car) return fail('Duty not found', 404)
        const patch: Record<string, unknown> = {}
        if ('log' in b) {
          const log = sortLog(logOf(b.log))
          if (!Array.isArray(b.log) || log.length !== b.log.length) return fail('Bad status or date')
          patch.tuning_log = log.length ? log : null
        }
        if ('promised' in b) {
          if (b.promised && !DAY.test(String(b.promised))) return fail('Bad date')
          patch.tuning_promised = b.promised || null
        }
        if ('notes' in b) { const n = notesOf(b.notes); patch.tuning_notes = n.length ? n : null }
        if (!Object.keys(patch).length) return fail('Nothing to save')
        const { error } = await usDb().from('invoice_duties').update(patch).eq('id', car.dutyId)
        if (error) throw new Error(error.message)
        return NextResponse.json({ ok: true })
      }
      case 'baseline': return NextResponse.json({ ok: true, result: await ensureBaseline(code) })
      case 'build': {
        const name = String(b.name || '').trim().slice(0, 80)
        if (!name) return fail('Name the pack (e.g. Z1250sc GoldenEye Pack)')
        await ensureBaseline(code)
        return NextResponse.json({ ok: true, build: await addBuild(code, name) })
      }
      case 'renameBuild': {
        const name = String(b.name || '').trim().slice(0, 80), no = Number(b.build)
        if (!name || !no) return fail('Name the pack (e.g. Z750 Swinger Pack)')
        await renameBuild(code, no, name)
        return NextResponse.json({ ok: true })
      }
      case 'sheet': {
        const key = String(b.key || ''), no = Number(b.build)
        if (!SHEET_KEYS.some(k => k.key === key) || !no) return fail('Bad field')
        const { error } = await perfDb(code).from('ride_build_sheets').upsert({ ride_code: code, build_no: no, [key]: String(b.value ?? '').trim() || null, updated_at: new Date().toISOString() }, { onConflict: 'ride_code,build_no' })
        if (error) throw new Error(error.message)
        return NextResponse.json({ ok: true })
      }
      case 'uploadLink': return NextResponse.json({ ok: true, ...(await uploadLink(code, b.build ? Number(b.build) : null, String(b.filename || ''), !!b.stock, Number(b.savedAt) || null)) })
      // o navegador terminou de subir: o índice lê o Dropbox agora, sem esperar os 5 min
      case 'uploaded': {
        await syncTuningFiles(usDb())
        if (b.stock) await copyStockToRepo(code)
        return NextResponse.json({ ok: true })
      }
      case 'fileLink': return NextResponse.json({ ok: true, url: await fileLink(String(b.path || '')) })
      // lê a folha com o scanner de cada dinamômetro (o do US ou o do BR), sem gravar nada
      case 'scan': {
        if (!DYNOS.includes(b.dyno)) return fail('Pick the dyno')
        const usDyno = /dynojet/i.test(b.dyno)
        const url = usDyno ? `${req.nextUrl.origin}/ca/api/scan-dyno` : `${process.env.GZ28BR_BASE_URL || 'https://www.gz28br.com/ca'}/api/scan-dyno`
        // segredo do cron é só do US; para o app BR vai apenas a chave de leitura
        const h = selfCallHeaders()
        if (!usDyno) delete h.Authorization
        const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify({ base64: b.base64, mediaType: b.mediaType, dyno: b.dyno }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) return fail(j.error || `Scanner ${r.status}`, 502)
        return NextResponse.json({ ok: true, scan: { whp: j.whp || '', wtq: (usDyno ? j.wnm : j.wkgfm) || '', cf: (usDyno ? j.correction_factor : j.correction) || '', date: j.date || '', time: j.time || '', runs: (j.runs || []).length } })
      }
      case 'savePull': {
        const n = (v: any) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null }
        const whp = n(b.whp), cf = n(b.cf)
        if (!DYNOS.includes(b.dyno)) return fail('Pick the dyno')
        if (!whp || whp < 30 || whp > 4000) return fail('Type the WHP')
        if (!DAY.test(String(b.date || ''))) return fail('Type the date')
        if (b.time && !/^\d{2}:\d{2}/.test(b.time)) return fail('Bad time')
        if (cf != null && (cf < 0.9 || cf > 1.25)) return fail('Correction factor must be between 0.90 and 1.25')
        if (!/dynojet/i.test(b.dyno) && cf == null) return fail('Type the correction factor printed on the sheet')
        const id = await addPull({ code, buildNo: Number(b.build), dyno: b.dyno, whp, wtq: n(b.wtq), cf, date: b.date, time: b.time ? String(b.time).slice(0, 5) : null, loss: n(b.loss), bytes: b.base64 ? Buffer.from(b.base64, 'base64') : null, ext: String(b.ext || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5), mime: String(b.mediaType || 'application/pdf') })
        return NextResponse.json({ ok: true, id })
      }
      // trocar à mão o mapa ou o log de uma puxada
      case 'linkPull': {
        if (!CODE.test(code)) return fail('Bad car code')
        const patch: Record<string, unknown> = {}
        if ('tune' in b) { patch.tune_path = b.tune || null; patch.chart_path = null }
        if ('log' in b) patch.log_path = b.log || null
        const { data, error } = await perfDb(code).from('dyno_pulls').update(patch).eq('id', String(b.id)).eq('ride_code', code).select('id')
        if (error) throw new Error(error.message)
        return data?.length ? NextResponse.json({ ok: true }) : fail('Pull not found', 404)
      }
      case 'link': return w.staff ? NextResponse.json({ ok: true, path: `/tuning/self/${await tuningToken()}` }) : fail('unauthorized', 401)
      default: return fail('Unknown action')
    }
  } catch (e) {
    console.error('[tuning]', b.action, code, e)
    return fail(e instanceof Error ? e.message : String(e), 500)
  }
}
