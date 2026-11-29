/* eslint-disable @typescript-eslint/no-explicit-any */
// SERVER-ONLY — MARKETPLACE fase 1: o RASCUNHO do anúncio (28/11/2026; spec docs/SPEC-MARKETPLACE-INVENTORY-2026-11-28.md §2).
// Das fotos + a linha (ou o áudio transcrito) + a linha do inventory, a IA escreve título (≤ 80), descrição honesta (sem preço nem telefone),
// marca, part number (lido da etiqueta), aplicação, categorias; o eBay é só LIDO: categoria sugerida (Taxonomy) e preços de anúncios ativos
// parecidos (Browse) para sugerir o preço. Piso = custo do inventory. Fica DRAFT até o OK humano. Nada é publicado, nada é enviado a ninguém.
import type { SupabaseClient } from '@supabase/supabase-js'

export const PHOTO_BUCKET = 'listing-photos'
const SIZE: Record<string, { lb: number | null; box: string }> = {
  SMALL: { lb: 3, box: '10x8x6 in' }, MEDIUM: { lb: 12, box: '16x12x10 in' }, LARGE: { lb: 35, box: '24x18x18 in' }, FREIGHT: { lb: null, box: 'freight / local pickup only' },
}
const COND_TXT: Record<string, string> = { NEW: 'new', LIKE_NEW: 'used, like new', GOOD: 'used, good', FAIR: 'used, fair (visible wear)', FOR_PARTS: 'for parts / not working' }
const r2 = (n: number) => Math.round(n * 100) / 100

// ── eBay, read-only (client credentials) ────────────────────────────────────────────────────────────────────────────────────
let appTok: { v: string; exp: number } | null = null
async function ebayAppToken(): Promise<string | null> {
  if (appTok && appTok.exp > Date.now() + 60e3) return appTok.v
  if (!process.env.EBAY_CLIENT_ID || !process.env.EBAY_CLIENT_SECRET) return null
  const basic = Buffer.from(`${process.env.EBAY_CLIENT_ID}:${process.env.EBAY_CLIENT_SECRET}`).toString('base64')
  const r = await fetch('https://api.ebay.com/identity/v1/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' }) })
  const j: any = await r.json().catch(() => null)
  if (!j?.access_token) return null
  appTok = { v: j.access_token, exp: Date.now() + Number(j.expires_in || 7200) * 1000 }
  return appTok.v
}
export type Comps = { query: string; n: number; median: number | null; p25: number | null; p75: number | null; sample: { title: string; price: number; condition?: string; url?: string }[]; note?: string }
export async function ebayComps(query: string, conditionNew: boolean): Promise<Comps> {
  const tok = await ebayAppToken()
  if (!tok) return { query, n: 0, median: null, p25: null, p75: null, sample: [], note: 'eBay sem credencial no servidor' }
  const q = new URLSearchParams({ q: query.slice(0, 100), limit: '50', filter: `buyingOptions:{FIXED_PRICE},conditions:{${conditionNew ? 'NEW' : 'USED'}},deliveryCountry:US` })
  const r = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?${q}`, { headers: { Authorization: `Bearer ${tok}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' } })
  const j: any = await r.json().catch(() => null)
  const items = (j?.itemSummaries || []).filter((i: any) => i?.price?.currency === 'USD').map((i: any) => ({ title: String(i.title || ''), price: Number(i.price.value), condition: i.condition, url: i.itemWebUrl }))
    .filter((i: any) => i.price > 0)
  if (!items.length) return { query, n: 0, median: null, p25: null, p75: null, sample: [], note: r.ok ? 'nenhum anúncio ativo parecido' : `eBay ${r.status}` }
  const ps = items.map((i: any) => i.price).sort((a: number, b: number) => a - b)
  const at = (p: number) => ps[Math.min(ps.length - 1, Math.max(0, Math.round(p * (ps.length - 1))))]
  return { query, n: ps.length, median: r2(at(0.5)), p25: r2(at(0.25)), p75: r2(at(0.75)), sample: items.slice(0, 8), note: 'anúncios ATIVOS (o eBay não abre os vendidos para nós)' }
}
async function ebayCategory(query: string): Promise<{ id: string; name: string } | null> {
  const tok = await ebayAppToken(); if (!tok) return null
  const r = await fetch(`https://api.ebay.com/commerce/taxonomy/v1/category_tree/0/get_category_suggestions?q=${encodeURIComponent(query.slice(0, 100))}`, { headers: { Authorization: `Bearer ${tok}` } })
  const j: any = await r.json().catch(() => null)
  const c = j?.categorySuggestions?.[0]?.category
  return c ? { id: String(c.categoryId), name: String(c.categoryName) } : null
}

// ── the model ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const MODELS = [process.env.MARKET_AI_MODEL, 'claude-sonnet-5-5', 'claude-sonnet-4-5'].filter(Boolean) as string[]
async function claude(content: any[], maxTokens = 1200): Promise<{ text: string; model: string }> {
  let last = ''
  for (const model of MODELS) {
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY || '', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'user', content }] }) })
    const j: any = await res.json().catch(() => null)
    if (res.ok) {
      if (j?.stop_reason === 'max_tokens') throw new Error(`IA: resposta cortada no limite (${model}, max_tokens ${maxTokens})`)
      return { text: (j?.content || []).map((c: any) => c.text || '').join(''), model }
    }
    last = `${model}: ${res.status} ${String(j?.error?.message || '').slice(0, 120)}`
    if (!/model|not_found/i.test(last)) break   // only an unknown model falls through to the next one
  }
  throw new Error('IA: ' + last)
}

