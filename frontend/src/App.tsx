import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Toaster } from '@/components/ui/Feedback'
import { TooltipLayer } from '@/components/ui/Tooltip'
import { api } from '@/lib/api'
import { LoginPage } from '@/pages/auth/LoginPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { useAuth, useCan } from '@/stores/auth'

const ActivityPage = lazy(() => import('@/pages/activity/ActivityPage').then((m) => ({ default: m.ActivityPage })))
const CustomerDetailPage = lazy(() => import('@/pages/customers/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })))
const CustomersPage = lazy(() => import('@/pages/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })))
const DevicesPage = lazy(() => import('@/pages/devices/DevicesPage').then((m) => ({ default: m.DevicesPage })))
const ExpensesPage = lazy(() => import('@/pages/expenses/ExpensesPage').then((m) => ({ default: m.ExpensesPage })))
const PosPage = lazy(() => import('@/pages/pos/PosPage').then((m) => ({ default: m.PosPage })))
const PromoCodesPage = lazy(() => import('@/pages/promos/PromoCodesPage').then((m) => ({ default: m.PromoCodesPage })))
const PurchaseDetailPage = lazy(() => import('@/pages/purchases/PurchaseDetailPage').then((m) => ({ default: m.PurchaseDetailPage })))
const PurchaseFormPage = lazy(() => import('@/pages/purchases/PurchaseFormPage').then((m) => ({ default: m.PurchaseFormPage })))
const PurchaseReturnsPage = lazy(() => import('@/pages/purchases/PurchaseReturnsPage').then((m) => ({ default: m.PurchaseReturnsPage })))
const PurchasesPage = lazy(() => import('@/pages/purchases/PurchasesPage').then((m) => ({ default: m.PurchasesPage })))
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const ReturnLookupPage = lazy(() => import('@/pages/sales/ReturnLookupPage').then((m) => ({ default: m.ReturnLookupPage })))
const SaleDetailPage = lazy(() => import('@/pages/sales/SaleDetailPage').then((m) => ({ default: m.SaleDetailPage })))
const SaleReturnsPage = lazy(() => import('@/pages/sales/SaleReturnsPage').then((m) => ({ default: m.SaleReturnsPage })))
const SalesPage = lazy(() => import('@/pages/sales/SalesPage').then((m) => ({ default: m.SalesPage })))
const ShiftsPage = lazy(() => import('@/pages/shifts/ShiftsPage').then((m) => ({ default: m.ShiftsPage })))
const StockPage = lazy(() => import('@/pages/stock/StockPage').then((m) => ({ default: m.StockPage })))
const SupplierDetailPage = lazy(() => import('@/pages/suppliers/SupplierDetailPage').then((m) => ({ default: m.SupplierDetailPage })))
const SuppliersPage = lazy(() => import('@/pages/suppliers/SuppliersPage').then((m) => ({ default: m.SuppliersPage })))
const WastesPage = lazy(() => import('@/pages/wastes/WastesPage').then((m) => ({ default: m.WastesPage })))
const CategoriesPage = lazy(() => import('@/pages/categories/CategoriesPage').then((m) => ({ default: m.CategoriesPage })))
const ProductFormPage = lazy(() => import('@/pages/products/ProductFormPage').then((m) => ({ default: m.ProductFormPage })))
const ProductsPage = lazy(() => import('@/pages/products/ProductsPage').then((m) => ({ default: m.ProductsPage })))
const RolesPage = lazy(() => import('@/pages/roles/RolesPage').then((m) => ({ default: m.RolesPage })))
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const SubcategoriesPage = lazy(() => import('@/pages/subcategories/SubcategoriesPage').then((m) => ({ default: m.SubcategoriesPage })))
const UnitsPage = lazy(() => import('@/pages/units/UnitsPage').then((m) => ({ default: m.UnitsPage })))
const UsersPage = lazy(() => import('@/pages/users/UsersPage').then((m) => ({ default: m.UsersPage })))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 } },
})

function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuth((s) => s.token)
  const setSession = useAuth((s) => s.setSession)

  // Permissions may have changed since login (an admin edited the role): refresh them.
  useEffect(() => {
    if (token) api.get('auth/me').then(({ data }) => setSession(data)).catch(() => {})
  }, [token, setSession])

  return token ? children : <Navigate to="/login" replace />
}

