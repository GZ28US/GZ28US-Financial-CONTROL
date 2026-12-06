'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { BASE_PATH } from '@/lib/utils'
import { WORK_AUTH, VISA_TYPES, VISA_NO_WORK, DOC_SLOTS, hrMissing, type WorkAuth, type DocSlot } from '@/lib/staffHr'

// PUBLIC hiring form — /ca/staff/self/<staffId> (Márcio 06/12/2026: «quando o funcionário se declare cidadão americano, ele tenha
// que preencher todos os dados necessários… estrangeiro, tem que pedir o passaporte, data de expiração, visto…»). The first
// question is the I-9 Section 1 work-authorization category; the rest of the form follows it and every field shown is required.
// Login-free (AuthGate '/staff/self/'), no app navigation. Reads and writes only through /api/staff-hr/self: SSN, ITIN and bank
// numbers are write-only here (the page only learns "on file"). Uploads go to the PRIVATE bucket through /api/staff-hr/upload.

const BRAND = 'GZ28 V8 SpeedShop'
const LOGO = 'logo_gz28.jpg'
const STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY']
const inp = 'w-full bg-gray-900 border border-gray-700 rounded-2xl px-4 py-3 text-lg'
const lab = 'block mb-1 text-sm font-bold text-gray-400'
const box = 'bg-gray-950 border border-gray-800 rounded-3xl p-5 flex flex-col gap-4'

type Staff = { name?: string; email?: string; phone?: string; birth_date?: string; address?: string; city?: string; state?: string; zip?: string; passport?: string; passport_expiry?: string }
function F({ label, children, req = true }: { label: string; children: React.ReactNode; req?: boolean }) {
  return <div><label className={lab}>{label}{req && <span className="text-red-400"> *</span>}</label>{children}</div>
}
type Has = { ssn: boolean; itin: boolean; bank_routing: boolean; bank_account: boolean }

