import { useSyncExternalStore } from 'react'
export type Page = 'home' | 'check' | 'result' | 'method' | 'missing'
export const pageOf = (hash: string): Page => { const p = hash.replace(/^#\/?/, '').split('/')[0]!; return p === '' ? 'home' : p === 'check' || p === 'result' || p === 'method' ? p : 'missing' }
export const usePage = () => pageOf(useSyncExternalStore(f => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, () => location.hash))
