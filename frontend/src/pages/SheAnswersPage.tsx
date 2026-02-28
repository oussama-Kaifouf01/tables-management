import { Phone, PhoneCall, Mic, Zap } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'

export default function SheAnswersPage() {
  return (
    <div>
      <PageHeader title="SheAnswers" description="AI voice agent for phone reservations" />
      <div className="max-w-2xl space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/10">
                <Phone className="h-4 w-4 text-purple-400" />
              </div>
              AI Voice Agent
              <span className="px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide rounded bg-[var(--color-accent-amber)] text-[#1a1714] ml-1">AI</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[var(--color-text-secondary)]">
              SheAnswers uses ElevenLabs AI voice technology to handle incoming phone reservations
              automatically — answering questions, checking availability, and booking tables 24/7
              without any human involvement.
            </p>
            <div className="grid grid-cols-3 gap-3">
              {[
                { icon: PhoneCall, label: 'Handles Calls', desc: '24/7 availability' },
                { icon: Mic, label: 'Natural Voice', desc: 'Powered by ElevenLabs' },
                { icon: Zap, label: 'Instant Booking', desc: 'No human needed' },
              ].map(({ icon: Icon, label, desc }) => (
                <div
                  key={label}
                  className="p-3 rounded-lg bg-[var(--color-bg-elevated)] border border-[var(--color-border-subtle)] text-center"
                >
                  <Icon className="h-5 w-5 text-purple-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-[var(--color-text-primary)]">{label}</p>
                  <p className="text-xs text-[var(--color-text-muted)]">{desc}</p>
                </div>
              ))}
            </div>
            <div className="rounded-lg border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] p-4">
              <p className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide mb-1">
                Configuration
              </p>
              <p className="text-sm text-[var(--color-text-muted)]">
                Phone number setup and AI agent configuration coming soon.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
