import { redirect } from 'next/navigation'

// O console mora na 1ª aba da PERFORMANCE (Márcio, 15/12/2026); o endereço antigo leva para lá.
export default function TuningPage() { redirect('/performance') }
