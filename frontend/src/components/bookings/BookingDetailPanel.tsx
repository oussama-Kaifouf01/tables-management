import { useState, useRef, useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X, Trash2, MessageSquare, Send, ExternalLink, Check } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { slideInRight } from '@/lib/motion'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { Skeleton } from '@/components/ui/Skeleton'
import { BookingStatusBadge } from './BookingStatusBadge'
import { BookingForm } from './BookingForm'
import { CustomFieldRenderer } from './CustomFieldRenderer'
import { useBooking, useUpdateBooking, useUpdateBookingStatus, useDeleteBooking } from '@/lib/queries/useBookings'
import { useCreateComment } from '@/lib/queries/useComments'
import { getStatusActions } from '@/lib/utils/booking'
import { formatDate, formatRelative } from '@/lib/utils/date'

interface BookingDetailPanelProps {
  documentId: string | null
  onClose: () => void
}

export function BookingDetailPanel({ documentId, onClose }: BookingDetailPanelProps) {
  const navigate = useNavigate()
  const { data: resp, isLoading } = useBooking(documentId ?? '')
  const updateBooking = useUpdateBooking()
  const updateStatus = useUpdateBookingStatus()
  const deleteBooking = useDeleteBooking()
  const createComment = useCreateComment()

  const [showEdit, setShowEdit] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [note, setNote] = useState('')
  const [noteSaved, setNoteSaved] = useState(false)
  const [commentText, setCommentText] = useState('')
  const noteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const booking = resp?.data

  // Sync note state when booking loads or documentId changes
  useEffect(() => {
    if (booking) setNote(booking.note ?? '')
    setNoteSaved(false)
  }, [booking?.documentId])

  const saveNote = () => {
    if (!booking) return
    if (noteTimeoutRef.current) clearTimeout(noteTimeoutRef.current)
    updateBooking.mutate(
      { documentId: booking.documentId, note },
      {
        onSuccess: () => {
          setNoteSaved(true)
          noteTimeoutRef.current = setTimeout(() => setNoteSaved(false), 2000)
        },
      },
    )
  }

  const submitComment = () => {
    if (!booking || !commentText.trim()) return
    createComment.mutate(
      { bookingDocumentId: booking.documentId, text: commentText.trim() },
      { onSuccess: () => setCommentText('') },
    )
  }

  return (
    <>
      <AnimatePresence>
        {documentId && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-40"
              onClick={onClose}
            />
            <motion.div
              {...slideInRight}
              className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-[var(--color-bg-surface)] border-l border-[var(--color-border-subtle)] z-50 flex flex-col shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between p-4 border-b border-[var(--color-border-subtle)] shrink-0">
                {booking ? (
                  <div className="flex items-center gap-3 min-w-0">
                    <div>
                      <h3 className="font-display font-semibold text-[var(--color-text-primary)] truncate">
                        {booking.guest.name}
                      </h3>
                      <p className="text-xs text-[var(--color-text-muted)]">
                        Created {formatRelative(booking.createdAt)}
                      </p>
                    </div>
                    <BookingStatusBadge status={booking.status} />
                  </div>
                ) : (
                  <div className="h-5 w-40 bg-[var(--color-bg-elevated)] rounded animate-pulse" />
                )}
                <div className="flex items-center gap-1 shrink-0">
                  {booking && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => navigate(`/bookings/${booking.documentId}`)}
                      title="Open full page"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  )}
                  <button
                    onClick={onClose}
                    className="p-1 rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-elevated)] transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {isLoading || !booking ? (
                  <div className="space-y-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} variant="rectangular" height={80} />
                    ))}
                  </div>
                ) : (
                  <>
                    {/* Booking Details */}
                    <section className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-4">
                      <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-3">
                        Booking Details
                      </p>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                        <div>
                          <p className="text-[var(--color-text-muted)] text-xs mb-0.5">Date</p>
                          <p className="font-medium text-[var(--color-text-primary)]">{formatDate(booking.date)}</p>
                        </div>
                        <div>
                          <p className="text-[var(--color-text-muted)] text-xs mb-0.5">Time</p>
                          <p className="font-medium text-[var(--color-text-primary)]">{booking.time}</p>
                        </div>
                        <div>
                          <p className="text-[var(--color-text-muted)] text-xs mb-0.5">Party Size</p>
                          <p className="font-medium text-[var(--color-text-primary)]">{booking.people} guests</p>
                        </div>
                        <div>
                          <p className="text-[var(--color-text-muted)] text-xs mb-0.5">Duration</p>
                          <p className="font-medium text-[var(--color-text-primary)]">{booking.duration} min</p>
                        </div>
                        {booking.source && (
                          <div>
                            <p className="text-[var(--color-text-muted)] text-xs mb-0.5">Source</p>
                            {booking.source === 'she_answers' ? (
                              <span className="inline-block rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-medium text-white">
                                SheAnswers
                              </span>
                            ) : (
                              <p className="font-medium text-[var(--color-text-primary)] capitalize">{booking.source}</p>
                            )}
                          </div>
                        )}
                        {booking.bookingTables && booking.bookingTables.length > 0 && (
                          <div>
                            <p className="text-[var(--color-text-muted)] text-xs mb-0.5">Tables</p>
                            <p className="font-medium text-[var(--color-text-primary)]">
                              {booking.bookingTables.map((bt) => bt.name).join(', ')}
                            </p>
                          </div>
                        )}
                      </div>
                    </section>

                    {/* Guest Info */}
                    <section className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-4">
                      <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-3">
                        Guest
                      </p>
                      <div className="space-y-2 text-sm">
                        {booking.guest.email && (
                          <p className="text-[var(--color-text-primary)]">
                            <span className="text-[var(--color-text-muted)]">Email: </span>
                            {booking.guest.email}
                          </p>
                        )}
                        {booking.guest.phone && (
                          <p className="text-[var(--color-text-primary)]">
                            <span className="text-[var(--color-text-muted)]">Phone: </span>
                            {booking.guest.phone}
                          </p>
                        )}
                        {!booking.guest.email && !booking.guest.phone && (
                          <p className="text-[var(--color-text-muted)]">No contact info</p>
                        )}
                      </div>
                    </section>

                    {/* Custom Fields */}
                    {booking.bookingCustomFields && booking.bookingCustomFields.length > 0 && (
                      <section className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-4">
                        <CustomFieldRenderer fields={booking.bookingCustomFields} />
                      </section>
                    )}

                    {/* Guest Note */}
                    {booking.comment && (
                      <section className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-4">
                        <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-2">
                          Guest Note
                        </p>
                        <p className="text-sm text-[var(--color-text-secondary)]">{booking.comment}</p>
                      </section>
                    )}

                    {/* Internal Note */}
                    <section className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-4">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide">
                          Internal Note
                        </p>
                        {noteSaved ? (
                          <span className="flex items-center gap-1 text-xs text-green-500">
                            <Check className="h-3 w-3" /> Saved
                          </span>
                        ) : (
                          <button
                            onClick={saveNote}
                            disabled={updateBooking.isPending || note === (booking.note ?? '')}
                            className="text-xs text-[var(--color-accent-amber)] hover:underline disabled:opacity-40 disabled:no-underline"
                          >
                            {updateBooking.isPending ? 'Saving…' : 'Save'}
                          </button>
                        )}
                      </div>
                      <textarea
                        value={note}
                        onChange={(e) => { setNote(e.target.value); setNoteSaved(false) }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveNote()
                        }}
                        placeholder="Add internal note…"
                        className="w-full h-20 bg-[var(--color-bg-base)] rounded-[var(--radius-sm)] p-3 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50 resize-none"
                      />
                      <p className="text-[0.65rem] text-[var(--color-text-muted)] mt-1">⌘ Enter to save</p>
                    </section>

                    {/* Comments */}
                    <section className="rounded-[var(--radius-md)] bg-[var(--color-bg-elevated)] p-4">
                      <p className="text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide mb-3 flex items-center gap-1.5">
                        <MessageSquare className="h-3.5 w-3.5" /> Comments
                      </p>
                      <div className="space-y-2 mb-3">
                        {(booking.comments ?? []).length === 0 ? (
                          <p className="text-xs text-[var(--color-text-muted)]">No comments yet</p>
                        ) : (
                          (booking.comments ?? []).map((c) => (
                            <div
                              key={c.id}
                              className={`p-3 rounded-[var(--radius-sm)] text-sm ${
                                c.role === 'restaurant'
                                  ? 'bg-[var(--color-bg-base)] ml-4'
                                  : 'bg-[var(--color-accent-amber-dim)] mr-4'
                              }`}
                            >
                              <div className="flex items-center gap-2 mb-1">
                                <Badge variant={c.role === 'restaurant' ? 'default' : 'amber'}>{c.role}</Badge>
                                <span className="text-xs text-[var(--color-text-muted)]">{formatRelative(c.createdAt)}</span>
                              </div>
                              <p className="text-[var(--color-text-primary)]">{c.text}</p>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') submitComment() }}
                          placeholder="Add a comment…"
                          className="flex-1 h-9 px-3 rounded-[var(--radius-md)] bg-[var(--color-bg-base)] text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] border border-[var(--color-border-default)] focus:outline-none focus:border-[var(--color-accent-amber)]/50"
                        />
                        <Button
                          size="icon-sm"
                          onClick={submitComment}
                          loading={createComment.isPending}
                          disabled={!commentText.trim()}
                        >
                          <Send className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </section>

                    {/* Status Actions */}
                    {getStatusActions(booking.status).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {getStatusActions(booking.status).map((a) => (
                          <Button
                            key={a.targetStatus}
                            variant={a.variant === 'primary' ? 'primary' : a.variant === 'danger' ? 'danger' : 'secondary'}
                            size="sm"
                            onClick={() => updateStatus.mutate({ documentId: booking.documentId, status: a.targetStatus })}
                            loading={updateStatus.isPending}
                          >
                            {a.label}
                          </Button>
                        ))}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex gap-2 pt-2 border-t border-[var(--color-border-subtle)]">
                      <Button variant="secondary" size="sm" className="flex-1" onClick={() => setShowEdit(true)}>
                        Edit Booking
                      </Button>
                      <Button variant="danger" size="icon-sm" onClick={() => setShowDelete(true)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {booking && (
        <>
          <BookingForm open={showEdit} onClose={() => setShowEdit(false)} booking={booking} />
          <Modal open={showDelete} onClose={() => setShowDelete(false)} title="Delete Booking?" size="sm">
            <p className="text-sm text-[var(--color-text-secondary)] mb-4">
              This action cannot be undone. The booking for {booking.guest.name} will be permanently removed.
            </p>
            <div className="flex gap-2 justify-end">
              <Button variant="secondary" size="sm" onClick={() => setShowDelete(false)}>Cancel</Button>
              <Button
                variant="danger"
                size="sm"
                loading={deleteBooking.isPending}
                onClick={() => deleteBooking.mutate(booking.documentId, { onSuccess: onClose })}
              >
                Delete
              </Button>
            </div>
          </Modal>
        </>
      )}
    </>
  )
}
