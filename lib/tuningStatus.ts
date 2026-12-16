// STATUS DA CALIBRAÇÃO na duty do Heraldo (Márcio, 15/12/2026: «sempre que houver uma duty do Heraldo, abre o dropdown, e não caixa de
// texto»). Mora na própria duty: invoice_duties.tuning_status + tuning_status_at (o dia em que o carro entrou no status).
export const TUNING_STATUSES = [{ key: 'READY_TO_TUNE', label: 'Ready-To-Tune' }] as const
const HERALDO_STAFF = '1239f0ec-3864-4db4-b78d-645d6fdb5b82'
/** A duty é do Heraldo: ele é o STAFF, ou ela não tem dono e diz o nome dele. */
export const isHeraldoDuty = (staffId: string | null | undefined, description?: string | null): boolean => staffId ? staffId === HERALDO_STAFF : /heraldo/i.test(String(description || ''))
/** Texto que a duty do Heraldo recebe quando nasce pelo dropdown (o Tuning Console acha a calibração por ele). */
export const HERALDO_DUTY_TEXT = 'Calibrar (Heraldo)'
export const tuningToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
