import { toast } from 'sonner'
import { useState, useEffect } from 'react'
import { api } from '../../api/client'
import { Backdrop, ModalPanel, ModalHeader, ModalFooter, ErrorBanner, CancelButton, PrimaryButton } from '../ui/Modal'
import StatusToggle from '../ui/StatusToggle'
import TranslatedTitleTabs from '../ui/TranslatedTitleTabs'
import { TextField, TextAreaField, SelectField } from '../ui/FormField'
import ImageUploadField from '../body/ImageUploadField'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { TrashIcon } from '../icons'
import { resolveMediaUrl } from '../../utils/mediaUrl'
import { getPreviewTitle } from '../../utils/translations'
import { useLocale } from '../../i18n/useLocale'
import type { LangKey } from '../../types/content'
import type { StayUnitType, Amenity, AccommodationType, InventoryMode } from '../../types/booking'
import { ACCOMMODATION_TYPES } from '../../types/booking'
import type { TranslationKey } from '../../i18n/types'

const TYPE_LABEL_KEYS: Record<AccommodationType, TranslationKey> = {
  room: 'stayUnitTypes.typeRoom',
  suite: 'stayUnitTypes.typeSuite',
  villa: 'stayUnitTypes.typeVilla',
  cabin: 'stayUnitTypes.typeCabin',
  tent: 'stayUnitTypes.typeTent',
  apartment: 'stayUnitTypes.typeApartment',
  other: 'stayUnitTypes.typeOther',
}

