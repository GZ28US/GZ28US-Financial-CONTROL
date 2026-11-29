/* eslint-disable @typescript-eslint/no-explicit-any */
// SERVER-ONLY — MARKETPLACE fase 2 (28/11/2026; spec docs/SPEC-MARKETPLACE-INVENTORY-2026-11-28.md §4–§5; eBay fora por ora).
//   LOJA            listing READY → STORE LIVE (a página é da Parts & Packs, lendo /api/market/feed); venda na loja chega por /api/market/store-sold.
//   FB MARKETPLACE  NÃO tem API para vendedor dos EUA e robô no formulário quebra os termos da Meta → a fila do celular prepara tudo e o
//                   Márcio toca «Publicar» no app do Facebook, do perfil pessoal dele; gotejamento diário (app_settings market.fb.daily).
//   VENDA           «VENDIDO» com o valor recebido (ou pedido da loja) → inventory_sales INCOME (como o 💲 SELL), anúncio SOLD, os outros canais
//                   encerram; Marketplace ainda no ar vira TAREFA «marcar como vendido no Marketplace». Regras de lançamento são da AutoBook US:
//                   o app só cria o que o 💲 SELL já cria.
// Interruptor do canal DESLIGADO = só em TESTE (test = true, confirmado na tela), para o 1º item de ponta a ponta com o Márcio.
// Nenhuma mensagem é enviada a comprador nenhum.
import type { SupabaseClient } from '@supabase/supabase-js'
import { readSetting } from './appSettings.server'
import { PHOTO_BUCKET } from './marketDraft.server'

export type Channel = 'STORE' | 'FB_MARKETPLACE' | 'META_CATALOG' | 'EBAY'
const SWITCH: Record<Channel, string> = { STORE: 'market.channel.store', FB_MARKETPLACE: 'market.channel.fb_marketplace', META_CATALOG: 'market.channel.meta_catalog', EBAY: 'market.channel.ebay' }
export const channelOn = async (c: Channel) => (await readSetting<unknown>(SWITCH[c])) === true
const todayOrlando = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
const startOfTodayOrlandoIso = () => { const d = todayOrlando(); const probe = new Date(`${d}T12:00:00Z`)
  const off = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(probe).find(p => p.type === 'timeZoneName')?.value || 'GMT-5'
  const h = Number(off.replace('GMT', '').split(':')[0]) || -5
  return new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)), -h, 0, 0)).toISOString() }

async function listing(db: SupabaseClient, id: string) {
  const { data } = await db.from('inventory_listings').select('*').eq('id', id).maybeSingle()
  if (!data) throw new Error('anúncio não encontrado')
  return data
}
async function gate(c: Channel, test: boolean) {
  if (c === 'EBAY') throw new Error('eBay como canal está fora por ora (Márcio 28/11)')
  if (await channelOn(c)) return false
  if (!test) throw new Error(`canal ${c} DESLIGADO — só em TESTE (confirme na tela), até o Márcio ligar`)
  return true
}

