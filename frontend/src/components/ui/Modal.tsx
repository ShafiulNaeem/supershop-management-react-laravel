import clsx from 'clsx'
import { AlertTriangle, X } from 'lucide-react'
import { useEffect, type FormEvent, type ReactNode } from 'react'
import { Button } from './Button'

interface ModalProps {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg'
  /** When set, the body is a form and Enter submits it. */
  onSubmit?: () => void
  /** Optional icon before the title. */
  icon?: ReactNode
}

export function Modal({ open, title, description, onClose, children, footer, size = 'md', onSubmit, icon }: ModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const body = (
    <>
      <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && <span className="text-brand-500 [&_svg]:size-5">{icon}</span>}
          <div className="min-w-0">
            <h2 className="text-[19px] font-semibold text-slate-900">{title}</h2>
            {description && <p className="mt-0.5 text-[12px] text-slate-500">{description}</p>}
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-white/[0.045] hover:text-slate-900" aria-label="Close">
          <X className="size-5" />
        </button>
      </div>
      <div className="max-h-[70vh] space-y-3.5 overflow-y-auto px-6 pb-2">{children}</div>
      {footer && <div className="flex justify-end gap-2 px-6 pt-4 pb-5">{footer}</div>}
    </>
  )

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#021526]/70 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={clsx('w-full overflow-hidden rounded-[15px] border border-slate-200 bg-card shadow-[0_30px_80px_rgba(0,0,0,0.3)] dark:bg-slate-100', size === 'lg' ? 'max-w-2xl' : 'max-w-lg')}
      >
        {onSubmit ? (
          <form
            noValidate
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              onSubmit()
            }}
          >
            {body}
          </form>
        ) : (
          body
        )}
      </div>
    </div>
  )
}

/** "Are you sure?" that names the thing and says what will happen. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Yes, delete',
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  loading?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal
      open={open}
      title={title}
      icon={null}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-50">
          <AlertTriangle className="size-5 text-red-600" />
        </div>
        <p className="text-sm text-slate-600">{message}</p>
      </div>
    </Modal>
  )
}
