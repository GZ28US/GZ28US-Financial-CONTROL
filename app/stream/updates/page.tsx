'use client'

// ATUALIZAÇÕES DE COMPRA PRO CLIENTE (Márcio 10/12/2026: «havendo atualização de status, perguntar pra mim se manda a atualização
// pro cliente ou não»). O robô do follow-up diário (lib/purchaseFollowup.server.ts) mede a mudança de status de cada compra e deixa
// aqui o RASCUNHO. Nada sai sem APPROVE & SEND de gente logada.

import { useCallback, useEffect, useState } from 'react'
import Header from '@/components/Header'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'

type Draft = {
  id: string; created_at: string; invoice_code: string | null; item_label: string | null; change: string | null; client_name: string | null
  to_channel: string | null; to_address: string | null; body: string; status: string; decided_at: string | null; decided_by: string | null; error: string | null
}

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const when = (s: string | null) => (s ? fmt.format(new Date(s)).replace(',', '') : '—')

export default function PurchaseUpdatesPage() {
  const [rows, setRows] = useState<Draft[]>([])
  const [queue, setQueue] = useState('DRAFT')
  const [edit, setEdit] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')

  const api = useCallback(async (path: string, body?: unknown) => {
    const r = await fetch(`${BASE_PATH}${path}`, body === undefined ? { headers: await sessionHeaders() } : { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok && !j.error) j.error = `error ${r.status}`
    return j
  }, [])
  const load = useCallback(async () => {
    const j = await api(`/api/purchase-updates?status=${queue}`)
    if (j.error) setMsg('✖ ' + j.error)
    setRows(j.outbox || [])
  }, [api, queue])
  useEffect(() => { void load() }, [load])

  async function act(id: string, body: Record<string, unknown>, done: string) {
    setBusy(id); setMsg('')
    const j = await api('/api/purchase-updates', { id, ...body })
    setBusy('')
    setMsg(j.error ? '✖ ' + j.error : done)
    await load()
  }

  const chip = (on: boolean) => `px-3 py-1 rounded-full text-xs font-bold ${on ? 'bg-blue-700 text-white' : 'bg-gray-800 text-gray-400'}`
  return (
    <main className="min-h-screen bg-black text-white p-6 pb-28">
      <Header />
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <h1 className="text-3xl font-bold mr-auto">CLIENT UPDATES <span className="text-gray-500">({rows.length})</span></h1>
        {['DRAFT', 'SENT', 'SKIPPED', 'FAILED'].map(s => <button key={s} onClick={() => setQueue(s)} className={chip(queue === s)}>{s}</button>)}
      </div>
      <p className="text-sm text-amber-400 mb-3">Purchase status changed → draft for the client. Nothing goes out without APPROVE &amp; SEND.</p>
      {msg && <p className={`mb-3 font-bold ${msg.startsWith('✖') ? 'text-red-400' : 'text-green-400'}`}>{msg}</p>}
      {rows.length === 0 ? <p className="text-gray-500">{queue === 'DRAFT' ? 'No update waiting.' : 'Nothing here.'}</p> : rows.map(x => {
        const texto = edit[x.id] ?? x.body
        return (
          <div key={x.id} className="bg-gray-900 border border-gray-800 rounded-3xl p-5 mb-3">
            <div className="flex flex-wrap gap-2 items-start">
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-gray-700">{x.invoice_code || '—'}</span>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-800 text-amber-100">{x.change}</span>
              <span className="text-sm text-gray-300 flex-1 min-w-48">{x.item_label}</span>
              <span className="text-xs text-gray-500">{when(x.created_at)} ET{x.decided_by ? ` · ${x.status.toLowerCase()} by ${x.decided_by} ${when(x.decided_at)} ET` : ''}</span>
            </div>
            <p className="text-sm text-gray-400 mt-2">To: <b className="text-white">{x.client_name}</b> · {x.to_channel === 'WHATSAPP' ? `WhatsApp +${x.to_address}` : 'no WhatsApp on file — copy the text and send by hand'}</p>
            {x.status === 'DRAFT'
              ? <textarea value={texto} onChange={e => setEdit({ ...edit, [x.id]: e.target.value })} rows={3} className="mt-2 w-full bg-gray-800 border border-gray-600 rounded-2xl px-4 py-2" />
              : <p className="mt-2 whitespace-pre-wrap bg-gray-800 rounded-2xl px-4 py-2">{x.body}</p>}
            {x.error && <p className="text-sm text-red-400 mt-1">{x.error}</p>}
            {x.status === 'DRAFT' && (
              <div className="flex gap-2 mt-2 flex-wrap">
                <button disabled={!!busy || x.to_channel !== 'WHATSAPP'} onClick={() => { if (confirm(`Send to ${x.client_name} (+${x.to_address}) NOW?\n\n«${texto}»`)) void act(x.id, { action: 'approve_send', body: texto }, '✓ SENT') }} className="bg-green-700 hover:bg-green-600 disabled:opacity-40 px-4 py-2 rounded-xl font-bold text-sm">{busy === x.id ? 'SENDING…' : '✓ APPROVE & SEND'}</button>
                {edit[x.id] != null && edit[x.id] !== x.body && <button disabled={!!busy} onClick={() => act(x.id, { action: 'edit', body: edit[x.id] }, '✓ text saved')} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-xl text-sm font-bold">SAVE TEXT</button>}
                <button disabled={!!busy} onClick={() => act(x.id, { action: 'skip' }, '✓ not sent — marked SKIPPED')} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-xl text-sm font-bold">DON&apos;T SEND</button>
              </div>
            )}
          </div>
        )
      })}
    </main>
  )
}
