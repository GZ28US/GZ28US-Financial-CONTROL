'use client'

// /staff/[id]/account · 19/12/2026 — vira atalho: a conta-corrente de cada sócio mora em UM extrato só, /staff/book/<CODE>
// (motor único lib/contaCorrente.server.ts). Aqui só se acha o código do sócio pelo STAFF (POSITION «Owner» + apelido) e redireciona.
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import { supabase } from '@/lib/supabase'
import { isOwnerPosition, partnerOf } from '@/lib/partners'

export default function PartnerAccountRedirect() {
  const staffId = String(useParams().id)
  const router = useRouter()
  const [msg, setMsg] = useState('Loading...')
  useEffect(() => {
    supabase.from('staff').select('nickname, position').eq('id', staffId).maybeSingle().then(({ data, error }) => {
      if (error) { setMsg(error.message); return }
      const p = isOwnerPosition(data?.position) ? partnerOf(data?.nickname) : null
      if (p) router.replace(`/staff/book/${p.code}`)
      else setMsg('This staff member is not a partner (POSITION with «Owner» and a nickname). Current accounts exist only for GZ28BR, C2B, DEMA, BETO and CHEFE.')
    })
  }, [staffId, router])
  return (
    <main className="min-h-screen bg-black text-white p-8">
      <Header />
      <Link href="/staff/book" className="text-gray-400">← CURRENT ACCOUNTS</Link>
      <p className="text-xl text-amber-300 mt-4">{msg}</p>
    </main>
  )
}
