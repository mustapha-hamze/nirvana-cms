import { toast } from 'sonner'
import { useState, useEffect } from 'react'
import { api } from '../../api/client'
import { Backdrop, ModalPanel, ModalHeader, ModalFooter, ErrorBanner, CancelButton, PrimaryButton } from '../ui/Modal'
import { TextField, TextAreaField, SelectField } from '../ui/FormField'
import { useLocale } from '../../i18n/useLocale'
import type { AvailabilityBlockReason, StayUnit, StayUnitType } from '../../types/booking'

const WHOLE_TYPE_VALUE = ''

export default function AvailabilityBlockModal({
  applicationId,
  unitType,
  onClose,
  onSaved,
}: {
  applicationId: string
  unitType: StayUnitType
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useLocale()
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [reason, setReason] = useState<AvailabilityBlockReason>('maintenance')
  const [notes, setNotes] = useState('')
  const [stayUnitId, setStayUnitId] = useState(WHOLE_TYPE_VALUE)
  const [units, setUnits] = useState<StayUnit[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (unitType.inventoryMode !== 'physical_units') return
    api.get<StayUnit[]>(`/stay-units?application=${applicationId}&unitType=${unitType._id}`).then(setUnits)
  }, [applicationId, unitType._id, unitType.inventoryMode])

  async function handleSave() {
    setError('')
    if (!startDate || !endDate) {
      setError(`${t('availabilityCalendar.startDate')} / ${t('availabilityCalendar.endDate')} ${t('common.required').toLowerCase()}`)
      return
    }
    setLoading(true)
    try {
      await api.post('/availability-blocks', {
        application: applicationId,
        unitType: unitType._id,
        stayUnit: stayUnitId || null,
        startDate,
        endDate,
        reason,
        notes: notes.trim(),
      })
      toast.success(t('availabilityCalendar.toastCreated'))
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('availabilityCalendar.createFailed'))
      setLoading(false)
    }
  }

  return (
    <Backdrop onClose={onClose}>
      <ModalPanel>
        <ModalHeader title={t('availabilityCalendar.modalCreateTitle')} subtitle={t('availabilityCalendar.modalCreateSubtitle')} />
        <div className="px-6 py-5 space-y-4">
          {error && <ErrorBanner message={error} />}
          <div className="grid grid-cols-2 gap-3">
            <TextField label={t('availabilityCalendar.startDate')} required type="date" value={startDate} onChange={setStartDate} dir="ltr" />
            <TextField label={t('availabilityCalendar.endDate')} required type="date" value={endDate} onChange={setEndDate} dir="ltr" />
          </div>
          <SelectField<AvailabilityBlockReason>
            label={t('availabilityCalendar.reason')}
            value={reason}
            onChange={setReason}
            options={[
              { value: 'maintenance', label: t('availabilityCalendar.reasonMaintenance') },
              { value: 'owner_booking', label: t('availabilityCalendar.reasonOwnerBooking') },
              { value: 'seasonal_closure', label: t('availabilityCalendar.reasonSeasonalClosure') },
              { value: 'other', label: t('availabilityCalendar.reasonOther') },
            ]}
          />
          {unitType.inventoryMode === 'physical_units' && units.length > 0 && (
            <SelectField<string>
              label={t('availabilityCalendar.unit')}
              value={stayUnitId}
              onChange={setStayUnitId}
              options={[
                { value: WHOLE_TYPE_VALUE, label: t('availabilityCalendar.wholeType') },
                ...units.map((u) => ({ value: u._id, label: u.name ? `${u.code} — ${u.name}` : u.code })),
              ]}
            />
          )}
          <TextAreaField label={t('availabilityCalendar.notes')} value={notes} onChange={setNotes} placeholder={t('availabilityCalendar.notesPlaceholder')} dir="ltr" />
        </div>
        <ModalFooter>
          <CancelButton onClick={onClose} disabled={loading} />
          <PrimaryButton onClick={handleSave} disabled={loading}>
            {loading ? t('common.creating') : t('availabilityCalendar.createBlock')}
          </PrimaryButton>
        </ModalFooter>
      </ModalPanel>
    </Backdrop>
  )
}
