// npx jiti scripts/test-home-category.ts — pet → CATS, misto/desconhecido → dúvida (28/11/2026)
import { homeCategory } from '../lib/homeRobot.server'
const cases: [string, string | null][] = [['Ordered 3 items: Electronics, Pet Supplies', null], ['Ordered 1 item: Pet Supplies', null], ['Ordered 2 items: Electronics, Kitchen', null],
  ['Thanks for your order, Marcio! 🛍', 'Gourmia 8 Qt Digital Air Fryer'], ['Thanks for your order, Marcio! 🛍', 'Fresh Step Clumping Cat Litter 25 lb'], ['Thanks for your order', null]]
for (const [s, i] of cases) console.log(JSON.stringify(homeCategory(s, i)), '←', s, '|', i)
