import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  Map,
  CalendarDays,
  Clock,
  Users,
  ClipboardList,
  Settings,
  ChevronLeft,
  UtensilsCrossed,
  Phone,
  Globe,
  ShoppingCart,
  Package,
  TicketPercent,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/lib/store/useAppStore'
import { useNavCounts } from '@/hooks/useNavCounts'

function Badge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className="ml-auto flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[var(--color-accent-amber)] px-1.5 text-[10px] font-bold text-white leading-none">
      {count > 9 ? '9+' : count}
    </span>
  )
}

export function Sidebar() {
  const { t } = useTranslation()
  const { sidebarCollapsed, toggleSidebar, featureSheAnswers, featureCustomerPage, featurePOS } = useAppStore()
  const counts = useNavCounts()

  const coreNavItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: t('nav.dashboard'), count: 0 },
    { to: '/floor-plan', icon: Map, label: t('nav.floorPlan'), count: 0 },
    { to: '/bookings', icon: CalendarDays, label: t('nav.bookings'), count: counts.bookings },
    { to: '/opening-hours', icon: Clock, label: t('nav.openingHours'), count: 0 },
    { to: '/customers', icon: Users, label: t('nav.customers'), count: 0 },
    { to: '/orders', icon: ClipboardList, label: t('nav.orders'), count: counts.collections },
    { to: '/settings', icon: Settings, label: t('nav.settings'), count: 0 },
  ]

  const featureNavItems = [
    featureSheAnswers && { to: '/she-answers', icon: Phone, label: t('nav.sheAnswers'), count: 0 },
    featureCustomerPage && { to: '/customer-page', icon: Globe, label: t('nav.customerPage'), count: 0 },
    featurePOS
      ? { to: '/pos', icon: ShoppingCart, label: t('nav.pos'), count: counts.pos }
      : { to: '/pos', icon: UtensilsCrossed, label: t('nav.menu'), count: 0 },
    featureCustomerPage && { to: '/coupons', icon: TicketPercent, label: 'Coupons', count: 0 },
    featurePOS && { to: '/collections', icon: Package, label: t('nav.collections'), count: counts.collections },
  ].filter(Boolean) as Array<{ to: string; icon: React.ElementType; label: string; count: number }>

  return (
    <motion.aside
      animate={{ width: sidebarCollapsed ? 64 : 240 }}
      transition={{ duration: 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="hidden md:flex fixed left-0 top-0 bottom-0 z-40 flex-col bg-[var(--color-bg-surface)] border-r border-[var(--color-border-subtle)]"
    >
      <div className="flex items-center gap-3 px-4 h-16 border-b border-[var(--color-border-subtle)]">
        <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber-dim)]">
          <UtensilsCrossed className="h-5 w-5 text-[var(--color-accent-amber)]" />
        </div>
        {!sidebarCollapsed && (
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="font-display text-lg font-semibold text-[var(--color-text-primary)]"
          >
            Ordevo
          </motion.span>
        )}
      </div>

      <nav className="flex-1 py-4 space-y-1 px-2 overflow-y-auto">
        {coreNavItems.map(({ to, icon: Icon, label, count }) => (
          <NavLink
            key={to}
            to={to}
            title={sidebarCollapsed ? label : undefined}
            className={({ isActive }) =>
              cn(
                'relative flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-all duration-200',
                isActive
                  ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className="h-5 w-5 shrink-0" />
                {!sidebarCollapsed && <span className="flex-1">{label}</span>}
                {!sidebarCollapsed && <Badge count={count} />}
                {sidebarCollapsed && count > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[var(--color-accent-amber)] px-1 text-[9px] font-bold text-white leading-none">
                    {count > 9 ? '9+' : count}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}

        {featureNavItems.length > 0 && (
          <>
            <div className="mx-1 my-2 border-t border-[var(--color-border-subtle)]" />
            {featureNavItems.map(({ to, icon: Icon, label, count }) => (
              <NavLink
                key={to}
                to={to}
                title={sidebarCollapsed ? label : undefined}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-all duration-200',
                    isActive
                      ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className="h-5 w-5 shrink-0" />
                    {!sidebarCollapsed && <span className="flex-1">{label}</span>}
                    {!sidebarCollapsed && <Badge count={count} />}
                    {sidebarCollapsed && count > 0 && (
                      <span className="absolute left-7 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[var(--color-accent-amber)] px-1 text-[9px] font-bold text-white leading-none">
                        {count > 9 ? '9+' : count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </>
        )}
      </nav>

      <div className="p-2 border-t border-[var(--color-border-subtle)]">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="flex w-full items-center justify-center rounded-[var(--radius-md)] py-2 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-elevated)] transition-colors"
        >
          <ChevronLeft
            className={cn(
              'h-4 w-4 transition-transform duration-200',
              sidebarCollapsed && 'rotate-180',
            )}
          />
        </button>
      </div>
    </motion.aside>
  )
}