// ── STORE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function putOnStore(db: SupabaseClient, listingId: string, actor: string, test = false) {
  const l = await listing(db, listingId)
  if (!['READY', 'LIVE'].includes(l.status)) throw new Error(`anúncio ${l.status}: só READY/LIVE vai para a loja`)
  const isTest = await gate('STORE', test)
  const { error } = await db.from('listing_channels').upsert({ listing_id: l.id, channel: 'STORE', status: 'LIVE', listed_at: new Date().toISOString(), ended_at: null, test: isTest, posted_by: actor, todo: null }, { onConflict: 'listing_id,channel' })
  if (error) throw new Error(error.message)
  await db.from('inventory_listings').update({ status: 'LIVE', updated_at: new Date().toISOString() }).eq('id', l.id)
}
// the public feed the store renders (only LIVE store rows; photos as public URLs; no cost, no floor, no inventory internals)
export async function storeFeed(db: SupabaseClient) {
  const { data: ch } = await db.from('listing_channels').select('listing_id, listed_at, test').eq('channel', 'STORE').eq('status', 'LIVE')
  if (!ch?.length) return []
  const { data: ls } = await db.from('inventory_listings').select('id, title, description, brand, mpn, fitment, condition, size_class, weight_lb, box, ask_price, photos, category_marketplace, updated_at').in('id', ch.map(c => c.listing_id))
  return (ls || []).map(l => ({ id: l.id, title: l.title, description: l.description, brand: l.brand, mpn: l.mpn, fitment: l.fitment, condition: l.condition, price: Number(l.ask_price),
    currency: 'USD', size_class: l.size_class, weight_lb: l.weight_lb, box: l.box, category: l.category_marketplace, updated_at: l.updated_at,
    test: !!ch.find(c => c.listing_id === l.id)?.test, listed_at: ch.find(c => c.listing_id === l.id)?.listed_at,
    photos: (Array.isArray(l.photos) ? l.photos : []).sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0)).map((p: any) => db.storage.from(PHOTO_BUCKET).getPublicUrl(p.path).data.publicUrl) }))
}

// ── FB MARKETPLACE queue ────────────────────────────────────────────────────────────────────────────────────────────────────
export async function queueMarketplace(db: SupabaseClient, listingId: string, actor: string, test = false) {
  const l = await listing(db, listingId)
  if (!['READY', 'LIVE'].includes(l.status)) throw new Error(`anúncio ${l.status}: só READY/LIVE entra na fila`)
  const isTest = await gate('FB_MARKETPLACE', test)
  const { data: prev } = await db.from('listing_channels').select('id, status').eq('listing_id', l.id).eq('channel', 'FB_MARKETPLACE').maybeSingle()
  if (prev && ['QUEUED', 'LIVE'].includes(prev.status)) return
  const { error } = await db.from('listing_channels').upsert({ listing_id: l.id, channel: 'FB_MARKETPLACE', status: 'QUEUED', listed_at: null, ended_at: null, url: null, test: isTest, posted_by: actor, todo: null }, { onConflict: 'listing_id,channel' })
  if (error) throw new Error(error.message)
}
// today's queue: at most market.fb.daily per Orlando day, counting what was already posted today
export async function marketplaceToday(db: SupabaseClient) {
  const daily = Number(await readSetting<number>('market.fb.daily')) || 5
  const { count: postedToday } = await db.from('listing_channels').select('id', { count: 'exact', head: true }).eq('channel', 'FB_MARKETPLACE').gte('listed_at', startOfTodayOrlandoIso())
  const room = Math.max(0, daily - (postedToday || 0))
  const { data: queued } = await db.from('listing_channels').select('id, listing_id, created_at, test').eq('channel', 'FB_MARKETPLACE').eq('status', 'QUEUED').order('created_at').limit(Math.max(room, 1))
  const { count: waiting } = await db.from('listing_channels').select('id', { count: 'exact', head: true }).eq('channel', 'FB_MARKETPLACE').eq('status', 'QUEUED')
  return { daily, postedToday: postedToday || 0, room, waiting: waiting || 0, queued: room ? (queued || []).slice(0, room) : [] }
}
export async function markPosted(db: SupabaseClient, channelId: string, url: string | null, actor: string) {
  const clean = url && /^https:\/\/(www\.|m\.|web\.)?facebook\.com\//i.test(url.trim()) ? url.trim() : null
  if (url && !clean) throw new Error('o link tem de ser do facebook.com (ou deixe vazio e toque «posted»)')
  const { data: c, error } = await db.from('listing_channels').update({ status: 'LIVE', listed_at: new Date().toISOString(), url: clean, posted_by: actor })
    .eq('id', channelId).eq('status', 'QUEUED').select('listing_id').maybeSingle()
  if (error) throw new Error(error.message)
  if (!c) throw new Error('item não está mais na fila')
  await db.from('inventory_listings').update({ status: 'LIVE', updated_at: new Date().toISOString() }).eq('id', c.listing_id).in('status', ['READY', 'LIVE'])
}

