/// <reference types="vite/client" />
import type { XlApi } from './shared/types'
declare global { interface Window { xl: XlApi } }
export {}
