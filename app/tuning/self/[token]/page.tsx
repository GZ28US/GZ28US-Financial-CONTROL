'use client'

// O link pessoal do Heraldo: o mesmo console, sem login e sem o resto do app.
import { useParams } from 'next/navigation'
import TuningConsole from '@/components/TuningConsole'

export default function TuningSelfPage() {
  const { token } = useParams()
  return (
    <main className="min-h-screen bg-black text-white p-4 md:p-8">
      <TuningConsole token={String(token)} />
    </main>
  )
}