function Allowed({ permission, children }: { permission: string; children: ReactNode }) {
  const can = useCan()
  if (can(permission)) return children
  return (
    <div className="flex flex-col items-center py-24 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        <Lock className="size-7" />
      </div>
      <h1 className="text-lg font-semibold text-slate-900">This page is not open for you</h1>
      <p className="mt-1 max-w-sm text-sm text-slate-500">Your role does not include it. Ask the shop admin if you need access.</p>
      <Link to="/" className="mt-5 text-sm font-medium text-brand-700 hover:underline">
        Go to the dashboard
      </Link>
    </div>
  )
}

function NotFound() {
  return (
    <div className="py-24 text-center">
      <h1 className="text-lg font-semibold text-slate-900">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-sm font-medium text-brand-700 hover:underline">
        Go to the dashboard
      </Link>
    </div>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading…</div>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/pos" element={<RequireAuth><div className="h-dvh"><Allowed permission="pos.access"><PosPage /></Allowed></div></RequireAuth>} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="products" element={<Allowed permission="products.view"><ProductsPage /></Allowed>} />
            <Route path="products/new" element={<Allowed permission="products.create"><ProductFormPage /></Allowed>} />
            <Route path="products/:id/edit" element={<Allowed permission="products.edit"><ProductFormPage /></Allowed>} />
            <Route path="categories" element={<Allowed permission="categories.view"><CategoriesPage /></Allowed>} />
            <Route path="subcategories" element={<Allowed permission="subcategories.view"><SubcategoriesPage /></Allowed>} />
            <Route path="units" element={<Allowed permission="units.view"><UnitsPage /></Allowed>} />
            <Route path="users" element={<Allowed permission="users.view"><UsersPage /></Allowed>} />
            <Route path="roles" element={<Allowed permission="roles.view"><RolesPage /></Allowed>} />
            <Route path="settings" element={<Allowed permission="settings.view"><SettingsPage /></Allowed>} />
            <Route path="sales" element={<Allowed permission="sales.view"><SalesPage /></Allowed>} />
            <Route path="sales/return" element={<Allowed permission="sales.return"><ReturnLookupPage /></Allowed>} />
            <Route path="sales/:id" element={<Allowed permission="sales.view"><SaleDetailPage /></Allowed>} />
            <Route path="sale-returns" element={<Allowed permission="sales.view"><SaleReturnsPage /></Allowed>} />
            <Route path="shifts" element={<Allowed permission="shifts.view"><ShiftsPage /></Allowed>} />
            <Route path="customers" element={<Allowed permission="customers.view"><CustomersPage /></Allowed>} />
            <Route path="customers/:id" element={<Allowed permission="customers.view"><CustomerDetailPage /></Allowed>} />
            <Route path="suppliers" element={<Allowed permission="suppliers.view"><SuppliersPage /></Allowed>} />
            <Route path="suppliers/:id" element={<Allowed permission="suppliers.view"><SupplierDetailPage /></Allowed>} />
            <Route path="purchases" element={<Allowed permission="purchases.view"><PurchasesPage /></Allowed>} />
            <Route path="purchases/new" element={<Allowed permission="purchases.create"><PurchaseFormPage /></Allowed>} />
            <Route path="purchases/:id" element={<Allowed permission="purchases.view"><PurchaseDetailPage /></Allowed>} />
            <Route path="purchases/:id/edit" element={<Allowed permission="purchases.edit"><PurchaseFormPage /></Allowed>} />
            <Route path="purchase-returns" element={<Allowed permission="purchases.view"><PurchaseReturnsPage /></Allowed>} />
            <Route path="stock" element={<Allowed permission="stock.view"><StockPage /></Allowed>} />
            <Route path="wastes" element={<Allowed permission="wastes.view"><WastesPage /></Allowed>} />
            <Route path="promo-codes" element={<Allowed permission="promo_codes.view"><PromoCodesPage /></Allowed>} />
            <Route path="expenses" element={<Allowed permission="expenses.view"><ExpensesPage /></Allowed>} />
            <Route path="reports" element={<Allowed permission="reports.view"><ReportsPage /></Allowed>} />
            <Route path="activity" element={<Allowed permission="audit_logs.view"><ActivityPage /></Allowed>} />
            <Route path="devices" element={<DevicesPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster />
      <TooltipLayer />
    </QueryClientProvider>
  )
}
