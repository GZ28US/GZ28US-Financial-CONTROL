'use client'
// MARKETPLACE fase 1 — o ÚNICO passo humano (28/11/2026; spec docs/SPEC-MARKETPLACE-INVENTORY-2026-11-28.md §1–2): escolher o item do
// INVENTORY, fotos, uma linha ou um áudio, 3 toques (condição, tamanho, prateleira) → a IA escreve o rascunho → tela de OK (edita o que
// quiser) → READY. Nada é publicado daqui: os canais nascem desligados e cada um liga só pelo Márcio.
import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { BASE_PATH, formatUSD } from '@/lib/utils'
import { sessionHeaders } from '@/lib/sessionHeaders'

type Inv = { id: string; description: string; quantity: number | null; unit_price: number | null; category: string | null; for_sale: boolean | null }
type Photo = { path: string; order: number; url: string }
const COND = [['NEW', 'New'], ['LIKE_NEW', 'Like new'], ['GOOD', 'Good'], ['FAIR', 'Fair'], ['FOR_PARTS', 'For parts']] as const
const SIZES = [['SMALL', 'Small box'], ['MEDIUM', 'Medium box'], ['LARGE', 'Large box'], ['FREIGHT', 'Freight / pickup']] as const
const big = 'w-full rounded-2xl px-4 py-4 text-lg font-bold'
const chip = (on: boolean) => `rounded-xl px-3 py-3 text-base font-bold border ${on ? 'bg-teal-700 border-teal-400' : 'bg-gray-800 border-gray-700'}`

// phone photos are 3–6 MB: shrink to 1600 px JPEG before the upload
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return await new Promise<Blob>((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('jpeg')), 'image/jpeg', 0.85))
}
const toB64 = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.readAsDataURL(b) })

