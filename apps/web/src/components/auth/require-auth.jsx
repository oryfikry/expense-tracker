import { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../../stores/auth-store'

export function RequireAuth() {
  const { status, error, restoreSession } = useAuthStore((state) => ({
    status: state.status,
    error: state.error,
    restoreSession: state.restoreSession,
  }))
  const location = useLocation()

  useEffect(() => {
    if (status === 'initializing') void restoreSession()
  }, [restoreSession, status])

  if (status === 'initializing') return <AuthState title="Memulihkan sesi…" text="Memeriksa akses akunmu dengan aman." />
  if (status === 'error') return <AuthState title="Sesi belum dapat diperiksa" text="Periksa koneksi internetmu, lalu coba lagi." action={() => void restoreSession()} error={error} />
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}

function AuthState({ title, text, action, error }) {
  return <main className="grid min-h-dvh place-items-center bg-canvas px-5 text-center text-ink">
    <section className="max-w-sm rounded-[2.25rem] border border-line bg-white p-7 shadow-soft">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lime text-2xl font-black">B.</span>
      <h1 className="mt-5 text-2xl font-black tracking-tight">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-muted">{text}</p>
      {error && <p className="mt-3 text-xs text-red-700" role="alert">{error.message || 'Terjadi gangguan saat memeriksa sesi.'}</p>}
      {action && <button type="button" onClick={action} className="mt-6 min-h-11 rounded-2xl bg-ink px-5 text-sm font-bold text-white">Coba lagi</button>}
    </section>
  </main>
}
