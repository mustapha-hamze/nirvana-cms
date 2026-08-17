import { toast } from 'sonner'
import { useState, useEffect, useCallback } from 'react'
import { api } from '../../api/client'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import SkeletonTable from '../ui/SkeletonTable'
import { todayISO, addDaysISO, formatDateLabel } from '../../utils/bookingDates'
import { useLocale } from '../../i18n/useLocale'
import type { RateCalendarDay, RateCalendarResponse, StayUnitType } from '../../types/booking'

const RANGE_DAYS = 14

type EditableRow = { price: string; minNights: string; maxNights: string }

export default function RateCalendarPanel({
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
  const [days, setDays] = useState<RateCalendarDay[]>([])
  const [edits, setEdits] = useState<Record<string, EditableRow>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const endDate = addDaysISO(startDate, RANGE_DAYS)

  const fetchRates = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<RateCalendarResponse>(
        `/rate-calendar?application=${applicationId}&unitType=${unitType._id}&startDate=${startDate}&endDate=${endDate}`,
      )
      setDays(data.days)
      setEdits({})
    } finally {
      setLoading(false)
    }
  }, [applicationId, unitType._id, startDate, endDate])

  useEffect(() => { fetchRates() }, [fetchRates])

  function rowValue(day: RateCalendarDay, field: keyof EditableRow): string {
    if (edits[day.date]?.[field] !== undefined) return edits[day.date][field]
    if (field === 'price') return String(day.price)
    const value = field === 'minNights' ? day.minNights : day.maxNights
    return value != null ? String(value) : ''
  }

  function updateRow(day: RateCalendarDay, field: keyof EditableRow, value: string) {
    setEdits((prev) => ({
      ...prev,
      [day.date]: {
        price: prev[day.date]?.price ?? String(day.price),
        minNights: prev[day.date]?.minNights ?? (day.minNights != null ? String(day.minNights) : ''),
        maxNights: prev[day.date]?.maxNights ?? (day.maxNights != null ? String(day.maxNights) : ''),
        [field]: value,
      },
    }))
  }

  async function handleSave() {
    const changedDates = Object.keys(edits)
    if (changedDates.length === 0) return
    setSaving(true)
    try {
      const dates = changedDates.map((date) => ({
        date,
        price: Number(edits[date].price),
        minNights: edits[date].minNights.trim() ? Number(edits[date].minNights) : null,
        maxNights: edits[date].maxNights.trim() ? Number(edits[date].maxNights) : null,
      }))
      await api.put('/rate-calendar', { application: applicationId, unitType: unitType._id, dates })
      toast.success(t('rateCalendar.ratesSaved'))
      fetchRates()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('rateCalendar.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const hasEdits = Object.keys(edits).length > 0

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
          <Button type="button" size="sm" className="h-7 px-3 text-xs" onClick={handleSave} disabled={!hasEdits || saving}>
            {saving ? t('common.saving') : t('rateCalendar.saveRates')}
          </Button>
        )}
      </div>

      {loading ? (
        <SkeletonTable rows={4} />
      ) : (
        <div className="rounded-xl border overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-(--color-text-tertiary)">
                <th className="text-start px-3 py-2 font-medium">{t('rateCalendar.date')}</th>
                <th className="text-start px-3 py-2 font-medium">{t('rateCalendar.price')}</th>
                <th className="text-start px-3 py-2 font-medium">{t('rateCalendar.minNights')}</th>
                <th className="text-start px-3 py-2 font-medium">{t('rateCalendar.maxNights')}</th>
                <th className="text-start px-3 py-2 font-medium">{t('rateCalendar.source')}</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date} className="border-b last:border-b-0">
                  <td className="px-3 py-1.5 whitespace-nowrap">{formatDateLabel(day.date)}</td>
                  <td className="px-3 py-1.5">
                    <Input
                      type="number"
                      disabled={!canManage}
                      value={rowValue(day, 'price')}
                      onChange={(e) => updateRow(day, 'price', e.target.value)}
                      className="h-7 w-24"
                      dir="ltr"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <Input
                      type="number"
                      disabled={!canManage}
                      value={rowValue(day, 'minNights')}
                      onChange={(e) => updateRow(day, 'minNights', e.target.value)}
                      className="h-7 w-20"
                      dir="ltr"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <Input
                      type="number"
                      disabled={!canManage}
                      value={rowValue(day, 'maxNights')}
                      onChange={(e) => updateRow(day, 'maxNights', e.target.value)}
                      className="h-7 w-20"
                      dir="ltr"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <Badge variant={day.isOverride ? 'accent' : 'neutral'} className="rounded-full text-[10px] font-semibold">
                      {t(day.isOverride ? sourceKey(day.source) : 'rateCalendar.sourceBase')}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-(--color-text-tertiary)">{t('rateCalendar.editHint')}</p>
    </div>
  )
}

function sourceKey(source: RateCalendarDay['source']) {
  switch (source) {
    case 'manual': return 'rateCalendar.sourceManual' as const
    case 'seasonal': return 'rateCalendar.sourceSeasonal' as const
    case 'promotion': return 'rateCalendar.sourcePromotion' as const
    default: return 'rateCalendar.sourceBase' as const
  }
}
