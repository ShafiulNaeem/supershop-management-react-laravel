import clsx from 'clsx'
import { FileText, UploadCloud, X } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'

/**
 * A drop box for one file, in place of the browser's plain "Choose file" button.
 * Click or drop a file; a picture shows a small preview, anything else its name. The cross clears it.
 */
export function FileInput({
  label,
  accept,
  hint,
  file,
  onChange,
  error,
}: {
  label: string
  accept?: string
  hint?: string
  file: File | null
  onChange: (f: File | null) => void
  error?: string
}) {
  const id = useId()
  const [over, setOver] = useState(false)
  const preview = useMemo(() => (file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  return (
    <div>
      <span className="mb-1 block text-[11px] text-slate-500">{label}</span>
      {file ? (
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-field p-2">
          {preview ? (
            <img src={preview} alt="" className="size-12 rounded-lg object-cover" />
          ) : (
            <span className="flex size-12 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <FileText className="size-5" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-slate-900">{file.name}</span>
            <span className="block text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB</span>
          </span>
          <button type="button" onClick={() => onChange(null)} aria-label="Remove file" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600">
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            const f = e.dataTransfer.files?.[0]
            if (f) onChange(f)
          }}
          className={clsx(
            'relative flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed bg-field px-4 py-4 text-center text-[12px] transition-colors',
            over ? 'border-brand-500 bg-brand-50' : error ? 'border-red-400' : 'border-slate-300 hover:border-brand-500/70 hover:bg-slate-50',
          )}
        >
          <UploadCloud className="size-6 text-brand-600" />
          <span className="text-slate-900">
            <span className="font-semibold text-brand-700">Choose a file</span> or drop it here
          </span>
          {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
          <input id={id} type="file" accept={accept} className="sr-only" onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
        </label>
      )}
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  )
}
