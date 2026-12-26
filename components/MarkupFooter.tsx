import { formatUSD } from '@/lib/utils'
import type { FixedMember, Markup } from '@/lib/laborCost'

// Os DOIS markups do rodapé da invoice (Márcio, 25/12/2026): sem e com os custos estruturais. Só tela interna, nunca na folha do cliente.
export default function MarkupFooter({ lean, full, member, hours }: { lean: Markup | null; full: Markup | null; member: FixedMember | null; hours: number }) {
  const row = (label: string, title: string, m: Markup | null) => (
    <div className="flex justify-between items-baseline gap-3" title={title}>
      <span className="text-gray-400 font-bold">{label}</span>
      {m ? <span className={`text-base font-bold whitespace-nowrap ${m.profit < 0 ? 'text-red-500' : 'text-blue-400'}`}>{formatUSD(m.profit)} / {m.pct.toFixed(1)}% <span className="text-xs text-gray-400">· margin {m.margin.toFixed(1)}%</span></span>
        : <span className="font-bold text-red-400">hour cost not available</span>}
    </div>
  )
  const h = `${Math.round(hours * 100) / 100} h`
  const staff = member ? ` − staff (${h} × ${formatUSD(member.hourly)}/h, real)` : ''
  return <>
    {row('MARKUP (no overhead)', `income − FL tax − expenses${staff}. % over our cost; margin over the subtotal`, lean)}
    {row('MARKUP (with overhead)', `the line above − fixed costs${member?.fixedHourly != null ? ` (${h} × ${formatUSD(member.fixedHourly)}/h)` : ''}`, full)}
  </>
}
