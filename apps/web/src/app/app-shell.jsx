import { Outlet } from 'react-router-dom'
import { BottomNav } from '../components/navigation/bottom-nav'

export function AppShell() {
  return <main className="min-h-dvh bg-[#e9e9e4]"><div className="app-page mx-auto min-h-dvh max-w-[560px] shadow-2xl"><Outlet /></div><BottomNav /></main>
}
