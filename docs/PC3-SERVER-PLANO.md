# PC #3 = SERVIDOR — o que sai do PC #2/#1 e passa a ter horário (estudo de 10/12/2026)

Pedido do Márcio (10/12/2026): «temos o PC #3, que é nosso SERVER, que fica ligado o tempo todo, quero estude profundamente o APP e
veja tudo o que vc pode passar pra ele fazer, sem que dependa deste PC (#2) nem do PC #1 ligados». E: «Lá ele loga nos fornecedores
todos os dias e verifica os status, independente de recebermos emails ou não, checa os trackings e atualiza as posições de tudo.»

## 1. O que JÁ não depende de PC nenhum (nuvem — Vercel, 24 robôs no app US)

Rodam com todos os PCs desligados. Não precisam mudar:

| Quando | Robô |
|---|---|
| a cada 2–5 min | alarme de 8h do staff · captura de compras por e-mail (mail-poll) · marketing-kill · parcel locker |
| a cada 10–15 min | espelho do WhatsApp (sync + transcrição de áudio) · social inbox · car-deals |
| de hora em hora | **17TRACK de todos os rastreios** (items/track, agora também pergunta «mudou o status, mando pro cliente?») · auto-book · caça de recibos · crossing (dívida BR×US) · pastas do Outlook e do Dropbox dos carros · docs-housekeeping |
| a cada 2–6 h | recibos de invoice · sincronização do banco (Plaid) |
| 1× por dia | report diário (4h) · FX · social-health · despesas recorrentes · duties done · **FOLLOW-UP DIÁRIO DE COMPRAS (9h, novo em 10/12)** |

## 2. O que HOJE depende do PC #2 ligado — e vai pro PC #3

O que precisa de **navegador logado**, **Claude rodando** ou **coisa do Windows** não roda na nuvem. É isto:

| # | Tarefa | Hoje | No PC #3 | Horário proposto |
|---|---|---|---|---|
| 1 | **RONDA DOS FORNECEDORES** — entrar em cada loja logada, ler cada pedido pago e não chegado, gravar status/rastreio/previsão na linha do item (invoice + STREAM se atualizam sozinhos) | tarefa «Rastreio cego» no PC #2, só Amazon/eBay/Temu, 1×/dia | Chrome do PC #3 logado em TODOS os fornecedores; lê todos, com e-mail ou sem | 8h e 16h Orlando |
| 2 | Tentativa diária do handle /gz28us no Facebook | tarefa agendada no PC #2 | igual, no PC #3 | 1×/dia |
| 3 | **Email ROUND** (as 9 caixas) — triagem, rascunhos pra aprovação | sessão no PC #2, quando alguém chama | tarefa agendada | a cada 30 min, 7h–22h |
| 4 | **WhatsApp ROUND** (fios abertos, o que espera resposta) | sessão no PC #2 | tarefa agendada (lê o espelho; rascunho só pra aprovação) | a cada 1 h, 7h–22h |
| 5 | **SMS ROUND** (Phone Link) | sessão no PC #2 — Phone Link pareado AQUI | parear o celular no Phone Link do PC #3 | a cada 1 h |
| 6 | Instagram / Facebook / YouTube ROUND | sessões no PC #2 | tarefas agendadas | 3×/dia |
| 7 | AutoBook (US / BR / LEGACY) — a parte de julgamento que o robô da nuvem não faz (casar banco sem regra, comprovante do FINANCEIRO que ficou em pergunta) | sessões no PC #2, sob demanda | tarefa agendada que só LISTA o que travou e prepara a pergunta | 2×/dia |
| 8 | Leitura de portais que não têm API (AutoZone Pro, Regions extrato, Drummond, Duke, T-Mobile…) quando o app precisa do papel | sessões, sob demanda | tarefas agendadas por portal | 1×/semana ou no vencimento |

Regras que NÃO mudam no PC #3:
- **Nada sai pra ninguém sem o Márcio aprovar o rascunho.** As tarefas do PC #3 leem, gravam fato no app e REDIGEM — o envio é sempre o clique dele.
- **Senha e código são do Márcio.** Ele loga cada fornecedor uma vez no Chrome do PC #3; a tarefa só usa a sessão aberta.
- Resultado de cada rodada vai pro grupo REPORTS (ou pra fila de aprovação no app), nunca só pro histórico da sessão.

## 2b. Convivência com o HP Tuners
Márcio, 10/12/2026: «O PC #3 TAMBÉM faz tuning no HP Tuners, mas ele pode ser usado pra tudo, ele está SEMPRE LIGADO». As tarefas
agendadas trabalham numa aba própria do Chrome, sem pôr janela na frente do VCM Editor/Scanner, e nunca fecham nem mexem nos programas
da HP Tuners.

## 3. O que fica onde está
- Aprovar, decidir, conversar: o Márcio, de qualquer PC (Remote Control).
- Mudança de código/banco: sessão App Development (qualquer PC; o deploy é na nuvem).

## 4. Para ligar o PC #3 como servidor (uma vez)
1. Claude desktop instalado e logado na mesma conta; pasta do projeto pelo Dropbox (mesmo caminho do PC #2).
2. Energia: nunca hibernar/suspender; Windows Update com reinício fora do horário (ex.: domingo 3h).
3. Chrome com a extensão Claude in Chrome e o Márcio logado nos fornecedores (lista na seção 5).
4. Chaves (arquivos `*-key.txt` da memória) copiadas pelo Márcio para a pasta de memória do Claude no PC #3 — nunca por chat, nunca por e-mail.
5. Uma sessão no PC #3 cria as tarefas agendadas da seção 2 (tarefa agendada é por máquina: o PC #2 não consegue criar no PC #3).
6. Desligar as mesmas tarefas no PC #2 no mesmo dia (senão rodam em dobro).

## 5. Fornecedores da ronda diária (do banco, compras pagas não chegadas)
Amazon · eBay · Temu · RockAuto · Summit Racing · Titan Motorsports / BSS / ExtremeOnline (Shop/Shopify) · HP Tuners · AutoZone Pro ·
Palm Beach Dyno · Apple · Kooks · Speed Engineering · High Horse Performance · Montway (transporte de carro) · UPS/FedEx (conta) —
a lista certa sai da fila `GET /api/items/store-check` (`other_stores` mostra a loja que ainda não tem leitor).

## 6. Código que falta do meu lado (App Development)
- `store-check` aceitar TODAS as lojas (hoje só AMAZON/EBAY/TEMU) — ronda dos fornecedores grava pelo mesmo caminho.
- Follow-up diário do app BR (o US já está no ar: `/api/cron/purchase-followup` + `/stream/updates`).
