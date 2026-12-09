import { translateUi } from '@/lib/uiTranslation'
import { useEffect } from 'react'
import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'

const STORAGE_KEY = 'dashboard_tour_seen'

export function useDashboardTour(ready: boolean) {
  useEffect(() => {
    if (!ready) return
    if (localStorage.getItem(STORAGE_KEY)) return

    const driverObj = driver({
      animate: true,
      smoothScroll: true,
      showProgress: true,
      overlayOpacity: 0.55,
      popoverClass: 'dashboard-tour-popover',
      steps: [
        {
          element: '#timeline-container',
          popover: {
            get title() { return translateUi("Today's Timeline") },
            get description() { return translateUi("Every table is listed here with bookings placed as blocks across the day.") },
            side: 'bottom',
            align: 'start',
          },
        },
        {
          element: '#timeline-header',
          popover: {
            get title() { return translateUi("↔ Drag to scroll") },
            get description() { return translateUi("Grab the time bar and slide left or right to navigate through the day.") },
            side: 'bottom',
            align: 'center',
          },
          onHighlighted: () => {
            // Animate a fake drag hint on the header after a short delay
            const el = document.getElementById('timeline-header')
            if (!el) return
            el.animate(
              [
                { transform: 'translateX(0)',    opacity: 1 },
                { transform: 'translateX(-18px)', opacity: 0.7 },
                { transform: 'translateX(18px)',  opacity: 0.7 },
                { transform: 'translateX(0)',    opacity: 1 },
              ],
              { duration: 900, easing: 'ease-in-out', iterations: 2 },
            )
          },
        },
        {
          element: '#actions-widget',
          popover: {
            get title() { return translateUi("Action Items") },
            get description() { return translateUi("Pending requests and arriving guests appear here. Approve, decline, or mark them — items stay until you act.") },
            side: 'left',
            align: 'start',
          },
        },
      ],
      onDestroyed: () => {
        localStorage.setItem(STORAGE_KEY, '1')
      },
    })

    // Small delay so the page has fully painted
    const t = setTimeout(() => driverObj.drive(), 600)
    return () => clearTimeout(t)
  }, [ready])
}
