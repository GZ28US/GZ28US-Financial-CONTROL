// npx jiti scripts/test-hp-tuners.ts — leitura do pedido HP Tuners + o carro pelo CHAT (só leitura; o índice de pastas precisa do Dropbox)
import fs from 'fs'
import { createClient } from '@supabase/supabase-js'
import { parseHptOrder, whichCar } from '../lib/hpTuners.server'
const env = fs.readFileSync('.env.local', 'utf8')
for (const l of env.split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const key = fs.readFileSync('C:/Users/gz28u/.claude/projects/C--Users-gz28u-Dropbox-001---GZ28US-GZ28US-Tad-Control-App/memory/us-service-key.txt', 'utf8').trim()
const db: any = createClient(String(process.env.NEXT_PUBLIC_SUPABASE_URL), key, { auth: { persistSession: false } })
const text = 'Thanks for shopping with us Hi Marcio, We have finished processing your order. [Order #2055635] ( November 27, 2026 ) Product Quantity Price Universal Credits HP Tuners Serial Number : 2284891366 6 $ 299.94 Subtotal: $ 299.94 Tax: $ 0.00 Payment method: PayPal - gz28us@hotmail.com Total: $ 299.94 Billing address Marcio'
const o = parseHptOrder('Your HP Tuners order is now complete', text)
console.log('ORDER', o)
whichCar(db, process.argv[2] || '2026-11-27T21:35:43Z', Number(process.argv[3]) || o!.qty, process.argv[4] || o!.order).then(v => console.log('VERDICT', JSON.stringify(v, null, 1)))
