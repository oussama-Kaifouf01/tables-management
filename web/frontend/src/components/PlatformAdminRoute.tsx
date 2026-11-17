import { Navigate } from 'react-router-dom'
import { usePlatformAdminAccess } from '@/lib/queries/usePlatformAdmin'

export function PlatformAdminRoute({ children }: { children: React.ReactNode }) {
  const { data: isPlatformAdmin, isLoading } = usePlatformAdminAccess()

  if (isLoading) {
    return (
      <div className="flex min-h-48 items-center justify-center text-sm text-[var(--color-text-muted)]">
        Checking platform access…
      </div>
    )
  }

  if (!isPlatformAdmin) return <Navigate to="/dashboard" replace />

  return <>{children}</>
}
