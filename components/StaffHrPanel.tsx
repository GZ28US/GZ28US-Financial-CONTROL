'use client'

import { useEffect, useState } from 'react'
import { BASE_PATH } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'
import { WORK_AUTH, DOC_SLOTS, hrExpirations, expiryLevel, newHireDue, NEW_HIRE_DAYS, i9Section2Due, I9_BUSINESS_DAYS, type WorkAuth, type DocSlot, type EmployerDoc } from '@/lib/staffHr'

// FICHA DE CONTRATAÇÃO na tela do staff (Márcio 06/12/2026). O que o funcionário mandou pelo link, o que falta, as validades
// (aviso 90/30 dias, EXPIRED em vermelho), os documentos (link assinado de 2 min) e SSN/conta MASCARADOS — REVEAL mostra um
// campo inteiro e fica registrado (staff_hr_access_log). SÓ W-2 (Márcio 06/12/2026). Data de contratação + Florida New Hire Report (20 dias).
const fmtD = (d?: string | null) => d ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: '2-digit', year: 'numeric' }).format(new Date(d.slice(0, 10) + 'T12:00:00Z')) : '—'
const LEVEL: Record<string, string> = { EXPIRED: 'bg-red-700 text-white', D30: 'bg-orange-600 text-black', D90: 'bg-yellow-500 text-black', OVERDUE: 'bg-red-700 text-white', DUE: 'bg-sky-600 text-white' }
const LEVEL_TXT: Record<string, string> = { EXPIRED: 'EXPIRED', D30: '≤ 30 DAYS', D90: '≤ 90 DAYS', OVERDUE: 'OVERDUE', DUE: 'TO DO' }

