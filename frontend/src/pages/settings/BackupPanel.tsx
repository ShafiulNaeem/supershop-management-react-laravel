import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Loader2, RotateCcw, Trash2, Upload } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api, errorMessage } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useAuth } from '@/stores/auth'
import { toast } from '@/stores/toast'

interface Backup {
  name: string
  size: number
  created_at: string
}

function size(bytes: number) {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** SET-07: make, download, upload and restore backups of all shop data. */
export function BackupPanel() {
  const qc = useQueryClient()
  const { date } = useFormat()
  const signOut = useAuth((s) => s.signOut)
  const [restoring, setRestoring] = useState<Backup | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [deleting, setDeleting] = useState<Backup | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)

  const list = useQuery({ queryKey: ['backups'], queryFn: async () => (await api.get<{ data: Backup[]; driver: string }>('backups')).data })
  const refresh = () => qc.invalidateQueries({ queryKey: ['backups'] })

  const make = useMutation({
    mutationFn: async () => (await api.post<{ message: string }>('backups')).data,
    onSuccess: (r) => {
      toast.success(r.message)
      refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData()
      body.append('file', file)
      return (await api.post<{ message: string }>('backups/upload', body)).data
    },
    onSuccess: (r) => {
      toast.success(r.message)
      refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const restore = useMutation({
    mutationFn: async (name: string) => (await api.post<{ message: string }>(`backups/${name}/restore`, { confirm: confirmText })).data,
    onSuccess: (r) => {
      toast.success(r.message)
      setRestoring(null)
      setTimeout(() => signOut(), 1500)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: async (name: string) => (await api.delete<{ message: string }>(`backups/${name}`)).data,
    onSuccess: (r) => {
      toast.success(r.message)
      setDeleting(null)
      refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  // The download needs the sign-in token, so fetch it as a file instead of opening a link.
  const download = async (b: Backup) => {
    setDownloading(b.name)
    try {
      const res = await api.get<Blob>(`backups/${b.name}/download`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = b.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setDownloading(null)
    }
  }

  return (
    <div className="space-y-4 border-t border-slate-100 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">Backups on the server</h3>
          <p className="text-sm text-slate-500">Restoring replaces all current data with the backup. A safety backup of today's data is made first.</p>
        </div>
        <div className="flex gap-2">
          <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg bg-card px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50">
            {upload.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            Upload a backup
            <input type="file" accept=".sqlite,.sql" className="sr-only" onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])} />
          </label>
          <Button loading={make.isPending} onClick={() => make.mutate()}>Back up now</Button>
        </div>
      </div>
      {list.isLoading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : list.error ? (
        <p className="text-sm text-red-600">{errorMessage(list.error)}</p>
      ) : list.data?.data.length === 0 ? (
        <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800">No backups yet. Make one now.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {list.data?.data.map((b) => (
            <li key={b.name} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <div className="flex-1">
                <p className="font-medium text-slate-900">{date(b.created_at.replace(' ', 'T'), true)}</p>
                <p className="font-mono text-xs text-slate-500">{b.name} · {size(b.size)}</p>
              </div>
              <Button size="sm" variant="secondary" loading={downloading === b.name} icon={<Download className="size-4" />} onClick={() => download(b)}>Download</Button>
              <Button size="sm" variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => { setConfirmText(''); setRestoring(b) }}>Restore</Button>
              <button type="button" aria-label={`Delete ${b.name}`} onClick={() => setDeleting(b)} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={!!restoring}
        title="Restore this backup?"
        description={restoring ? `All data goes back to ${date(restoring.created_at.replace(' ', 'T'), true)}. Sales and changes made after that will be gone (they stay in the safety backup).` : undefined}
        onClose={() => setRestoring(null)}
        onSubmit={() => restoring && restore.mutate(restoring.name)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRestoring(null)}>Cancel</Button>
            <Button type="submit" variant="danger" loading={restore.isPending} disabled={confirmText !== 'RESTORE'}>Restore</Button>
          </>
        }
      >
        <label className="block text-sm text-slate-700">
          Type <b>RESTORE</b> to confirm
          <input autoFocus value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
        </label>
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title="Delete this backup?"
        message={deleting?.name ?? ''}
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.name)}
      />
    </div>
  )
}
