'use client'
// MARKETPLACE fase 2 — o celular do Márcio (28/11/2026; spec docs/SPEC-MARKETPLACE-INVENTORY-2026-11-28.md §4–§5).
// FB Marketplace NÃO tem API para vendedor dos EUA (e robô no formulário quebra os termos da Meta): esta fila prepara TUDO e ele toca
// «Publicar» no app do Facebook, do perfil pessoal dele — fotos salvas no rolo, texto copiado, campo a campo; depois «POSTED» (com o link,
// se quiser). Gotejamento: no máximo N por dia (app_settings market.fb.daily). VENDIDO fecha todos os canais. Interruptor desligado = TESTE.
import { useEffect, useState } from 'react'
import { BASE_PATH, formatUSD } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'

type Ch = { id: string; channel: string; status: string; url: string | null; todo: string | null; test: boolean; listed_at: string | null }
type L = { id: string; status: string; title: string; description: string; brand: string | null; mpn: string | null; fitment: string | null; condition: string | null
  category_marketplace: string | null; size_class: string | null; ask_price: number | null; photo_urls: string[]; channels: Ch[] }
type Board = { today: { daily: number; postedToday: number; room: number; waiting: number; queued: { id: string; listing_id: string; test: boolean }[] }; switches: Record<string, boolean>; listings: L[] }