export type Draft = { title: string; description: string; brand: string | null; mpn: string | null; fitment: string | null; category_marketplace: string | null; search_query: string; warnings: string[] }
export async function aiDraft(o: { inventoryDesc: string; line: string | null; condition: string | null; size: string | null; photoUrls: string[] }): Promise<{ draft: Draft; model: string }> {
  const prompt = `You write listings for used and new automotive performance parts sold by GZ28 V8 SpeedShop (Orlando, FL).
Inventory record: «${o.inventoryDesc}».
Seller's note: «${o.line || '(none)'}».
Condition chosen by the seller: ${o.condition ? COND_TXT[o.condition] : 'not given'}. Size: ${o.size || 'not given'}.
Look at the photos (front, back, the label or part-number sticker, any damage). Reply with ONLY a JSON object:
{"title": "max 80 chars, brand + part + key spec + condition word, no hype, no emojis",
 "description": "plain English, 3–8 short lines, honest about condition and any damage you SEE in the photos, what is included, NO prices, NO phone numbers, NO emails, NO links",
 "brand": "or null", "mpn": "part number exactly as printed on the label, or null if not legible — never invent one",
 "fitment": "year/make/model range ONLY if certain from the label or the seller's note, else null",
 "category_marketplace": "Facebook Marketplace category, e.g. Vehicle Parts & Accessories",
 "search_query": "short query to find the same part on eBay (brand + model + mpn)",
 "warnings": ["anything the human must check: unreadable label, possible damage, missing parts, uncertain fitment…"]}`
  const content: any[] = o.photoUrls.slice(0, 8).map(url => ({ type: 'image', source: { type: 'url', url } }))
  content.push({ type: 'text', text: prompt })
  const { text, model } = await claude(content, 4000)   // 1200 cut the JSON in the middle on the 1st live test (28/11)
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) throw new Error(`IA não devolveu JSON (${model}): ${text.replace(/\s+/g, ' ').slice(0, 300)}`)
  const d = JSON.parse(m[0])
  const clean = (s: unknown) => (s == null || String(s).trim() === '' || /^null$/i.test(String(s))) ? null : String(s).trim()
  return { model, draft: { title: String(d.title || o.inventoryDesc).slice(0, 80), description: String(d.description || '').replace(/(\+?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/g, '').trim(),
    brand: clean(d.brand), mpn: clean(d.mpn), fitment: clean(d.fitment), category_marketplace: clean(d.category_marketplace), search_query: String(d.search_query || d.title || o.inventoryDesc).slice(0, 100),
    warnings: Array.isArray(d.warnings) ? d.warnings.map(String).slice(0, 8) : [] } }
}

// ── the whole draft for a listing ───────────────────────────────────────────────────────────────────────────────────────────
export async function buildDraft(db: SupabaseClient, listingId: string) {
  const { data: l } = await db.from('inventory_listings').select('*').eq('id', listingId).maybeSingle()
  if (!l) throw new Error('anúncio não encontrado')
  if (l.status !== 'DRAFT') throw new Error(`anúncio já está ${l.status} — o rascunho só é refeito em DRAFT`)
  const { data: inv } = await db.from('inventory').select('id, description, unit_price, quantity, category').eq('id', l.inventory_id).maybeSingle()
  if (!inv) throw new Error('item do inventory não encontrado')
  const photos = (Array.isArray(l.photos) ? l.photos : []).sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
  const urls = photos.map((p: any) => db.storage.from(PHOTO_BUCKET).getPublicUrl(p.path).data.publicUrl)
  const { draft, model } = await aiDraft({ inventoryDesc: String(inv.description || ''), line: l.intake_line, condition: l.condition, size: l.size_class, photoUrls: urls })
  const isNew = l.condition === 'NEW'
  const [comps, cat] = await Promise.all([ebayComps(draft.mpn ? `${draft.brand || ''} ${draft.mpn}`.trim() : draft.search_query, isNew).catch(e => ({ query: draft.search_query, n: 0, median: null, p25: null, p75: null, sample: [], note: String(e.message) } as Comps)),
    ebayCategory(draft.search_query).catch(() => null)])
  const floor = inv.unit_price != null ? r2(Number(inv.unit_price)) : null
  const ask = comps.median != null ? Math.max(comps.median, floor ?? 0) : floor
  const size = SIZE[l.size_class || ''] || null
  const patch = { title: draft.title, description: draft.description, brand: draft.brand, mpn: draft.mpn, fitment: draft.fitment, category_marketplace: draft.category_marketplace,
    ebay_category_id: cat?.id || null, weight_lb: size?.lb ?? null, box: size?.box ?? null, ask_price: ask, price_floor: floor,
    price_rule: comps.median != null ? `mediana de ${comps.n} anúncios ativos no eBay (${comps.p25}–${comps.p75}), nunca abaixo do custo` : 'sem comparáveis: custo do inventory (ajuste à mão)',
    ai_meta: { model, at: new Date().toISOString(), warnings: draft.warnings, search_query: draft.search_query, ebay_category: cat, comps }, updated_at: new Date().toISOString() }
  const { data, error } = await db.from('inventory_listings').update(patch).eq('id', listingId).eq('status', 'DRAFT').select('*').single()
  if (error) throw new Error(error.message)
  return data
}
