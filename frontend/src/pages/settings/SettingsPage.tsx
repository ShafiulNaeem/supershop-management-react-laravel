import { useMutation } from '@tanstack/react-query'
import clsx from 'clsx'
import { Building2, Calendar, Coins, DatabaseBackup, Hash, Loader2, Package, Plus, Receipt, ShoppingCart, Trash2, Upload } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextArea, TextInput } from '@/components/ui/Field'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { storageUrl } from '@/lib/env'
import { formatDate, formatMoney } from '@/lib/format'
import { SETTINGS_SECTIONS } from '@/lib/labels'
import type { Settings } from '@/lib/types'
import { useAuth, useCan } from '@/stores/auth'
import { BackupPanel } from './BackupPanel'
import { toast } from '@/stores/toast'

type Group = keyof Settings

const icons: Record<Group, ReactNode> = {
  company: <Building2 className="size-4" />,
  currency: <Coins className="size-4" />,
  datetime: <Calendar className="size-4" />,
  decimal: <Hash className="size-4" />,
  invoice: <Receipt className="size-4" />,
  stock: <Package className="size-4" />,
  pos: <ShoppingCart className="size-4" />,
  backup: <DatabaseBackup className="size-4" />,
}

const timezones = ['Asia/Dhaka', 'Asia/Kolkata', 'Asia/Karachi', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'UTC']

