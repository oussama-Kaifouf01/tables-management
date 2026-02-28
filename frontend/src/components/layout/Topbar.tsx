import { Bell, LogOut } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/Button'

export function Topbar() {
  const { user, logout } = useAuth()

  return (
    <header className="sticky top-0 z-30 flex items-center justify-end h-16 px-6 bg-[var(--color-bg-base)]/80 backdrop-blur-md border-b border-[var(--color-border-subtle)]">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-sm">
          <Bell className="h-4 w-4" />
        </Button>

        <div className="flex items-center gap-2 pl-2 ml-2 border-l border-[var(--color-border-subtle)]">
          <div className="h-8 w-8 rounded-full bg-[var(--color-accent-amber-dim)] flex items-center justify-center text-xs font-semibold text-[var(--color-accent-amber)]">
            {user?.username?.charAt(0).toUpperCase() ?? 'U'}
          </div>
          <Button variant="ghost" size="icon-sm" onClick={logout}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  )
}
