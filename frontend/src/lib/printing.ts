import JsBarcode from 'jsbarcode'
import qz from 'qz-tray'
import { absoluteStorageUrl, env } from '@/lib/env'
import { formatDate, formatMoney, formatQty } from '@/lib/format'
import type { Invoice, ReturnReceipt, Settings } from '@/lib/types'
import { useAuth } from '@/stores/auth'
import { useDevices, type DeviceSettings } from '@/stores/devices'

/* ---------------- QZ Tray (silent printing, PRN-01 / PRS-01) ---------------- */

let connecting: Promise<boolean> | null = null

/**
 * Connect to QZ Tray on this PC. Without a signing certificate QZ asks once to allow the site
 * ("Remember this decision"); after that printing is silent.
 */
export function qzConnect(): Promise<boolean> {
  if (qz.websocket.isActive()) return Promise.resolve(true)
  if (connecting) return connecting
  qz.security.setCertificatePromise((resolve) => resolve())
  qz.security.setSignaturePromise(() => (resolve) => resolve())
  connecting = qz.websocket
    .connect({ retries: 1, delay: 1 })
    .then(() => true)
    .catch(() => false)
    .finally(() => {
      connecting = null
    })
  return connecting
}

export async function listPrinters(): Promise<string[]> {
  if (!(await qzConnect())) throw new Error('QZ Tray is not running on this computer. Install it from qz.io and start it.')
  const found = await qz.printers.find()
  return Array.isArray(found) ? found : [found]
}

function mmToPx(mm: number) {
  return Math.round((mm / 25.4) * 96)
}

/** Print HTML: straight to the chosen printer through QZ Tray, or through the browser print dialog. */
export async function printHtml(html: string, opts: { printer?: string; widthMm?: number; heightMm?: number; copies?: number } = {}) {
  const copies = Math.max(1, opts.copies ?? 1)
  if (opts.printer && (await qzConnect())) {
    const config = qz.configs.create(opts.printer, {
      copies,
      units: 'mm',
      ...(opts.widthMm ? { size: { width: opts.widthMm, height: opts.heightMm ?? null } } : {}),
      margins: 0,
      scaleContent: false,
    })
    await qz.print(config, [{ type: 'pixel', format: 'html', flavor: 'plain', data: html, options: opts.widthMm ? { pageWidth: opts.widthMm / 25.4 } : undefined }])
    return 'printer' as const
  }
  printInBrowser(html, copies)
  return 'browser' as const
}

/** Fallback: a hidden frame and the browser's own print dialog. */
function printInBrowser(html: string, copies: number) {
  const frame = document.createElement('iframe')
  frame.style.position = 'fixed'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument!
  doc.open()
  doc.write(Array.from({ length: copies }, () => html).join('<div style="page-break-after:always"></div>'))
  doc.close()
  const go = () => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    setTimeout(() => frame.remove(), 1000)
  }
  const imgs = Array.from(doc.images)
  if (imgs.every((i) => i.complete)) setTimeout(go, 50)
  else Promise.all(imgs.map((i) => new Promise((r) => { i.onload = r; i.onerror = r }))).then(go)
}

/** PRN-06: ESC/POS "open drawer" pulse to the receipt printer. */
export async function openCashDrawer(printer: string) {
  if (!printer || !(await qzConnect())) return false
  await qz.print(qz.configs.create(printer), [{ type: 'raw', format: 'command', flavor: 'plain', data: '\x1B\x70\x00\x19\xFA' }])
  return true
}

/* ---------------- Receipt (PRN-02..05) ---------------- */

function esc(v: unknown) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

export function barcodeSvg(value: string, opts: { height?: number; width?: number; fontSize?: number; displayValue?: boolean; format?: string } = {}) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  try {
    JsBarcode(svg, value, {
      format: opts.format ?? (/^\d{13}$/.test(value) ? 'EAN13' : 'CODE128'),
      height: opts.height ?? 40,
      width: opts.width ?? 1.4,
      fontSize: opts.fontSize ?? 12,
      margin: 0,
      displayValue: opts.displayValue ?? true,
    })
  } catch {
    JsBarcode(svg, value, { format: 'CODE128', height: opts.height ?? 40, width: opts.width ?? 1.4, fontSize: opts.fontSize ?? 12, margin: 0, displayValue: opts.displayValue ?? true })
  }
  return svg.outerHTML
}

function paperOf(devices: DeviceSettings, settings: Settings | null) {
  return (devices.paperWidth || settings?.invoice.paper_size || '80mm') as '58mm' | '80mm' | 'A4'
}

