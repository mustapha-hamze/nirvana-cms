import { useState } from 'react'
import { Backdrop, ModalPanel, ModalHeader, ModalFooter, ErrorBanner, CancelButton, PrimaryButton } from '../ui/Modal'
import { TextAreaField } from '../ui/FormField'
import { useLocale } from '../../i18n/useLocale'

// Shared by reject/cancel — both accept an optional message that's recorded
// as the reservation's adminNote and the audit event's message. Approve
// doesn't need this (see ReservationDetail's plain ConfirmModal for that).
export default function ReservationActionModal({
  title,
  subtitle,
  confirmLabel,
  danger,
  onClose,
  onConfirm,
}: {
  title: string
  subtitle: string
  confirmLabel: string
  danger?: boolean
  onClose: () => void
  onConfirm: (message: string) => Promise<void>
}) {
  const { t } = useLocale()
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleConfirm() {
    setError('')
    setLoading(true)
    try {
      await onConfirm(message.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('reservations.actionFailed'))
      setLoading(false)
    }
  }

  return (
    <Backdrop onClose={onClose}>
      <ModalPanel>
        <ModalHeader title={title} subtitle={subtitle} />
        <div className="px-6 py-5 space-y-4">
          {error && <ErrorBanner message={error} />}
          <TextAreaField label={t('reservations.adminNote')} value={message} onChange={setMessage} placeholder={t('reservations.adminNotePlaceholder')} dir="ltr" />
        </div>
        <ModalFooter>
          <CancelButton onClick={onClose} disabled={loading} />
          <PrimaryButton onClick={handleConfirm} disabled={loading} danger={danger}>
            {loading ? t('common.saving') : confirmLabel}
          </PrimaryButton>
        </ModalFooter>
      </ModalPanel>
    </Backdrop>
  )
}
