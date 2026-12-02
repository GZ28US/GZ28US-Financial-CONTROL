-- SWINGER 1 (US.005) · puxada escaneada em 02/12/2026 — Servitec é SEM CORREÇÃO (Márcio, 02/12/2026: «o GZ28BR Servitec dá o resultado
-- sem correção ... todo Servitec é sem correção, então é o valor que o dyno dá + a correção»).
-- O scan dividiu o número da tela pelo fator impresso (SAE J1349 1,12): 586,96 HP → 524,07 e 75,98 kgf·m → 67,84. Volta o número da tela
-- como cru; motor refeito pela mesma conta da linha (cru × fator ÷ (1 − perda)), fator 1,12 e perda 17% mantidos.
begin;
update dyno_pulls
   set whp = 586.96,
       wnm = 75.98,
       bhp = round(586.96 * 1.12 / (1 - 17 / 100.0), 2),
       bnm = round(75.98 * 1.12 / (1 - 17 / 100.0), 2)
 where id = '781b80f7-5d55-47f7-bc36-b59f84f9152f'
   and whp = 524.07 and wnm = 67.84;
commit;