export default function StaffHrPanel({ staffId, staff }: { staffId: string; staff: { phone?: string | null; passport_expiry?: string | null } }) {
  const [hr, setHr] = useState<Record<string, any> | null>(null)
  const [masked, setMasked] = useState<Record<string, string>>({})
  const [shown, setShown] = useState<Record<string, string>>({})
  const [err, setErr] = useState(''), [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(''), [addSlot, setAddSlot] = useState('')
  const link = typeof window !== 'undefined' ? `${window.location.origin}${BASE_PATH}/staff/self/${staffId}` : ''

  async function load() {
    const r = await fetch(`${BASE_PATH}/api/staff-hr/admin?id=${staffId}`, { headers: await sessionHeaders(), cache: 'no-store' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setErr(j.error || `Error ${r.status}`); return }
    setHr(j.hr); setMasked(j.masked || {})
  }
  useEffect(() => { load() }, [staffId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function reveal(field: 'ssn' | 'itin' | 'bank') {
    const r = await fetch(`${BASE_PATH}/api/staff-hr/admin?id=${staffId}&reveal=${field}`, { headers: await sessionHeaders(), cache: 'no-store' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { alert(j.error || `Error ${r.status}`); return }
    setShown(p => ({ ...p, [field]: j.value || '—' }))
    setTimeout(() => setShown(p => { const n = { ...p }; delete n[field]; return n }), 30000)
  }
  async function saveHire(patch: { hire_date?: string; new_hire_reported_at?: string; i9_examined_at?: string }) {
    const r = await fetch(`${BASE_PATH}/api/staff-hr/admin`, { method: 'POST', headers: { ...(await sessionHeaders()), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: staffId, ...patch }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { alert(j.error || `Error ${r.status}`); return }
    load()
  }
  // ORIGINAL visto pelo empregador (Márcio 07/12/2026): entra AO LADO do que o funcionário mandou; nada é apagado.
  async function attachOriginal(slot: string, file: File | null | undefined) {
    if (!file) return
    setBusy(slot)
    const fd = new FormData(); fd.append('id', staffId); fd.append('slot', slot); fd.append('file', file)
    const { Authorization } = await sessionHeaders()   // sem Content-Type: o navegador põe o multipart com o boundary
    const r = await fetch(`${BASE_PATH}/api/staff-hr/admin-upload`, { method: 'POST', headers: { Authorization }, body: fd })
    const j = await r.json().catch(() => ({}))
    setBusy('')
    if (!r.ok) { alert(j.error || `Error ${r.status}`); return }
    setAddSlot(''); load()
  }
  async function openDoc(path: string) {
    const r = await fetch(`${BASE_PATH}/api/staff-doc?path=${encodeURIComponent(path)}`, { headers: await sessionHeaders() })
    const j = await r.json().catch(() => ({}))
    if (j.url) window.open(j.url, '_blank', 'noopener'); else alert(j.error || 'Could not open the file.')
  }

  const status = hr?.status || 'NOT STARTED'
  const stCls = status === 'COMPLETE' ? 'bg-emerald-700' : status === 'SUBMITTED' ? 'bg-amber-600 text-black' : 'bg-gray-700'
  const exps = hr ? hrExpirations(staff, hr) : []
  const docs = (hr?.docs || {}) as Record<string, string>
  const originals = (hr?.employer_docs || {}) as Record<string, EmployerDoc[]>
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const docSlots = (Object.keys(DOC_SLOTS) as DocSlot[]).filter(k => docs[k] || originals[k]?.length)
  const freeSlots = (Object.keys(DOC_SLOTS) as DocSlot[]).filter(k => !docSlots.includes(k))
  const fmtAt = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
  const FilePick = ({ slot, label }: { slot: string; label: string }) => (
    <label className={`cursor-pointer px-3 py-1.5 rounded-xl text-xs font-bold ${busy === slot ? 'bg-gray-600' : 'bg-emerald-700 hover:bg-emerald-600'}`}>
      {busy === slot ? 'UPLOADING…' : label}
      <input type="file" accept="image/*,application/pdf" className="hidden" disabled={!!busy} onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; attachOriginal(slot, fl) }} />
    </label>
  )
  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex justify-between gap-3 text-sm border-b border-gray-800 py-1"><span className="text-gray-400">{k}</span><span className="text-right">{v || '—'}</span></div>
  const Secret = ({ label, field, value }: { label: string; field: 'ssn' | 'itin' | 'bank'; value: string }) => (
    <div className="flex justify-between items-center gap-3 text-sm border-b border-gray-800 py-1">
      <span className="text-gray-400">{label}</span>
      <span className="flex items-center gap-2">{shown[field] ? <span className="font-mono text-yellow-200">{shown[field]}</span> : <span className="font-mono">{value || '—'}</span>}
        {value && !shown[field] && <button onClick={() => reveal(field)} className="text-xs font-bold bg-gray-700 hover:bg-gray-600 px-2 py-0.5 rounded-lg" title="shows the full value for 30 s; the reveal is logged">REVEAL</button>}</span>
    </div>
  )

  return (
    <div className="bg-gray-900 border border-gray-700 rounded-3xl p-6 flex flex-col gap-4 mt-8">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-2xl font-bold">🪪 EMPLOYMENT FILE (I-9 · W-4)</h2>
        <span className={`px-3 py-1 rounded-full text-sm font-bold ${stCls}`}>{status}</span>
      </div>
      {err && <p className="text-red-400">{err}</p>}
      <div className="flex items-center gap-2 flex-wrap">
        <input readOnly value={link} className="flex-1 min-w-[16rem] bg-black border border-gray-700 rounded-xl px-3 py-2 text-sm text-gray-300" />
        <button onClick={() => { navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) }} className="bg-sky-700 hover:bg-sky-600 px-4 py-2 rounded-xl font-bold text-sm">{copied ? '✓ COPIED' : 'COPY FORM LINK'}</button>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        {/* SÓ W-2 (Márcio 06/12/2026: «tem que ser w-2 então, nem ofereceremos a 2a opção agora») — sem seletor, nem aqui nem no formulário. */}
        <span className="text-sm font-bold text-gray-400">EMPLOYMENT TYPE:</span>
        <span className="px-4 py-2 rounded-xl font-bold text-sm bg-white text-black">W-2 EMPLOYEE (W-4)</span>
      </div>
      <div className="flex items-center gap-3 flex-wrap text-sm">
        <span className="font-bold text-gray-400">HIRE DATE:</span>
        <input type="date" defaultValue={hr?.hire_date || ''} key={'h' + (hr?.hire_date || '')} onBlur={e => { if (e.target.value !== (hr?.hire_date || '')) saveHire({ hire_date: e.target.value }) }} className="bg-black border border-gray-700 rounded-xl px-3 py-1.5" />
        {(() => { const nh = newHireDue(hr); return nh
          ? <span className="flex items-center gap-2">Florida New Hire Report due by <b>{fmtD(nh.due)}</b> ({NEW_HIRE_DAYS} days)<span className={`px-2 py-0.5 rounded-full text-xs font-bold ${LEVEL[nh.level]}`}>{LEVEL_TXT[nh.level]}</span>
              <button onClick={() => saveHire({ new_hire_reported_at: new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) })} className="bg-emerald-700 hover:bg-emerald-600 px-3 py-1 rounded-lg font-bold text-xs">MARK REPORTED TODAY</button></span>
          : hr?.new_hire_reported_at ? <span className="text-emerald-400">✓ New Hire Report filed {fmtD(hr.new_hire_reported_at)} <button onClick={() => saveHire({ new_hire_reported_at: '' })} className="ml-1 text-xs text-gray-400 underline">undo</button></span>
          : <span className="text-gray-500">set it on the first day of work — Florida requires the New Hire Report within {NEW_HIRE_DAYS} days</span> })()}
      </div>
      {hr && Array.isArray(hr.missing) && hr.missing.length > 0 && (
        <div className="rounded-2xl border border-amber-700 bg-amber-950/40 p-3 text-sm text-amber-200"><b>Missing ({hr.missing.length}):</b> {hr.missing.join(' · ')}</div>
      )}
      {exps.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-bold text-gray-400">EXPIRATIONS</p>
          {exps.map(e => { const lv = expiryLevel(e.date); return (
            <div key={e.label} className="flex justify-between items-center text-sm border-b border-gray-800 py-1"><span>{e.label}</span><span className="flex items-center gap-2">{fmtD(e.date)}{lv && <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${LEVEL[lv]}`}>{LEVEL_TXT[lv]}</span>}</span></div>
          ) })}
        </div>
      )}
      {hr && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
          <div>
            <Row k="Work authorization" v={hr.work_auth ? WORK_AUTH[hr.work_auth as WorkAuth] : null} />
            <Row k="Legal name" v={[hr.legal_first, hr.legal_middle, hr.legal_last].filter(Boolean).join(' ')} />
            <Row k="Other last names" v={hr.other_last_names} />
            <Row k="Apt / unit" v={hr.apt} />
            <Row k="Emergency contact" v={hr.emergency_name ? `${hr.emergency_name} (${hr.emergency_relationship || '—'}) ${hr.emergency_phone || ''}` : null} />
            <Secret label="SSN" field="ssn" value={masked.ssn} />
            {hr.ssn_status === 'APPLIED' && <Row k="SSN status" v="Applied — pending" />}
            <Secret label="ITIN" field="itin" value={masked.itin} />
            <Row k="Citizenship" v={hr.citizenship_country} />
            <Row k="A-Number" v={hr.a_number} />
            <Row k="Green card" v={hr.green_card_number} />
            <Row k="Visa" v={hr.visa_type ? `${hr.visa_type === 'Other' ? hr.visa_type_other : hr.visa_type} · ${hr.visa_number || '—'}` : null} />
            <Row k="I-94" v={hr.i94_number ? `${hr.i94_number} · ${hr.i94_class || '—'} · ${hr.i94_ds ? 'D/S' : fmtD(hr.i94_admit_until)}` : null} />
            <Row k="EAD" v={hr.ead_number ? `${hr.ead_number} · ${hr.ead_category || '—'}` : null} />
            <Row k="Petitioner" v={hr.petitioner} />
          </div>
          <div>
            <Row k="Driver's license" v={hr.dl_number ? `${hr.dl_number} · ${hr.dl_state || '—'}` : null} />
            <Row k="W-4" v={hr.w4_exempt ? 'EXEMPT' : hr.w4_filing_status ? `${hr.w4_filing_status}${hr.w4_multiple_jobs ? ' · 2 jobs' : ''} · dep $${hr.w4_dependents || 0} · other $${hr.w4_other_income || 0} · ded $${hr.w4_deductions || 0} · extra $${hr.w4_extra_withholding || 0}` : null} />
            <Row k="Payment" v={hr.pay_method === 'ZELLE' ? `Zelle · ${hr.zelle_contact || '—'}` : hr.pay_method === 'DIRECT_DEPOSIT' ? `Direct deposit · ${hr.bank_name || '—'} · ${hr.bank_account_type || ''}` : null} />
            {hr.pay_method === 'DIRECT_DEPOSIT' && <Secret label="Bank routing / account" field="bank" value={masked.bank_account ? `${masked.bank_routing} / ${masked.bank_account}` : ''} />}
            <Row k="Shirt size" v={hr.shirt_size} />
            <Row k="Signed" v={hr.attested_at ? `${hr.attest_name} · ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(hr.attested_at))}` : null} />
          </div>
        </div>
      )}
      {/* I-9 SEÇÃO 2 — o empregador examina os ORIGINAIS em até 3 dias úteis do 1º dia de trabalho */}
      <div className="flex items-center gap-3 flex-wrap text-sm">
        <span className="font-bold text-gray-400">ORIGINALS EXAMINED (I-9 Section 2):</span>
        <input type="date" defaultValue={hr?.i9_examined_at || ''} key={'i9' + (hr?.i9_examined_at || '')} onBlur={e => { if (e.target.value !== (hr?.i9_examined_at || '')) saveHire({ i9_examined_at: e.target.value }) }} className="bg-black border border-gray-700 rounded-xl px-3 py-1.5" />
        {hr?.i9_examined_at
          ? <span className="text-emerald-400">✓ examined {fmtD(hr.i9_examined_at)}{hr.i9_examined_by ? ` by ${hr.i9_examined_by}` : ''} <button onClick={() => saveHire({ i9_examined_at: '' })} className="ml-1 text-xs text-gray-400 underline">undo</button></span>
          : <button onClick={() => saveHire({ i9_examined_at: today })} className="bg-emerald-700 hover:bg-emerald-600 px-3 py-1 rounded-lg font-bold text-xs">MARK EXAMINED TODAY</button>}
        {(() => { const d = i9Section2Due(hr); return d
          ? <span className="flex items-center gap-2">due by <b>{fmtD(d.due)}</b> ({I9_BUSINESS_DAYS} business days from the hire date)<span className={`px-2 py-0.5 rounded-full text-xs font-bold ${LEVEL[d.level]}`}>{LEVEL_TXT[d.level]}</span></span>
          : !hr?.hire_date && !hr?.i9_examined_at ? <span className="text-gray-500">set the hire date to see the deadline</span> : null })()}
      </div>
      {/* DOCUMENTOS — o que o funcionário mandou pelo link + a foto do ORIGINAL que o empregador viu. A lista de originais só cresce. */}
      <div className="flex flex-col gap-1">
        <p className="text-sm font-bold text-gray-400">DOCUMENTS</p>
        {docSlots.map(slot => (
          <div key={slot} className="flex items-center justify-between gap-2 flex-wrap border-b border-gray-800 py-1.5 text-sm">
            <span>{DOC_SLOTS[slot]}</span>
            <span className="flex items-center gap-2 flex-wrap justify-end">
              {docs[slot] ? <button onClick={() => openDoc(docs[slot])} className="bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-xl text-xs font-bold" title="what the employee uploaded through the form link">📄 EMPLOYEE UPLOAD</button> : <span className="text-xs text-gray-500">no employee upload</span>}
              {(originals[slot] || []).map((o, i, arr) => (
                <button key={o.path} onClick={() => openDoc(o.path)} className={`px-3 py-1.5 rounded-xl text-xs font-bold ${i === arr.length - 1 ? 'bg-sky-800 hover:bg-sky-700' : 'bg-gray-800 hover:bg-gray-700 text-gray-400'}`} title={`original seen by the employer — attached by ${o.by}`}>🔎 ORIGINAL{arr.length > 1 ? ` ${i + 1}/${arr.length}` : ''} · {fmtAt(o.at)}</button>
              ))}
              <FilePick slot={slot} label={originals[slot]?.length ? '+ ANOTHER ORIGINAL' : '+ ATTACH ORIGINAL'} />
            </span>
          </div>
        ))}
        {freeSlots.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-2 text-sm">
            <select value={addSlot} onChange={e => setAddSlot(e.target.value)} className="bg-black border border-gray-700 rounded-xl px-3 py-1.5">
              <option value="">attach an original for another document…</option>
              {freeSlots.map(k => <option key={k} value={k}>{DOC_SLOTS[k]}</option>)}
            </select>
            {addSlot && <FilePick slot={addSlot} label="+ ATTACH ORIGINAL" />}
          </div>
        )}
        <p className="text-xs text-gray-500">The original you attach is stored next to the employee&apos;s upload. Nothing is replaced or deleted.</p>
      </div>
      {!hr && !err && <p className="text-gray-400 text-sm">Nothing filled in yet. Send the form link (📲 SEND on the staff list, or copy it above).</p>}
    </div>
  )
}

// Faixa na lista STAFF: documento de contratado que vence em ≤ 90 dias (amarelo), ≤ 30 (laranja) ou já venceu (EXPIRED, vermelho).
// Só conta staff de verdade (view-only recebe 403 e a faixa some). Nada é enviado a ninguém — é aviso na tela do Márcio.
export function StaffHrExpiryBanner() {
  const [items, setItems] = useState<{ staff_id: string; name: string; label: string; date: string; level: string }[]>([])
  useEffect(() => {
    (async () => {
      const r = await fetch(`${BASE_PATH}/api/staff-hr/admin?expiring=1`, { headers: await sessionHeaders(), cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (r.ok && Array.isArray(j.items)) setItems(j.items)
    })()
  }, [])
  if (!items.length) return null
  return (
    <div className="rounded-3xl border border-red-800 bg-red-950/40 p-5 mb-8 flex flex-col gap-2">
      <p className="text-xl font-bold">🪪 STAFF PAPERWORK — EXPIRING / DUE ({items.length})</p>
      {items.map((e, i) => (
        <a key={i} href={`${BASE_PATH}/staff/edit/${e.staff_id}`} className="flex justify-between items-center gap-3 border-b border-red-900/60 py-1 hover:bg-red-900/30 rounded-lg px-2">
          <span><b>{e.name}</b> — {e.label}</span>
          <span className="flex items-center gap-2">{fmtD(e.date)}<span className={`px-2 py-0.5 rounded-full text-xs font-bold ${LEVEL[e.level]}`}>{LEVEL_TXT[e.level]}</span></span>
        </a>
      ))}
    </div>
  )
}
