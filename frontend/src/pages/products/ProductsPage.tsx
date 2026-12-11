import { Barcode, FileUp, ImageOff, Package, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DataTable, FilterSelect, type Column } from '@/components/DataTable'
import { statusOptions, useListParams } from '@/lib/listParams'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, PageHeader, StatusBadge } from '@/components/ui/Feedback'
import { ConfirmDialog } from '@/components/ui/Modal'
import { useCrud } from '@/lib/crud'
import { useFormat } from '@/lib/format'
import { useLookups } from '@/lib/lookups'
import type { Product } from '@/lib/types'
import { useCan } from '@/stores/auth'
import { LabelPrintModal } from './LabelPrintModal'
import { ProductImportModal } from './ProductImportModal'

export function ProductsPage() {
  const can = useCan()
  const fmt = useFormat()
  const navigate = useNavigate()
  const { get } = useListParams()
  const { categories, subcategories, units } = useLookups()
  const { remove } = useCrud('products')
  const [deleting, setDeleting] = useState<Product | null>(null)
  const [importing, setImporting] = useState(false)
  const [labels, setLabels] = useState<Product[] | null>(null)
  const seeCost = can('products.view_cost')

  const categoryId = get('category_id')
  const subOptions = subcategories.filter((s) => !categoryId || String(s.category_id) === categoryId)

  const columns: Column<Product>[] = [
    {
      header: 'Product',
      sortKey: 'name',
      render: (p) => (
        <Link to={`/products/${p.id}/edit`} className="flex items-center gap-3">
          {p.image_url ? (
            <img src={p.image_url} alt="" className="size-10 rounded-lg object-cover ring-1 ring-slate-200" />
          ) : (
            <div className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              <ImageOff className="size-4" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900 hover:text-brand-700">{p.name}</p>
            <p className="font-mono text-xs text-slate-500">{p.barcode}</p>
          </div>
        </Link>
      ),
    },
    {
      header: 'Category',
      render: (p) => (
        <div className="text-slate-600">
          {p.category?.name}
          {p.subcategory && <span className="text-slate-400"> › {p.subcategory.name}</span>}
        </div>
      ),
    },
    ...(seeCost
      ? [
          {
            header: 'Buying price',
            sortKey: 'cost_price',
            className: 'text-right',
            render: (p: Product) => <span className="text-slate-600">{fmt.money(p.cost_price)}</span>,
          },
        ]
      : []),
    {
      header: 'Selling price',
      sortKey: 'sale_price',
      className: 'text-right',
      render: (p) => (
        <div>
          <p className="font-medium text-slate-900">{fmt.money(p.sale_price)}</p>
          {seeCost && p.margin_percent !== null && p.margin_percent !== undefined && (
            <p className={Number(p.margin_percent) < 0 ? 'text-xs text-red-600' : 'text-xs text-brand-600'}>{p.margin_percent}% margin</p>
          )}
        </div>
      ),
    },
    {
      header: 'In stock',
      sortKey: 'stock_qty',
      className: 'text-right',
      render: (p) => (
        <div>
          <p className={p.is_out_of_stock ? 'font-medium text-red-700' : p.is_low_stock ? 'font-medium text-brand-700' : 'text-slate-700'}>
            {fmt.qty(p.stock_qty)} {p.unit?.short_name}
          </p>
          {p.is_out_of_stock && <p className="text-xs text-red-600">Out of stock</p>}
          {p.is_low_stock && <p className="text-xs text-brand-600">Low, buy more</p>}
        </div>
      ),
    },
    {
      header: 'Status',
      render: (p) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge active={p.is_active} />
          {p.track_expiry && <Badge tone="blue">Expiry</Badge>}
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything you sell, with prices and stock."
        actions={
          <>
            <Button variant="secondary" icon={<Barcode className="size-4" />} onClick={() => setLabels([])}>
              Print labels
            </Button>
            {can('products.import') && (
              <Button variant="secondary" icon={<FileUp className="size-4" />} onClick={() => setImporting(true)}>
                Import
              </Button>
            )}
            {can('products.create') && (
              <Button icon={<Plus className="size-4" />} onClick={() => navigate('/products/new')}>
                Add product
              </Button>
            )}
          </>
        }
      />

      <DataTable<Product>
        endpoint="products"
        exportPermission="products.export"
        noun="products"
        columns={columns}
        searchPlaceholder="Name, barcode, SKU or brand"
        filters={
          <>
            <FilterSelect param="category_id" label="All categories" options={categories.map((c) => ({ value: String(c.id), label: c.name }))} />
            {subOptions.length > 0 && (
              <FilterSelect param="subcategory_id" label="All subcategories" options={subOptions.map((s) => ({ value: String(s.id), label: s.name }))} />
            )}
            <FilterSelect param="unit_id" label="All units" options={units.map((u) => ({ value: String(u.id), label: u.name }))} />
            <FilterSelect param="low_stock" label="Any stock" options={[{ value: '1', label: 'Low or out of stock' }]} />
            <FilterSelect param="is_active" label="All statuses" options={statusOptions} />
          </>
        }
        empty={
          <EmptyState
            icon={<Package className="size-7" />}
            title="No products yet"
            message="Add your first product. If it has no barcode, the system makes one for you."
            action={can('products.create') && <Button onClick={() => navigate('/products/new')}>Add your first product</Button>}
          />
        }
        rowActions={(p) => (
          <>
            <IconButton tone="brand" icon={<Barcode />} label="Print label" onClick={() => setLabels([p])} />
            {can('products.edit') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => navigate(`/products/${p.id}/edit`)} />
            )}
            {can('products.delete') && (
              <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(p)} />
            )}
          </>
        )}
      />

      <ProductImportModal open={importing} onClose={() => setImporting(false)} />
      {labels && <LabelPrintModal open initial={labels} onClose={() => setLabels(null)} />}
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="This cannot be undone. A product that still has stock will not be deleted; turn it off instead."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
