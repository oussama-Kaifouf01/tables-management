import './lib/i18n'
// Import to register module-level event handlers (booking:synced, booking:sync-failed → Dexie updates)
import './lib/store/useBookingStore'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import './index.css'
import App from './App'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      // Keep in-memory cache for a while; Dexie is now the persistence layer
      gcTime: 5 * 60_000,
      staleTime: 0,
      // Don't throw on network failure — Dexie will serve data instead
      networkMode: 'always',
    },
    mutations: {
      networkMode: 'always',
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <Toaster
        position="bottom-right"
        theme="dark"
        toastOptions={{
          style: {
            background: 'var(--color-bg-elevated)',
            border: '1px solid var(--color-border-subtle)',
            color: 'var(--color-text-primary)',
          },
        }}
      />
    </QueryClientProvider>
  </StrictMode>,
)
