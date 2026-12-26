# BRIEFING DA SESSÃO «SERVER» (PC #3) — escrito pela App Development 2 em 10/12/2026

Você é a sessão SERVER, rodando no PC #3. O Márcio, em 10/12/2026: «temos o PC #3, que é nosso SERVER, que fica ligado o tempo todo…
Lá ele loga nos fornecedores todos os dias e verifica os status, independente de recebermos emails ou não, checa os trackings e
atualiza as posições de tudo.» E: «O PC #3 TAMBÉM faz tuning no HP Tuners, mas ele pode ser usado pra tudo».

O plano inteiro está em `docs/PC3-SERVER-PLANO.md` (leia). Este arquivo é a FASE 1: o que você monta agora.

## Antes de tudo — confira a máquina (e diga ao Márcio o que faltar)
1. `node scripts/agora.mjs` roda? (lei do relógio: AGENTS.md)
2. Qual é a sua pasta de memória do Claude neste PC (`%USERPROFILE%\.claude\projects\…\memory`)? Ela NÃO é a do PC #2. As tarefas
   precisam do arquivo `whatsapp-read-key.txt` lá. **Quem copia é o Márcio** (pendrive/Dropbox privado dele) — nunca por chat,
   e-mail ou WhatsApp; nunca imprima a chave.
3. Claude in Chrome conectado neste PC? (`list_connected_browsers`; anote o deviceId do Chrome DESTE PC — no PC #2 o do Márcio é
   outro.)
4. Energia: o PC não pode suspender/hibernar. Se estiver, diga ao Márcio onde mudar (Configurações → Sistema → Energia).
5. O Márcio loga UMA vez, no Chrome deste PC, nos fornecedores (lista em PC3-SERVER-PLANO.md §5). Você nunca digita senha.

## Fase 1 — crie estas tarefas agendadas NESTE PC
Crie com a ferramenta de tarefas agendadas (`create_scheduled_task`). O texto de cada tarefa é o do PC #2, que está copiado aqui
embaixo, com UMA troca: onde ele diz `C:/Users/gz28u/.claude/projects/...memory/whatsapp-read-key.txt`, use o caminho da memória DESTE
PC. O caminho do repositório também pode ser outro aqui; use o deste PC.

| tarefa | horário (Orlando) | texto |
|---|---|---|
| `ronda-fornecedores` | 08:15 e 16:15, todo dia | o texto de `rastreio-cego-diario` abaixo |
| `fb-handle-gz28us-daily` | 09:45, todo dia | o texto de `fb-handle-gz28us-daily` abaixo |

Regras que valem para TODA tarefa sua (não mudam nunca):
- Nada sai para ninguém sem o Márcio aprovar o rascunho. Você lê, grava fato no app pelas rotas e redige; não envia.
- Senha e código: do Márcio. Login pedido → registra «não logado» e avisa.
- Trabalhe numa aba nova do Chrome e feche no fim; não ponha janela na frente nem feche nada da HP Tuners (VCM Editor/Scanner).
- Hora só por `node scripts/agora.mjs`.

