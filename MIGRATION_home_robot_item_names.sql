-- ROBÔ HOME: fila «faltam os nomes dos itens» (29/11/2026, Márcio via GZ28 Home 2: «o que vc tem que fazer pra dizer no report os itens que
-- chegaram?»). O e-mail da Amazon esconde os nomes («3 items: Electronics, Pet Supplies»); o lançamento NÃO é barrado, mas nasce um evento
-- NEEDS_ITEM_NAMES (status DOUBT) com pedido, ids das linhas de inputs e a URL da página do pedido. A Home 2 lê a página e grava o nome.
alter table home_robot_events drop constraint if exists home_robot_events_kind_check;
alter table home_robot_events add constraint home_robot_events_kind_check check (kind in ('LUMA_STATEMENT','ZEGO_RECEIPT','DUKE_STATEMENT','HOME_PURCHASE','BANK_LINK','NEEDS_ITEM_NAMES'));