export default function StaffHireForm() {
  const id = String(useParams().id || '')
  const [loading, setLoading] = useState(true), [notFound, setNotFound] = useState(false)
  const [staff, setStaff] = useState<Staff>({})
  const [hr, setHr] = useState<Record<string, any>>({ docs: {} })
  const [has, setHas] = useState<Has>({ ssn: false, itin: false, bank_routing: false, bank_account: false })
  const [secret, setSecret] = useState({ ssn: '', itin: '', bank_routing: '', bank_account: '' })
  const [attest, setAttest] = useState(''), [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState<{ status: string; missing: string[] } | null>(null)
  const [uploading, setUploading] = useState<string>('')

  useEffect(() => { if (id) load() }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  async function load() {
    setLoading(true)
    const r = await fetch(`${BASE_PATH}/api/staff-hr/self?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
    if (!r.ok) { setNotFound(true); setLoading(false); return }
    const j = await r.json()
    setStaff(j.staff || {}); setHr({ docs: {}, ...(j.hr || {}) }); setHas(j.has)
    setLoading(false)
  }
  const S = (k: keyof Staff) => ({ value: staff[k] || '', onChange: (e: any) => setStaff(p => ({ ...p, [k]: e.target.value })) })
  const H = (k: string) => ({ value: hr[k] ?? '', onChange: (e: any) => setHr(p => ({ ...p, [k]: e.target.value })) })
  const wa = hr.work_auth as WorkAuth | undefined
  const is1099 = hr.employment_type === '1099'
  const visaBlocked = wa === 'ALIEN_AUTHORIZED' && VISA_NO_WORK.includes(String(hr.visa_type || ''))
  const hasNow: Has = { ssn: has.ssn || secret.ssn.replace(/\D/g, '').length === 9, itin: has.itin || !!secret.itin, bank_routing: has.bank_routing || !!secret.bank_routing, bank_account: has.bank_account || !!secret.bank_account }
  const missing = useMemo(() => hrMissing({ staff, hr: { ...hr, attest_name: attest || hr.attest_name, attested_at: (attest && agree) || hr.attested_at ? 'x' : null }, has: hasNow }), [staff, hr, hasNow, attest, agree]) // eslint-disable-line react-hooks/exhaustive-deps

  async function upload(slot: DocSlot, file: File) {
    setUploading(slot); setErr('')
    const fd = new FormData(); fd.append('id', id); fd.append('slot', slot); fd.append('file', file)
    const r = await fetch(`${BASE_PATH}/api/staff-hr/upload`, { method: 'POST', body: fd })
    const j = await r.json().catch(() => ({}))
    setUploading('')
    if (!r.ok) { setErr(j.error || `Upload failed (${r.status})`); return }
    setHr(p => ({ ...p, docs: { ...(p.docs || {}), [slot]: 'uploaded' } }))
  }
  async function submit() {
    setErr('')
    if (visaBlocked) { setErr('This visa type does not allow work in the United States. We cannot hire on this status.'); return }
    if (attest.trim() && !agree) { setErr('Check "I agree" to sign, or clear the name to save without signing.'); return }
    setBusy(true)
    const { docs, status, missing: _m, staff_id, created_at, updated_at, submitted_at, attested_at, attest_ip, attest_name, employment_type, ...hrFields } = hr // eslint-disable-line @typescript-eslint/no-unused-vars
    const r = await fetch(`${BASE_PATH}/api/staff-hr/self`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, staff, hr: hrFields, secret, attest_name: agree ? attest : '' }) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(j.error || `Error ${r.status}`); return }
    setDone({ status: j.status, missing: j.missing || [] })
    fetch(`${BASE_PATH}/api/self-notify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'staff', id }) }).catch(() => {})
  }

  const up = (slot: DocSlot, required = true) => {
    const ok = !!hr.docs?.[slot]
    return (
      <label className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 cursor-pointer ${ok ? 'border-emerald-700 bg-emerald-950/40' : 'border-gray-700 bg-gray-900'}`}>
        <span className="text-base">{DOC_SLOTS[slot]}{required && !ok && <span className="text-red-400"> *</span>}</span>
        <span className={`text-sm font-bold ${ok ? 'text-emerald-300' : 'text-sky-300'}`}>{uploading === slot ? 'UPLOADING…' : ok ? '✓ UPLOADED · REPLACE' : '📷 UPLOAD'}</span>
        <input type="file" accept="image/*,application/pdf" capture="environment" className="hidden" disabled={!!uploading} onChange={e => { const f = e.target.files?.[0]; if (f) upload(slot, f); e.currentTarget.value = '' }} />
      </label>
    )
  }
  const onFile = (on: boolean) => on ? <span className="text-emerald-300 text-xs font-bold ml-2">✓ ON FILE — leave blank to keep</span> : null

  if (loading) return <main className="min-h-screen bg-black text-white flex items-center justify-center p-6"><p className="text-xl text-gray-400">Loading…</p></main>
  if (notFound) return <main className="min-h-screen bg-black text-white flex items-center justify-center p-6"><div className="max-w-md bg-gray-900 border border-gray-700 rounded-3xl p-8 text-center"><h1 className="text-2xl font-bold mb-2">Record not found</h1><p className="text-gray-400">Check the link you received or contact {BRAND}.</p></div></main>
  if (done) return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-6">
      <div className="max-w-md bg-gray-900 border border-gray-700 rounded-3xl p-8 text-center flex flex-col gap-3">
        <div className="text-5xl">{done.status === 'COMPLETE' ? '✅' : '📝'}</div>
        <h1 className="text-2xl font-bold">{done.status === 'COMPLETE' ? 'All set — thank you!' : 'Saved — a few items are still missing'}</h1>
        {done.missing.length > 0 && <ul className="text-left text-sm text-amber-300 list-disc pl-5">{done.missing.map(m => <li key={m}>{m}</li>)}</ul>}
        {done.missing.length > 0 && <button onClick={() => setDone(null)} className="bg-sky-700 hover:bg-sky-600 px-5 py-3 rounded-2xl font-bold">COMPLETE THE MISSING ITEMS</button>}
        <p className="text-gray-500 text-sm">{BRAND}</p>
      </div>
    </main>
  )

  return (
    <main className="min-h-screen bg-black text-white p-4 sm:p-6 flex justify-center">
      <div className="w-full max-w-2xl flex flex-col gap-5 pb-16">
        <div className="text-center mt-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BASE_PATH}/${LOGO}`} alt={BRAND} className="mx-auto mb-4 w-56 max-w-full" />
          <h1 className="text-3xl font-bold italic">{BRAND}</h1>
          <p className="text-gray-400 mt-2">Employee information — fields marked <span className="text-red-400">*</span> are required. You can save and come back to this same link.</p>
        </div>

        {/* STEP 1 — work authorization (I-9 Section 1) */}
        <section className={box}>
          <h2 className="text-xl font-bold">1 · Work authorization / citizenship <span className="text-red-400">*</span></h2>
          <p className="text-sm text-gray-400">I attest, under penalty of perjury, that I am (check one):</p>
          {(Object.keys(WORK_AUTH) as WorkAuth[]).map(k => (
            <label key={k} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 cursor-pointer ${wa === k ? 'border-sky-500 bg-sky-950/40' : 'border-gray-700'}`}>
              <input type="radio" name="wa" checked={wa === k} onChange={() => setHr(p => ({ ...p, work_auth: k }))} /> <span className="text-lg">{WORK_AUTH[k]}</span>
            </label>
          ))}
        </section>

        {wa && (<>
          <section className={box}>
            <h2 className="text-xl font-bold">2 · Personal information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <F label="LEGAL FIRST NAME"><input className={inp} {...H('legal_first')} /></F>
              <F label="MIDDLE NAME" req={false}><input className={inp} {...H('legal_middle')} /></F>
              <F label="LEGAL LAST NAME"><input className={inp} {...H('legal_last')} /></F>
            </div>
            <F label="OTHER LAST NAMES USED" req={false}><input className={inp} {...H('other_last_names')} /></F>
            <F label="DATE OF BIRTH"><input type="date" className={inp} {...S('birth_date')} /></F>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2"><F label="STREET ADDRESS"><input className={inp} {...S('address')} autoComplete="street-address" /></F></div>
              <F label="APT / UNIT" req={false}><input className={inp} {...H('apt')} /></F>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <F label="CITY"><input className={inp} {...S('city')} /></F>
              <F label="STATE"><select className={inp} {...S('state')}><option value="">—</option>{STATES.map(s => <option key={s}>{s}</option>)}</select></F>
              <F label="ZIP"><input className={inp} inputMode="numeric" {...S('zip')} /></F>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <F label="CELL PHONE"><input className={inp} type="tel" {...S('phone')} /></F>
              <F label="PERSONAL E-MAIL"><input className={inp} type="email" {...S('email')} /></F>
            </div>
            <h3 className="font-bold text-gray-300 mt-2">Emergency contact</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <F label="NAME"><input className={inp} {...H('emergency_name')} /></F>
              <F label="RELATIONSHIP"><input className={inp} {...H('emergency_relationship')} /></F>
              <F label="PHONE"><input className={inp} type="tel" {...H('emergency_phone')} /></F>
            </div>
            <F label="SHIRT SIZE" req={false}><select className={inp} {...H('shirt_size')}><option value="">—</option>{['S', 'M', 'L', 'XL', '2XL', '3XL'].map(s => <option key={s}>{s}</option>)}</select></F>
          </section>

          <section className={box}>
            <h2 className="text-xl font-bold">3 · Social Security</h2>
            {wa === 'ALIEN_AUTHORIZED' && (
              <F label="DO YOU HAVE AN SSN?"><select className={inp} {...H('ssn_status')}><option value="">—</option><option value="HAS">Yes, I have an SSN</option><option value="APPLIED">I applied — pending</option></select></F>
            )}
            {(wa !== 'ALIEN_AUTHORIZED' || hr.ssn_status !== 'APPLIED') && (
              <div><label className={lab}>SOCIAL SECURITY NUMBER <span className="text-red-400">*</span>{onFile(has.ssn)}</label>
                <input className={inp} inputMode="numeric" autoComplete="off" type="password" placeholder="9 digits" value={secret.ssn} onChange={e => setSecret(p => ({ ...p, ssn: e.target.value }))} /></div>
            )}
            {wa === 'ALIEN_AUTHORIZED' && (
              <div><label className={lab}>ITIN (OPTIONAL){onFile(has.itin)}</label>
                <input className={inp} inputMode="numeric" autoComplete="off" type="password" placeholder="9 digits, starts with 9" value={secret.itin} onChange={e => setSecret(p => ({ ...p, itin: e.target.value }))} /></div>
            )}
          </section>

          {/* I-9 documents by category */}
          <section className={box}>
            <h2 className="text-xl font-bold">4 · Identity and work documents</h2>
            {(wa === 'US_CITIZEN' || wa === 'NONCITIZEN_NATIONAL') && (<>
              <F label="WHICH DOCUMENTS WILL YOU PRESENT?">
                <select className={inp} {...H('i9_doc_choice')}><option value="">—</option><option value="LIST_A">U.S. passport or passport card (List A)</option><option value="LIST_BC">Driver&apos;s license + Social Security card or birth certificate (List B + C)</option></select>
              </F>
              {hr.i9_doc_choice === 'LIST_A' && (<>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <F label="U.S. PASSPORT NUMBER"><input className={inp} {...S('passport')} /></F>
                  <F label="EXPIRATION"><input type="date" className={inp} {...S('passport_expiry')} /></F>
                </div>
                {up('us_passport')}
              </>)}
              {hr.i9_doc_choice === 'LIST_BC' && (<>
                <F label="LIST C DOCUMENT"><select className={inp} {...H('list_c_type')}><option value="">—</option><option value="SS_CARD">Social Security card</option><option value="BIRTH_CERT">Birth certificate</option></select></F>
                {hr.list_c_type === 'SS_CARD' && up('ss_card')}
                {hr.list_c_type === 'BIRTH_CERT' && up('birth_cert')}
                <p className="text-sm text-gray-400">List B = your driver&apos;s license, below.</p>
              </>)}
            </>)}
            {wa === 'PERMANENT_RESIDENT' && (<>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <F label="USCIS / A-NUMBER"><input className={inp} {...H('a_number')} /></F>
                <F label="COUNTRY OF CITIZENSHIP"><input className={inp} {...H('citizenship_country')} /></F>
                <F label="GREEN CARD (I-551) NUMBER"><input className={inp} {...H('green_card_number')} /></F>
                <F label="GREEN CARD EXPIRATION"><input type="date" className={inp} {...H('green_card_expiry')} /></F>
              </div>
              {up('green_card_front')}{up('green_card_back')}
            </>)}
            {wa === 'ALIEN_AUTHORIZED' && (<>
              <F label="COUNTRY OF CITIZENSHIP"><input className={inp} {...H('citizenship_country')} /></F>
              <h3 className="font-bold text-gray-300">Passport</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <F label="PASSPORT NUMBER"><input className={inp} {...S('passport')} /></F>
                <F label="ISSUING COUNTRY"><input className={inp} {...H('passport_country')} /></F>
                <F label="ISSUE DATE"><input type="date" className={inp} {...H('passport_issue_date')} /></F>
                <F label="EXPIRATION"><input type="date" className={inp} {...S('passport_expiry')} /></F>
              </div>
              {up('passport')}
              <h3 className="font-bold text-gray-300">Visa</h3>
              <F label="VISA TYPE"><select className={inp} {...H('visa_type')}><option value="">—</option>{VISA_TYPES.map(v => <option key={v}>{v}</option>)}</select></F>
              {visaBlocked && <p className="rounded-2xl bg-red-950 border border-red-700 text-red-200 p-4 font-bold">This visa does not allow work in the United States (visitor / Visa Waiver). The form cannot be submitted on this status.</p>}
              {hr.visa_type === 'Other' && <F label="DESCRIBE THE VISA / STATUS"><input className={inp} {...H('visa_type_other')} /></F>}
              {!visaBlocked && hr.visa_type && (<>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <F label="VISA / CONTROL NUMBER"><input className={inp} {...H('visa_number')} /></F>
                  <F label="ISSUE DATE"><input type="date" className={inp} {...H('visa_issue_date')} /></F>
                  <F label="EXPIRATION"><input type="date" className={inp} {...H('visa_expiry')} /></F>
                </div>
                {up('visa')}
                <h3 className="font-bold text-gray-300">I-94 <a className="text-sky-400 font-normal text-sm" href="https://i94.cbp.dhs.gov" target="_blank" rel="noreferrer">(get it at i94.cbp.dhs.gov)</a></h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <F label="I-94 NUMBER"><input className={inp} {...H('i94_number')} /></F>
                  <F label="CLASS OF ADMISSION"><input className={inp} placeholder="e.g. H2B" {...H('i94_class')} /></F>
                  <F label="ADMIT UNTIL"><input type="date" className={inp} disabled={!!hr.i94_ds} {...H('i94_admit_until')} /></F>
                </div>
                <label className="flex items-center gap-2"><input type="checkbox" checked={!!hr.i94_ds} onChange={e => setHr(p => ({ ...p, i94_ds: e.target.checked }))} /> Admit until shows &quot;D/S&quot; (duration of status)</label>
                {up('i94')}
                <h3 className="font-bold text-gray-300">EAD — Employment Authorization Document (I-766), if you have one</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <F label="EAD CARD NUMBER" req={false}><input className={inp} {...H('ead_number')} /></F>
                  <F label="CATEGORY (e.g. C09)" req={false}><input className={inp} {...H('ead_category')} /></F>
                  <F label="EXPIRATION" req={false}><input type="date" className={inp} {...H('ead_expiry')} /></F>
                </div>
                {hr.ead_number && (<>{up('ead_front', false)}{up('ead_back', false)}</>)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <F label="EMPLOYER / PETITIONER ON THE PETITION" req={false}><input className={inp} {...H('petitioner')} /></F>
                  <F label="USCIS / A-NUMBER (IF ANY)" req={false}><input className={inp} {...H('a_number')} /></F>
                </div>
              </>)}
            </>)}
            <h3 className="font-bold text-gray-300 mt-2">Driver&apos;s license (you will drive customer cars)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <F label="LICENSE NUMBER"><input className={inp} {...H('dl_number')} /></F>
              <F label="STATE"><select className={inp} {...H('dl_state')}><option value="">—</option>{STATES.map(s => <option key={s}>{s}</option>)}<option>OTHER (foreign)</option></select></F>
              <F label="EXPIRATION"><input type="date" className={inp} {...H('dl_expiry')} /></F>
            </div>
            {up('dl_front')}{up('dl_back')}
          </section>

          <section className={box}>
            <h2 className="text-xl font-bold">5 · Taxes — {is1099 ? 'Form W-9 (independent contractor)' : 'Form W-4 (federal withholding)'}</h2>
            {is1099 ? (<>
              <F label="FEDERAL TAX CLASSIFICATION"><select className={inp} {...H('w9_tax_classification')}><option value="">—</option>{['Individual / sole proprietor / single-member LLC', 'C corporation', 'S corporation', 'Partnership', 'LLC (C)', 'LLC (S)', 'LLC (P)'].map(c => <option key={c}>{c}</option>)}</select></F>
              <F label="BUSINESS NAME (IF DIFFERENT)" req={false}><input className={inp} {...H('w9_business_name')} /></F>
              <p className="text-sm text-gray-400">Your taxpayer ID is the SSN (or ITIN) in section 3.</p>
            </>) : (<>
              <F label="STEP 1(c) — FILING STATUS"><select className={inp} {...H('w4_filing_status')}><option value="">—</option><option value="SINGLE">Single or Married filing separately</option><option value="MFJ">Married filing jointly (or qualifying surviving spouse)</option><option value="HOH">Head of household</option></select></F>
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!hr.w4_multiple_jobs} onChange={e => setHr(p => ({ ...p, w4_multiple_jobs: e.target.checked }))} /> Step 2(c): I hold more than one job at a time, or married filing jointly and my spouse also works (two jobs total)</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <F label="STEP 3 — DEPENDENTS ($ TOTAL)" req={false}><input className={inp} inputMode="decimal" placeholder="0" {...H('w4_dependents')} /></F>
                <F label="STEP 4(a) — OTHER INCOME ($ / YEAR)" req={false}><input className={inp} inputMode="decimal" placeholder="0" {...H('w4_other_income')} /></F>
                <F label="STEP 4(b) — DEDUCTIONS ($ / YEAR)" req={false}><input className={inp} inputMode="decimal" placeholder="0" {...H('w4_deductions')} /></F>
                <F label="STEP 4(c) — EXTRA WITHHOLDING ($ / PAY PERIOD)" req={false}><input className={inp} inputMode="decimal" placeholder="0" {...H('w4_extra_withholding')} /></F>
              </div>
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!hr.w4_exempt} onChange={e => setHr(p => ({ ...p, w4_exempt: e.target.checked }))} /> I claim exemption from withholding (I had no federal tax liability last year and expect none this year)</label>
              <p className="text-sm text-gray-400">Florida has no state income tax — no state form is needed.</p>
            </>)}
          </section>

          <section className={box}>
            <h2 className="text-xl font-bold">6 · How you get paid</h2>
            <F label="PAYMENT METHOD"><select className={inp} {...H('pay_method')}><option value="">—</option><option value="DIRECT_DEPOSIT">Direct deposit</option><option value="ZELLE">Zelle</option></select></F>
            {hr.pay_method === 'DIRECT_DEPOSIT' && (<>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <F label="BANK NAME"><input className={inp} {...H('bank_name')} /></F>
                <F label="ACCOUNT TYPE"><select className={inp} {...H('bank_account_type')}><option value="">—</option><option value="CHECKING">Checking</option><option value="SAVINGS">Savings</option></select></F>
                <div><label className={lab}>ROUTING NUMBER <span className="text-red-400">*</span>{onFile(has.bank_routing)}</label><input className={inp} inputMode="numeric" autoComplete="off" value={secret.bank_routing} onChange={e => setSecret(p => ({ ...p, bank_routing: e.target.value }))} placeholder="9 digits" /></div>
                <div><label className={lab}>ACCOUNT NUMBER <span className="text-red-400">*</span>{onFile(has.bank_account)}</label><input className={inp} inputMode="numeric" autoComplete="off" type="password" value={secret.bank_account} onChange={e => setSecret(p => ({ ...p, bank_account: e.target.value }))} /></div>
              </div>
              {up('voided_check', false)}
            </>)}
            {hr.pay_method === 'ZELLE' && <F label="ZELLE E-MAIL OR PHONE"><input className={inp} {...H('zelle_contact')} /></F>}
          </section>

          <section className={box}>
            <h2 className="text-xl font-bold">7 · Attestation and signature</h2>
            <p className="text-sm text-gray-300">I am aware that federal law provides for imprisonment and/or fines for false statements, or the use of false documents, in connection with the completion of Form I-9. I attest, under penalty of perjury, that the information I provided in this form is true and correct, and that the documents I uploaded are genuine and relate to me. I authorize {BRAND} to collect and keep this information for employment, payroll and tax purposes only.</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> I agree</label>
            <F label="TYPE YOUR FULL LEGAL NAME TO SIGN"><input className={inp} value={attest} onChange={e => setAttest(e.target.value)} /></F>
            {hr.attested_at && <p className="text-xs text-gray-500">Last signed: {new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(hr.attested_at))} (Orlando time) by {hr.attest_name}</p>}
          </section>
        </>)}

        {wa && missing.length > 0 && (
          <div className="rounded-2xl border border-amber-700 bg-amber-950/40 p-4 text-sm text-amber-200">
            <p className="font-bold mb-1">Still missing ({missing.length}):</p>
            <p>{missing.join(' · ')}</p>
          </div>
        )}
        {err && <p className="text-red-400 font-bold">{err}</p>}
        {wa && <button onClick={submit} disabled={busy || visaBlocked} className="bg-green-700 hover:bg-green-600 disabled:opacity-40 px-6 py-5 rounded-2xl text-xl font-bold">{busy ? 'SAVING…' : missing.length ? 'SAVE (YOU CAN FINISH LATER)' : 'SUBMIT'}</button>}
        <p className="text-xs text-gray-500 text-center">Your SSN and bank numbers go to a restricted area and are never shown back on this page.</p>
      </div>
    </main>
  )
}
