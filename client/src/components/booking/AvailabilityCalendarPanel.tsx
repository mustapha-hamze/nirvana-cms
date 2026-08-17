import { useState, useEffect, useCallback } from 'react'
import { api } from '../../api/client'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { PlusIcon, TrashIcon } from '../icons'
import AdminTableActionButton from '../ui/AdminTableActionButton'
import ConfirmModal from '../ui/ConfirmModal'
import SkeletonTable from '../ui/SkeletonTable'
import AvailabilityBlockModal from './AvailabilityBlockModal'
import { todayISO, addDaysISO, formatDateLabel } from '../../utils/bookingDates'
import { useLocale } from '../../i18n/useLocale'
import type { AvailabilityBlock, AvailabilityCalendarDay, AvailabilityCalendarResponse, AvailabilityStatus, StayUnitType } from '../../types/booking'

const RANGE_DAYS = 27

const STATUS_CLASS: Record<AvailabilityStatus, string> = {
  available: 'bg-(--color-success-bg) text-(--color-success)',
  reserved: 'bg-accent text-accent-foreground',
  blocked: 'bg-(--color-danger-bg) text-(--color-danger)',
}

export default function AvailabilityCalendarPanel({
  applicationId,
  unitType,
  canManage,
}: {
  applicationId: string
  unitType: StayUnitType
  canManage: boolean
}) {
  const { t } = useLocale()
  const [startDate, setStartDate] = useState(todayISO())
  const [days, setDays] = useState<AvailabilityCalendarDay[]>([])
  const [blocks, setBlocks] = useState<AvailabilityBlock[]>([])
  const [loading, setLoading] = useState(true)
  const [showBlockModal, setShowBlockModal] = useState(false)
  const [deleteBlock, setDeleteBlockState] = useState<AvailabilityBlock | null>(null)
  const endDate = addDaysISO(startDate, RANGE_DAYS)

  const fetchCalendar = useCallback(async () => {
    setLoading(true)
    try {
      const [calendarData, blocksData] = await Promise.all([
        api.get<AvailabilityCalendarResponse>(
          `/availability-calendar?application=${applicationId}&unitType=${unitType._id}&startDate=${startDate}&endDate=${endDate}`,
        ),
        api.get<AvailabilityBlock[]>(
          `/availability-blocks?application=${applicationId}&unitType=${unitType._id}&startDate=${startDate}&endDate=${endDate}`,
        ),
      ])
      setDays(calendarData.days)
      setBlocks(blocksData)
    } finally {
      setLoading(false)
    }
  }, [applicationId, unitType._id, startDate, endDate])

  useEffect(() => { fetchCalendar() }, [fetchCalendar])

  return (
    <div>
      <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={startDate}
            onChange={(e) => e.target.value && setStartDate(e.target.value)}
            className="h-8 w-40"
          />
          <span className="text-xs text-(--color-text-tertiary)">— {formatDateLabel(endDate)}</span>
        </div>
        {canManage && (
          <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-xs gap-1.5" onClick={() => setShowBlockModal(true)}>
            <PlusIcon size={13} />
            {t('availabilityCalendar.createBlock')}
          </Button>
        )}
      </div>

      {loading ? (
        <SkeletonTable rows={3} />
      ) : (
        <>
          <div className="flex items-center gap-4 mb-3 text-xs text-(--color-text-tertiary)">
            <Legend colorClass={STATUS_CLASS.available} label={t('availabilityCalendar.statusAvailable')} />
            <Legend colorClass={STATUS_CLASS.reserved} label={t('availabilityCalendar.statusReserved')} />
            <Legend colorClass={STATUS_CLASS.blocked} label={t('availabilityCalendar.statusBlocked')} />
          </div>
          <div className="grid grid-cols-7 gap-1.5 mb-5">
            {days.map((day) => (
              <div
                key={day.date}
                title={`${day.date} — ${statusLabel(day.status, t)}`}
                className={cn('rounded-lg px-2 py-1.5 text-center text-[11px] font-medium', STATUS_CLASS[day.status])}
              >
                {day.date.slice(8)}
              </div>
            ))}
          </div>

          <p className="text-xs font-semibold uppercase tracking-wide mb-2 text-(--color-text-tertiary)">
            {t('availabilityCalendar.title')}
          </p>
          {blocks.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('availabilityCalendar.noBlocks')}</p>
          ) : (
            <ul className="rounded-xl border divide-y">
              {blocks.map((block) => (
                <li key={block._id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {formatDateLabel(block.startDate.slice(0, 10))} — {formatDateLabel(block.endDate.slice(0, 10))}
                    </p>
                    <p className="text-xs text-(--color-text-tertiary)">
                      {reasonLabel(block.reason, t)}
                      {block.notes ? ` · ${block.notes}` : ''}
                    </p>
                  </div>
                  {canManage && (
                    <AdminTableActionButton onClick={() => setDeleteBlockState(block)} title={t('common.delete')} variant="danger">
                      <TrashIcon size={13} />
                    </AdminTableActionButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {showBlockModal && (
        <AvailabilityBlockModal
          applicationId={applicationId}
          unitType={unitType}
          onClose={() => setShowBlockModal(false)}
          onSaved={fetchCalendar}
        />
      )}
      {deleteBlock && (
        <ConfirmModal
          title={t('availabilityCalendar.deleteConfirmTitle')}
          message={t('availabilityCalendar.deleteConfirmMessage')}
          confirmLabel={t('availabilityCalendar.deleteConfirmLabel')}
          loadingLabel={t('common.deleting')}
          onConfirm={() => api.delete(`/availability-blocks/${deleteBlock._id}`).then(fetchCalendar)}
          onClose={() => setDeleteBlockState(null)}
        />
      )}
    </div>
  )
}

function Legend({ colorClass, label }: { colorClass: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('h-3 w-3 rounded', colorClass)} />
      {label}
    </span>
  )
}

function statusLabel(status: AvailabilityStatus, t: ReturnType<typeof useLocale>['t']) {
  switch (status) {
    case 'available': return t('availabilityCalendar.statusAvailable')
    case 'blocked': return t('availabilityCalendar.statusBlocked')
    default: return t('availabilityCalendar.statusReserved')
  }
}

function reasonLabel(reason: AvailabilityBlock['reason'], t: ReturnType<typeof useLocale>['t']) {
  switch (reason) {
    case 'maintenance': return t('availabilityCalendar.reasonMaintenance')
    case 'owner_booking': return t('availabilityCalendar.reasonOwnerBooking')
    case 'seasonal_closure': return t('availabilityCalendar.reasonSeasonalClosure')
    default: return t('availabilityCalendar.reasonOther')
  }
}
