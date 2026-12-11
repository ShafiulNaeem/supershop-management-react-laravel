import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Download, FileSpreadsheet, FileText, History, Sheet } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, downloadExport, errorMessage, openDownload, type ExportFile } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { toast } from '@/stores/toast'
import { Button } from './ui/Button'

const formats = [
  { value: 'xlsx', label: 'Excel (.xlsx)', hint: 'Best for working with numbers', icon: FileSpreadsheet },
  { value: 'pdf', label: 'PDF', hint: 'Ready to print or send', icon: FileText },
  { value: 'csv', label: 'CSV', hint: 'For other software', icon: Sheet },
] as const

const icons = { xlsx: FileSpreadsheet, pdf: FileText, csv: Sheet }

function size(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Download the current list or report as Excel, PDF or CSV with the same search and filters (CMN-03).
 * The server makes and keeps the file; recent files can be downloaded again from here.
 */
export function ExportMenu({ path, params, label = 'Download' }: { path: string; params: Record<string, string>; label?: string }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const qc = useQueryClient()
  const { date } = useFormat()

  const recent = useQuery({
    queryKey: ['exports'],
    queryFn: async () => (await api.get<{ data: ExportFile[] }>('exports')).data.data,
    enabled: open,
    staleTime: 0,
  })

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const run = async (format: string) => {
    setOpen(false)
    setBusy(true)
    try {
      const { page: _p, per_page: _pp, ...rest } = params
      const file = await downloadExport(path, { ...rest, format })
      toast.success(`${file.file_name} is downloading (${file.rows} rows).`)
      qc.invalidateQueries({ queryKey: ['exports'] })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative" ref={ref}>
      <Button variant="secondary" icon={<Download className="size-4" />} loading={busy} onClick={() => setOpen((o) => !o)}>
        {busy ? 'Preparing…' : label} <ChevronDown className="size-4" />
      </Button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-card shadow-lg">
          <p className="px-4 pt-3 pb-1 text-xs font-semibold text-slate-400 uppercase">Download what you see</p>
          {formats.map((f) => (
            <button key={f.value} type="button" onClick={() => run(f.value)} className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
              <f.icon className="mt-0.5 size-4 text-brand-600" />
              <span>
                <span className="block text-sm font-medium text-slate-800">{f.label}</span>
                <span className="block text-xs text-slate-500">{f.hint}</span>
              </span>
            </button>
          ))}
          {(recent.data?.length ?? 0) > 0 && (
            <div className="border-t border-slate-100 pb-1">
              <p className="flex items-center gap-1.5 px-4 pt-3 pb-1 text-xs font-semibold text-slate-400 uppercase">
                <History className="size-3.5" /> Recent downloads
              </p>
              {recent.data!.slice(0, 5).map((f) => {
                const Icon = icons[f.format]
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      openDownload(f)
                      setOpen(false)
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50"
                    title="Download again"
                  >
                    <Icon className="size-4 shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-700">{f.title}</span>
                      <span className="block text-xs text-slate-400">
                        {date(f.created_at, true)} · {f.rows} rows · {size(f.size)}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
