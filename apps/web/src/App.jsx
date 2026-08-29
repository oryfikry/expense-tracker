import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './app/app-shell'
import { RequireAuth } from './components/auth/require-auth'
import { LoginPage } from './features/auth/login-page'
import { DashboardPage } from './features/dashboard/dashboard-page'
import { WalletDetailPage, WalletsPage } from './features/wallets/wallets-page'
import { TransactionsPage } from './features/transactions/transactions-page'
import { TransactionFormPage } from './features/transactions/transaction-form-page'
import { BudgetCategoryPage, BudgetsPage } from './features/budgets/budgets-page'
import { GoalDetailPage, GoalsPage } from './features/goals/goals-page'
import { AssetsPage } from './features/assets/assets-page'
import { ProfilePage } from './features/profile/profile-page'
import { ImportPage } from './features/import/import-page'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="wallets" element={<WalletsPage />} />
          <Route path="wallets/:walletId" element={<WalletDetailPage />} />
          <Route path="transactions" element={<TransactionsPage />} />
          <Route path="transactions/new" element={<TransactionFormPage />} />
          <Route path="transactions/:transactionId/edit" element={<TransactionFormPage />} />
          <Route path="budgets" element={<BudgetsPage />} />
          <Route path="budgets/:categoryId" element={<BudgetCategoryPage />} />
          <Route path="goals" element={<GoalsPage />} />
          <Route path="goals/:goalId" element={<GoalDetailPage />} />
          <Route path="assets" element={<AssetsPage />} />
          <Route path="scan" element={<AvailabilityPage feature="Scan struk" />} />
          <Route path="advisor" element={<AvailabilityPage feature="AI Advisor" />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="import" element={<ImportPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function AvailabilityPage({ feature }) {
  return <div className="page-content safe-bottom flex min-h-dvh items-center"><section className="w-full rounded-[2.8rem] border border-line bg-white p-7 text-center shadow-soft"><p className="text-xs font-black uppercase tracking-[0.18em] text-muted">Belum tersedia</p><h1 className="mt-3 text-3xl font-black tracking-tight">{feature}</h1><p className="mt-3 text-sm text-muted">Fitur ini belum tersedia pada versi produksi saat ini.</p><Link to="/" className="mt-6 inline-flex rounded-2xl bg-ink px-5 py-3 text-sm font-bold text-white">Kembali ke dashboard</Link></section></div>
}