function Intake() {
  const params = useSearchParams()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Inv[]>([])
  const [inv, setInv] = useState<Inv | null>(null)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [uploading, setUploading] = useState(false)
  const [line, setLine] = useState('')
  const [audio, setAudio] = useState<Blob | null>(null)
  const [rec, setRec] = useState<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const [condition, setCondition] = useState('')
  const [size, setSize] = useState('')
  const [bin, setBin] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [listing, setListing] = useState<any>(null)
  const [f, setF] = useState<Record<string, string>>({})

  useEffect(() => {
    const id = params.get('id')
    if (id) supabase.from('inventory').select('id, description, quantity, unit_price, category, for_sale').eq('id', id).maybeSingle().then(({ data }) => { if (data) setInv(data as Inv) })
  }, [params])
  useEffect(() => {
    if (inv) return
    const t = setTimeout(async () => {
      let qq = supabase.from('inventory').select('id, description, quantity, unit_price, category, for_sale').gt('quantity', 0).order('updated_at', { ascending: false }).limit(30)
      if (q.trim()) qq = qq.ilike('description', `%${q.trim()}%`)
      const { data } = await qq
      setRows((data || []) as Inv[])
    }, 250)
    return () => clearTimeout(t)
  }, [q, inv])

  async function addPhotos(files: FileList) {
    if (!inv) return
    setUploading(true); setMsg('')
    try {
      const out: Photo[] = []
      for (const file of Array.from(files).slice(0, 10 - photos.length)) {
        const blob = await shrink(file).catch(() => file)
        const path = `${inv.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
        const { error } = await supabase.storage.from('listing-photos').upload(path, blob, { upsert: false, contentType: 'image/jpeg' })
        if (error) { setMsg('Photo upload failed: ' + error.message); continue }
        out.push({ path, order: photos.length + out.length, url: supabase.storage.from('listing-photos').getPublicUrl(path).data.publicUrl })
      }
      setPhotos(p => [...p, ...out])
    } finally { setUploading(false) }
  }
  async function toggleRec() {
    if (rec) { rec.stop(); setRec(null); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream); chunks.current = []
      r.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data) }
      r.onstop = () => { setAudio(new Blob(chunks.current, { type: r.mimeType || 'audio/webm' })); stream.getTracks().forEach(t => t.stop()) }
      r.start(); setRec(r); setAudio(null)
    } catch (e) { setMsg('Microphone: ' + (e as Error).message) }
  }
  async function post(body: Record<string, unknown>) {
    const r = await fetch(`${BASE_PATH}/api/listings`, { method: 'POST', headers: await sessionHeaders(), body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error || r.statusText)
    return j
  }
  function fill(l: any) {
    setListing(l)
    setF({ title: l.title || '', description: l.description || '', brand: l.brand || '', mpn: l.mpn || '', fitment: l.fitment || '',
      ask_price: l.ask_price != null ? String(l.ask_price) : '', price_floor: l.price_floor != null ? String(l.price_floor) : '', weight_lb: l.weight_lb != null ? String(l.weight_lb) : '', for_sale_qty: '1' })
  }
  async function save() {
    if (!inv || !photos.length || !condition || !size) { setMsg('Photos, condition and size are needed.'); return }
    setBusy(true); setMsg('The app is writing the listing…')
    try {
      const ext = audio?.type.includes('mp4') ? 'mp4' : audio?.type.includes('ogg') ? 'ogg' : 'webm'
      const j = await post({ action: 'intake', inventory_id: inv.id, photos: photos.map(p => ({ path: p.path, order: p.order })), line, condition, size_class: size, location_bin: bin,
        ...(audio ? { audio_b64: await toB64(audio), audio_ext: ext } : {}) })
      fill(j.listing); setMsg('')
    } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  async function ok() {
    setBusy(true); setMsg('')
    try { const j = await post({ action: 'ok', listing_id: listing.id, fields: f }); setListing(j.listing); setMsg('✓ OK — READY. Nothing was published: every sales channel is still OFF until Márcio turns it on.') }
    catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  async function redraft() {
    setBusy(true); setMsg('Rewriting…')
    try { const j = await post({ action: 'redraft', listing_id: listing.id }); fill(j.listing); setMsg('') } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }

  const input = 'w-full bg-gray-800 border border-gray-600 rounded-xl px-3 py-3 text-base'
  return (
    <main className="min-h-screen bg-black text-white p-4 max-w-xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">SELL AN ITEM</h1>
        <span className="flex gap-4"><a href={`${BASE_PATH}/inventory/market`} className="text-gray-400">Marketplace</a><a href={`${BASE_PATH}/inventory`} className="text-gray-400">Inventory</a></span>
      </div>

      {!inv ? (
        <section className="space-y-3">
          <p className="text-gray-400">1. Pick the inventory item</p>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search the inventory…" className={input} />
          <div className="space-y-2">
            {rows.map(r => (
              <button key={r.id} onClick={() => setInv(r)} className="w-full text-left bg-gray-900 border border-gray-800 rounded-xl p-3">
                <p className="font-bold">{r.description}</p>
                <p className="text-sm text-gray-400">qty {r.quantity ?? '—'} · cost {r.unit_price != null ? formatUSD(Number(r.unit_price)) : '—'}{r.for_sale ? ' · FOR SALE' : ''}</p>
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500">A NEW item (not in the inventory yet) comes in a later phase: its origin and cost are the AutoBook&apos;s call, never a guess.</p>
        </section>
      ) : !listing ? (
        <section className="space-y-5">
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 flex justify-between gap-3">
            <div><p className="font-bold">{inv.description}</p><p className="text-sm text-gray-400">qty {inv.quantity ?? '—'} · cost {inv.unit_price != null ? formatUSD(Number(inv.unit_price)) : '—'}</p></div>
            <button onClick={() => { setInv(null); setPhotos([]) }} className="text-gray-400 text-sm">change</button>
          </div>
          <div className="space-y-2">
            <p className="text-gray-400">2. Photos (3–10): front, back, the label / part number, any damage</p>
            <div className="grid grid-cols-4 gap-2">
              {photos.map(p => <img key={p.path} src={p.url} alt="" className="w-full aspect-square object-cover rounded-lg" />)}
            </div>
            <label className={`${big} block text-center bg-gray-700 ${uploading ? 'opacity-60' : ''}`}>
              {uploading ? 'UPLOADING…' : `📷 ADD PHOTOS (${photos.length}/10)`}
              <input type="file" accept="image/*" capture="environment" multiple className="hidden" disabled={uploading || photos.length >= 10} onChange={e => { if (e.target.files?.length) addPhotos(e.target.files); e.target.value = '' }} />
            </label>
          </div>
          <div className="space-y-2">
            <p className="text-gray-400">3. One line or a voice note</p>
            <input value={line} onChange={e => setLine(e.target.value)} placeholder="Holley Sniper 2 EFI, used, works, came off Swinger" className={input} />
            <button onClick={toggleRec} className={`${big} ${rec ? 'bg-red-700' : 'bg-gray-700'}`}>{rec ? '■ STOP' : audio ? '🎤 RECORD AGAIN' : '🎤 VOICE NOTE'}</button>
            {audio && !rec && <p className="text-sm text-green-400">Voice note ready ({Math.round(audio.size / 1024)} KB) — it is transcribed when you save.</p>}
          </div>
          <div className="space-y-2">
            <p className="text-gray-400">4. Condition</p>
            <div className="grid grid-cols-3 gap-2">{COND.map(([k, t]) => <button key={k} onClick={() => setCondition(k)} className={chip(condition === k)}>{t}</button>)}</div>
            <p className="text-gray-400">Size</p>
            <div className="grid grid-cols-2 gap-2">{SIZES.map(([k, t]) => <button key={k} onClick={() => setSize(k)} className={chip(size === k)}>{t}</button>)}</div>
            <p className="text-gray-400">Shelf / bay</p>
            <input value={bin} onChange={e => setBin(e.target.value)} placeholder="e.g. B3 top" className={input} />
          </div>
          <button onClick={save} disabled={busy || uploading} className={`${big} bg-green-700 disabled:opacity-60`}>{busy ? '…' : 'SAVE'}</button>
        </section>
      ) : (
        <section className="space-y-3">
          <p className="text-gray-400">{listing.status === 'READY' ? 'READY — OK given' : '5. Check the draft and give the OK'}</p>
          {Array.isArray(listing.ai_meta?.warnings) && listing.ai_meta.warnings.length > 0 && (
            <div className="bg-amber-950 border border-amber-700 rounded-xl p-3 text-amber-200 text-sm">{listing.ai_meta.warnings.map((w: string, i: number) => <p key={i}>⚠ {w}</p>)}</div>
          )}
          <label className="block text-sm text-gray-400">TITLE ({(f.title || '').length}/80)</label>
          <input value={f.title} maxLength={80} onChange={e => setF({ ...f, title: e.target.value })} className={input} />
          <label className="block text-sm text-gray-400">DESCRIPTION</label>
          <textarea value={f.description} rows={6} onChange={e => setF({ ...f, description: e.target.value })} className={input} />
          <div className="grid grid-cols-2 gap-2">
            <div><label className="block text-sm text-gray-400">BRAND</label><input value={f.brand} onChange={e => setF({ ...f, brand: e.target.value })} className={input} /></div>
            <div><label className="block text-sm text-gray-400">PART #</label><input value={f.mpn} onChange={e => setF({ ...f, mpn: e.target.value })} className={input} /></div>
          </div>
          <label className="block text-sm text-gray-400">FITMENT</label>
          <input value={f.fitment} onChange={e => setF({ ...f, fitment: e.target.value })} className={input} />
          <div className="grid grid-cols-3 gap-2">
            <div><label className="block text-sm text-gray-400">ASK $</label><input inputMode="decimal" value={f.ask_price} onChange={e => setF({ ...f, ask_price: e.target.value })} className={input} /></div>
            <div><label className="block text-sm text-gray-400">FLOOR $</label><input inputMode="decimal" value={f.price_floor} onChange={e => setF({ ...f, price_floor: e.target.value })} className={input} /></div>
            <div><label className="block text-sm text-gray-400">QTY</label><input inputMode="numeric" value={f.for_sale_qty} onChange={e => setF({ ...f, for_sale_qty: e.target.value })} className={input} /></div>
          </div>
          <p className="text-sm text-gray-400">{listing.price_rule}</p>
          {listing.ai_meta?.comps?.n > 0 && (
            <details className="text-sm text-gray-400"><summary>eBay comparables ({listing.ai_meta.comps.n}) · median {formatUSD(listing.ai_meta.comps.median)}</summary>
              {listing.ai_meta.comps.sample.map((s: any, i: number) => <p key={i}>{formatUSD(s.price)} — {s.title}</p>)}
            </details>
          )}
          <p className="text-sm text-gray-500">Box {listing.box || '—'} · ~{listing.weight_lb ?? '—'} lb · eBay category {listing.ai_meta?.ebay_category?.name || '—'} · {listing.ai_meta?.model}</p>
          {listing.status === 'DRAFT' ? (
            <div className="grid grid-cols-3 gap-2">
              <button onClick={redraft} disabled={busy} className="rounded-2xl py-4 font-bold bg-gray-700 disabled:opacity-60">REWRITE</button>
              <button onClick={ok} disabled={busy} className="col-span-2 rounded-2xl py-4 text-lg font-bold bg-green-700 disabled:opacity-60">{busy ? '…' : 'OK'}</button>
            </div>
          ) : <a href={`${BASE_PATH}/inventory/sell-intake`} className={`${big} block text-center bg-gray-700`}>NEXT ITEM</a>}
        </section>
      )}
      {msg && <p className={`text-base ${msg.startsWith('✓') ? 'text-green-400' : 'text-amber-300'}`}>{msg}</p>}
    </main>
  )
}

export default function SellIntakePage() { return <Suspense fallback={null}><Intake /></Suspense> }