// ── SOLD: everything closes ─────────────────────────────────────────────────────────────────────────────────────────────────
export async function recordSale(db: SupabaseClient, listingId: string, o: { channel: Channel | 'OTHER'; price: number; date: string; ref?: string | null; actor: string }) {
  const l = await listing(db, listingId)
  if (l.status === 'SOLD') throw new Error('já está VENDIDO')
  if (!(o.price > 0)) throw new Error('valor recebido')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new Error('data da venda')
  const where = o.channel === 'FB_MARKETPLACE' ? 'Facebook Marketplace' : o.channel === 'STORE' ? 'loja gz28us.com/shop' : o.channel === 'OTHER' ? 'outro canal' : o.channel
  // exactly what the 💲 SELL button creates — one INCOME line in inventory_sales
  const { data: sale, error } = await db.from('inventory_sales').insert({ inventory_id: l.inventory_id, kind: 'INCOME', amount: o.price, entry_date: o.date,
    description: `Venda — ${where}${o.ref ? ` (${o.ref})` : ''} · anúncio «${l.title}» (MARKETPLACE)`.slice(0, 500) }).select('id').single()
  if (error) throw new Error('inventory_sales: ' + error.message)
  await db.from('inventory_listings').update({ status: 'SOLD', updated_at: new Date().toISOString() }).eq('id', l.id)
  await db.from('inventory').update({ for_sale: false, for_sale_qty: null }).eq('id', l.inventory_id)
  const { data: chans } = await db.from('listing_channels').select('*').eq('listing_id', l.id)
  const now = new Date().toISOString()
  for (const c of chans || []) {
    if (c.channel === o.channel) await db.from('listing_channels').update({ status: 'SOLD', ended_at: now, todo: c.channel === 'FB_MARKETPLACE' ? 'MARK SOLD ON MARKETPLACE' : null }).eq('id', c.id)
    else if (c.channel === 'FB_MARKETPLACE' && c.status === 'LIVE') await db.from('listing_channels').update({ status: 'ENDED', ended_at: now, todo: 'MARK SOLD ON MARKETPLACE' }).eq('id', c.id)
    else if (c.status !== 'ENDED' && c.status !== 'SOLD') await db.from('listing_channels').update({ status: 'ENDED', ended_at: now }).eq('id', c.id)
  }
  return { sale_id: sale.id }
}
export async function todoDone(db: SupabaseClient, channelId: string) {
  const { error } = await db.from('listing_channels').update({ todo: null }).eq('id', channelId)
  if (error) throw new Error(error.message)
}

// what the phone screen shows
export async function marketBoard(db: SupabaseClient) {
  const today = await marketplaceToday(db)
  const { data: ls } = await db.from('inventory_listings').select('id, inventory_id, status, title, description, brand, mpn, fitment, condition, category_marketplace, size_class, ask_price, photos, updated_at')
    .in('status', ['READY', 'LIVE', 'SOLD']).order('updated_at', { ascending: false }).limit(200)
  const ids = (ls || []).map(l => l.id)
  const { data: ch } = ids.length ? await db.from('listing_channels').select('*').in('listing_id', ids) : { data: [] as any[] }
  const switches: Record<string, boolean> = {}
  for (const c of ['STORE', 'FB_MARKETPLACE', 'META_CATALOG', 'EBAY'] as Channel[]) switches[c] = await channelOn(c)
  const withPhotos = (ls || []).map(l => ({ ...l, photo_urls: (Array.isArray(l.photos) ? l.photos : []).sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0)).map((p: any) => db.storage.from(PHOTO_BUCKET).getPublicUrl(p.path).data.publicUrl),
    channels: (ch || []).filter(c => c.listing_id === l.id) }))
  return { today, switches, listings: withPhotos }
}