const FB_COND: Record<string, string> = { NEW: 'New', LIKE_NEW: 'Used - Like New', GOOD: 'Used - Good', FAIR: 'Used - Fair', FOR_PARTS: 'Used - Fair (for parts)' }
const LOCATION = 'Orlando, FL 32837'
const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
const fbText = (l: L) => [l.title, '', l.description, l.fitment ? `\nFitment: ${l.fitment}` : '', l.mpn ? `Part #: ${l.mpn}` : '', '', `Local pickup in ${LOCATION}.`].filter(x => x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim()
const tags = (l: L) => [l.brand, l.mpn, 'performance parts', 'auto parts'].filter(Boolean).join(', ')

export default function MarketPage() {
  const [b, setB] = useState<Board | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [sale, setSale] = useState<{ id: string; channel: string; price: string; date: string; ref: string } | null>(null)

  async function load() {
    const r = await fetch(`${BASE_PATH}/api/market`, { headers: await sessionHeaders() })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setMsg(j.error || r.statusText); return }
    setB(j as Board)
  }
  useEffect(() => { void load() }, [])
  async function act(body: Record<string, unknown>, label: string) {
    setBusy(label); setMsg('')
    try {
      const r = await fetch(`${BASE_PATH}/api/market`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { setMsg(j.error || r.statusText); return false }
      await load(); return true
    } finally { setBusy('') }
  }
  // a channel that is OFF only works as a TEST, confirmed here
  async function withGate(channel: 'STORE' | 'FB_MARKETPLACE', body: Record<string, unknown>, label: string) {
    if (!b?.switches[channel]) {
      if (!confirm(`${channel === 'STORE' ? 'The STORE' : 'FB MARKETPLACE'} channel is OFF (Márcio turns it on). Do it as a TEST for this one item?`)) return
      return act({ ...body, test: true }, label)
    }
    return act(body, label)
  }
  async function savePhotos(l: L) {
    try {
      const files = await Promise.all(l.photo_urls.slice(0, 10).map(async (u, i) => new File([await (await fetch(u)).blob()], `${l.id.slice(0, 8)}-${i + 1}.jpg`, { type: 'image/jpeg' })))
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean }
      if (nav.canShare?.({ files })) { await navigator.share({ files, title: l.title }); return }
      for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click() }
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg('Photos: ' + (e as Error).message) }
  }
  async function copy(text: string, what: string) { await navigator.clipboard.writeText(text); setMsg(`✓ ${what} copied`) }

  if (!b) return <main className="min-h-screen bg-black text-white p-4"><p className="text-gray-400">{msg || 'Loading…'}</p></main>
  const byId = new Map(b.listings.map(l => [l.id, l]))
  const todos = b.listings.flatMap(l => l.channels.filter(c => c.todo).map(c => ({ l, c })))
  const ready = b.listings.filter(l => l.status === 'READY' || l.status === 'LIVE')
  const sw = (k: string, t: string) => <span className={`px-2 py-1 rounded-lg text-xs font-bold ${b.switches[k] ? 'bg-green-800' : 'bg-gray-800 text-gray-400'}`}>{t} {b.switches[k] ? 'ON' : 'OFF'}</span>
  const field = (label: string, value: string | null | undefined) => value ? (
    <div className="flex items-start justify-between gap-2 border-b border-gray-800 py-2">
      <div className="min-w-0"><p className="text-xs text-gray-500">{label}</p><p className="text-base break-words">{value}</p></div>
      <button onClick={() => copy(String(value), label)} className="shrink-0 text-xs font-bold bg-gray-800 px-2 py-1 rounded-lg">COPY</button>
    </div>) : null

  return (
    <main className="min-h-screen bg-black text-white p-4 max-w-xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">MARKETPLACE</h1>
        <a href={`${BASE_PATH}/inventory/sell-intake`} className="text-gray-400">+ list an item</a>
      </div>
      <div className="flex flex-wrap gap-2">{sw('STORE', 'STORE')}{sw('FB_MARKETPLACE', 'FB MARKETPLACE')}{sw('META_CATALOG', 'META CATALOG')}{sw('EBAY', 'EBAY')}</div>
      {msg && <p className={msg.startsWith('✓') ? 'text-green-400' : 'text-amber-300'}>{msg}</p>}

      {todos.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold text-amber-300">TO DO</h2>
          {todos.map(({ l, c }) => (
            <div key={c.id} className="bg-amber-950 border border-amber-700 rounded-xl p-3 flex justify-between gap-3">
              <div><p className="font-bold">Mark as SOLD on Facebook Marketplace</p><p className="text-sm">{l.title}</p>{c.url && <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-300 underline">open the listing</a>}</div>
              <button onClick={() => act({ action: 'todo_done', channel_id: c.id }, c.id)} className="shrink-0 bg-amber-700 rounded-xl px-3 font-bold">DONE</button>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold">TODAY ON MARKETPLACE <span className="text-sm text-gray-400">· {b.today.postedToday}/{b.today.daily} posted · {b.today.waiting} waiting</span></h2>
        {!b.today.queued.length && <p className="text-gray-500">{b.today.room ? 'Nothing queued.' : `Today's ${b.today.daily} are done — the rest waits for tomorrow (a profile that posts a lot at once gets flagged).`}</p>}
        {b.today.queued.map(q => { const l = byId.get(q.listing_id); if (!l) return null; return (
          <div key={q.id} className="bg-gray-900 border border-gray-700 rounded-2xl p-4 space-y-3">
            {q.test && <p className="text-xs font-bold text-amber-300">TEST (channel OFF)</p>}
            <div className="grid grid-cols-5 gap-1">{l.photo_urls.slice(0, 10).map(u => <img key={u} src={u} alt="" className="w-full aspect-square object-cover rounded" />)}</div>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => savePhotos(l)} className="bg-gray-700 rounded-xl py-3 font-bold text-sm">📷 SAVE PHOTOS</button>
              <button onClick={() => copy(fbText(l), 'Text')} className="bg-gray-700 rounded-xl py-3 font-bold text-sm">📋 COPY TEXT</button>
              <a href="https://www.facebook.com/marketplace/create/item" target="_blank" rel="noopener noreferrer" className="bg-blue-700 rounded-xl py-3 font-bold text-sm text-center">OPEN FACEBOOK</a>
            </div>
            <div>
              {field('TITLE', l.title)}
              {field('PRICE', l.ask_price != null ? String(Math.round(Number(l.ask_price))) : null)}
              {field('CATEGORY', l.category_marketplace || 'Vehicle Parts & Accessories')}
              {field('CONDITION', l.condition ? FB_COND[l.condition] : null)}
              {field('DESCRIPTION', fbText(l))}
              {field('AVAILABILITY', 'List as single item')}
              {field('PRODUCT TAGS', tags(l))}
              {field('LOCATION', LOCATION)}
              {field('DELIVERY', l.size_class === 'FREIGHT' ? 'Local pickup only' : 'Local pickup (shipping by arrangement)')}
            </div>
            <input value={urls[q.id] || ''} onChange={e => setUrls({ ...urls, [q.id]: e.target.value })} placeholder="Paste the Marketplace listing link (optional)" className="w-full bg-gray-800 border border-gray-600 rounded-xl px-3 py-3" />
            <button onClick={() => act({ action: 'posted', channel_id: q.id, url: urls[q.id] || null }, q.id)} disabled={busy === q.id} className="w-full bg-green-700 rounded-2xl py-4 text-lg font-bold disabled:opacity-60">✓ POSTED</button>
          </div>) })}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">LISTINGS</h2>
        {!ready.length && <p className="text-gray-500">No READY item — list one at «+ list an item».</p>}
        {ready.map(l => {
          const st = (c: string) => l.channels.find(x => x.channel === c)
          return (
            <div key={l.id} className="bg-gray-900 border border-gray-800 rounded-2xl p-3 space-y-2">
              <div className="flex gap-3">
                {l.photo_urls[0] && <img src={l.photo_urls[0]} alt="" className="w-16 h-16 object-cover rounded-lg" />}
                <div className="min-w-0"><p className="font-bold truncate">{l.title}</p><p className="text-sm text-gray-400">{l.status} · {l.ask_price != null ? formatUSD(Number(l.ask_price)) : '—'}</p>
                  <p className="text-xs text-gray-500">{l.channels.map(c => `${c.channel} ${c.status}${c.test ? ' (test)' : ''}`).join(' · ') || 'no channel yet'}</p></div>
              </div>
              <div className="flex flex-wrap gap-2">
                {!st('STORE') || st('STORE')!.status === 'ENDED' ? <button onClick={() => withGate('STORE', { action: 'store', listing_id: l.id }, l.id + 's')} className="bg-gray-700 rounded-xl px-3 py-2 text-sm font-bold">PUT ON STORE</button> : null}
                {!st('FB_MARKETPLACE') || st('FB_MARKETPLACE')!.status === 'ENDED' ? <button onClick={() => withGate('FB_MARKETPLACE', { action: 'queue_fb', listing_id: l.id }, l.id + 'f')} className="bg-gray-700 rounded-xl px-3 py-2 text-sm font-bold">QUEUE FOR MARKETPLACE</button> : null}
                <button onClick={() => setSale({ id: l.id, channel: st('FB_MARKETPLACE')?.status === 'LIVE' ? 'FB_MARKETPLACE' : 'STORE', price: l.ask_price != null ? String(l.ask_price) : '', date: todayYmd(), ref: '' })} className="bg-amber-600 text-black rounded-xl px-3 py-2 text-sm font-bold">💲 SOLD</button>
              </div>
              {sale?.id === l.id && (
                <div className="bg-black border border-amber-700 rounded-xl p-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    {[['FB_MARKETPLACE', 'Marketplace'], ['STORE', 'Store'], ['OTHER', 'Other']].map(([k, t]) => <button key={k} onClick={() => setSale({ ...sale, channel: k })} className={`rounded-lg py-2 text-sm font-bold ${sale.channel === k ? 'bg-amber-700' : 'bg-gray-800'}`}>{t}</button>)}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input inputMode="decimal" value={sale.price} onChange={e => setSale({ ...sale, price: e.target.value })} placeholder="Price received $" className="bg-gray-800 border border-gray-600 rounded-lg px-3 py-2" />
                    <input type="date" value={sale.date} onChange={e => setSale({ ...sale, date: e.target.value })} className="bg-gray-800 border border-gray-600 rounded-lg px-3 py-2" />
                  </div>
                  <input value={sale.ref} onChange={e => setSale({ ...sale, ref: e.target.value })} placeholder="Buyer / reference (optional)" className="w-full bg-gray-800 border border-gray-600 rounded-lg px-3 py-2" />
                  <div className="flex gap-2">
                    <button onClick={async () => { if (await act({ action: 'sold', listing_id: l.id, channel: sale.channel, price: Number(sale.price), date: sale.date, ref: sale.ref || null }, l.id + 'v')) { setSale(null); setMsg('✓ SOLD — recorded like the 💲 SELL button; the other channels were closed.') } }}
                      className="flex-1 bg-green-700 rounded-lg py-3 font-bold">RECORD SALE</button>
                    <button onClick={() => setSale(null)} className="px-4 text-gray-400">cancel</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </section>
    </main>
  )
}
