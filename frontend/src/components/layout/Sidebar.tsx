import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  Map,
  CalendarDays,
  Clock,
  Users,
  FormInput,
  Settings,
  ChevronLeft,
  UtensilsCrossed,
  Phone,
  Globe,
  ShoppingCart,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/lib/store/useAppStore'

export function Sidebar() {
  const { t } = useTranslation()
  const { sidebarCollapsed, toggleSidebar, featureSheAnswers, featureCustomerPage, featurePOS } = useAppStore()

  const coreNavItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: t('nav.dashboard') },
    { to: '/floor-plan', icon: Map, label: t('nav.floorPlan') },
    { to: '/bookings', icon: CalendarDays, label: t('nav.bookings') },
    { to: '/opening-hours', icon: Clock, label: t('nav.openingHours') },
    { to: '/customers', icon: Users, label: t('nav.customers') },
    { to: '/custom-fields', icon: FormInput, label: t('nav.customFields') },
    { to: '/settings', icon: Settings, label: t('nav.settings') },
  ]

  const featureNavItems = [
    featureSheAnswers && { to: '/she-answers', icon: Phone, label: t('nav.sheAnswers') },
    featureCustomerPage && { to: '/booking-page', icon: Globe, label: t('nav.bookingPage') },
    featurePOS && { to: '/pos', icon: ShoppingCart, label: t('nav.pos') },
  ].filter(Boolean) as Array<{ to: string; icon: React.ElementType; label: string }>

  return (
    <motion.aside
      animate={{ width: sidebarCollapsed ? 64 : 240 }}
      transition={{ duration: 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="fixed left-0 top-0 bottom-0 z-40 flex flex-col bg-[var(--color-bg-surface)] border-r border-[var(--color-border-subtle)]"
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
            BookOS
          </motion.span>
        )}
      </div>

      <nav className="flex-1 py-4 space-y-1 px-2 overflow-y-auto">
        {coreNavItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-all duration-200',
                isActive
                  ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]',
              )
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            {!sidebarCollapsed && <span>{label}</span>}
          </NavLink>
        ))}

        {featureNavItems.length > 0 && (
          <>
            <div className="mx-1 my-2 border-t border-[var(--color-border-subtle)]" />
            {featureNavItems.map(({ to, icon: Icon, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-all duration-200',
                    isActive
                      ? 'bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)]',
                  )
                }
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!sidebarCollapsed && <span>{label}</span>}
              </NavLink>
            ))}
          </>
        )}
      </nav>

      <div className="p-2 border-t border-[var(--color-border-subtle)]">
        <button
          onClick={toggleSidebar}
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
