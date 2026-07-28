import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import {
  Bot,
  Clock3,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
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
    label: 'Tonight',
    prompt: 'Check pickup availability for tonight and tell me if ASAP is available.',
  },
  {
    icon: UtensilsCrossed,
    label: 'Menu',
    prompt: 'Show me menu items that include pizza, with prices and availability.',
  },
  {
    icon: ShoppingBag,
    label: 'Order',
    prompt: 'Help me create a pickup order. Ask me for the customer name, phone, items, and confirmation before creating it.',
  },
  {
    icon: ShieldCheck,
    label: 'Update',
    prompt: 'Help me update a menu item. Ask me which item and require my confirmation before saving the change.',
  },
]

function messageId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function hasWriteTool(toolResults: AssistantToolResult[] = []) {
  return toolResults.some((tool) => tool.name === 'update_menu_item' || tool.name === 'create_customer_order')
}

export function AssistantWidget() {
  const [open, setOpen] = useState(false)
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
    if (!open) return
    scrollerRef.current?.scrollTo({
      top: scrollerRef.current.scrollHeight,
      behavior: 'smooth',
    })
  }, [messages, isSending, open])

  useEffect(() => {
    if (!open) return
    const id = window.setTimeout(() => textareaRef.current?.focus(), 80)
    return () => window.clearTimeout(id)
  }, [open])

  async function sendMessage(text: string) {
    const trimmed = text.trim()
    if (!trimmed || isSending) return

    const userMessage: ChatMessage = { id: messageId(), role: 'user', content: trimmed }
    const nextHistory = [...apiHistory, { role: 'user' as const, content: trimmed }]
    setMessages((current) => [...current, userMessage])
    setInput('')
    setIsSending(true)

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
    <div className="fixed bottom-4 right-4 z-50 sm:bottom-6 sm:right-6">
      {open && (
        <section className="mb-3 flex h-[min(640px,calc(100vh-6rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border-default)] bg-[var(--color-bg-surface)] shadow-2xl sm:w-[390px]">
          <header className="flex items-center gap-3 border-b border-[var(--color-border-subtle)] px-4 py-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">Assistant</h2>
              <p className="truncate text-xs text-[var(--color-text-muted)]">Availability, menu, and orders</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div ref={scrollerRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn('flex gap-2', message.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                {message.role === 'assistant' && (
                  <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={cn(
                    'max-w-[82%] whitespace-pre-wrap rounded-[var(--radius-lg)] px-3 py-2 text-sm leading-5',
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
              <div className="flex gap-2">
                <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-amber-dim)] text-[var(--color-accent-amber)]">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="inline-flex items-center gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-3 py-2 text-sm text-[var(--color-text-secondary)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Thinking
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-[var(--color-border-subtle)] px-3 py-3">
            <div className="mb-2 grid grid-cols-4 gap-1.5">
              {SUGGESTIONS.map(({ icon: Icon, label, prompt }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  disabled={isSending}
                  className="flex h-9 items-center justify-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-elevated)] px-2 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-overlay)] hover:text-[var(--color-text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
            <form onSubmit={handleSubmit} className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Ask the assistant..."
                className="max-h-28 min-h-[42px] flex-1 resize-none rounded-[var(--radius-md)] border border-[var(--color-border-default)] bg-[var(--color-bg-elevated)] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-accent-amber)]"
              />
              <Button type="submit" size="icon" disabled={!input.trim()} loading={isSending} aria-label="Send message">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? 'Close assistant' : 'Open assistant'}
        aria-expanded={open}
        className="ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-accent-amber)] text-[#1a1714] shadow-xl shadow-black/20 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent-amber)]/50"
      >
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
      </button>
    </div>
  )
}
