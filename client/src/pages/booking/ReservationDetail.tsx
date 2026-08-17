import { toast } from 'sonner'
import { useState, useEffect, useCallback } from 'react'
import { useOutletContext, useParams, Link } from 'react-router-dom'
import { api } from '../../api/client'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { BackIcon, CheckCircleIcon, XCircleIcon, BanIcon } from '../../components/icons'
import ReservationStatusBadge from '../../components/ui/ReservationStatusBadge'
import ReservationActionModal from '../../components/booking/ReservationActionModal'
import ConfirmModal from '../../components/ui/ConfirmModal'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useAppSelector } from '../../store/hooks'
import { selectUser } from '../../store/authSlice'
import { isAppAdmin } from '../../utils/permissions'
import { getPreviewTitle } from '../../utils/translations'
import type { ReservationDetail as ReservationDetailType, ReservationGuestRef, ReservationPropertyRef, ReservationUnitTypeRef } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function ReservationDetail() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { reservationId } = useParams<{ reservationId: string }>()
  const { t } = useLocale()
  const user = useAppSelector(selectUser)
  const canManage = !!app && isAppAdmin(user, app._id)
  const [reservation, setReservation] = useState<ReservationDetailType | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showApprove, setShowApprove] = useState(false)
  const [showReject, setShowReject] = useState(false)
  const [showCancel, setShowCancel] = useState(false)

  const fetchReservation = useCallback(async () => {
    if (!reservationId) return
    setLoading(true)
    setError('')
    try {
      setReservation(await api.get<ReservationDetailType>(`/reservations/${reservationId}`))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('reservations.loadFailed'))
    } finally {
      setLoading(false)
    }
  }, [reservationId, t])

  useEffect(() => { fetchReservation() }, [fetchReservation])

  const guest = reservation?.guest as ReservationGuestRef | undefined
  const property = reservation?.property as ReservationPropertyRef | undefined
  const unitType = reservation?.unitType as ReservationUnitTypeRef | undefined

  return (
    <div className="mx-10 my-10">
      <div className="flex items-center gap-3 mb-8">
        <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground">
          <Link to={app ? `/applications/${app._id}/booking/reservations` : '#'} title={t('common.back')}>
            <BackIcon size={16} />
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('reservations.detailTitle')}</h1>
        {reservation && <ReservationStatusBadge status={reservation.status} />}
        {reservation && canManage && (
          <div className="flex items-center gap-2 ms-2">
            {reservation.status === 'pending_approval' && (
              <>
                <Button type="button" size="sm" className="h-7 px-2.5 text-xs gap-1.5" onClick={() => setShowApprove(true)}>
                  <CheckCircleIcon size={13} />
                  {t('reservations.approve')}
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs gap-1.5" onClick={() => setShowReject(true)}>
                  <XCircleIcon size={13} />
                  {t('reservations.reject')}
                </Button>
              </>
            )}
            {(reservation.status === 'pending_approval' || reservation.status === 'approved') && (
              <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs gap-1.5 text-destructive hover:text-destructive" onClick={() => setShowCancel(true)}>
                <BanIcon size={13} />
                {t('reservations.cancel')}
              </Button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      ) : error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : reservation ? (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
          <div className="space-y-6">
            <Card className="py-5 gap-0">
              <CardContent className="px-5 space-y-4">
                <h2 className="text-sm font-semibold text-foreground">
                  {unitType?.translations ? getPreviewTitle(unitType.translations) : t('reservations.unitType')}
                  {property && <span className="text-muted-foreground font-normal"> — {getPreviewTitle(property.translations ?? [])}</span>}
                </h2>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <Field label={t('rateCalendar.date')} value={`${formatDate(reservation.checkIn)} — ${formatDate(reservation.checkOut)}`} />
                  <Field label={t('reservations.nights')} value={String(reservation.nights)} />
                  <Field label={t('reservations.adults')} value={String(reservation.guests.adults)} />
                  <Field label={t('reservations.children')} value={String(reservation.guests.children)} />
                </dl>
              </CardContent>
            </Card>

            <Card className="py-5 gap-0">
              <CardContent className="px-5 space-y-3">
                <h2 className="text-sm font-semibold text-foreground">{t('reservations.invoice')}</h2>
                <div className="space-y-1.5 text-sm">
                  {reservation.nightlyPrices.map((n) => (
                    <div key={n.date} className="flex items-center justify-between text-muted-foreground">
                      <span>{formatDate(n.date)}</span>
                      <span>{reservation.currency} {n.price}</span>
                    </div>
                  ))}
                </div>
                <div className="border-t pt-3 space-y-1.5 text-sm">
                  <InvoiceRow label={t('reservations.subtotal')} value={reservation.subtotal} currency={reservation.currency} />
                  <InvoiceRow label={t('reservations.taxes')} value={reservation.taxes} currency={reservation.currency} />
                  <InvoiceRow label={t('reservations.fees')} value={reservation.fees} currency={reservation.currency} />
                  <InvoiceRow label={t('reservations.discount')} value={-reservation.discount} currency={reservation.currency} />
                  <div className="flex items-center justify-between text-base font-semibold text-foreground pt-1.5 border-t">
                    <span>{t('reservations.total')}</span>
                    <span>{reservation.currency} {reservation.total}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {reservation.customerNote && (
              <Card className="py-5 gap-0">
                <CardContent className="px-5">
                  <h2 className="text-sm font-semibold text-foreground mb-2">{t('reservations.customerNote')}</h2>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">{reservation.customerNote}</p>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="space-y-6">
            <Card className="py-5 gap-0">
              <CardContent className="px-5 space-y-1">
                <h2 className="text-sm font-semibold text-foreground mb-2">{t('reservations.guestDetails')}</h2>
                <p className="text-sm font-medium text-foreground">{guest?.name}</p>
                <p className="text-xs text-(--color-text-tertiary)">{guest?.contactEmail}</p>
              </CardContent>
            </Card>

            <Card className="py-5 gap-0">
              <CardContent className="px-5">
                <h2 className="text-sm font-semibold text-foreground mb-3">{t('reservations.timeline')}</h2>
                <ul className="space-y-3">
                  {reservation.events.map((event) => (
                    <li key={event._id} className="text-xs">
                      <p className="font-medium text-foreground">{eventLabel(event.eventType, t)}</p>
                      {event.message && <p className="text-(--color-text-tertiary)">{event.message}</p>}
                      <p className="text-(--color-text-faint) mt-0.5">{new Date(event.createdAt).toLocaleString()}</p>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {showApprove && reservation && (
        <ConfirmModal
          title={t('reservations.approveConfirmTitle')}
          message={t('reservations.approveConfirmMessage')}
          confirmLabel={t('reservations.approveConfirmLabel')}
          loadingLabel={t('common.saving')}
          onConfirm={async () => {
            await api.patch(`/reservations/${reservation._id}/approve`)
            toast.success(t('reservations.approveSuccess'))
            fetchReservation()
          }}
          onClose={() => setShowApprove(false)}
        />
      )}
      {showReject && reservation && (
        <ReservationActionModal
          title={t('reservations.rejectConfirmTitle')}
          subtitle={t('reservations.rejectConfirmMessage')}
          confirmLabel={t('reservations.rejectConfirmLabel')}
          danger
          onClose={() => setShowReject(false)}
          onConfirm={async (message) => {
            await api.patch(`/reservations/${reservation._id}/reject`, { message: message || undefined })
            toast.success(t('reservations.rejectSuccess'))
            fetchReservation()
          }}
        />
      )}
      {showCancel && reservation && (
        <ReservationActionModal
          title={t('reservations.cancelConfirmTitle')}
          subtitle={t('reservations.cancelConfirmMessage')}
          confirmLabel={t('reservations.cancelConfirmLabel')}
          danger
          onClose={() => setShowCancel(false)}
          onConfirm={async (message) => {
            await api.patch(`/reservations/${reservation._id}/cancel`, { message: message || undefined })
            toast.success(t('reservations.cancelSuccess'))
            fetchReservation()
          }}
        />
      )}
    </div>
  )
}

function eventLabel(eventType: string, t: ReturnType<typeof useLocale>['t']) {
  switch (eventType) {
    case 'created': return t('reservations.eventCreated')
    case 'approved': return t('reservations.eventApproved')
    case 'rejected': return t('reservations.eventRejected')
    case 'cancelled': return t('reservations.eventCancelled')
    default: return t('reservations.eventNoteAdded')
  }
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-(--color-text-tertiary)">{label}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{value}</p>
    </div>
  )
}

function InvoiceRow({ label, value, currency }: { label: string; value: number; currency: string }) {
  if (!value) return null
  return (
    <div className="flex items-center justify-between text-muted-foreground">
      <span>{label}</span>
      <span>{currency} {value}</span>
    </div>
  )
}
