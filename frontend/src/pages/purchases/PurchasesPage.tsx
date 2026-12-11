import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Eye, Pencil, Plus, Trash2, Truck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { Button, IconButton } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Modal'
import { api, errorMessage } from '@/lib/api'
import { toast } from '@/stores/toast'
import { Badge, EmptyState, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { useFormat } from '@/lib/format'
import { useSuppliers } from '@/lib/options'
import type { Purchase } from '@/lib/types'
import { useCan } from '@/stores/auth'

export function PurchasesPage() {
  const can = useCan()
  const navigate = useNavigate()
  const { money, date } = useFormat()
  const suppliers = useSuppliers()
  const qc = useQueryClient()
  const [deleting, setDeleting] = useState<Purchase | null>(null)
  const remove = useMutation({
    mutationFn: async (p: Purchase) => (await api.delete<{ message: string }>(`purchases/${p.id}`)).data,
    onSuccess: (res) => {
      toast.success(res.message)
      setDeleting(null)
      ;['purchases', 'stock', 'products', 'suppliers', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const columns: Column<Purchase>[] = [
    {
      header: 'Purchase',
      sortKey: 'reference_no',
      render: (p) => (
        <div>
          <p className="font-mono text-sm font-medium text-slate-900">{p.reference_no}</p>
          {p.supplier_invoice_no && <p className="text-xs text-slate-500">Their bill: {p.supplier_invoice_no}</p>}
        </div>
      ),
    },
    { header: 'Date', sortKey: 'purchase_date', render: (p) => date(p.purchase_date) },
    { header: 'Supplier', render: (p) => p.supplier?.name },
    { header: 'Items', render: (p) => p.items_count },
    { header: 'Total', sortKey: 'total', className: 'text-right', render: (p) => money(p.total) },
    { header: 'Paid', className: 'text-right', render: (p) => money(p.paid) },
    {
      header: 'Due',
      sortKey: 'due',
      className: 'text-right',
      render: (p) => (Number(p.due) > 0 ? <span className="font-semibold text-red-600">{money(p.due)}</span> : <Badge tone="green">Paid</Badge>),
    },
  ]

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Goods bought from suppliers. Saving a purchase adds the stock straight away."
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/purchase-returns')}>Returns</Button>
            {can('purchases.create') && (
              <Button icon={<Plus className="size-4" />} onClick={() => navigate('/purchases/new')}>
                New purchase
              </Button>
            )}
          </>
        }
      />
      <DataTable<Purchase>
        endpoint="purchases"
        exportPermission="purchases.export"
        noun="purchases"
        columns={columns}
        searchPlaceholder="Search reference, supplier bill no., supplier or product"
        onRowClick={(p) => navigate(`/purchases/${p.id}`)}
        rowActions={(p) => (
          <>
            <IconButton tone="slate" icon={<Eye />} label="View purchase" onClick={() => navigate(`/purchases/${p.id}`)} />
            {can('purchases.edit') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit purchase" blockedReason={p.editable === false ? p.not_editable_reason : null} onClick={() => navigate(`/purchases/${p.id}/edit`)} />
            )}
            {can('purchases.delete') && (
              <IconButton tone="red" icon={<Trash2 />} label="Delete purchase" blockedReason={p.editable === false ? p.not_editable_reason : null} onClick={() => setDeleting(p)} />
            )}
          </>
        )}
        summary={(s) => (
          <StatGrid>
            <StatCard label="Purchases" value={s.count} />
            <StatCard label="Total" value={money(s.total)} />
            <StatCard label="Paid" value={money(s.paid)} tone="green" />
            <StatCard label="Still owed" value={money(s.due)} tone="red" />
          </StatGrid>
        )}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="supplier_id" label="All suppliers" options={suppliers.map((s) => ({ value: String(s.id), label: s.name }))} />
            <FilterSelect param="payment_status" label="Paid or not" options={[{ value: 'due', label: 'Has due' }, { value: 'paid', label: 'Fully paid' }]} />
          </>
        }
        empty={
          <EmptyState
            icon={<Truck className="size-7" />}
            title="No purchases yet"
            message="Record the goods you buy. Stock goes up as soon as you save."
            action={can('purchases.create') && <Button onClick={() => navigate('/purchases/new')}>Record a purchase</Button>}
          />
        }
      />
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.reference_no ?? ''}?`}
        message={`Its ${deleting?.items_count ?? 0} item lines come out of stock, and ${money(deleting?.total)} comes off what you owe ${deleting?.supplier?.name ?? 'the supplier'}. Money paid together with this purchase is cancelled too; a payment made later stays as an advance with the supplier. This cannot be undone.`}
        confirmLabel="Yes, delete it"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  )
}
