# SPEC — BR online store at gz28br.com (launch: Corvette C8 only)

Order from Márcio, 07–08/Dec/2026, taken by the Parts & Packs session. His answers to 19 questions are below, in his own words where he wrote them. Build owner: App Development. Data owner (parts, packs, gains, lead times): Parts & Packs.

His brief: build it «como um desenvolvedor nível A++ da melhor agência de criação de e-commerces do mundo». «Não se preocupe com a HOME agora, foque na navegação dos carros.» «Foco nas páginas de Corvette C8 agora, só isso, todas elas. Depois vamos fazendo as outras páginas dos outros carros, uma por uma.»

## 1. What it is

- A multi-car parts and packs store for Brazil at **gz28br.com** (the site root). «it's not a C8 store, it'll carry a lot of cars, we'll only start with the C8s.»
- Portuguese. Prices in **R$ only**, converted from US$ at the day's rate and frozen at checkout.
- Two purchase modes: **parts-shipped** (active) and **in-house build** (disabled at launch, shown greyed out as «em breve»).
- Payment by **Mercado Pago** (already live in the BR GZ28Shop repo `C:\Users\gz28u\gz28shop`, Checkout Pro + webhook + `shop_orders` in the BR Supabase project).
- The home page is out of scope for now.

## 2. Navigation

1. On gz28br.com, a **sequence of drop-downs** where the user enters the car (brand → model → year → version). Today the only choices are the C8s.
2. Finishing the selection lands on **that car's page**, with everything we have for it.
3. Car page layout: **all packs in a quadrant on top**, then **all parts below with less emphasis**.
4. When a pack is chosen, **only that pack's parts stay on the page, all marked as selected**, as a pack.
5. A **power dash**, as in the US store.
6. Images and illustrations **change with the chosen car**, always about that car. Source: AI-generated artwork per version, one house style; Márcio sees the set before it goes live.

C8 versions in the catalog (lib/carData.ts): Stingray 6.2 (2020–26), Z06 5.5 (2023–26), E-Ray 6.2 (2024–26), ZR1 5.5TT (2025–26).

## 3. Catalog data

- **US-bought parts come from the US Parts DB** (`parts_database`, Supabase fvgpkbpqacnqxtrjsmpi), filtered by `fitment` (lib/fitment.ts). Count on 07/Dec: Stingray 61, E-Ray 57, Z06 23, ZR1 17.
- **BR-bought parts come from the BR Parts DB.** None for the C8 is assumed at launch; the store must show them when they exist.
- **List everything with C8 fitment**, including HP Tuners devices, services and credits, sold individually.
- **Packs: launch with 3 empty tiers per car.** «we'll pick the parts for the packs later.»
- **Power dash:** factory stock power per version + an **estimated gain per part**; the dash adds up what is selected and labels it «estimado». Units follow the BR rule (SAE). Parts & Packs fills in the gains; Márcio approves them.
- **Lead time per supplier:** each item shows a delivery window from its US supplier's usual shipping time plus the import time.

Needed from App Dev (schema) so Parts & Packs can fill the data: a per-part estimated gain field and a per-supplier lead time field, or whatever shape App Dev prefers. Parts & Packs does not change schema.

## 4. Price

Retail per item, in this order:

1. **US cost** = everything the US pays: part cost (`unit_price`) + FL sales tax + US shipping to the forwarder.
2. **+ 5%** = the US's net profit. This is BR's cost for the part.
3. **+ import**, by weight: `weight_lbs` → kg × **US$ 50/kg** (PowerTrade Miami → São Paulo).
4. **× 1.30** = 30% markup on BR's landed cost.
5. **+ sales NF tax, embedded and not shown**: «the sales NF taxes should be paid hidden, embutido no preço do item, a não ser que por lei tenha que aparecer».
6. Converted to R$.

At checkout:

- **Freight inside Brazil**: «you'll use the best freight calculator available, integrated to the app, from the BR shop to the shipping address.»
- **Payment method**: PIX and card. «the system will calculate it, so we get the very same amount independent of the chosen payment method by the buyer» — each method's price is set so GZ28BR nets the same; PIX comes out cheaper by the fee difference.

## 5. Nota fiscal

«the shop has to have its own NF generator, and then it will know the % and apply it, it must be all automated.» The store issues the NF by itself on each sale and takes the tax rate from there.

Open for App Dev to scope: the NF-e provider/API, the A1 digital certificate and the tax regime of the issuing CNPJ. These need Márcio (and the accountant) before going live.

## 6. What a paid order creates

Automatic, no human step:

- **In the US app:** an invoice from the US to the BR, with the buyer's car on it, at US cost + 5% (section 4, steps 1–2). «geram uma invoice no app do US pro BR, com o carro em questão, gerando 5% de lucro líquido pro US.»
- **In the BR app:** the sale to the end customer. «As importações, que aparecem embutidas nos valores das peças, ficam na invoice do BR mesmo, conta do BR, a ser paga pelo BR.»
- **The shop has its own tables:** «the shop must have its own clients, rides and invoices table, no mix with the legacy or br ones, one new tab in the main menu, SHOP, like in the US app.»

## 7. Buyer

- **Account required**, as in the US store. The account keeps the buyer's cars, orders and tracking.

## 8. Not decided yet

- Pack contents, pack price rule and pack power: later, with Márcio.
- NF-e provider, certificate and tax regime (section 5).
- Which freight calculator (section 4).
- Routing: gz28br.com today serves the BR Control App, with `/gz28shop` rewritten to the GZ28Shop project. The US side solved the same thing with the store at the root and the app under `/ca`.
- What happens to the current injectors-only GZ28Shop pages.