function receiptStyles(paper: '58mm' | '80mm' | 'A4') {
  const width = paper === '58mm' ? '48mm' : paper === '80mm' ? '72mm' : '190mm'
  const size = paper === 'A4' ? '11px' : paper === '58mm' ? '10px' : '11.5px'
  return `<style>
    @page { margin: ${paper === 'A4' ? '10mm' : '2mm'}; size: ${paper === 'A4' ? 'A4' : `${paper} auto`}; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Noto Sans Bengali', 'Segoe UI', Arial, sans-serif; font-size: ${size}; color: #000; }
    .r { width: ${width}; margin: 0 auto; }
    .c { text-align: center; } .b { font-weight: 700; } .s { font-size: 0.9em; }
    h1 { font-size: 1.35em; margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 1px 0; vertical-align: top; } .n { text-align: right; white-space: nowrap; }
    .line { border-top: 1px dashed #000; margin: 4px 0; }
    .tot td { padding: 1px 0; } .grand td { font-size: 1.25em; font-weight: 700; }
    .stamp { border: 1.5px solid #000; display: inline-block; padding: 1px 8px; font-weight: 700; letter-spacing: 2px; margin: 3px 0; }
    img.logo { max-width: 60%; max-height: 50px; }
    svg { max-width: 100%; }
  </style>`
}

function header(settings: Settings | null, devices: DeviceSettings) {
  const c = settings?.company
  const logo = c?.logo && devices.printLogo && settings?.invoice.print_logo ? `<img class="logo" src="${esc(absoluteStorageUrl(c.logo))}"><br>` : ''
  return `<div class="c">${logo}<h1>${esc(c?.name || env.appName)}</h1>
    ${c?.address ? `<div class="s">${esc(c.address)}</div>` : ''}
    ${c?.phone ? `<div class="s">Phone: ${esc(c.phone)}</div>` : ''}
    ${c?.vat_number ? `<div class="s">BIN/VAT: ${esc(c.vat_number)}</div>` : ''}</div>`
}

