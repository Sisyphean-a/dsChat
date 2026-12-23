/// <reference types="vite/client" />

import type { UtoolsApi } from './types/utools'

declare global {
  interface Window {
    utools?: UtoolsApi
    dsChatDocuments?: {
      read(id: string): string | null
      write(id: string, raw: string): void
      list(): string[]
      remove(id: string): void
    }
  }
}

export {}
