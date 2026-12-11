import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { waSelfBlockReason } from '@/lib/waSelfGuard.server'
import { mencoesDoTexto } from '@/lib/waMentions'
import { requireUser, sendKeyOk } from '@/lib/apiAuth.server'
import { withSignature, normalizeTo } from '@/lib/waSignature'

// WA SEND LOG (31/ago/2026, caso Gui): o aviso de duty morreu calado e ninguém
// soube. TODA tentativa de envio — sucesso e falha — fica em wa_send_log; o
// Data Checker fiscaliza as falhas. Log NUNCA derruba o envio: erro é engolido.
async function logSend(row: { destination: string | null; group_name: string | null; kind: string; body_head: string; ok: boolean; error: string | null; http_status: number | null; ultra_id: string | null }) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return
    const db = createClient(url, key, { auth: { persistSession: false } })
    await db.from('wa_send_log').insert(row)
  } catch { /* nunca derruba o envio */ }
}

// The house signature and the `to` normalisation live in lib/waSignature.ts (08/11/2026) — one rule for this route and the
// quote-portal switchboard (lib/notify.server.ts). Same code, moved byte for byte.

// Sends WhatsApp messages through UltraMsg to the reports group.
// Secrets live in environment variables, never in the code:
//   ULTRAMSG_INSTANCE  e.g. instance174454
//   ULTRAMSG_TOKEN     the instance token
//   ULTRAMSG_GROUP_ID  e.g. 120363425950692194@g.us
//
// Body accepted (JSON):
//   { body: string }                       -> sends a text message
//   { body: string, documentUrl: string,   -> sends a document with caption
//     filename?: string }
//   { body: string, imageUrl: string }     -> sends an image with caption
//
// Optionally override the destination with { to: "...@g.us" }.
//
// All logs are prefixed with [whatsapp] so they're easy to grep in Vercel
// function logs. We log env-var presence (not the actual values), the chosen
// endpoint, destination, upstream HTTP status, and the upstream response body
// — enough to diagnose mis-configured env vars, group ID changes, token
// rejections, and stalled networks without exposing the token in logs.
//
// IMPORTANT — UltraMsg API field naming (per https://docs.ultramsg.com):
//   - /messages/chat      -> the message text goes in `body`
//   - /messages/image     -> the caption text goes in `caption`
//   - /messages/document  -> the caption text goes in `caption`
// So image/document captions must be sent as `caption`, NOT `body`. Sending the
// text only in `body` to those endpoints makes UltraMsg deliver the file with
// no caption (the file arrives "bare") — which is why receipt-attached reports
// lost their text. We send `caption` for media and, for safety against older
// validation, also include `body` with the same text.

// Resolve a group destination by its display NAME on the instance (e.g.
// "GZ28US - STAFF") via UltraMsg's GET /groups. Cached per lambda instance so
// repeated sends don't re-list the groups every time.
const groupIdCache: Record<string, string> = {}
async function resolveGroupByName(base: string, token: string, name: string): Promise<string> {
  const key = name.trim().toLowerCase()
  if (!key) return ''
  if (groupIdCache[key]) return groupIdCache[key]

  // ── 1º O ESPELHO DA CASA (03/set/2026) ──────────────────────────────────
  // whatsapp_chats guarda chat_id + nome de TODO grupo, sincronizado pelo
  // whatsapp-sync. Antes, cada envio dependia do GET /groups da UltraMsg — e no
  // dia 03/set essa lista deixou de trazer o "GZ28US - Tcal": o report do dyno
  // morreu com 404 mesmo com o grupo vivo, o nome idêntico e um PDF entregue
  // ali 40 minutos antes. O id de um grupo não muda; o espelho é nosso e
  // responde sempre. A lista da UltraMsg vira o PLANO B, para o grupo novo que
  // o espelho ainda não viu.
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const skey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (url && skey) {
      const db = createClient(url, skey, { auth: { persistSession: false } })
      const { data } = await db.from('whatsapp_chats').select('chat_id').eq('is_group', true).ilike('name', name.trim()).limit(1)
      const id = data?.[0]?.chat_id
      if (id) { groupIdCache[key] = String(id); return groupIdCache[key] }
    }
  } catch { /* espelho indisponível: cai no plano B abaixo */ }

  try {
    const res = await fetch(`${base}/groups?token=${encodeURIComponent(token)}`)
    const raw = await res.text()
    let list: any[] = []
    try { const j = JSON.parse(raw); list = Array.isArray(j) ? j : (Array.isArray(j?.groups) ? j.groups : []) } catch { /* not JSON */ }
    const hit = list.find((g: any) => String(g.name || '').trim().toLowerCase() === key)
    if (hit?.id) { groupIdCache[key] = String(hit.id); return groupIdCache[key] }
    console.error('[whatsapp] grupo não achado NEM no espelho NEM na UltraMsg', { name, groupsSeen: list.length })
  } catch (e) {
    console.error('[whatsapp] groups lookup failed', e)
  }
  return ''
}

