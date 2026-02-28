import { Globe, Copy, ExternalLink } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { toast } from 'sonner'
import { useMyRestaurant } from '@/lib/queries/useRestaurants'

export default function CustomerBookingPage() {
  const { data: resp } = useMyRestaurant()
  const restaurant = Array.isArray((resp as any)?.data) ? (resp as any).data[0] : null
  const slug = restaurant?.slug ?? ''
  const publicUrl = `https://book.bookos.com/${slug}`

  return (
    <div>
      <PageHeader
        title="Customer Booking Page"
        description="Public online reservation page for your guests"
      />
      <div className="max-w-2xl space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10">
                <Globe className="h-4 w-4 text-blue-400" />
              </div>
              Your Booking Page
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[var(--color-text-secondary)]">
              A hosted, branded page where guests can browse availability and make reservations
              directly — no third-party platform required.
            </p>
            {slug && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)]">
                <Globe className="h-4 w-4 text-[var(--color-text-muted)] shrink-0" />
                <span className="flex-1 text-sm font-mono text-[var(--color-text-primary)] truncate">
                  {publicUrl}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => {
                    navigator.clipboard.writeText(publicUrl)
                    toast.success('Link copied')
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => window.open(publicUrl, '_blank')}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            <div className="rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] p-4">
              <p className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide mb-1">
                Customization
              </p>
              <p className="text-sm text-[var(--color-text-muted)]">
                Page branding, availability rules, and widget embed options coming soon.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
