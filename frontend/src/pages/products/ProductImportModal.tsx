import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { api, downloadExport, errorMessage } from '@/lib/api'
import { toast } from '@/stores/toast'

interface ImportResult {
  message: string
  created: number
  updated: number
  errors: { line: number; name: string; errors: string[] }[]
}

/** PRD-10: add or update many products from Excel/CSV. Rows with a known SKU or barcode are updated. */
export function ProductImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [templateBusy, setTemplateBusy] = useState(false)

  const run = useMutation({
    mutationFn: async () => {
      const body = new FormData()
      body.append('file', file!)
      return (await api.post<ImportResult>('products/import', body)).data
    },
    onSuccess: (r) => {
      setResult(r)
      if (r.errors.length) toast.warning(r.message)
      else toast.success(r.message)
      ;['products', 'categories', 'subcategories'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const close = () => {
    setFile(null)
    setResult(null)
    onClose()
  }

  return (
    <Modal
      open={open}
      size="lg"
      title="Import products from Excel or CSV"
      description="One product per row. A row whose SKU or barcode already exists updates that product; others are added. New categories are created for you."
      onClose={close}
      onSubmit={() => file && run.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={close}>{result ? 'Done' : 'Cancel'}</Button>
          <Button type="submit" loading={run.isPending} disabled={!file}>Import</Button>
        </>
      }
    >
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Download the template and fill it in (keep the first row as it is).</li>
        <li>Unit must match one of your units, e.g. pcs, kg. Track expiry: yes or no.</li>
        <li>Leave barcode empty and the system makes one.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        {(['xlsx', 'csv'] as const).map((f) => (
          <Button
            key={f}
            size="sm"
            variant="secondary"
            loading={templateBusy}
            icon={<Download className="size-4" />}
            onClick={async () => {
              setTemplateBusy(true)
              try {
                await downloadExport('products/import/template', { format: f })
              } catch (e) {
                toast.error(errorMessage(e))
              } finally {
                setTemplateBusy(false)
              }
            }}
          >
            Template ({f === 'xlsx' ? 'Excel' : 'CSV'})
          </Button>
        ))}
      </div>
      <label className="relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-6 py-8 text-center hover:border-brand-400 hover:bg-brand-50/40">
        <FileSpreadsheet className="size-8 text-brand-600" />
        <span className="text-sm font-medium text-slate-800">{file ? file.name : 'Choose the filled-in file'}</span>
        <span className="text-xs text-slate-500">.xlsx or .csv, up to 10 MB</span>
        <input
          type="file"
          accept=".xlsx,.csv,text/csv"
          className="sr-only"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null)
            setResult(null)
          }}
        />
      </label>
      {result && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3 text-center text-sm">
            <div className="rounded-xl bg-brand-50 p-3"><p className="text-2xl font-bold text-brand-700">{result.created}</p>added</div>
            <div className="rounded-xl bg-brand-50 p-3"><p className="text-2xl font-bold text-brand-700">{result.updated}</p>updated</div>
            <div className="rounded-xl bg-red-50 p-3"><p className="text-2xl font-bold text-red-700">{result.errors.length}</p>skipped</div>
          </div>
          {result.errors.length > 0 && (
            <div className="max-h-60 overflow-y-auto rounded-xl ring-1 ring-red-100">
              {result.errors.map((e) => (
                <div key={e.line} className="border-b border-red-50 px-4 py-2 text-sm last:border-0">
                  <p className="font-medium text-slate-900">Row {e.line}{e.name && ` · ${e.name}`}</p>
                  <ul className="list-disc pl-5 text-red-700">{e.errors.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
