import { toast } from 'sonner'
import { useState } from 'react'
import { api } from '../../api/client'
import { Backdrop, ModalPanel, ModalHeader, ModalFooter, ErrorBanner, CancelButton, PrimaryButton } from '../ui/Modal'
import StatusToggle from '../ui/StatusToggle'
import TranslatedTitleTabs from '../ui/TranslatedTitleTabs'
import { TextField, TextAreaField } from '../ui/FormField'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useLocale } from '../../i18n/useLocale'
import type { LangKey } from '../../types/content'
import type { AccommodationProperty } from '../../types/booking'

export default function PropertyModal({
  applicationId,
  property,
  allowedLanguages,
  onClose,
  onSaved,
}: {
  applicationId: string
  property: AccommodationProperty | null
  allowedLanguages: LangKey[]
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useLocale()
  const isEdit = property !== null

  const [activeLang, setActiveLang] = useState<LangKey>(property?.translations[0]?.langKey ?? allowedLanguages[0])
  const [titles, setTitles] = useState<Partial<Record<LangKey, string>>>(() => {
    const initial: Partial<Record<LangKey, string>> = {}
    for (const tr of property?.translations ?? []) initial[tr.langKey] = tr.title
    return initial
  })
  const [descriptions, setDescriptions] = useState<Partial<Record<LangKey, string>>>(() => {
    const initial: Partial<Record<LangKey, string>> = {}
    for (const tr of property?.translations ?? []) initial[tr.langKey] = tr.description
    return initial
  })
  const [houseRules, setHouseRules] = useState<Partial<Record<LangKey, string>>>(() => {
    const initial: Partial<Record<LangKey, string>> = {}
    for (const tr of property?.translations ?? []) initial[tr.langKey] = tr.houseRules
    return initial
  })
  const [cancellationPolicies, setCancellationPolicies] = useState<Partial<Record<LangKey, string>>>(() => {
    const initial: Partial<Record<LangKey, string>> = {}
    for (const tr of property?.translations ?? []) initial[tr.langKey] = tr.cancellationPolicy
    return initial
  })

  const [currency, setCurrency] = useState(property?.currency ?? '')
  const [checkInTime, setCheckInTime] = useState(property?.checkInTime ?? '14:00')
  const [checkOutTime, setCheckOutTime] = useState(property?.checkOutTime ?? '11:00')
  const [line1, setLine1] = useState(property?.address.line1 ?? '')
  const [line2, setLine2] = useState(property?.address.line2 ?? '')
  const [city, setCity] = useState(property?.address.city ?? '')
  const [state, setState] = useState(property?.address.state ?? '')
  const [country, setCountry] = useState(property?.address.country ?? '')
  const [postalCode, setPostalCode] = useState(property?.address.postalCode ?? '')
  const [lat, setLat] = useState(property?.location.lat != null ? String(property.location.lat) : '')
  const [lng, setLng] = useState(property?.location.lng != null ? String(property.location.lng) : '')
  const [autoApprove, setAutoApprove] = useState(property?.settings.autoApprove ?? false)
  const [minAdvanceNoticeHours, setMinAdvanceNoticeHours] = useState(String(property?.settings.minAdvanceNoticeHours ?? 0))
  const [active, setActive] = useState(property?.status !== 'inactive')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  function buildTranslations() {
    return allowedLanguages
      .map((langKey) => ({
        langKey,
        title: (titles[langKey] ?? '').trim(),
        description: (descriptions[langKey] ?? '').trim(),
        houseRules: (houseRules[langKey] ?? '').trim(),
        cancellationPolicy: (cancellationPolicies[langKey] ?? '').trim(),
      }))
      .filter((tr) => tr.title)
  }

  async function handleSave() {
    setError('')
    const translations = buildTranslations()
    if (translations.length === 0) {
      setError(t('validation.atLeastOneLanguageTitle'))
      return
    }
    if (!currency.trim()) {
      setError(t('properties.currency') + ' ' + t('common.required').toLowerCase())
      return
    }

    setLoading(true)
    try {
      const payload = {
        translations,
        currency: currency.trim(),
        checkInTime,
        checkOutTime,
        address: { line1, line2, city, state, country, postalCode },
        location: { lat: lat.trim() ? Number(lat) : null, lng: lng.trim() ? Number(lng) : null },
        settings: { autoApprove, minAdvanceNoticeHours: Number(minAdvanceNoticeHours) || 0 },
        status: active ? 'active' : 'inactive',
      }
      if (property) {
        await api.put(`/accommodation-properties/${property._id}`, payload)
      } else {
        await api.post('/accommodation-properties', { application: applicationId, ...payload })
      }
      toast.success(isEdit ? t('properties.toastUpdated') : t('properties.toastCreated'))
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : (isEdit ? t('properties.saveFailed') : t('properties.createFailed')))
      setLoading(false)
    }
  }

  const dir = activeLang === 'fa' ? 'rtl' : 'ltr'

  return (
    <Backdrop onClose={onClose}>
      <ModalPanel maxWidth="max-w-xl">
        <ModalHeader
          title={isEdit ? t('properties.modalEditTitle') : t('properties.modalCreateTitle')}
          subtitle={isEdit ? t('properties.modalEditSubtitle') : t('properties.modalCreateSubtitle')}
        />

        <TranslatedTitleTabs allowedLanguages={allowedLanguages} activeLang={activeLang} titles={titles} onSelect={setActiveLang} />

        <div className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto">
          {error && <ErrorBanner message={error} />}

          <TextField
            label={allowedLanguages.length > 1 ? `${t('table.title')} (${activeLang})` : t('table.title')}
            required
            value={titles[activeLang] ?? ''}
            onChange={(v) => setTitles((prev) => ({ ...prev, [activeLang]: v }))}
            placeholder={t('properties.titlePlaceholder')}
            dir={dir}
          />
          <TextAreaField
            label={t('common.description')}
            value={descriptions[activeLang] ?? ''}
            onChange={(v) => setDescriptions((prev) => ({ ...prev, [activeLang]: v }))}
            placeholder={t('properties.descriptionPlaceholder')}
            dir={dir}
          />
          <TextAreaField
            label={t('properties.houseRules')}
            value={houseRules[activeLang] ?? ''}
            onChange={(v) => setHouseRules((prev) => ({ ...prev, [activeLang]: v }))}
            placeholder={t('properties.houseRulesPlaceholder')}
            dir={dir}
          />
          <TextAreaField
            label={t('properties.cancellationPolicy')}
            value={cancellationPolicies[activeLang] ?? ''}
            onChange={(v) => setCancellationPolicies((prev) => ({ ...prev, [activeLang]: v }))}
            placeholder={t('properties.cancellationPolicyPlaceholder')}
            dir={dir}
          />

          <div className="grid grid-cols-3 gap-3">
            <TextField label={t('properties.currency')} required value={currency} onChange={setCurrency} placeholder={t('properties.currencyPlaceholder')} dir="ltr" />
            <TextField label={t('properties.checkInTime')} type="time" value={checkInTime} onChange={setCheckInTime} dir="ltr" />
            <TextField label={t('properties.checkOutTime')} type="time" value={checkOutTime} onChange={setCheckOutTime} dir="ltr" />
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2 text-(--color-text-tertiary)">{t('properties.address')}</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <TextField label={t('properties.addressLine1')} value={line1} onChange={setLine1} dir={dir} />
                <TextField label={t('properties.addressLine2')} value={line2} onChange={setLine2} dir={dir} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <TextField label={t('properties.city')} value={city} onChange={setCity} dir={dir} />
                <TextField label={t('properties.state')} value={state} onChange={setState} dir={dir} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <TextField label={t('properties.country')} value={country} onChange={setCountry} dir={dir} />
                <TextField label={t('properties.postalCode')} value={postalCode} onChange={setPostalCode} dir="ltr" />
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2 text-(--color-text-tertiary)">{t('properties.location')}</p>
            <div className="grid grid-cols-2 gap-3">
              <TextField label={t('properties.latitude')} type="number" value={lat} onChange={setLat} dir="ltr" />
              <TextField label={t('properties.longitude')} type="number" value={lng} onChange={setLng} dir="ltr" />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2 text-(--color-text-tertiary)">{t('properties.settingsTitle')}</p>
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox checked={autoApprove} onCheckedChange={(v) => setAutoApprove(v === true)} />
                {t('properties.autoApprove')}
              </label>
              <TextField label={t('properties.minAdvanceNoticeHours')} type="number" value={minAdvanceNoticeHours} onChange={setMinAdvanceNoticeHours} dir="ltr" />
            </div>
          </div>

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
            {loading ? (isEdit ? t('common.saving') : t('common.creating')) : (isEdit ? t('common.saveChanges') : t('properties.createProperty'))}
          </PrimaryButton>
        </ModalFooter>
      </ModalPanel>
    </Backdrop>
  )
}
