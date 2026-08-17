import { Badge } from '@/components/ui/badge'
import { useLocale } from '../../i18n/useLocale'
import type { ReservationStatus } from '../../types/booking'

const VARIANT_BY_STATUS: Record<ReservationStatus, 'info' | 'success' | 'destructive' | 'neutral'> = {
  pending_approval: 'info',
  approved: 'success',
  rejected: 'destructive',
  cancelled: 'neutral',
  expired: 'neutral',
}

const LABEL_KEY_BY_STATUS = {
  pending_approval: 'reservations.statusPendingApproval',
  approved: 'reservations.statusApproved',
  rejected: 'reservations.statusRejected',
  cancelled: 'reservations.statusCancelled',
  expired: 'reservations.statusExpired',
} as const

export default function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  const { t } = useLocale()
  return (
    <Badge variant={VARIANT_BY_STATUS[status]} className="rounded-full text-[11px] font-semibold">
      {t(LABEL_KEY_BY_STATUS[status])}
    </Badge>
  )
}
