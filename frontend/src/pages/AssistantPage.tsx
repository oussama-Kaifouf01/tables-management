import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Clock3,
  CornerDownLeft,
  Loader2,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { StrapiError, strapiPost } from '@/lib/strapi'
import { cn } from '@/lib/utils'

type ChatRole = 'user' | 'assistant'

interface ChatMessage {
  id: string
  role: ChatRole
  content: string
}

interface AssistantToolResult {
  name: string
  result: unknown
}

interface AssistantResponse {
  message: string
  toolResults?: AssistantToolResult[]
}

const SUGGESTIONS = [
  {
    icon: Clock3,
    label: 'Check tonight',
    prompt: 'Check pickup availability for tonight and tell me if ASAP is available.',
  },
  {
    icon: UtensilsCrossed,
    label: 'Find items',
    prompt: 'Show me menu items that include pizza, with prices and availability.',
  },
  {
    icon: ShoppingBag,
    label: 'Create order',
    prompt: 'Help me create a pickup order. Ask me for the customer name, phone, items, and confirmation before creating it.',
  },
  {
    icon: ShieldCheck,
    label: 'Change menu',
    prompt: 'Help me update a menu item. Ask me which item and require my confirmation before saving the change.',
  },
]

function messageId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function toolLabel(name: string) {
  const labels: Record<string, string> = {
    get_restaurant_status: 'Restaurant status checked',
    check_availability: 'Booking availability checked',
    check_order_availability: 'Order availability checked',
    list_menu_items: 'Menu checked',
    update_menu_item: 'Menu item updated',
    create_customer_order: 'Customer order created',
  }
  return labels[name] ?? name.replace(/_/g, ' ')
}

function hasWriteTool(toolResults: AssistantToolResult[] = []) {
  return toolResults.some((tool) => tool.name === 'update_menu_item' || tool.name === 'create_customer_order')
}

export default function AssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Ask me to check availability, find menu items, create orders, or update menu items. I will ask for confirmation before creating orders or changing menu data.',
    },
  ])
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [lastToolResults, setLastToolResults] = useState<AssistantToolResult[]>([])
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const apiHistory = useMemo(
    () =>
      messages
        .filter((message) => message.id !== 'welcome')
        .map(({ role, content }) => ({ role, content })),
    [messages],
  )

  useEffect(() => {
    scrollerRef.current?.scrollTo({
      top: scrollerRef.current.scrollHeight,
      behavior: 'smooth',
    })
  }, [messages, isSending])

  async function sendMessage(text: string) {
    const trimmed = text.trim()
    if (!trimmed || isSending) return

    const userMessage: ChatMessage = { id: messageId(), role: 'user', content: trimmed }
    const nextHistory = [...apiHistory, { role: 'user' as const, content: trimmed }]
    setMessages((current) => [...current, userMessage])
    setInput('')
    setIsSending(true)
    setLastToolResults([])

    try {
      const response = await strapiPost<AssistantResponse>('/api/assistant/chat', {
        messages: nextHistory,
      })
      const data = (response as any)?.data ?? response
      setMessages((current) => [
        ...current,
        {
          id: messageId(),
          role: 'assistant',
          content: data.message || 'Done.',
        },
      ])
      setLastToolResults(data.toolResults ?? [])
      if (hasWriteTool(data.toolResults)) {
        toast.success('Assistant action completed')
      }
    } catch (error) {
      const message =
        error instanceof StrapiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Assistant request failed'
      toast.error(message)
      setMessages((current) => [
        ...current,
        {
          id: messageId(),
          role: 'assistant',
          content:
            message === 'DeepSeek API key is not configured.'
              ? 'DeepSeek is not configured yet. Add DEEPSEEK_API_KEY to the backend environment and restart the server.'
              : `I could not complete that request: ${message}`,
        },
      ])
    } finally {
      setIsSending(false)
      textareaRef.current?.focus()
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    sendMessage(input)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendMessage(input)
    }
  }

  return (
    <div className="min-h-[calc(100vh-7rem)]">
      <PageHeader
        title="Assistant"
        description="Chat with your restaurant assistant to check availability, inspect menu items, create orders, and update menu data."
      />

      <div className="grid min-h-[calc(100vh-13rem)] gap-4 xl:grid-cols-[1fr_320px]">
        <section className="flex min-h-[620px] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
          <div ref={scrollerRef} className="flex-1 space-y-4 overflow-y-auto p-4 md:p-5">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn('flex gap-3', message.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                {message.role === 'assistant' && (
                  <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]">
                    <Bot className="h-5 w-5" />
                  </div>
                )}
                <div
                  className={cn(
                    'max-w-[min(760px,85%)] whitespace-pre-wrap rounded-[var(--radius-lg)] px-4 py-3 text-sm leading-6',
                    message.role === 'user'
                      ? 'bg-[var(--color-accent-amber)] text-[#1a1714]'
                      : 'border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] text-[var(--color-text-primary)]',
                  )}
                >
                  {message.content}
                </div>
              </div>
            ))}

            {isSending && (
              <div className="flex gap-3">
                <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="inline-flex items-center gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-4 py-3 text-sm text-[var(--color-text-secondary)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Thinking
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-[var(--color-border-subtle)] p-3 md:p-4">
            <form onSubmit={handleSubmit} className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                placeholder="Ask about availability, menu items, orders, or item availability..."
                className="min-h-[48px] flex-1 resize-none rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent-amber)]"
              />
              <Button type="submit" disabled={!input.trim()} loading={isSending} className="h-12">
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Send</span>
              </Button>
            </form>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
              <CornerDownLeft className="h-3.5 w-3.5" />
              Enter sends, Shift+Enter adds a new line.
            </div>
          </div>
        </section>

        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[var(--color-accent-amber)]" />
                Quick Prompts
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {SUGGESTIONS.map(({ icon: Icon, label, prompt }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  disabled={isSending}
                  className="flex w-full items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] p-3 text-left transition-colors hover:border-[var(--color-border-default)] hover:bg-[var(--color-bg-overlay)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-[var(--color-text-primary)]">{label}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-[var(--color-text-muted)]">{prompt}</span>
                  </span>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-[var(--color-accent-green)]" />
                Action Rules
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-[var(--color-text-secondary)]">
              <div className="flex gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent-green)]" />
                <p>Availability checks and menu lookups can run immediately.</p>
              </div>
              <div className="flex gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent-amber)]" />
                <p>Orders and menu edits require your confirmation inside the chat before they are saved.</p>
              </div>
            </CardContent>
          </Card>

          {lastToolResults.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Last Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {lastToolResults.map((tool, index) => (
                  <div
                    key={`${tool.name}-${index}`}
                    className="flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] px-3 py-2 text-sm text-[var(--color-text-secondary)]"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-accent-green)]" />
                    <span>{toolLabel(tool.name)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </aside>
      </div>
    </div>
  )
}
