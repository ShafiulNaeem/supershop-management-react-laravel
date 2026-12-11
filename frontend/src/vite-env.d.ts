/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string
  readonly VITE_API_URL?: string
  readonly VITE_STORAGE_URL?: string
  readonly VITE_DEV_BACKEND?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
