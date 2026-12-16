'use client'
// Dropdown do status da calibração + o dia em que o carro entrou nele — toda duty do Heraldo usa isto no lugar do texto (lib/tuningStatus).
import { TUNING_STATUSES, tuningToday } from '@/lib/tuningStatus'

export default function TuningStatusField({ status, at, onChange, title }: { status: string | null | undefined; at: string | null | undefined; onChange: (status: string | null, at: string | null) => void; title?: string }) {
  const cls = 'bg-gray-800 border border-gray-600 rounded-xl px-3 py-1.5 text-base text-white'
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <select value={status || ''} title={title} onChange={(e) => onChange(e.target.value || null, e.target.value ? tuningToday() : null)} className={`${cls} font-bold`}>
        <option value="">— CALIBRATION STATUS —</option>
        {TUNING_STATUSES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
      </select>
      {status && <input type="date" value={at || ''} title="The day the car entered this status" onChange={(e) => onChange(status, e.target.value || null)} className={`${cls} [color-scheme:dark]`} />}
    </span>
  )
}
