import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { isAuthenticated, useAuthStore } from '../../stores/auth-store'

export function LoginPage() {
  const { status, user, beginGoogleSignIn, restoreSession } = useAuthStore((state) => ({
    status: state.status,
    user: state.user,
    beginGoogleSignIn: state.beginGoogleSignIn,
    restoreSession: state.restoreSession,
  }))
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [pending, setPending] = useState(false)
  const from = location.state?.from
  const destination = from ? `${from.pathname || '/'}${from.search || ''}${from.hash || ''}` : '/'
  const providerFailed = searchParams.get('error') === 'google-sign-in-failed'

  useEffect(() => {
    if (status === 'initializing') void restoreSession()
  }, [restoreSession, status])

  if (isAuthenticated({ status, user })) return <Navigate to={destination} replace />

  const signIn = () => {
    if (pending) return
    setPending(true)
    beginGoogleSignIn(destination)
  }

  return <main className="min-h-dvh bg-canvas text-ink">
    <div className="mx-auto flex min-h-dvh max-w-[560px] flex-col px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))]">
      <header className="flex items-center gap-3"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lime text-[2.1rem] font-black tracking-tighter">B.</span><span className="text-[2.2rem] font-black tracking-[-0.07em]">Budgdt.</span></header>
      <section className="my-auto py-12">
        <span className="mb-7 flex h-16 w-16 items-center justify-center rounded-3xl bg-panel text-ink"><ShieldCheck size={31} strokeWidth={2.25} /></span>
        <p className="text-xs font-black uppercase tracking-[0.2em] text-muted">Ruang keuanganmu</p>
        <h1 className="mt-4 max-w-md text-[3.1rem] font-black leading-[0.96] tracking-[-0.075em]">Atur uangmu, tanpa ribet.</h1>
        <p className="mt-6 max-w-sm text-[1.08rem] font-medium leading-7 text-muted">Masuk untuk melanjutkan pencatatan, budget, dan target keuanganmu dalam satu tempat.</p>
        <div className="mt-10 rounded-[2.5rem] border border-line bg-white p-5 shadow-soft">
          <p className="text-sm font-black">Masuk untuk mulai</p>
          <button type="button" onClick={signIn} disabled={pending || status === 'initializing'} className="mt-5 flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl border border-[#dadce0] bg-white px-5 text-sm font-bold text-[#3c4043] shadow-sm transition hover:bg-neutral-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60">
            <GoogleMark />
            {pending ? 'Mengarahkan ke Google…' : 'Lanjutkan dengan Google'}
            {!pending && <ArrowRight className="ml-auto" size={19} aria-hidden="true" />}
          </button>
          <p className="mt-4 text-center text-xs leading-5 text-muted"><CheckCircle2 className="mr-1 inline-block text-limeDark" size={14} aria-hidden="true" />Google akan memverifikasi identitasmu dengan aman.</p>
          {providerFailed && <p className="mt-3 text-center text-sm font-semibold text-red-700" role="alert">Masuk dengan Google belum berhasil. Coba lagi.</p>}
          {status === 'error' && <button type="button" onClick={() => void restoreSession()} className="mx-auto mt-3 block text-sm font-bold text-ink underline">Coba periksa sesi lagi</button>}
        </div>
      </section>
      <p className="text-center text-xs font-medium leading-5 text-muted">Data finansial akan disimpan di akunmu saat fitur sinkronisasi tersedia.</p>
    </div>
  </main>
}

function GoogleMark() {
  return <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24"><path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5a4.7 4.7 0 0 1-2 3.1v2.5h3.2c1.9-1.8 3.1-4.4 3.1-7.4Z" /><path fill="#34A853" d="M12 22c2.7 0 5-0.9 6.7-2.4l-3.2-2.5c-.9.6-2 .9-3.5.9-2.7 0-4.9-1.8-5.7-4.3H3V16c1.7 3.5 5.1 6 9 6Z" /><path fill="#FBBC05" d="M6.3 13.7A6 6 0 0 1 6 12c0-.6.1-1.1.3-1.7V7.9H3A10 10 0 0 0 3 16l3.3-2.3Z" /><path fill="#EA4335" d="M12 6c1.7 0 3.1.6 4.2 1.7l3.1-3C17 2.6 14.7 2 12 2 8.1 2 4.7 4.5 3 7.9l3.3 2.4C7.1 7.8 9.3 6 12 6Z" /></svg>
}