export async function POST(req: NextRequest) {
  const t0 = Date.now()
  // Hoisted pro catch conseguir logar a exceção com contexto.
  let logCtx = { destination: null as string | null, group_name: null as string | null, kind: 'chat', body_head: '' }
  try {
    const payload = await req.json().catch(() => ({}))

    // PORTÃO DO ENVIO (auditoria de 11/set/2026): esta rota mandava WhatsApp em
    // nome do app — pra cliente, pra grupo, com a assinatura registrada — a
    // QUALQUER pedido anônimo que achasse a URL. Agora só passa tela logada (JWT
    // do Supabase, requireUser) ou servidor/script com a chave de envio no header
    // x-send-key (lib/apiAuth.server.ts), e a checagem falha fechada. A recusa
    // vai pro wa_send_log como toda tentativa — destino e começo do texto, NUNCA
    // a credencial — e nada sai.
    if (!sendKeyOk(req) && !(await requireUser(req))) {
      const p = payload && typeof payload === 'object' ? payload : {}
      const recusa = {
        destination: normalizeTo(p.to).slice(0, 200) || null,
        group_name: typeof p.toGroupName === 'string' ? (p.toGroupName.trim().slice(0, 200) || null) : null,
        kind: p.imageUrl ? 'image' : p.documentUrl ? 'document' : 'chat',
        body_head: typeof p.body === 'string' ? p.body.slice(0, 160) : '',
      }
      console.error('[whatsapp] unauthorized — no session or x-send-key', { to: recusa.destination, group: recusa.group_name })
      await logSend({ ...recusa, ok: false, error: 'unauthorized: no session or x-send-key', http_status: 401, ultra_id: null })
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }

    const instance = process.env.ULTRAMSG_INSTANCE
    const token = process.env.ULTRAMSG_TOKEN
    const defaultTo = process.env.ULTRAMSG_GROUP_ID

    console.log('[whatsapp] called', {
      hasInstance: !!instance,
      instanceLen: instance?.length || 0,
      hasToken: !!token,
      tokenLen: token?.length || 0,
      hasGroup: !!defaultTo,
      groupLen: defaultTo?.length || 0,
    })

    if (!instance || !token) {
      console.error('[whatsapp] missing env vars', { hasInstance: !!instance, hasToken: !!token })
      return NextResponse.json({ error: 'WhatsApp not configured (missing instance or token).' }, { status: 500 })
    }

    let to = normalizeTo(payload.to || defaultTo)
    // toGroupName targets a group by its NAME (resolved to its chat id).
    const toGroupName = typeof payload.toGroupName === 'string' ? payload.toGroupName.trim() : ''
    if (toGroupName) {
      const gid = await resolveGroupByName(`https://api.ultramsg.com/${instance}`, token, toGroupName)
      if (!gid) {
        await logSend({ destination: null, group_name: toGroupName, kind: 'chat', body_head: String(payload.body || '').slice(0, 160), ok: false, error: `group "${toGroupName}" not found on instance`, http_status: 404, ultra_id: null })
        return NextResponse.json({ error: `WhatsApp group "${toGroupName}" not found on this instance.` }, { status: 404 })
      }
      to = normalizeTo(gid)
    }
    // personal: true -> a message in Márcio's own voice (no app signature).
    const rawBody = typeof payload.body === 'string' ? payload.body : ''
    const body = payload.personal === true ? rawBody : withSignature(rawBody)
    // ARQUIVO SEM LINK PÚBLICO (23/out/2026): documentBase64 / imageBase64 = o arquivo em base64,
    // entregue direto à UltraMsg (o campo document/image aceita URL OU base64). Nada sobe para o
    // storage público — relatório com dado de cliente nunca fica num link aberto. O base64 não vai para log.
    const documentUrl = (payload.documentUrl || payload.documentBase64) as string | undefined
    const imageUrl = (payload.imageUrl || payload.imageBase64) as string | undefined
    const filename = (payload.filename as string | undefined) || 'document'

    console.log('[whatsapp] payload', {
      to,
      bodyLen: body.length,
      hasDocument: !!documentUrl,
      hasImage: !!imageUrl,
      filename: documentUrl ? filename : undefined,
    })

    logCtx = { destination: to || null, group_name: toGroupName || null, kind: imageUrl ? 'image' : documentUrl ? 'document' : 'chat', body_head: body.slice(0, 160) }
    if (!to) {
      console.error('[whatsapp] no destination')
      await logSend({ ...logCtx, ok: false, error: 'no destination configured', http_status: 400, ultra_id: null })
      return NextResponse.json({ error: 'No destination group configured.' }, { status: 400 })
    }

    // TRAVA DO "NUNCA PRA MIM MESMO" (31/ago/2026): a UltraMsg descarta em
    // silêncio o que é endereçado ao número da própria instância. Aqui a
    // tentativa é RECUSADA na cara, com log — melhor um 400 barulhento do que
    // outro aviso morrendo calado. Ver lib/waSelfGuard.server.ts.
    const selfBlock = waSelfBlockReason(to)
    if (selfBlock) {
      console.error('[whatsapp] BLOQUEADO —', selfBlock)
      await logSend({ ...logCtx, ok: false, error: `self-send bloqueado: ${selfBlock}`, http_status: 400, ultra_id: null })
      return NextResponse.json({ error: selfBlock, blocked: 'self-send' }, { status: 400 })
    }

    const base = `https://api.ultramsg.com/${instance}`

    // MARCAR É NOTIFICAR (10/set/2026, ordem dele: "sempre que for falar algo pra
    // alguém, marque"). O `@numero` no corpo é só TEXTO; quem faz o WhatsApp
    // notificar é o campo `mentions`, derivado do próprio corpo em lib/waMentions.
    // Só em GRUPO, e só no /messages/chat: menção em legenda de imagem ou documento
    // não é documentada pela UltraMsg, e campo onde não cabe é risco sem ganho.
    const mentions = mencoesDoTexto(body, to)

    // Decide which UltraMsg endpoint to use based on what was passed.
    // chat -> text in `body`; image/document -> text in `caption`.
    let endpoint: string
    let fields: Record<string, string>
    // LEGENDA TEM TETO (23/11/2026): a UltraMsg recusa legenda de imagem/documento acima de 1024 caracteres
    // («max length limit exceeded of 1024» — foi o que derrubou o SEND DATASHEET do Swinger 1). Texto maior: o arquivo
    // vai com a primeira linha como legenda e o texto INTEIRO segue numa mensagem logo depois. Nada é cortado.
    const textoLongo = !!(imageUrl || documentUrl) && String(body || '').length > 1024
    const legenda = textoLongo ? String(body).split('\n')[0].slice(0, 1024) : body

    // FOTO VAI COMO FOTO (11/12/2026): o print do dyno (dyno-chart.jpeg) ia como DOCUMENTO e o WhatsApp do iPhone
    // respondia «Couldn't download document». Documento que é imagem (jpg/png/webp pelo nome, pelo link ou data:image)
    // sai pelo /messages/image: aparece na conversa e baixa sempre. PDF e o resto continuam documento.
    const IMG_EXT = /\.(jpe?g|png|webp)(\?|$)/i
    const docEhImagem = !!documentUrl && (IMG_EXT.test(filename) || IMG_EXT.test(String(documentUrl).slice(0, 2000)) || /^data:image\//i.test(String(documentUrl)))
    const imagemFinal = imageUrl || (docEhImagem ? documentUrl : undefined)

    if (imagemFinal) {
      endpoint = `${base}/messages/image`
      fields = { token, to, image: imagemFinal, caption: legenda, body: legenda }
    } else if (documentUrl) {
      endpoint = `${base}/messages/document`
      fields = { token, to, document: documentUrl, filename, caption: legenda, body: legenda }
    } else {
      endpoint = `${base}/messages/chat`
      fields = { token, to, body, ...(mentions ? { mentions } : {}) }
    }

    // A MENÇÃO É BÔNUS; ENTREGAR É OBRIGAÇÃO (10/set/2026). O campo `mentions` está
    // no guia da UltraMsg, não na referência da API — então, se um envio COM o campo
    // for recusado, o MESMO texto vai de novo sem ele. Nenhuma mensagem se perde por
    // causa de uma marcação, e o log diz quando isso aconteceu.
    const disparar = async (f: Record<string, string>) => {
      const form = new URLSearchParams()
      Object.entries(f).forEach(([k, v]) => form.append(k, v ?? ''))
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      })
      // Capture raw text first so we can log it even when it isn't valid JSON.
      const rawText = await res.text()
      let data: any = {}
      try { data = JSON.parse(rawText) } catch { /* not JSON */ }
      // UltraMsg returns { sent: "true", id: ... } on a real send. Require that
      // explicitly — a 200 with { sent: "false" } (instance offline, bad number,
      // unreachable document URL, etc.) is NOT a success even without an `error`.
      const sentOk = data.sent === 'true' || data.sent === true
      return { res, rawText, data, ok: res.ok && (sentOk || (!!data.id && !data.error)) }
    }

    console.log('[whatsapp] -> ultramsg', { endpoint, to, mentions: mentions || undefined })
    let envio = await disparar(fields)
    if (!envio.ok && mentions) {
      console.error('[whatsapp] recusado COM mentions — repetindo sem o campo', { rawPreview: envio.rawText.slice(0, 300) })
      const semMencao = { ...fields }
      delete semMencao.mentions
      envio = await disparar(semMencao)
    }
    const { res, rawText, data, ok } = envio

    console.log('[whatsapp] <- ultramsg', {
      status: res.status,
      ok: res.ok,
      sent: data?.sent,
      error: data?.error,
      messageId: data?.id,
      rawLen: rawText.length,
      rawPreview: rawText.slice(0, 300),
      elapsedMs: Date.now() - t0,
    })

    if (!ok) {
      console.error('[whatsapp] send failed', { status: res.status, rawPreview: rawText.slice(0, 500) })
      await logSend({ ...logCtx, ok: false, error: ('ultramsg: ' + rawText).slice(0, 400), http_status: res.status, ultra_id: null })
      return NextResponse.json({ error: 'UltraMsg send failed', status: res.status, detail: data, raw: rawText }, { status: 502 })
    }

    if (textoLongo) {
      // o arquivo já foi; agora o texto inteiro. Se ESTE falhar, quem chamou fica sabendo — não vira sucesso calado.
      endpoint = `${base}/messages/chat`
      const txt = await disparar({ token, to, body })
      if (!txt.ok) {
        console.error('[whatsapp] arquivo enviado, texto longo recusado', { rawPreview: txt.rawText.slice(0, 300) })
        return NextResponse.json({ error: 'File sent, but the text message failed', status: txt.res.status, detail: txt.data, raw: txt.rawText }, { status: 502 })
      }
    }

    console.log('[whatsapp] success', { messageId: data?.id, elapsedMs: Date.now() - t0 })
    await logSend({ ...logCtx, ok: true, error: null, http_status: res.status, ultra_id: data?.id != null ? String(data.id) : null })
    return NextResponse.json({ ok: true, result: data })
  } catch (err) {
    console.error('[whatsapp] route exception', err)
    await logSend({ ...logCtx, ok: false, error: ('exception: ' + String(err)).slice(0, 400), http_status: null, ultra_id: null })
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
