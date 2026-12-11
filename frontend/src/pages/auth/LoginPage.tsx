import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, Sparkles, Store, User, UsersRound } from 'lucide-react'
import { lazy, Suspense, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/Button'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useBranding, useDocumentTitle, useShopName } from '@/lib/branding'
import { storageUrl } from '@/lib/env'
import { useTheme } from '@/lib/theme'
import { useAuth } from '@/stores/auth'

// The WebGL swirl is only needed here, so it loads with this page and not with the rest of the app.
const WarpBackground = lazy(() => import('@/components/WarpBackground'))
const YEAR = new Date().getFullYear()

/** One labelled 52px field with an icon on the left, as on the HMS sign-in form. */
function AuthField({ id, label, icon, children }: { id: string; label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1 block text-[11px] text-slate-500">
        {label}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-4 flex -translate-y-1/2 items-center text-slate-500 [&_svg]:size-[17px]">{icon}</span>
        {children}
      </div>
    </div>
  )
}

const input =
  'h-[52px] w-full rounded-xl border border-slate-200 bg-field px-4 pl-11 text-[14px] text-slate-900 placeholder:text-slate-500 transition-[border-color,box-shadow] focus:border-brand-500 focus:ring-[3px] focus:ring-brand-500/10 focus:outline-none'

/** Sign-in page laid out like the HMS AuthLayout: moving swirl, vignette, pitch on the left, panel on the right. */
export function LoginPage() {
  const { token, signIn } = useAuth()
  const navigate = useNavigate()
  const [theme] = useTheme()
  const shopName = useShopName()
  const logo = useBranding()?.logo
  useDocumentTitle('Sign in')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (token) return <Navigate to="/" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { data } = await api.post('auth/login', { login, password, device_name: navigator.userAgent.slice(0, 100) })
      signIn(data.token, data)
      navigate('/', { replace: true })
    } catch (err) {
      setError(fieldErrors(err).login ?? errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative isolate min-h-dvh overflow-x-hidden overflow-y-auto">
      <Suspense fallback={null}>
        <WarpBackground theme={theme} />
      </Suspense>
      <div className="hero-vignette pointer-events-none fixed inset-0 z-[1]" aria-hidden="true" />

      <header className="absolute inset-x-0 top-0 z-30">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between px-5 py-5 sm:px-8 sm:py-7">
          <div className="flex items-center gap-3">
            {logo ? (
              <img src={storageUrl(logo)} alt="" className="size-10 rounded-xl bg-white object-contain p-1 shadow-lg shadow-black/30" />
            ) : (
              <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-300 text-ink shadow-lg shadow-black/30">
                <Store className="size-5" />
              </div>
            )}
            <div>
              <p className="font-display text-2xl leading-none font-semibold text-brand-500">{shopName}</p>
              <p className="mt-1 text-[9px] tracking-[0.3em] text-slate-500 uppercase">Shop management</p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="relative z-10 mx-auto grid min-h-dvh w-full max-w-[1180px] items-center gap-12 px-5 pt-28 pb-10 sm:px-8 sm:pt-32 lg:grid-cols-[1fr_460px] lg:gap-20 lg:py-32">
        <section className="hidden max-w-[560px] lg:block" aria-label="About this app">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-slate-50/35 px-4 py-2 text-[10px] font-semibold tracking-[0.2em] text-brand-700 uppercase backdrop-blur-md">
            <Sparkles className="size-3.5" />
            Your shop, in order
          </div>
          <h2 className="max-w-[540px] text-[54px] leading-[1.04] font-semibold tracking-[-0.045em] text-slate-900 xl:text-[62px]">
            Every sale,
            <br />
            every shelf, <span className="bg-gradient-to-r from-brand-500 via-brand-700 to-brand-500 bg-clip-text text-transparent">counted right.</span>
          </h2>
          <p className="mt-6 max-w-[500px] text-[15px] leading-7 text-slate-500">
            Sell at the counter, buy from suppliers and keep an eye on stock, dues and profit, all in one place.
          </p>

          <div className="mt-10 grid max-w-[520px] grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/35 p-4 backdrop-blur-md">
              <UsersRound className="mb-3 size-5 text-brand-700" />
              <div className="text-[12px] font-semibold text-slate-900">Each to their role</div>
              <div className="mt-1 text-[11px] leading-relaxed text-slate-500">Staff see and do only what their role allows.</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50/35 p-4 backdrop-blur-md">
              <ShieldCheck className="mb-3 size-5 text-brand-700" />
              <div className="text-[12px] font-semibold text-slate-900">Every change kept</div>
              <div className="mt-1 text-[11px] leading-relaxed text-slate-500">The activity log shows who did what, and when.</div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[460px] lg:mx-0">
          <form onSubmit={submit} className="auth-panel relative overflow-hidden rounded-[28px] border border-slate-200 p-7 sm:p-9">
            <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-brand-500 to-transparent opacity-80" aria-hidden="true" />

            <div className="mb-7">
              <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold tracking-[0.22em] text-brand-500 uppercase">
                <span className="h-px w-7 bg-brand-500/60" aria-hidden="true" />
                Secure access
              </div>
              <h1 className="font-sans text-[28px] leading-tight font-semibold tracking-[-0.025em] text-slate-900 sm:text-[32px]">Welcome back</h1>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-500">Log in to run your shop.</p>
            </div>

            {error && (
              <div role="alert" className="mb-4 rounded-xl border border-red-500/40 bg-red-50 px-3.5 py-3 text-[12px] leading-relaxed text-red-600">
                {error}
              </div>
            )}

            <AuthField id="login" label="Email or phone number" icon={<User />}>
              <input
                id="login"
                autoFocus
                autoComplete="username"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                placeholder="you@example.com or 01XXXXXXXXX"
                className={input}
              />
            </AuthField>

            <AuthField id="password" label="Password" icon={<Lock />}>
              <input
                id="password"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className={`${input} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-brand-500"
              >
                {show ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
              </button>
            </AuthField>

            <Button type="submit" loading={loading} disabled={!login || !password} className="mt-2 h-[52px] w-full rounded-xl text-[13px] tracking-[0.1em] uppercase">
              Log in <ArrowRight className="size-4" />
            </Button>

            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/45 px-3.5 py-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-500" />
              <p className="text-[10.5px] leading-relaxed text-slate-500">Only shop staff can log in. Forgot your password? Ask the shop admin to reset it.</p>
            </div>
          </form>
        </section>
      </main>

      <footer className="relative z-10 pb-6 text-center text-[9px] tracking-[0.24em] text-slate-500 uppercase lg:absolute lg:right-0 lg:bottom-0 lg:left-0">
        © {YEAR} {shopName}
      </footer>
    </div>
  )
}
