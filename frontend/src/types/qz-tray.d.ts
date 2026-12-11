// Minimal typings for the parts of QZ Tray used by the app (printing and printer list).
declare module 'qz-tray' {
  interface QzConfig {
    readonly __brand: 'QzConfig'
  }
  const qz: {
    websocket: { connect(options?: { retries?: number; delay?: number }): Promise<void>; isActive(): boolean; disconnect(): Promise<void> }
    printers: { find(query?: string): Promise<string | string[]>; getDefault(): Promise<string> }
    configs: { create(printer: string, options?: Record<string, unknown>): QzConfig }
    print(config: QzConfig, data: unknown[]): Promise<void>
    security: {
      setCertificatePromise(fn: (resolve: (v?: string) => void, reject: (e?: unknown) => void) => void): void
      setSignaturePromise(fn: (toSign: string) => (resolve: (v?: string) => void, reject: (e?: unknown) => void) => void): void
    }
  }
  export default qz
}
