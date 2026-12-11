import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * PRS-07: printer and scanner setup belongs to each counter PC, so it lives in this browser's storage,
 * not on the server.
 */
export interface DeviceSettings {
  receiptPrinter: string // '' = use the browser print dialog
  paperWidth: '58mm' | '80mm' | 'A4' | ''
  copies: number
  autoPrint: boolean
  openDrawer: boolean
  printLogo: boolean
  labelPrinter: string
  labelWidthMm: number
  labelHeightMm: number
  labelShowPrice: boolean
  labelShowName: boolean
  scannerMinLength: number
  scannerMaxGapMs: number // keys faster than this are a scanner, slower is a person typing
  beepOnError: boolean
}

export const defaultDevices: DeviceSettings = {
  receiptPrinter: '',
  paperWidth: '',
  copies: 1,
  autoPrint: true,
  openDrawer: false,
  printLogo: true,
  labelPrinter: '',
  labelWidthMm: 38,
  labelHeightMm: 25,
  labelShowPrice: true,
  labelShowName: true,
  scannerMinLength: 4,
  scannerMaxGapMs: 40,
  beepOnError: true,
}

export const useDevices = create<{ devices: DeviceSettings; update: (patch: Partial<DeviceSettings>) => void; reset: () => void }>()(
  persist(
    (set) => ({
      devices: defaultDevices,
      update: (patch) => set((s) => ({ devices: { ...s.devices, ...patch } })),
      reset: () => set({ devices: defaultDevices }),
    }),
    { name: 'supershop-devices', merge: (persisted, current) => ({ ...current, devices: { ...defaultDevices, ...((persisted as { devices?: DeviceSettings })?.devices ?? {}) } }) },
  ),
)
