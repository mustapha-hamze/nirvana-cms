import { toast } from 'sonner'
import { useState } from 'react'
import { api } from '../../api/client'
import { Backdrop, ModalPanel, ModalHeader, ModalFooter, ErrorBanner, CancelButton, PrimaryButton } from '../ui/Modal'
import { TextField, TextAreaField, SelectField } from '../ui/FormField'
import { useLocale } from '../../i18n/useLocale'
import type { StayUnit, UnitStatus } from '../../types/booking'

export default function StayUnitModal({
  applicationId,
  unitTypeId,
  unit,
  onClose,
  onSaved,
}: {
  applicationId: string
  unitTypeId: string
  unit: StayUnit | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useLocale()
  const isEdit = unit !== null
  const [code, setCode] = useState(unit?.code ?? '')
  const [name, setName] = useState(unit?.name ?? '')
  const [status, setStatus] = useState<UnitStatus>(unit?.status ?? 'active')
  const [notes, setNotes] = useState(unit?.notes ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSave() {
    setError('')
    if (!code.trim()) {
      setError(t('stayUnits.code') + ' ' + t('common.required').toLowerCase())
      return
    }
    setLoading(true)
    try {
      const payload = { code: code.trim(), name: name.trim(), status, notes: notes.trim() }
      if (unit) {
        await api.put(`/stay-units/${unit._id}`, payload)
      } else {
        await api.post('/stay-units', { application: applicationId, unitType: unitTypeId, ...payload })
      }
      toast.success(isEdit ? t('stayUnits.toastUpdated') : t('stayUnits.toastCreated'))
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : (isEdit ? t('stayUnits.saveFailed') : t('stayUnits.createFailed')))
      setLoading(false)
    }
  }

  return (
    <Backdrop onClose={onClose}>
      <ModalPanel>
        <ModalHeader
          title={isEdit ? t('stayUnits.modalEditTitle') : t('stayUnits.modalCreateTitle')}
          subtitle={isEdit ? t('stayUnits.modalEditSubtitle') : t('stayUnits.modalCreateSubtitle')}
        />
        <div className="px-6 py-5 space-y-4">
          {error && <ErrorBanner message={error} />}
          <TextField label={t('stayUnits.code')} required value={code} onChange={setCode} placeholder={t('stayUnits.codePlaceholder')} dir="ltr" />
          <TextField label={t('stayUnits.name')} value={name} onChange={setName} placeholder={t('stayUnits.namePlaceholder')} dir="ltr" />
          <SelectField<UnitStatus>
            label={t('common.status')}
            value={status}
            onChange={setStatus}
            options={[
              { value: 'active', label: t('stayUnits.statusActive') },
              { value: 'maintenance', label: t('stayUnits.statusMaintenance') },
              { value: 'inactive', label: t('stayUnits.statusInactive') },
            ]}
          />
          <TextAreaField label={t('stayUnits.notes')} value={notes} onChange={setNotes} placeholder={t('stayUnits.notesPlaceholder')} dir="ltr" />
        </div>
        <ModalFooter>
          <CancelButton onClick={onClose} disabled={loading} />
          <PrimaryButton onClick={handleSave} disabled={loading}>
            {loading ? (isEdit ? t('common.saving') : t('common.creating')) : (isEdit ? t('common.saveChanges') : t('stayUnits.createUnit'))}
          </PrimaryButton>
        </ModalFooter>
      </ModalPanel>
    </Backdrop>
  )
}
