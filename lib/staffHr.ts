// FICHA DE CONTRATAÇÃO US (Márcio 06/12/2026, via Processos & Legais 2). Regras compartilhadas pelo formulário público
// (/staff/self/[id]), pela API que grava (/api/staff-hr/self) e pela ficha do staff: quais campos são obrigatórios para cada
// categoria da I-9 (Seção 1). SÓ W-2 (Márcio 06/12/2026: «tem que ser w-2 então, nem ofereceremos a 2a opção agora»): sempre W-4. O servidor recalcula — o navegador só usa para mostrar o que falta.

export const WORK_AUTH = {
  US_CITIZEN: 'A citizen of the United States',
  NONCITIZEN_NATIONAL: 'A noncitizen national of the United States',
  PERMANENT_RESIDENT: 'A lawful permanent resident (green card)',
  ALIEN_AUTHORIZED: 'A noncitizen authorized to work (visa / EAD)',
} as const
export type WorkAuth = keyof typeof WORK_AUTH

// Vistos que NÃO autorizam trabalho: o envio é bloqueado.
export const VISA_NO_WORK = ['B-1/B-2 (visitor)', 'ESTA / Visa Waiver']
export const VISA_TYPES = ['H-2B', 'H-1B', 'O-1', 'L-1', 'E-2', 'TN', 'J-1', 'F-1 OPT / STEM OPT', ...VISA_NO_WORK, 'Other']

export const DOC_SLOTS = {
  dl_front: "Driver's license — front", dl_back: "Driver's license — back",
  us_passport: 'U.S. passport / passport card', ss_card: 'Social Security card', birth_cert: 'Birth certificate',
  green_card_front: 'Green card (I-551) — front', green_card_back: 'Green card (I-551) — back',
  passport: 'Passport photo page', visa: 'Visa', i94: 'I-94 record', ead_front: 'EAD (I-766) — front', ead_back: 'EAD (I-766) — back',
  voided_check: 'Voided check (optional)',
} as const
export type DocSlot = keyof typeof DOC_SLOTS

// O que o servidor tem para avaliar. Segredos chegam só como "tem / não tem".
export type HrInput = {
  staff: { name?: string | null; email?: string | null; phone?: string | null; birth_date?: string | null; address?: string | null; city?: string | null; state?: string | null; zip?: string | null; passport?: string | null; passport_expiry?: string | null }
  hr: Record<string, any>
  has: { ssn: boolean; itin: boolean; bank_routing: boolean; bank_account: boolean }
}

const blank = (v: unknown) => v == null || String(v).trim() === ''

// Lista do que falta (rótulos em inglês, o formulário é em inglês). Vazia = ficha completa.
export function hrMissing({ staff, hr, has }: HrInput): string[] {
  const m: string[] = []
  const need = (ok: boolean, label: string) => { if (!ok) m.push(label) }
  const docs = (hr.docs || {}) as Record<string, string>
  const wa = hr.work_auth as WorkAuth | undefined
  need(!!wa, 'Work authorization / citizenship')
  need(!blank(hr.legal_first), 'Legal first name'); need(!blank(hr.legal_last), 'Legal last name')
  need(!blank(staff.birth_date), 'Date of birth')
  need(!blank(staff.address), 'Street address'); need(!blank(staff.city), 'City'); need(!blank(staff.state), 'State'); need(!blank(staff.zip), 'ZIP')
  need(String(staff.phone || '').replace(/\D/g, '').length >= 10, 'Cell phone'); need(!blank(staff.email), 'Personal e-mail')
  need(!blank(hr.emergency_name), 'Emergency contact name'); need(!blank(hr.emergency_relationship), 'Emergency contact relationship'); need(!blank(hr.emergency_phone), 'Emergency contact phone')
  // SSN: obrigatório para a, b, c; para d, SSN ou "applied, pending"
  if (wa === 'ALIEN_AUTHORIZED') need(has.ssn || hr.ssn_status === 'APPLIED', 'SSN (or "applied, pending")')
  else need(has.ssn, 'Social Security Number')
  // impostos: W-4 (só W-2)
  need(!blank(hr.w4_filing_status) || !!hr.w4_exempt, 'W-4 filing status')
  // pagamento
  need(!blank(hr.pay_method), 'Payment method')
  if (hr.pay_method === 'DIRECT_DEPOSIT') { need(!blank(hr.bank_name), 'Bank name'); need(has.bank_routing, 'Routing number'); need(has.bank_account, 'Account number'); need(!blank(hr.bank_account_type), 'Account type') }
  if (hr.pay_method === 'ZELLE') need(!blank(hr.zelle_contact), 'Zelle e-mail or phone')
  // CNH: ele dirige carro de cliente
  need(!blank(hr.dl_number), "Driver's license number"); need(!blank(hr.dl_state), "Driver's license state"); need(!blank(hr.dl_expiry), "Driver's license expiration")
  need(!!docs.dl_front, "Driver's license photo (front)"); need(!!docs.dl_back, "Driver's license photo (back)")
  // documento da I-9 por categoria
  if (wa === 'US_CITIZEN' || wa === 'NONCITIZEN_NATIONAL') {
    need(!blank(hr.i9_doc_choice), 'I-9 document (List A or List B + C)')
    if (hr.i9_doc_choice === 'LIST_A') { need(!blank(staff.passport), 'U.S. passport number'); need(!blank(staff.passport_expiry), 'U.S. passport expiration'); need(!!docs.us_passport, 'U.S. passport upload') }
    if (hr.i9_doc_choice === 'LIST_BC') {
      need(!blank(hr.list_c_type), 'List C document')
      if (hr.list_c_type === 'SS_CARD') need(!!docs.ss_card, 'Social Security card upload')
      if (hr.list_c_type === 'BIRTH_CERT') need(!!docs.birth_cert, 'Birth certificate upload')
    }
  }
  if (wa === 'PERMANENT_RESIDENT') {
    need(!blank(hr.a_number), 'USCIS / A-Number'); need(!blank(hr.green_card_number), 'Green card number'); need(!blank(hr.green_card_expiry), 'Green card expiration')
    need(!blank(hr.citizenship_country), 'Country of citizenship'); need(!!docs.green_card_front, 'Green card upload (front)'); need(!!docs.green_card_back, 'Green card upload (back)')
  }
  if (wa === 'ALIEN_AUTHORIZED') {
    need(!blank(hr.citizenship_country), 'Country of citizenship')
    need(!blank(staff.passport), 'Passport number'); need(!blank(hr.passport_country), 'Passport issuing country'); need(!blank(hr.passport_issue_date), 'Passport issue date'); need(!blank(staff.passport_expiry), 'Passport expiration'); need(!!docs.passport, 'Passport photo page upload')
    need(!blank(hr.visa_type), 'Visa type'); if (hr.visa_type === 'Other') need(!blank(hr.visa_type_other), 'Visa type (describe)')
    need(!blank(hr.visa_number), 'Visa / control number'); need(!blank(hr.visa_issue_date), 'Visa issue date'); need(!blank(hr.visa_expiry), 'Visa expiration'); need(!!docs.visa, 'Visa upload')
    need(!blank(hr.i94_number), 'I-94 number'); need(!blank(hr.i94_class), 'I-94 class of admission'); need(!blank(hr.i94_admit_until) || !!hr.i94_ds, 'I-94 admit-until date (or D/S)'); need(!!docs.i94, 'I-94 upload')
  }
  need(!blank(hr.attest_name) && !!hr.attested_at, 'Attestation and signature')
  return m
}