export function receiptHtml(inv: Invoice, opts: { reprint?: boolean } = {}) {
  const settings = useAuth.getState().settings
  const devices = useDevices.getState().devices
  const paper = paperOf(devices, settings)
  const m = (v: string | number) => formatMoney(v, settings)
  const q = (v: string | number) => formatQty(v, settings)
  const discount = Number(inv.item_discount) + Number(inv.bill_discount)
  const rows = inv.items
    .map(
      (i) => `<tr><td colspan="2">${esc(i.name)}</td></tr>
      <tr><td class="s">&nbsp;&nbsp;${q(i.quantity)} × ${m(i.unit_price)}${Number(i.discount) > 0 ? ` (−${m(i.discount)})` : ''}${Number(i.vat_percent) > 0 ? ` VAT ${Number(i.vat_percent)}%` : ''}</td><td class="n">${m(i.line_total)}</td></tr>`,
    )
    .join('')
  const line = (label: string, value: string, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="n">${value}</td></tr>`
  return `<!doctype html><html><head><meta charset="utf-8">${receiptStyles(paper)}</head><body><div class="r">
    ${header(settings, devices)}
    <div class="line"></div>
    ${opts.reprint || inv.reprint ? '<div class="c"><span class="stamp">REPRINT</span></div>' : ''}
    ${inv.status === 'voided' ? '<div class="c"><span class="stamp">CANCELLED</span></div>' : ''}
    <table>
      ${line('Invoice', `<b>${esc(inv.invoice_no)}</b>`)}
      ${line('Date', formatDate(inv.sold_at, settings, true))}
      ${line('Cashier', esc(inv.cashier))}
      ${inv.customer ? line('Customer', `${esc(inv.customer.name)}${inv.customer.phone ? ` (${esc(inv.customer.phone)})` : ''}`) : ''}
    </table>
    <div class="line"></div>
    <table>${rows}</table>
    <div class="line"></div>
    <table class="tot">
      ${line('Subtotal', m(inv.subtotal))}
      ${discount > 0 ? line('Discount', '−' + m(discount)) : ''}
      ${Number(inv.promo_discount) > 0 ? line(`Promo ${esc(inv.promo_code)}`, '−' + m(inv.promo_discount)) : ''}
      ${Number(inv.vat_total) > 0 ? line('VAT', m(inv.vat_total)) : ''}
      ${Number(inv.rounding) !== 0 ? line('Rounding', m(inv.rounding)) : ''}
      ${line('TOTAL', m(inv.total), 'grand')}
    </table>
    <div class="line"></div>
    <table class="tot">
      ${inv.payments.map((p) => line(`Paid (${esc(p.label)})${p.transaction_ref ? ` <span class="s">${esc(p.transaction_ref)}</span>` : ''}`, m(p.amount))).join('')}
      ${Number(inv.change) > 0 ? line('Cash received', m(inv.tendered)) + line('Change', m(inv.change), 'b') : ''}
      ${Number(inv.due) > 0 ? line('Due', m(inv.due), 'b') : ''}
    </table>
    <div class="line"></div>
    <div class="c">${barcodeSvg(inv.invoice_no, { height: 34, width: paper === '58mm' ? 1 : 1.2, fontSize: 10, format: 'CODE128' })}</div>
    <div class="c s" style="margin-top:4px">${esc(settings?.invoice.footer ?? '')}</div>
  </div></body></html>`
}

export function returnReceiptHtml(r: ReturnReceipt) {
  const settings = useAuth.getState().settings
  const devices = useDevices.getState().devices
  const m = (v: string | number) => formatMoney(v, settings)
  const line = (label: string, value: string, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="n">${value}</td></tr>`
  return `<!doctype html><html><head><meta charset="utf-8">${receiptStyles(paperOf(devices, settings))}</head><body><div class="r">
    ${header(settings, devices)}
    <div class="line"></div><div class="c"><span class="stamp">RETURN</span></div>
    <table>${line('Return', `<b>${esc(r.reference_no)}</b>`)}${line('Invoice', esc(r.invoice_no))}${line('Date', formatDate(r.returned_at, settings, true))}${r.customer ? line('Customer', esc(r.customer.name)) : ''}</table>
    <div class="line"></div>
    <table>${r.items.map((i) => line(`${esc(i.name)} × ${formatQty(i.quantity, settings)}`, m(i.amount))).join('')}</table>
    <div class="line"></div>
    <table class="tot">${line('Return value', m(r.total), 'grand')}${Number(r.due_reduced) > 0 ? line('Taken off due', m(r.due_reduced)) : ''}${Number(r.refund_amount) > 0 ? line(`Refunded (${esc(r.refund_method)})`, m(r.refund_amount), 'b') : ''}</table>
    ${r.reason ? `<div class="s">Reason: ${esc(r.reason)}</div>` : ''}
  </div></body></html>`
}

/** Print a sale receipt with the counter's printer settings; opens the drawer for cash if set. */
export async function printReceipt(inv: Invoice, opts: { reprint?: boolean; openDrawer?: boolean } = {}) {
  const devices = useDevices.getState().devices
  const settings = useAuth.getState().settings
  const paper = paperOf(devices, settings)
  const where = await printHtml(receiptHtml(inv, opts), {
    printer: devices.receiptPrinter,
    widthMm: paper === 'A4' ? undefined : paper === '58mm' ? 58 : 80,
    copies: devices.copies,
  })
  if (opts.openDrawer && devices.openDrawer && devices.receiptPrinter) await openCashDrawer(devices.receiptPrinter).catch(() => false)
  return where
}

export async function printReturnReceipt(r: ReturnReceipt) {
  const devices = useDevices.getState().devices
  const paper = paperOf(devices, useAuth.getState().settings)
  return printHtml(returnReceiptHtml(r), { printer: devices.receiptPrinter, widthMm: paper === 'A4' ? undefined : paper === '58mm' ? 58 : 80 })
}

/* ---------------- Barcode labels (PRD-03, PRS-04) ---------------- */

export interface LabelItem {
  name: string
  barcode: string
  sale_price: string
  copies: number
}

export function labelsHtml(items: LabelItem[]) {
  const settings = useAuth.getState().settings
  const d = useDevices.getState().devices
  const w = d.labelWidthMm
  const h = d.labelHeightMm
  const labels = items
    .flatMap((it) => Array.from({ length: Math.max(1, it.copies) }, () => it))
    .map(
      (it) => `<div class="l">
        ${d.labelShowName ? `<div class="nm">${esc(it.name)}</div>` : ''}
        <div class="bc">${barcodeSvg(it.barcode, { height: Math.max(18, mmToPx(h) * 0.42), width: w < 40 ? 1.1 : 1.4, fontSize: 10 })}</div>
        ${d.labelShowPrice ? `<div class="pr">${formatMoney(it.sale_price, settings)}</div>` : ''}
      </div>`,
    )
    .join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${w}mm ${h}mm; margin: 0; }
    body { margin: 0; font-family: Arial, sans-serif; }
    .l { width: ${w}mm; height: ${h}mm; padding: 1mm; box-sizing: border-box; text-align: center; overflow: hidden; page-break-after: always; display: flex; flex-direction: column; justify-content: center; }
    .nm { font-size: 8px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pr { font-size: 10px; font-weight: 700; }
    .bc svg { max-width: 100%; height: auto; }
  </style></head><body>${labels}</body></html>`
}

export async function printLabels(items: LabelItem[]) {
  const d = useDevices.getState().devices
  return printHtml(labelsHtml(items), { printer: d.labelPrinter, widthMm: d.labelWidthMm, heightMm: d.labelHeightMm })
}

/* ---------------- Sounds (POS-03) ---------------- */

export function beep(ok = false) {
  if (!ok && !useDevices.getState().devices.beepOnError) return
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = ok ? 1200 : 300
    gain.gain.value = 0.08
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + (ok ? 0.06 : 0.35))
  } catch {
    // No audio device: nothing to do.
  }
}