export function SettingsPage() {
  const stored = useAuth((s) => s.settings)
  const setSettings = useAuth((s) => s.setSettings)
  const can = useCan()
  const editable = can('settings.update')
  const [params, setParams] = useSearchParams()
  const current = SETTINGS_SECTIONS.find((t) => t.key === params.get('tab')) ?? SETTINGS_SECTIONS[0]
  const tab: Group = current.key
  const [draft, setDraft] = useState<Settings | null>(stored)
  // Field errors belong to the section they came from, so switching sections clears them.
  const [errorState, setErrorState] = useState<{ tab: Group; map: Record<string, string> }>({ tab: 'company', map: {} })
  const errors = errorState.tab === tab ? errorState.map : {}
  const setErrors = (map: Record<string, string>) => setErrorState({ tab, map })
  const [sampleDate] = useState(() => new Date().toISOString())

  // Always start from the server's values, not a stale copy from login.
  useEffect(() => {
    api.get<{ data: Settings }>('settings').then(({ data }) => {
      setSettings(data.data)
      setDraft(data.data)
    })
  }, [setSettings])

  const save = useMutation({
    mutationFn: async (group: Group) => (await api.put<{ message: string; data: Settings }>(`settings/${group}`, draft![group])).data,
    onMutate: () => setErrors({}),
    onSuccess: (res) => {
      setSettings(res.data)
      setDraft(res.data)
      toast.success(res.message)
    },
    onError: (e) => {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    },
  })

  const uploadLogo = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData()
      body.append('logo', file)
      return (await api.post<{ message: string; data: Settings }>('settings/company/logo', body)).data
    },
    onSuccess: (res) => {
      setSettings(res.data)
      setDraft(res.data)
      toast.success(res.message)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (!draft) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-slate-500">
        <Loader2 className="size-5 animate-spin" /> Loading settings…
      </div>
    )
  }

  function update<G extends Group>(group: G, patch: Partial<Settings[G]>) {
    setDraft((d) => (d ? { ...d, [group]: { ...d[group], ...patch } } : d))
  }

  const c = draft.company
  const cur = draft.currency
  const dt = draft.datetime
  const dec = draft.decimal
  const inv = draft.invoice
  const st = draft.stock
  const pos = draft.pos
  const bk = draft.backup
  const setMethod = (i: number, patch: Partial<Settings['pos']['payment_methods'][number]>) =>
    update('pos', { payment_methods: pos.payment_methods.map((m, j) => (j === i ? { ...m, ...patch } : m)) })

  return (
    <>
      <PageHeader title={current.label} description={`${current.description} Settings apply to every screen and every invoice.`} />

      <div className="grid gap-6">
        {/* On big screens the sidebar's Settings menu lists these; this row is for phones and tablets. */}
        <nav className="flex gap-1 overflow-x-auto lg:hidden" aria-label="Settings sections">
          {SETTINGS_SECTIONS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setParams(t.key === 'company' ? {} : { tab: t.key }, { replace: true })}
              className={clsx(
                'flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm',
                t.key === tab ? 'border-brand-200 bg-brand-50 font-medium text-brand-800' : 'border-slate-200 bg-card text-slate-700 hover:bg-slate-50',
              )}
            >
              {icons[t.key]}
              {t.label}
            </button>
          ))}
        </nav>

        <Card>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate(tab)
            }}
          >
            <fieldset disabled={!editable} className="space-y-5 p-6">
              {tab === 'company' && (
                <>
                  <div className="flex items-center gap-4">
                    {c.logo ? (
                      <img src={storageUrl(c.logo)} alt="Shop logo" className="size-16 rounded-xl object-contain ring-1 ring-slate-200" />
                    ) : (
                      <div className="flex size-16 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <Building2 className="size-6" />
                      </div>
                    )}
                    {editable && (
                      <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg bg-card px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50">
                        {uploadLogo.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                        {c.logo ? 'Change logo' : 'Upload logo'}
                        <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadLogo.mutate(e.target.files[0])} />
                      </label>
                    )}
                  </div>
                  <TextInput label="Shop name" required value={c.name} error={errors.name} onChange={(e) => update('company', { name: e.target.value })} />
                  <TextArea label="Address" value={c.address} error={errors.address} onChange={(e) => update('company', { address: e.target.value })} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput label="Phone" value={c.phone} error={errors.phone} onChange={(e) => update('company', { phone: e.target.value })} />
                    <TextInput label="Email" type="email" value={c.email} error={errors.email} onChange={(e) => update('company', { email: e.target.value })} />
                    <TextInput label="BIN / VAT number" value={c.vat_number} error={errors.vat_number} onChange={(e) => update('company', { vat_number: e.target.value })} />
                    <TextInput label="Trade licence" value={c.trade_license} error={errors.trade_license} onChange={(e) => update('company', { trade_license: e.target.value })} />
                  </div>
                </>
              )}

              {tab === 'currency' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <TextInput label="Currency name" value={cur.name} error={errors.name} onChange={(e) => update('currency', { name: e.target.value })} />
                    <TextInput label="Code" hint="3 letters, e.g. BDT" maxLength={3} value={cur.code} error={errors.code} onChange={(e) => update('currency', { code: e.target.value.toUpperCase() })} />
                    <TextInput label="Symbol" value={cur.symbol} error={errors.symbol} onChange={(e) => update('currency', { symbol: e.target.value })} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <SelectInput label="Symbol goes" value={cur.position} onChange={(e) => update('currency', { position: e.target.value as 'before' | 'after' })}>
                      <option value="before">Before the amount (৳ 1,250)</option>
                      <option value="after">After the amount (1,250 ৳)</option>
                    </SelectInput>
                    <SelectInput label="Thousands separator" value={cur.thousand_separator} onChange={(e) => update('currency', { thousand_separator: e.target.value })}>
                      <option value=",">Comma (1,250,000)</option>
                      <option value=".">Dot (1.250.000)</option>
                      <option value=" ">Space (1 250 000)</option>
                      <option value="">None (1250000)</option>
                    </SelectInput>
                  </div>
                  <Preview>{formatMoney(1250500.5, draft)}</Preview>
                </>
              )}

              {tab === 'datetime' && (
                <>
                  <SelectInput label="Time zone" value={dt.timezone} error={errors.timezone} onChange={(e) => update('datetime', { timezone: e.target.value })}>
                    {timezones.map((z) => (
                      <option key={z}>{z}</option>
                    ))}
                  </SelectInput>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <SelectInput label="Date format" value={dt.date_format} onChange={(e) => update('datetime', { date_format: e.target.value })}>
                      {['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'DD-MM-YYYY', 'DD MMM YYYY'].map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </SelectInput>
                    <SelectInput label="Clock" value={dt.time_format} onChange={(e) => update('datetime', { time_format: e.target.value as '12' | '24' })}>
                      <option value="12">12-hour (3:45 PM)</option>
                      <option value="24">24-hour (15:45)</option>
                    </SelectInput>
                  </div>
                  <Preview>{formatDate(sampleDate, draft, true)}</Preview>
                </>
              )}

              {tab === 'decimal' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <SelectInput label="Decimals in prices" value={dec.price_decimals} onChange={(e) => update('decimal', { price_decimals: Number(e.target.value) })}>
                      {[0, 1, 2, 3].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 0 ? '(whole taka)' : `(${(0).toFixed(n)})`}
                        </option>
                      ))}
                    </SelectInput>
                    <SelectInput
                      label="Decimals in quantities"
                      hint="Used for things sold by weight, like 1.25 kg"
                      value={dec.qty_decimals}
                      onChange={(e) => update('decimal', { qty_decimals: Number(e.target.value) })}
                    >
                      {[0, 1, 2, 3].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </SelectInput>
                  </div>
                  <SelectInput label="Round the bill total" hint="Makes change easier at the counter" value={dec.rounding} onChange={(e) => update('decimal', { rounding: e.target.value })}>
                    <option value="none">Don't round</option>
                    <option value="nearest_1">To the nearest 1</option>
                    <option value="nearest_5">To the nearest 5</option>
                    <option value="nearest_10">To the nearest 10</option>
                  </SelectInput>
                  <Preview>{formatMoney(1234.5678, draft)}</Preview>
                </>
              )}

              {tab === 'invoice' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput
                      label="Invoice number starts with"
                      hint={`Example: ${inv.prefix || 'INV'}-20261210-0001`}
                      value={inv.prefix}
                      error={errors.prefix}
                      onChange={(e) => update('invoice', { prefix: e.target.value.toUpperCase() })}
                    />
                    <SelectInput label="Receipt paper" value={inv.paper_size} onChange={(e) => update('invoice', { paper_size: e.target.value })}>
                      <option value="80mm">80 mm thermal (most common)</option>
                      <option value="58mm">58 mm thermal (small)</option>
                      <option value="A4">A4 page</option>
                    </SelectInput>
                  </div>
                  <TextArea label="Message at the bottom" value={inv.footer} error={errors.footer} onChange={(e) => update('invoice', { footer: e.target.value })} />
                  <Switch label="Print the shop logo" checked={inv.print_logo} onChange={(v) => update('invoice', { print_logo: v })} />
                </>
              )}

              {tab === 'stock' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput
                      label="Default VAT %"
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      hint="Filled in for new products"
                      value={st.default_vat_percent}
                      error={errors.default_vat_percent}
                      onChange={(e) => update('stock', { default_vat_percent: Number(e.target.value) })}
                    />
                    <TextInput
                      label="Warn about expiry this many days before"
                      type="number"
                      min="1"
                      max="365"
                      value={st.near_expiry_days}
                      error={errors.near_expiry_days}
                      onChange={(e) => update('stock', { near_expiry_days: Number(e.target.value) })}
                    />
                  </div>
                  <SelectInput
                    label="How to work out the buying price"
                    value={st.costing_method}
                    hint="Used for profit. Average is the safer choice for most shops."
                    onChange={(e) => update('stock', { costing_method: e.target.value })}
                  >
                    <option value="weighted_average">Average of all purchases</option>
                    <option value="last_purchase">Price of the latest purchase</option>
                  </SelectInput>
                  <Switch
                    label="Allow selling when stock shows zero"
                    description="Useful if stock counts are not set up yet. Leave off to stop selling items you do not have."
                    checked={st.allow_negative_stock}
                    onChange={(v) => update('stock', { allow_negative_stock: v })}
                  />
                </>
              )}
              {tab === 'pos' && (
                <>
                  <TextInput
                    label="Most discount a cashier can give (% of the bill)"
                    hint="Staff with the “Give extra discount” permission can go above this."
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={pos.max_discount_percent}
                    error={errors.max_discount_percent}
                    onChange={(e) => update('pos', { max_discount_percent: Number(e.target.value) })}
                  />
                  <Switch label="Allow selling on due (baki)" description="A known customer can pay part now and the rest later." checked={pos.allow_due_sale} onChange={(v) => update('pos', { allow_due_sale: v })} />
                  <Switch label="Cashiers must start a shift before selling" description="They count the cash at the start and the end, so shortages are visible." checked={pos.require_shift} onChange={(v) => update('pos', { require_shift: v })} />
                  <Switch label="Print the receipt automatically after each sale" checked={pos.auto_print} onChange={(v) => update('pos', { auto_print: v })} />
                  <div>
                    <h3 className="mb-1 text-sm font-semibold text-slate-800">Ways to pay</h3>
                    <p className="mb-3 text-xs text-slate-500">Cash is always first. Ask for a transaction ID on card and mobile payments so they can be checked later.</p>
                    {errors.payment_methods && <p className="mb-2 text-sm text-red-600">{errors.payment_methods}</p>}
                    <div className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                      {pos.payment_methods.map((m, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-3 px-4 py-3">
                          <input
                            value={m.label}
                            aria-label="Name shown to cashier"
                            onChange={(e) => setMethod(i, { label: e.target.value })}
                            className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                          />
                          <input
                            value={m.key}
                            aria-label="Short code"
                            disabled={m.key === 'cash'}
                            onChange={(e) => setMethod(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
                            className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-600"
                          />
                          <label className="flex items-center gap-2 text-sm text-slate-600">
                            <input type="checkbox" checked={m.needs_reference} onChange={(e) => setMethod(i, { needs_reference: e.target.checked })} />
                            Ask for transaction ID
                          </label>
                          {m.key !== 'cash' && (
                            <button type="button" aria-label={`Remove ${m.label}`} onClick={() => update('pos', { payment_methods: pos.payment_methods.filter((_, j) => j !== i) })} className="ml-auto rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <Button size="sm" variant="ghost" className="mt-2" icon={<Plus className="size-4" />} onClick={() => update('pos', { payment_methods: [...pos.payment_methods, { key: `method${pos.payment_methods.length + 1}`, label: '', needs_reference: true }] })}>
                      Add a way to pay
                    </Button>
                    <p className="mt-1 text-xs text-slate-500">Changing a short code later breaks the link to old payments made with it; change only the name.</p>
                  </div>
                </>
              )}

              {tab === 'backup' && (
                <>
                  <Switch label="Make a backup every day" description="The backup is saved on the server. Download one now and then to keep a copy elsewhere." checked={bk.daily} onChange={(v) => update('backup', { daily: v })} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput label="At what time" type="time" value={bk.time} error={errors.time} onChange={(e) => update('backup', { time: e.target.value })} />
                    <TextInput label="Keep this many backups" hint="Older ones are deleted automatically" type="number" min="1" max="365" value={bk.keep} error={errors.keep} onChange={(e) => update('backup', { keep: Number(e.target.value) })} />
                  </div>
                </>
              )}
            </fieldset>
            {editable ? (
              <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setErrors({})
                    setDraft(stored)
                  }}
                >
                  Undo changes
                </Button>
                <Button type="submit" loading={save.isPending}>
                  Save {current.label.toLowerCase()}
                </Button>
              </div>
            ) : (
              <p className="border-t border-slate-100 bg-slate-50 px-6 py-4 text-sm text-slate-500">You can see these settings but not change them.</p>
            )}
          </form>
          {tab === 'backup' && can('settings.backup') && <BackupPanel />}
        </Card>
      </div>
    </>
  )
}

function Preview({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
      Looks like: <b className="text-slate-900">{children}</b>
    </div>
  )
}
