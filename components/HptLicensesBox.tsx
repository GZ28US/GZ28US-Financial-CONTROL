'use client'
// HP TUNERS LICENSES (Márcio, 19/12/2026 — só o mínimo): quais aparelhos HP Tuners já estão pareados com o carro.
// Uma linha por aparelho: «MPVI4 · GZ28US MPVI4 · 2284173060». O cabo (serial, aparelho, apelido) mora UMA vez em
// hpt_interfaces — o mesmo MPVI atende vários carros —; o par carro × cabo em hpt_licenses. Nada de ECM, pedido ou créditos aqui.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

type Row = { id: string; interface_serial: string; hpt_interfaces: { model: string | null; label: string | null } | null }
const DEVICES = ['MPVI4', 'MPVI3', 'MPVI2', 'OTHER'] as const

export default function HptLicensesBox({ rideId }: { rideId: string }) {
  const [rows, setRows] = useState<Row[]>([])
  const [adding, setAdding] = useState(false)
  const [serial, setSerial] = useState('')
  const [device, setDevice] = useState<string>('MPVI4')
  const [nickname, setNickname] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data } = await supabase.from('hpt_licenses').select('id, interface_serial, hpt_interfaces(model, label)').eq('ride_id', rideId).order('created_at')
    setRows((data as any) || [])
  }
  useEffect(() => { load() }, [rideId])

  // Ao digitar um serial já cadastrado, puxa o aparelho e o apelido dele (o cabo é um só para todos os carros).
  async function lookup(s: string) {
    const v = s.trim()
    if (v.length < 6) return
    const { data } = await supabase.from('hpt_interfaces').select('model, label').eq('serial', v).maybeSingle()
    if (data) { if (data.model) setDevice(data.model); if (data.label) setNickname(data.label) }
  }

  async function add() {
    const s = serial.trim()
    if (!/^[0-9A-Za-z-]{4,}$/.test(s)) { alert('Serial inválido.'); return }
    setBusy(true)
    const { error: e1 } = await supabase.from('hpt_interfaces').upsert({ serial: s, model: device, label: nickname.trim() || null }, { onConflict: 'serial' })
    if (e1) { alert(e1.message); setBusy(false); return }
    const { error: e2 } = await supabase.from('hpt_licenses').insert({ ride_id: rideId, interface_serial: s })
    setBusy(false)
    if (e2) { alert(e2.message.includes('hpt_licenses_uniq') ? 'Este aparelho já está pareado com este carro.' : e2.message); return }
    setSerial(''); setNickname(''); setDevice('MPVI4'); setAdding(false); load()
  }

  async function remove(id: string) {
    if (!confirm('Remover este aparelho do carro?')) return
    const { error } = await supabase.from('hpt_licenses').delete().eq('id', id)
    if (error) { alert(error.message); return }
    load()
  }

  const inp = 'bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white'
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <label className="text-lg font-bold">HP TUNERS LICENSES</label>
        {!adding && <button onClick={() => setAdding(true)} className="px-3 py-1 rounded-lg bg-blue-700 hover:bg-blue-600 text-sm font-bold">+ ADD</button>}
      </div>
      <div className="bg-gray-900 border border-gray-700 rounded-2xl overflow-hidden">
        {rows.length === 0 && !adding && <div className="px-4 py-3 text-gray-500">No HP Tuners device paired with this car yet.</div>}
        {rows.map(r => (
          <div key={r.id} className="flex items-center justify-between gap-4 px-4 py-3 border-b border-gray-700 last:border-0">
            <span className="font-bold">{[r.hpt_interfaces?.model, r.hpt_interfaces?.label, r.interface_serial].filter(Boolean).join(' · ')}</span>
            <button onClick={() => remove(r.id)} className="text-red-400 hover:text-red-300 text-sm font-bold">REMOVE</button>
          </div>
        ))}
        {adding && (
          <div className="px-4 py-3 flex flex-wrap items-center gap-2">
            <select value={device} onChange={e => setDevice(e.target.value)} className={inp}>
              {DEVICES.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <input value={nickname} onChange={e => setNickname(e.target.value)} placeholder="Nickname (ex.: GZ28US MPVI4)" className={inp} />
            <input value={serial} onChange={e => setSerial(e.target.value)} onBlur={e => lookup(e.target.value)} placeholder="Serial number" className={inp} />
            <button disabled={busy} onClick={add} className="px-3 py-2 rounded-lg bg-green-700 hover:bg-green-600 font-bold disabled:opacity-50">SAVE</button>
            <button onClick={() => setAdding(false)} className="px-3 py-2 rounded-lg bg-gray-700 font-bold">CANCEL</button>
          </div>
        )}
      </div>
    </div>
  )
}
