import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { motion } from 'framer-motion'
import type { Booking } from '@/lib/types/booking'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { fadeInUp } from '@/lib/motion'

interface OccupancyChartProps {
  bookings: Booking[]
}

export function OccupancyChart({ bookings }: OccupancyChartProps) {
  useUiLanguage()

  const hours = Array.from({ length: 15 }, (_, i) => i + 8)
  const data = hours.map((hour) => {
    const hourStr = String(hour).padStart(2, '0')
    const count = bookings.filter((b) => b.time.startsWith(hourStr)).length
    return { hour: `${hourStr}:00`, bookings: count }
  })

  return (
    <motion.div {...fadeInUp}>
      <Card>
        <CardHeader>
          <CardTitle>{translateUi("Occupancy Today")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data}>
                <XAxis
                  dataKey="hour"
                  tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--color-bg-elevated)',
                    border: '1px solid var(--color-border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--color-text-primary)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="bookings" fill="var(--color-accent-amber)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