export default function StayUnitTypeModal({
  applicationId,
  propertyId,
  allowedLanguages,
  unitType,
  onClose,
  onSaved,
}: {
  applicationId: string
  propertyId: string
  allowedLanguages: LangKey[]
  unitType: StayUnitType | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useLocale()
  const isEdit = unitType !== null

  const [activeLang, setActiveLang] = useState<LangKey>(unitType?.translations[0]?.langKey ?? allowedLanguages[0])
  const [titles, setTitles] = useState<Partial<Record<LangKey, string>>>(() => {
    const initial: Partial<Record<LangKey, string>> = {}
    for (const tr of unitType?.translations ?? []) initial[tr.langKey] = tr.title
    return initial
  })
  const [descriptions, setDescriptions] = useState<Partial<Record<LangKey, string>>>(() => {
    const initial: Partial<Record<LangKey, string>> = {}
    for (const tr of unitType?.translations ?? []) initial[tr.langKey] = tr.description
    return initial
  })
  const [rules, setRules] = useState<Partial<Record<LangKey, string>>>(() => {
    const initial: Partial<Record<LangKey, string>> = {}
    for (const tr of unitType?.translations ?? []) initial[tr.langKey] = tr.rules
    return initial
  })

  const [type, setType] = useState<AccommodationType>(unitType?.type ?? 'room')
  const [inventoryMode, setInventoryMode] = useState<InventoryMode>(unitType?.inventoryMode ?? 'quantity')
  const [quantity, setQuantity] = useState(String(unitType?.quantity ?? 1))
  const [basePrice, setBasePrice] = useState(unitType ? String(unitType.basePrice) : '')
  const [currency, setCurrency] = useState(unitType?.currency ?? '')
  const [maxGuests, setMaxGuests] = useState(String(unitType?.maxGuests ?? 2))
  const [adults, setAdults] = useState(String(unitType?.adults ?? 1))
  const [children, setChildren] = useState(String(unitType?.children ?? 0))
  const [bedrooms, setBedrooms] = useState(String(unitType?.bedrooms ?? 1))
  const [bathrooms, setBathrooms] = useState(String(unitType?.bathrooms ?? 1))
  const [beds, setBeds] = useState(String(unitType?.beds ?? 1))
  const [sortOrder, setSortOrder] = useState(String(unitType?.sortOrder ?? 0))
  const [images, setImages] = useState<string[]>(unitType?.images ?? [])
  const [amenityIds, setAmenityIds] = useState<string[]>(
    (unitType?.amenities ?? []).map((a) => (typeof a === 'string' ? a : a._id)),
  )
  const [active, setActive] = useState(unitType?.status !== 'inactive')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [amenityOptions, setAmenityOptions] = useState<Amenity[]>([])
  useEffect(() => {
    api.get<Amenity[]>(`/amenities?application=${applicationId}&status=active`).then(setAmenityOptions)
  }, [applicationId])

  function toggleAmenity(id: string) {
    setAmenityIds((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]))
  }

  async function handleSave() {
    setError('')
    const translations = allowedLanguages
      .map((langKey) => ({
        langKey,
        title: (titles[langKey] ?? '').trim(),
        description: (descriptions[langKey] ?? '').trim(),
        rules: (rules[langKey] ?? '').trim(),
      }))
      .filter((tr) => tr.title)
    if (translations.length === 0) {
      setError(t('validation.atLeastOneLanguageTitle'))
      return
    }
    if (!currency.trim()) {
      setError(t('stayUnitTypes.currency') + ' ' + t('common.required').toLowerCase())
      return
    }
    if (!basePrice.trim() || Number(basePrice) < 0 || Number.isNaN(Number(basePrice))) {
      setError(t('stayUnitTypes.basePrice') + ' ' + t('common.required').toLowerCase())
      return
    }

    setLoading(true)
    try {
      const payload = {
        translations,
        type,
        inventoryMode,
        quantity: Number(quantity) || 0,
        basePrice: Number(basePrice),
        currency: currency.trim(),
        maxGuests: Number(maxGuests) || 1,
        adults: Number(adults) || 0,
        children: Number(children) || 0,
        bedrooms: Number(bedrooms) || 0,
        bathrooms: Number(bathrooms) || 0,
        beds: Number(beds) || 0,
        sortOrder: Number(sortOrder) || 0,
        images,
        amenities: amenityIds,
        status: active ? 'active' : 'inactive',
      }
      if (unitType) {
        await api.put(`/stay-unit-types/${unitType._id}`, payload)
      } else {
        await api.post('/stay-unit-types', { application: applicationId, property: propertyId, ...payload })
      }
      toast.success(isEdit ? t('stayUnitTypes.toastUpdated') : t('stayUnitTypes.toastCreated'))
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : (isEdit ? t('stayUnitTypes.saveFailed') : t('stayUnitTypes.createFailed')))
      setLoading(false)
    }
  }

  const dir = activeLang === 'fa' ? 'rtl' : 'ltr'

  return (
    <Backdrop onClose={onClose}>
      <ModalPanel maxWidth="max-w-xl">
        <ModalHeader
          title={isEdit ? t('stayUnitTypes.modalEditTitle') : t('stayUnitTypes.modalCreateTitle')}
          subtitle={isEdit ? t('stayUnitTypes.modalEditSubtitle') : t('stayUnitTypes.modalCreateSubtitle')}
        />

        <TranslatedTitleTabs allowedLanguages={allowedLanguages} activeLang={activeLang} titles={titles} onSelect={setActiveLang} />

        <div className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto">
          {error && <ErrorBanner message={error} />}

          <TextField
            label={allowedLanguages.length > 1 ? `${t('table.title')} (${activeLang})` : t('table.title')}
            required
            value={titles[activeLang] ?? ''}
            onChange={(v) => setTitles((prev) => ({ ...prev, [activeLang]: v }))}
            placeholder={t('stayUnitTypes.titlePlaceholder')}
            dir={dir}
          />
          <TextAreaField
            label={t('common.description')}
            value={descriptions[activeLang] ?? ''}
            onChange={(v) => setDescriptions((prev) => ({ ...prev, [activeLang]: v }))}
            placeholder={t('stayUnitTypes.descriptionPlaceholder')}
            dir={dir}
          />
          <TextAreaField
            label={t('stayUnitTypes.rules')}
            value={rules[activeLang] ?? ''}
            onChange={(v) => setRules((prev) => ({ ...prev, [activeLang]: v }))}
            placeholder={t('stayUnitTypes.rulesPlaceholder')}
            dir={dir}
          />

          <div className="grid grid-cols-2 gap-3">
            <SelectField<AccommodationType>
              label={t('stayUnitTypes.type')}
              value={type}
              onChange={setType}
              options={ACCOMMODATION_TYPES.map((v) => ({ value: v, label: t(TYPE_LABEL_KEYS[v]) }))}
            />
            <SelectField<InventoryMode>
              label={t('stayUnitTypes.inventoryMode')}
              value={inventoryMode}
              onChange={setInventoryMode}
              options={[
                { value: 'quantity', label: t('stayUnitTypes.inventoryModeQuantity') },
                { value: 'physical_units', label: t('stayUnitTypes.inventoryModePhysicalUnits') },
              ]}
            />
          </div>

          {inventoryMode === 'quantity' && (
            <TextField label={t('stayUnitTypes.quantity')} type="number" value={quantity} onChange={setQuantity} dir="ltr" />
          )}

          <div className="grid grid-cols-2 gap-3">
            <TextField label={t('stayUnitTypes.basePrice')} required type="number" value={basePrice} onChange={setBasePrice} dir="ltr" />
            <TextField label={t('stayUnitTypes.currency')} required value={currency} onChange={setCurrency} placeholder={t('properties.currencyPlaceholder')} dir="ltr" />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <TextField label={t('stayUnitTypes.maxGuests')} type="number" value={maxGuests} onChange={setMaxGuests} dir="ltr" />
            <TextField label={t('stayUnitTypes.adults')} type="number" value={adults} onChange={setAdults} dir="ltr" />
            <TextField label={t('stayUnitTypes.children')} type="number" value={children} onChange={setChildren} dir="ltr" />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <TextField label={t('stayUnitTypes.bedrooms')} type="number" value={bedrooms} onChange={setBedrooms} dir="ltr" />
            <TextField label={t('stayUnitTypes.bathrooms')} type="number" value={bathrooms} onChange={setBathrooms} dir="ltr" />
            <TextField label={t('stayUnitTypes.beds')} type="number" value={beds} onChange={setBeds} dir="ltr" />
          </div>

          <TextField label={t('stayUnitTypes.sortOrder')} type="number" value={sortOrder} onChange={setSortOrder} dir="ltr" />

          <div>
            <Label className="mb-1.5 text-sm font-medium text-muted-foreground">{t('stayUnitTypes.images')}</Label>
            {images.length > 0 && (
              <div className="grid grid-cols-4 gap-2 mb-2">
                {images.map((img, i) => (
                  <div key={`${img}-${i}`} className="relative aspect-square rounded-lg overflow-hidden border">
                    <img src={resolveMediaUrl('images', 'stayUnitType', img)} alt="" className="w-full h-full object-cover" />
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon-xs"
                      className="absolute top-1 end-1 h-6 w-6"
                      onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    >
                      <TrashIcon size={12} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <ImageUploadField
              applicationId={applicationId}
              url=""
              onUploaded={(url) => setImages((prev) => [...prev, url])}
              domain="stayUnitType"
              label={t('stayUnitTypes.images')}
            />
          </div>

          {amenityOptions.length > 0 && (
            <div>
              <Label className="mb-1.5 text-sm font-medium text-muted-foreground">{t('stayUnitTypes.amenities')}</Label>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {amenityOptions.map((a) => (
                  <label key={a._id} className="flex items-center gap-2 text-sm text-foreground">
                    <Checkbox checked={amenityIds.includes(a._id)} onCheckedChange={() => toggleAmenity(a._id)} />
                    {getPreviewTitle(a.translations)}
                  </label>
                ))}
              </div>
            </div>
          )}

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
            {loading ? (isEdit ? t('common.saving') : t('common.creating')) : (isEdit ? t('common.saveChanges') : t('stayUnitTypes.createUnitType'))}
          </PrimaryButton>
        </ModalFooter>
      </ModalPanel>
    </Backdrop>
  )
}
