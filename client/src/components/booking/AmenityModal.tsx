import { toast } from 'sonner'
import { useState } from 'react'
import { api } from '../../api/client'
import { Backdrop, ModalPanel, ModalHeader, ModalFooter, ErrorBanner, CancelButton, PrimaryButton } from '../ui/Modal'
import StatusToggle from '../ui/StatusToggle'
import TranslatedTitleTabs from '../ui/TranslatedTitleTabs'
import TranslatedTitleField from '../ui/TranslatedTitleField'
import { TextField } from '../ui/FormField'
import { useTranslatedTitleForm } from '../../hooks/useTranslatedTitleForm'
import { Label } from '@/components/ui/label'
import { useLocale } from '../../i18n/useLocale'
import type { LangKey } from '../../types/content'
import type { Amenity } from '../../types/booking'

export default function AmenityModal({
  applicationId,
  allowedLanguages,
  amenity,
  onClose,
  onSaved,
}: {
  applicationId: string
  allowedLanguages: LangKey[]
  amenity: Amenity | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useLocale()
  const isEdit = amenity !== null
  const {
    titles, activeLang, setActiveLang, active, setActive, updateTitle, buildTranslations,
  } = useTranslatedTitleForm({
    allowedLanguages,
    initialTranslations: amenity?.translations ?? [],
    initialActive: amenity?.status !== 'inactive',
  })
  const [icon, setIcon] = useState(amenity?.icon ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSave() {
    setError('')
    const translations = buildTranslations()
    if (translations.length === 0) {
      setError(t('validation.atLeastOneLanguageTitle'))
      return
    }
    setLoading(true)
    try {
      const payload = { translations, icon: icon.trim(), status: active ? 'active' : 'inactive' }
      if (amenity) {
        await api.put(`/amenities/${amenity._id}`, payload)
      } else {
        await api.post('/amenities', { application: applicationId, ...payload })
      }
      toast.success(isEdit ? t('amenities.toastUpdated') : t('amenities.toastCreated'))
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : (isEdit ? t('amenities.saveFailed') : t('amenities.createFailed')))
      setLoading(false)
    }
  }

  return (
    <Backdrop onClose={onClose}>
      <ModalPanel>
        <ModalHeader
          title={isEdit ? t('amenities.modalEditTitle') : t('amenities.modalCreateTitle')}
          subtitle={isEdit ? t('amenities.modalEditSubtitle') : t('amenities.modalCreateSubtitle')}
        />

        <TranslatedTitleTabs allowedLanguages={allowedLanguages} activeLang={activeLang} titles={titles} onSelect={setActiveLang} />

        <div className="px-6 py-5 space-y-4">
          {error && <ErrorBanner message={error} />}
          <TranslatedTitleField
            allowedLanguages={allowedLanguages}
            activeLang={activeLang}
            value={titles[activeLang] ?? ''}
            onChange={(v) => updateTitle(activeLang, v)}
            placeholder={t('amenities.titlePlaceholder')}
          />
          <TextField label={t('amenities.icon')} value={icon} onChange={setIcon} placeholder={t('amenities.iconPlaceholder')} dir="ltr" />
          <div>
            <Label className="block text-sm font-medium mb-1.5 text-muted-foreground">
              {t('common.status')}
            </Label>
            <div className="flex items-center gap-2">
              <StatusToggle
                checked={active}
                onToggle={() => setActive((v) => !v)}
                onLabel={t('common.activate')}
                offLabel={t('common.deactivate')}
              />
              <span className={`text-sm font-medium ${active ? 'text-(--color-success)' : 'text-muted-foreground'}`}>
                {active ? t('common.active') : t('common.inactive')}
              </span>
            </div>
          </div>
        </div>
        <ModalFooter>
          <CancelButton onClick={onClose} disabled={loading} />
          <PrimaryButton onClick={handleSave} disabled={loading}>
            {loading ? (isEdit ? t('common.saving') : t('common.creating')) : (isEdit ? t('common.saveChanges') : t('amenities.createAmenity'))}
          </PrimaryButton>
        </ModalFooter>
      </ModalPanel>
    </Backdrop>
  )
}
