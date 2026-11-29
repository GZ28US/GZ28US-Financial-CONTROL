'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Header from '@/components/Header'
import DatePicker from '@/components/DatePicker'
import SeasonFlight from '@/components/SeasonFlight'
import { i94Status, openStaffDoc } from '@/components/SeasonI94'
import { supabase } from '@/lib/supabase'
import { BASE_PATH, seasonHourlyRate, formatUSD } from '@/lib/utils'
import { usdBrlSpot } from '@/lib/fx'

const inputClass = 'w-full bg-gray-800 border border-gray-600 rounded-2xl px-4 py-4 text-xl'

export default function EditSeasonPage() {
  const params = useParams()
  const router = useRouter()
  const staffId = String(params.id)
  const seasonID = String(params.seasonID)

  const [loading, setLoading] = useState(true)
  const [staffName, setStaffName] = useState('')
  const [dateEntry, setDateEntry] = useState('')
  const [dateConclusion, setDateConclusion] = useState('')
  // A TAXA (Márcio, 26/ago/2026). Ela sempre viveu na season, mas em nenhuma
  // tela — só dava para mexer no banco. Sem isso ninguém sabe, pelo app,
  // quanto uma pessoa ganha por mês.
  const [payType, setPayType] = useState('')
  const [payRate, setPayRate] = useState('')
  const [payCurrency, setPayCurrency] = useState('USD')
  const [payDay, setPayDay] = useState('')
  // JORNADA — é o que transforma a taxa em custo/hora nas duties dos packs.
  const [hoursPerDay, setHoursPerDay] = useState('')
  const [daysPerWeek, setDaysPerWeek] = useState('')
  // Câmbio comercial de hoje: a taxa pode estar em reais, mas a tela é em dólar.
  const [spot, setSpot] = useState<number | null>(null)
  // I-94 DESTA ENTRADA (28/11/2026, Immigration Process). A chegada do I-94 é o DATE OF ENTRY acima — não há campo próprio.
  const [i94Number, setI94Number] = useState('')
  const [i94Class, setI94Class] = useState('')
  const [i94Until, setI94Until] = useState('')
  const [i94DS, setI94DS] = useState(false)
  const [i94Checked, setI94Checked] = useState('')     // yyyy-mm-dd (Orlando) do dia em que conferimos em i94.cbp.dhs.gov
  const [i94CheckedIso, setI94CheckedIso] = useState<string | null>(null)
  const [i94Pdf, setI94Pdf] = useState('')
  const [i94Arrival, setI94Arrival] = useState('')     // só para o aviso: a «Arrival/Issued Date» lida no I-94, NUNCA gravada
  const [uploadingI94, setUploadingI94] = useState(false)

  useEffect(() => {
    loadStaffName()
    loadSeason()
    usdBrlSpot().then(setSpot)
  }, [])

  async function loadStaffName() {
    const { data } = await supabase
      .from('staff')
      .select('name')
      .eq('id', staffId)
      .single()

    setStaffName(data?.name || '')
  }

  async function loadSeason() {
    const { data, error } = await supabase
      .from('seasons')
      .select('*')
      .eq('id', seasonID)
      .single()

    if (error || !data) {
      alert('Season not found')
      router.push(`/staff/${staffId}/seasons`)
      return
    }

    setDateEntry(data.date_entry || '')
    setDateConclusion(data.date_conclusion || '')
    setPayType(data.pay_type || '')
    setPayRate(data.pay_rate != null ? String(data.pay_rate) : '')
    setPayCurrency(data.pay_currency || 'USD')
    setPayDay(data.pay_day != null ? String(data.pay_day) : '')
    setHoursPerDay(data.hours_per_day != null ? String(data.hours_per_day) : '')
    setDaysPerWeek(data.days_per_week != null ? String(data.days_per_week) : '')
    setI94Number(data.i94_number || '')
    setI94Class(data.i94_class || '')
    setI94Until(data.i94_admit_until || '')
    setI94DS(!!data.i94_duration_of_status)
    setI94CheckedIso(data.i94_checked_at || null)
    setI94Checked(data.i94_checked_at ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(data.i94_checked_at)) : '')
    setI94Pdf(data.i94_pdf_path || '')
    setLoading(false)
  }

  async function renumberSeasons() {
    const { data } = await supabase
      .from('seasons')
      .select('id, date_entry, date_conclusion')
      .eq('staff_id', staffId)

    if (!data) return

    // Unknown-entry seasons number by their conclusion date (chronological slot).
    data.sort((a, b) => ((a.date_entry || a.date_conclusion || '9999') as string).localeCompare(b.date_entry || b.date_conclusion || '9999'))

    for (let i = 0; i < data.length; i++) {
      const code = `US.${String(i + 1).padStart(3, '0')}`
      await supabase
        .from('seasons')
        .update({ season_code: code })
        .eq('id', data[i].id)
    }
  }

  function isValidDate(d: string) {
    return !!d && d.match(/^\d{4}-\d{2}-\d{2}$/) !== null
  }

  async function saveSeason() {
    const { error } = await supabase
      .from('seasons')
      .update({
        date_entry: isValidDate(dateEntry) ? dateEntry : null,
        date_conclusion: isValidDate(dateConclusion) ? dateConclusion : null,
        pay_type: payType || null,
        pay_rate: payType && payRate !== '' ? (parseFloat(payRate) || null) : null,
        pay_currency: payCurrency || 'USD',
        // pay_day é UM campo e o pay_type diz o que ele significa: dia da
        // semana no WEEKLY, dia do mês no MONTHLY. No DAILY não existe dia.
        pay_day: payType === 'WEEKLY' || payType === 'MONTHLY' ? (payDay !== '' ? parseInt(payDay, 10) : null) : null,
        hours_per_day: hoursPerDay !== '' ? (parseFloat(hoursPerDay) || null) : null,
        days_per_week: daysPerWeek !== '' ? (parseInt(daysPerWeek, 10) || null) : null,
        i94_number: i94Number.trim() || null,
        i94_class: i94Class.trim().toUpperCase() || null,
        i94_duration_of_status: i94DS,
        i94_admit_until: !i94DS && isValidDate(i94Until) ? i94Until : null,
        // o dia da conferência vira meio-dia de Orlando; mantém o instante gravado se o dia não mudou
        i94_checked_at: !isValidDate(i94Checked) ? null
          : (i94CheckedIso && new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(i94CheckedIso)) === i94Checked) ? i94CheckedIso
          : new Date(i94Checked + 'T17:00:00Z').toISOString(),
        i94_pdf_path: i94Pdf || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', seasonID)

    if (error) {
      alert(error.message)
      return
    }

    await renumberSeasons()
    router.push(`/staff/${staffId}/seasons`)
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-black text-white p-8">
        <Header />
        <p className="text-2xl text-gray-400">Loading...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />

      <h1 className="text-4xl font-bold mb-2">EDIT SEASON</h1>
      <p className="text-gray-400 text-xl mb-8">{staffName}</p>

      <div className="grid grid-cols-1 gap-5 max-w-2xl">

        <DatePicker
          label="DATE OF ENTRY"
          value={dateEntry}
          onChange={setDateEntry}
        />

        <DatePicker
          label="DATE OF CONCLUSION"
          value={dateConclusion}
          onChange={setDateConclusion}
        />

        {/* PAY RATE — o que a pessoa ganha nesta season. O app gera a linha em
            aberto no dia certo e ela fica pendente até alguém dar baixa. */}
        <div className="bg-gray-900 border border-gray-700 rounded-2xl p-5 space-y-4">
          <label className="block text-lg font-bold">PAY RATE</label>

          <div>
            <label className="block mb-2 text-sm text-gray-400">HOW OFTEN</label>
            <select value={payType} onChange={(e) => setPayType(e.target.value)} className={inputClass}>
              <option value="">— no recurring pay —</option>
              <option value="DAILY">DAILY</option>
              <option value="WEEKLY">WEEKLY</option>
              <option value="MONTHLY">MONTHLY</option>
            </select>
          </div>

          {payType && (
            <>
              <div>
                <label className="block mb-2 text-sm text-gray-400">AMOUNT</label>
                <div className="flex gap-3">
                  <select value={payCurrency} onChange={(e) => setPayCurrency(e.target.value)} className="bg-gray-800 border border-gray-600 rounded-2xl px-4 py-4 text-xl">
                    <option value="USD">US$</option>
                    <option value="BRL">R$</option>
                  </select>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={payRate}
                    onChange={(e) => { if (e.target.value === '' || /^\d*\.?\d*$/.test(e.target.value)) setPayRate(e.target.value) }}
                    className={inputClass + ' flex-1'}
                  />
                </div>
                {payCurrency === 'BRL' && (
                  <p className="mt-2 text-sm text-gray-400">
                    The rate is in reais. Each payment stores the real amount in R$ and the dollar of the day it was issued — the app never re-converts an old line. Who pays is not this field: it is chosen at PAID FROM, on the payment itself.
                  </p>
                )}
              </div>

              {/* JORNADA — sem ela a taxa nao vira custo/hora e as duties de
                  um pack ficam sem preco (Márcio, 26/ago/2026). */}
              <div>
                <label className="block mb-2 text-sm text-gray-400">WORK SCHEDULE</label>
                <div className="flex gap-3">
                  <input type="text" inputMode="decimal" placeholder="Hours per day" value={hoursPerDay} onChange={(e) => { if (e.target.value === '' || /^\d*\.?\d*$/.test(e.target.value)) setHoursPerDay(e.target.value) }} className={inputClass + ' flex-1'} />
                  <select value={daysPerWeek} onChange={(e) => setDaysPerWeek(e.target.value)} className={inputClass + ' flex-1'}>
                    <option value="">Days per week</option>
                    {[1, 2, 3, 4, 5, 6, 7].map(d => <option key={d} value={String(d)}>{d} {d === 1 ? 'day' : 'days'} a week</option>)}
                  </select>
                </div>
                {(() => {
                  const h = seasonHourlyRate({ pay_type: payType, pay_rate: parseFloat(payRate) || 0, hours_per_day: parseFloat(hoursPerDay) || 0, days_per_week: parseInt(daysPerWeek, 10) || 0 })
                  // SEMPRE EM DÓLAR. Uma taxa em reais é a âncora do cálculo; o que
                  // se lê na tela é o dólar do comercial de hoje.
                  const emReais = payCurrency === 'BRL'
                  const usd = h == null ? null : emReais ? (spot && spot > 0 ? h / spot : null) : h
                  if (usd != null) return <p className="mt-2 text-sm font-bold text-gray-200">Costs {formatUSD(usd)} per hour — this is what puts a price on a pack&apos;s duties.</p>
                  if (h != null && emReais) return <p className="mt-2 text-sm text-amber-400">Cost per hour is anchored in R$ and today&apos;s dollar rate could not be fetched.</p>
                  return <p className="mt-2 text-sm text-gray-400">Fill both and the app learns this person&apos;s cost per hour, which is what puts a price on a pack&apos;s duties.</p>
                })()}
              </div>

              {payType !== 'DAILY' && (
                <div>
                  <label className="block mb-2 text-sm text-gray-400">{payType === 'WEEKLY' ? 'PAYS EVERY' : 'PAYS ON DAY'}</label>
                  {payType === 'WEEKLY' ? (
                    <select value={payDay} onChange={(e) => setPayDay(e.target.value)} className={inputClass}>
                      <option value="">Friday (default)</option>
                      {["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((d, i) => <option key={d} value={String(i)}>{d}</option>)}
                    </select>
                  ) : (
                    <select value={payDay} onChange={(e) => setPayDay(e.target.value)} className={inputClass}>
                      <option value="">Last day of the month (default)</option>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={String(d)}>{d}</option>)}
                    </select>
                  )}
                  {payType === 'MONTHLY' && Number(payDay) > 28 && (
                    <p className="mt-2 text-sm text-amber-400">A short month can't hold day {payDay} — it pays on the last day instead.</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* I-94 — cada entrada nos EUA tem o seu. «Admit Until» é prazo duro: 1 dia de overstay queima o visto. */}
        <div className="bg-gray-900 border border-gray-700 rounded-2xl p-5 space-y-4">
          <label className="block text-lg font-bold">I-94 (this entry)</label>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="block mb-2 text-sm text-gray-400">I-94 NUMBER</label>
              <input type="text" value={i94Number} onChange={e => setI94Number(e.target.value)} placeholder="290540040A5" className={inputClass} />
            </div>
            <div className="w-40">
              <label className="block mb-2 text-sm text-gray-400">CLASS OF ADMISSION</label>
              <input type="text" value={i94Class} onChange={e => setI94Class(e.target.value)} placeholder="B2" className={inputClass} />
            </div>
          </div>
          <p className="text-sm text-gray-400">The class of ADMISSION printed on the I-94 (B2, WT, O1, F1…) — not the visa class: a B1/B2 visa can be admitted as B2.</p>
          <label className="flex items-center gap-3 text-lg">
            <input type="checkbox" checked={i94DS} onChange={e => setI94DS(e.target.checked)} className="w-6 h-6" />
            D/S — duration of status (no date: F and J)
          </label>
          {!i94DS && <DatePicker label="ADMIT UNTIL DATE" value={i94Until} onChange={setI94Until} />}
          <DatePicker label="CHECKED AT i94.cbp.dhs.gov ON" value={i94Checked} onChange={setI94Checked} />
          <p className="text-sm text-gray-400">The record changes (departure, extension, change of status): an I-94 without the day we checked it is worth nothing.</p>
          <div>
            <label className="block mb-2 text-sm text-gray-400">ARRIVAL / ISSUED DATE ON THE I-94 (only to check — the entry date above is the one stored)</label>
            <input type="date" value={i94Arrival} onChange={e => setI94Arrival(e.target.value)} className={inputClass} />
            {isValidDate(i94Arrival) && isValidDate(dateEntry) && i94Arrival !== dateEntry && (
              <p className="mt-2 text-sm font-bold text-red-400">The I-94 says arrival {i94Arrival.split('-').reverse().join('/')}, but this season&apos;s DATE OF ENTRY is {dateEntry.split('-').reverse().join('/')} — one of the two is wrong.</p>
            )}
          </div>
          <div>
            <label className="block mb-2 text-sm text-gray-400">I-94 PDF (printout from i94.cbp.dhs.gov) — private: opens with a 2-minute signed link</label>
            <div className="flex items-center gap-3">
              <label className={`inline-flex items-center gap-2 bg-gray-600 hover:bg-gray-500 px-4 py-3 rounded-2xl font-bold ${uploadingI94 ? 'opacity-60 cursor-wait' : 'cursor-pointer'}`}>
                {uploadingI94 ? 'UPLOADING…' : i94Pdf ? '📎 REPLACE PDF' : '📎 ATTACH PDF'}
                <input type="file" accept=".pdf,image/*" className="hidden" disabled={uploadingI94} onChange={async (e) => {
                  const file = e.target.files?.[0]; e.target.value = ''
                  if (!file) return
                  setUploadingI94(true)
                  try {
                    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase()
                    const path = `staff/i94/${seasonID}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
                    // bucket PRIVADO (28/11/2026): a tela só envia; a season guarda o CAMINHO, nunca uma URL
                    const { error: upErr } = await supabase.storage.from('staff-docs').upload(path, file, { upsert: false, contentType: file.type || undefined })
                    if (upErr) { alert('Upload failed: ' + upErr.message); return }
                    setI94Pdf(path)
                  } finally { setUploadingI94(false) }
                }} />
              </label>
              {i94Pdf && <button onClick={() => openStaffDoc(i94Pdf)} className="text-blue-400 hover:text-blue-300 underline">open PDF</button>}
              {i94Pdf && <button onClick={() => setI94Pdf('')} className="text-red-400 hover:text-red-300 text-sm font-bold">✕ remove</button>}
            </div>
          </div>
          {(() => {
            const st = i94Status({ date_conclusion: isValidDate(dateConclusion) ? dateConclusion : null, i94_number: i94Number, i94_admit_until: isValidDate(i94Until) ? i94Until : null, i94_duration_of_status: i94DS })
            return st.level !== 'none' ? <p className={`text-base font-bold ${st.level === 'overdue' || st.level === 'overstayed' ? 'text-red-500' : st.level === 'warn30' ? 'text-orange-400' : st.level === 'warn60' ? 'text-amber-300' : 'text-green-400'}`}>{st.text}</p> : null
          })()}
        </div>

        <SeasonFlight staffId={staffId} seasonId={seasonID} />

        <button
          onClick={saveSeason}
          className="bg-green-700 hover:bg-green-600 px-6 py-4 rounded-2xl text-xl font-bold"
        >
          SAVE CHANGES
        </button>

        <a href={`${BASE_PATH}/staff/${staffId}/seasons`} className="text-gray-400 text-xl">Cancel</a>
      </div>
    </main>
  )
}