export const visaBlocked = (hr: Record<string, any>) => hr.work_auth === 'ALIEN_AUTHORIZED' && VISA_NO_WORK.includes(String(hr.visa_type || ''))

// VALIDADES — tudo que vence. Aviso 90 e 30 dias antes; vencido = EXPIRED.
export function hrExpirations(staff: { passport_expiry?: string | null }, hr: Record<string, any>): { label: string; date: string }[] {
  const out: { label: string; date: string }[] = []
  const add = (label: string, d: unknown) => { if (d) out.push({ label, date: String(d).slice(0, 10) }) }
  add("Driver's license", hr.dl_expiry); add('Passport', staff.passport_expiry); add('Visa', hr.visa_expiry)
  if (!hr.i94_ds) add('I-94 admit until', hr.i94_admit_until)
  add('EAD', hr.ead_expiry); add('Green card', hr.green_card_expiry)
  return out
}
export function expiryLevel(date: string, today = new Date()): 'EXPIRED' | 'D30' | 'D90' | null {
  const days = Math.floor((new Date(date + 'T12:00:00Z').getTime() - today.getTime()) / 86400000)
  return days < 0 ? 'EXPIRED' : days <= 30 ? 'D30' : days <= 90 ? 'D90' : null
}

export const mask = (v: string | null | undefined, keep = 4) => v ? '•••' + String(v).replace(/\D/g, '').slice(-keep) : ''

// FLORIDA NEW HIRE REPORT (Processos & Legais 2, 06/12/2026): empregado W-2 novo tem de ser reportado à Florida em até 20 dias da
// contratação. hire_date é o Márcio quem grava (na ficha do staff); new_hire_reported_at fecha o aviso.
export const NEW_HIRE_DAYS = 20
export function newHireDue(hr: { hire_date?: string | null; new_hire_reported_at?: string | null } | null | undefined, today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })): { due: string; level: 'OVERDUE' | 'DUE' } | null {
  if (!hr?.hire_date || hr.new_hire_reported_at) return null
  const due = new Date(Date.parse(String(hr.hire_date).slice(0, 10) + 'T12:00:00Z') + NEW_HIRE_DAYS * 86400000).toISOString().slice(0, 10)
  return { due, level: today > due ? 'OVERDUE' : 'DUE' }
}

// ORIGINAIS VISTOS PELO EMPREGADOR (Márcio 07/12/2026): staff_hr.employer_docs = {slot: [{path, by, at}]}. A lista só cresce.
export type EmployerDoc = { path: string; by: string; at: string }

// I-9 SEÇÃO 2: o empregador examina os originais em até 3 DIAS ÚTEIS do primeiro dia de trabalho (hire_date). Conta só seg–sex;
// feriado federal não é descontado (o prazo aqui fica, no máximo, um dia mais curto que o da lei — nunca mais longo).
export const I9_BUSINESS_DAYS = 3
export function i9Section2Due(hr: { hire_date?: string | null; i9_examined_at?: string | null } | null | undefined, today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })): { due: string; level: 'OVERDUE' | 'DUE' } | null {
  if (!hr?.hire_date || hr.i9_examined_at) return null
  let t = Date.parse(String(hr.hire_date).slice(0, 10) + 'T12:00:00Z'), left = I9_BUSINESS_DAYS
  while (left > 0) { t += 86400000; const wd = new Date(t).getUTCDay(); if (wd !== 0 && wd !== 6) left-- }
  const due = new Date(t).toISOString().slice(0, 10)
  return { due, level: today > due ? 'OVERDUE' : 'DUE' }
}
