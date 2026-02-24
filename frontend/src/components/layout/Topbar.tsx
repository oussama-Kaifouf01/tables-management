import { format } from 'date-fns'
import { Bell, Calendar, LogOut } from 'lucide-react'
import { useAppStore } from '@/lib/store/useAppStore'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/Button'

export function Topbar() {
  const { activeDate, setActiveDate } = useAppStore()
  const { user, logout } = useAuth()

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between h-16 px-6 bg-[var(--color-bg-base)]/80 backdrop-blur-md border-b border-[var(--color-border-subtle)]">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] px-3 py-1.5 border border-[var(--color-border-default)]">
          <Calendar className="h-4 w-4 text-[var(--color-accent-amber)]" />
          <input
            type="date"
            value={format(activeDate, 'yyyy-MM-dd')}
            onChange={(e) => setActiveDate(new Date(e.target.value))}
            className="bg-transparent text-sm text-[var(--color-text-primary)] focus:outline-none"
          />
        </div>
      </div>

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