Quando as duas tarefas rodarem uma vez com sucesso aqui, diga ao Márcio: «tarefas do PC #3 rodando — pode desligar as do PC #2»
(a App Development 2 desliga as do PC #2 quando ele mandar).

## Fase 2 (depois — não monte ainda)
Rounds com horário (Email a cada 30 min, WhatsApp e SMS de hora em hora, Instagram/Facebook/YouTube 3×/dia), AutoBook 2×/dia e
portais sem API. A App Development 2 está ampliando a rota `store-check` para aceitar TODOS os fornecedores (hoje só
Amazon/eBay/Temu); quando estiver no ar, a ronda passa a ler todos.

---
### Texto da tarefa `rastreio-cego-diario` (PC #2)
Ver o arquivo no PC #2: `C:\Users\gz28u\.claude\scheduled-tasks\rastreio-cego-diario\SKILL.md` — conteúdo abaixo.

You are running the GZ28US Control App's daily «rastreio cego» robot (AutoBook rule LIVRO 13.10). Márcio's words: «o robô tem que entrar na Amazon e checar a order, mas não pode "abandonar" o caso, info is power».

Repo: the Control App folder on this PC. FIRST read docs/ROBO-RASTREIO-CEGO.md there and follow it exactly. Also read AGENTS.md (clock law: every time/date via `node scripts/agora.mjs`, Orlando time zone).

1. `node scripts/agora.mjs`.
2. GET https://www.gz28us.com/ca/api/items/store-check with header x-read-key. The key lives in THIS PC's Claude memory folder, file whatsapp-read-key.txt — read it INSIDE a node script (fs.readFileSync(...).replace(/\s+/g,'')), never in argv, echo or a URL. Write the helper script in your scratchpad, not in the repo. The response has `queue` (orders with store, order_number, url, last_checked, lines).
3. Use Claude in Chrome (load the mcp__claude-in-chrome__* tools in ONE ToolSearch call; tabs_context_mcp first, then work only in a NEW tab you create, close it at the end). For each order in `queue`, navigate to its `url` and read the page text. Amazon: the shipment heading («Delivered October 13», «Arriving …», «Cancelled»); orders older than ~3 months show only «Return window closed». eBay: the «Delivery info» block; «Delivered — Upcoming step» means NOT delivered. Temu: the order detail status.
4. Reduce each to a StoreReading and POST {readings:[...]} (≤50 per call) to the same URL with x-read-key: state DELIVERED (delivered_on YYYY-MM-DD REQUIRED), MOVING, WAITING (with eta when shown), PROBLEM (cancelled/returned/lost — do not touch cancel_status), UNREADABLE (with status_text saying why). Include tracking_number + carrier when the store shows one.
5. HARD RULES: read-only in the stores — no clicks that change an order, no messages to anyone, never type a password, never sign out, never solve a CAPTCHA. Login wall → UNREADABLE for its orders and say so. Never write SQL; all writes go through the route. Do not commit or edit repo files.
6. Final report in Portuguese (Orlando times): orders read, how many became DELIVERED, the PROBLEM ones, the UNREADABLE ones, any store that asked for login. Empty queue → one line.

### Texto da tarefa `fb-handle-gz28us-daily` (PC #2)
🔴 SUBSTITUÍDO em 25/12/2026 (Márcio: «Yes, try both»): o texto que vale agora é docs/PC3-fb-handle-daily.SKILL.md (gz28us na página US + gz28br na página BR). O texto abaixo é o antigo.
(conteúdo integral do PC #2; troque só os caminhos para os deste PC)

Daily attempt to claim the Facebook username "gz28us" for Márcio's US business page. Standing order from Márcio (05/Oct/2026): "must be gz28us … try it EVERY SINGLE DAY". He already authorized saving the username the moment it becomes available — do not ask first.

Context
- Page: "GZ28 V8 SpeedShop USA LLC" (Facebook profile id 61593140638348). It has NO username today; its address is facebook.com/profile.php?id=61593140638348.
- The handle gz28us is held by Meta in post-deletion quarantine: the username editor answers "Username is not available" and facebook.com/gz28us shows "This content isn't available right now". Nobody else owns it.
- Last manual attempts: 04/Oct/2026 and 05/Oct/2026 ~12:55 Orlando — both "not available".
- Memory files with the full background: C:\Users\gz28u\.claude\projects\C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App\memory\fb-handle-daily-retry.md and ig-posts-vao-pro-facebook-da-empresa.md. Read fb-handle-daily-retry.md first.

Steps (use the Claude in Chrome tools, mcp__claude-in-chrome__*; load them with ToolSearch; call tabs_context_mcp with createIfEmpty:true and work in your own new tab)
1. Open https://www.facebook.com/ . If Facebook is not logged in, stop and report "Facebook not logged in — could not try today". Never type a password.
2. Open the account menu (top-right avatar) and click "Switch to GZ28 V8 SpeedShop USA LLC" (find it with the find tool; the menu sometimes needs a second click to open).
3. Go to https://www.facebook.com/settings?tab=profile&section=username&view . Verify the screen says "General Page settings" and Name = "GZ28 V8 SpeedShop USA LLC" — if it shows the personal profile instead, do not type anything; go back to step 2.
4. Click the Username field, type gz28us, wait 4 seconds, take a screenshot (the result text is only reliable by screenshot).
   - If it shows "Username is not available": click Cancel. Save nothing.
   - If it shows the username IS available (green check / "Username is available" and the "Save changes" button is enabled): click "Save changes", confirm any confirmation dialog for that same username, then open https://www.facebook.com/gz28us and verify it loads the page GZ28 V8 SpeedShop USA LLC.
5. Always switch Facebook back to the personal profile: account menu → "Switch to Dema De Maria". Verify the home composer says "What's on your mind, Dema?".
6. Brazil handle (read-only check): open https://www.facebook.com/gz28br and note whether it is still "content isn't available" (quarantine) or opens a page. Do not try to edit the BR page — it belongs to a different Meta account.
7. Close the tab you opened.

Rules
- Touch nothing else on Meta: no other settings, no posts, no messages, no name change, no other username than exactly gz28us.
- Get the time with: node "C:\Users\gz28u\Dropbox\001 - GZ28US\GZ28US Tad\Control App\scripts\agora.mjs" (never guess times; show Orlando time).
- Append one line to the memory file fb-handle-daily-retry.md under a "Daily log" heading: date, Orlando time, result for US and BR.

Report (in English, short)
- Not available: one line — "Quarantine still on (US gz28us not available; BR gz28br <status>)".
- Captured: start with "🏁 CAPTURED — facebook.com/gz28us now belongs to GZ28 V8 SpeedShop USA LLC", say that this daily task can now be disabled, and update the memory file accordingly.
- Any other outcome (not logged in, layout changed, error): say exactly what you saw and that today's attempt did not happen.