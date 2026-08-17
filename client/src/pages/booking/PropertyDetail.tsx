import { useState, useEffect, useCallback } from 'react'
import { useOutletContext, useParams, Link } from 'react-router-dom'
import { api } from '../../api/client'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { BackIcon, HomeIcon, PlusIcon, EditIcon, TrashIcon } from '../../components/icons'
import PropertyModal from '../../components/booking/PropertyModal'
import StayUnitTypeModal from '../../components/booking/StayUnitTypeModal'
import UnitTypeUnitsPanel from '../../components/booking/UnitTypeUnitsPanel'
import RateCalendarPanel from '../../components/booking/RateCalendarPanel'
import AvailabilityCalendarPanel from '../../components/booking/AvailabilityCalendarPanel'
import EmptyState from '../../components/ui/EmptyState'
import SkeletonTable from '../../components/ui/SkeletonTable'
import StatusBadge from '../../components/ui/StatusBadge'
import ConfirmModal from '../../components/ui/ConfirmModal'
import AdminTableActionButton from '../../components/ui/AdminTableActionButton'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { resolveMediaUrl } from '../../utils/mediaUrl'
import { getPreviewTitle } from '../../utils/translations'
import { useAppSelector } from '../../store/hooks'
import { selectUser } from '../../store/authSlice'
import { isAppAdmin } from '../../utils/permissions'
import { LANGUAGE_VALUES } from '../../types/content'
import type { AccommodationProperty, StayUnitType, Amenity, AccommodationType } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'
import type { TranslationKey } from '../../i18n/types'

type DetailTab = 'overview' | 'units' | 'rates' | 'availability'

const TYPE_LABEL_KEYS: Record<AccommodationType, TranslationKey> = {
  room: 'stayUnitTypes.typeRoom',
  suite: 'stayUnitTypes.typeSuite',
  villa: 'stayUnitTypes.typeVilla',
  cabin: 'stayUnitTypes.typeCabin',
  tent: 'stayUnitTypes.typeTent',
  apartment: 'stayUnitTypes.typeApartment',
  other: 'stayUnitTypes.typeOther',
}

export default function PropertyDetail() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { propertyId } = useParams<{ propertyId: string }>()
  const { t } = useLocale()
  const user = useAppSelector(selectUser)
  const canManage = !!app && isAppAdmin(user, app._id)

  const [property, setProperty] = useState<AccommodationProperty | null>(null)
  const [unitTypes, setUnitTypes] = useState<StayUnitType[]>([])
  const [loadingUnitTypes, setLoadingUnitTypes] = useState(true)
  const [selectedUnitTypeId, setSelectedUnitTypeId] = useState<string | null>(null)
  const [selectedUnitType, setSelectedUnitType] = useState<StayUnitType | null>(null)
  const [tab, setTab] = useState<DetailTab>('overview')

  const [editProperty, setEditProperty] = useState(false)
  const [showCreateUnitType, setShowCreateUnitType] = useState(false)
  const [editUnitType, setEditUnitType] = useState<StayUnitType | null>(null)
  const [deleteUnitType, setDeleteUnitTypeState] = useState<StayUnitType | null>(null)

  const fetchProperty = useCallback(async () => {
    if (!propertyId) return
    setProperty(await api.get<AccommodationProperty>(`/accommodation-properties/${propertyId}`))
  }, [propertyId])

  const fetchUnitTypes = useCallback(async () => {
    if (!app || !propertyId) return
    setLoadingUnitTypes(true)
    try {
      const data = await api.get<StayUnitType[]>(`/stay-unit-types?application=${app._id}&property=${propertyId}`)
      setUnitTypes(data)
      setSelectedUnitTypeId((current) => (current && data.some((u) => u._id === current) ? current : (data[0]?._id ?? null)))
    } finally {
      setLoadingUnitTypes(false)
    }
  }, [app, propertyId])

  const fetchSelectedUnitType = useCallback(async () => {
    if (!selectedUnitTypeId) { setSelectedUnitType(null); return }
    setSelectedUnitType(await api.get<StayUnitType>(`/stay-unit-types/${selectedUnitTypeId}`))
  }, [selectedUnitTypeId])

  useEffect(() => { fetchProperty() }, [fetchProperty])
  useEffect(() => { fetchUnitTypes() }, [fetchUnitTypes])
  useEffect(() => { fetchSelectedUnitType(); setTab('overview') }, [fetchSelectedUnitType])

  return (
    <div className="mx-10 my-10">
      <div className="flex items-center gap-3 mb-1">
        <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground">
          <Link to={app ? `/applications/${app._id}/booking/properties` : '#'} title={t('common.back')}>
            <BackIcon size={16} />
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {property ? getPreviewTitle(property.translations) : '…'}
        </h1>
        {property && <StatusBadge active={property.status === 'active'} />}
        {property && canManage && (
          <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 text-xs gap-1.5" onClick={() => setEditProperty(true)}>
            <EditIcon size={13} />
            {t('common.edit')}
          </Button>
        )}
      </div>
      <p className="mb-8 ms-11 text-sm text-muted-foreground">{property?.slug}</p>

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6 items-start">
        {/* Unit types */}
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <span className="text-sm font-semibold text-foreground">{t('stayUnitTypes.title')}</span>
            {canManage && (
              <Button type="button" size="icon-xs" variant="ghost" onClick={() => setShowCreateUnitType(true)} title={t('stayUnitTypes.createUnitType')}>
                <PlusIcon size={14} />
              </Button>
            )}
          </div>
          {loadingUnitTypes ? (
            <div className="p-3"><SkeletonTable rows={3} /></div>
          ) : unitTypes.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              {t('stayUnitTypes.noUnitTypesDescription')}
            </div>
          ) : (
            <ul>
              {unitTypes.map((unitType) => (
                <li key={unitType._id}>
                  <div
                    className={cn(
                      'w-full flex items-center justify-between gap-2 ps-4 pe-2 py-2.5 text-sm border-b last:border-b-0',
                      selectedUnitTypeId === unitType._id ? 'bg-accent text-accent-foreground' : 'hover:bg-(--color-hover-bg-subtle)',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedUnitTypeId(unitType._id)}
                      className="flex-1 min-w-0 flex items-center gap-2 text-start"
                    >
                      <span className="truncate">{getPreviewTitle(unitType.translations)}</span>
                      {unitType.status === 'inactive' && <StatusBadge active={false} />}
                    </button>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-(--color-text-tertiary)">
                        {unitType.currency} {unitType.basePrice}
                      </span>
                      {canManage && (
                        <span className="flex items-center gap-0.5">
                          <AdminTableActionButton onClick={() => setEditUnitType(unitType)} title={t('common.edit')} variant="accent">
                            <EditIcon size={13} />
                          </AdminTableActionButton>
                          <AdminTableActionButton onClick={() => setDeleteUnitTypeState(unitType)} title={t('common.delete')} variant="danger">
                            <TrashIcon size={13} />
                          </AdminTableActionButton>
                        </span>
                      )}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Selected unit type */}
        <div className="rounded-2xl border bg-card overflow-hidden">
          {!selectedUnitType ? (
            <EmptyState
              icon={<HomeIcon size={28} />}
              title={t('stayUnitTypes.noUnitTypesTitle')}
              description={unitTypes.length === 0 ? t('stayUnitTypes.noUnitTypesDescription') : t('stayUnitTypes.selectUnitTypeHint')}
            />
          ) : (
            <>
              <div className="px-4 pt-3 border-b">
                <div className="flex items-center justify-between pb-2">
                  <span className="text-sm font-semibold text-foreground">{getPreviewTitle(selectedUnitType.translations)}</span>
                  <StatusBadge active={selectedUnitType.status === 'active'} />
                </div>
                <Tabs value={tab} onValueChange={(v) => setTab(v as DetailTab)}>
                  <TabsList variant="line" className="h-auto gap-1 bg-transparent p-0">
                    <TabsTrigger value="overview" className="px-3 py-2 after:bg-primary">{t('stayUnitTypes.tabOverview')}</TabsTrigger>
                    <TabsTrigger value="units" className="px-3 py-2 after:bg-primary">{t('stayUnitTypes.tabUnits')}</TabsTrigger>
                    <TabsTrigger value="rates" className="px-3 py-2 after:bg-primary">{t('stayUnitTypes.tabRates')}</TabsTrigger>
                    <TabsTrigger value="availability" className="px-3 py-2 after:bg-primary">{t('stayUnitTypes.tabAvailability')}</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <div className="p-4">
                {tab === 'overview' && <UnitTypeOverview unitType={selectedUnitType} />}
                {tab === 'units' && app && (
                  <UnitTypeUnitsPanel applicationId={app._id} unitType={selectedUnitType} canManage={canManage} />
                )}
                {tab === 'rates' && app && (
                  <RateCalendarPanel applicationId={app._id} unitType={selectedUnitType} canManage={canManage} />
                )}
                {tab === 'availability' && app && (
                  <AvailabilityCalendarPanel applicationId={app._id} unitType={selectedUnitType} canManage={canManage} />
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {editProperty && property && app && (
        <PropertyModal
          applicationId={app._id}
          property={property}
          allowedLanguages={app.languages ?? LANGUAGE_VALUES}
          onClose={() => setEditProperty(false)}
          onSaved={fetchProperty}
        />
      )}

      {(showCreateUnitType || editUnitType) && app && propertyId && (
        <StayUnitTypeModal
          applicationId={app._id}
          propertyId={propertyId}
          allowedLanguages={app.languages ?? LANGUAGE_VALUES}
          unitType={editUnitType}
          onClose={() => { setShowCreateUnitType(false); setEditUnitType(null) }}
          onSaved={() => { fetchUnitTypes(); fetchSelectedUnitType() }}
        />
      )}
      {deleteUnitType && (
        <ConfirmModal
          title={t('stayUnitTypes.deleteConfirmTitle', { name: getPreviewTitle(deleteUnitType.translations) })}
          message={t('stayUnitTypes.deleteConfirmMessage')}
          confirmLabel={t('stayUnitTypes.deleteConfirmLabel')}
          loadingLabel={t('common.deleting')}
          onConfirm={() => api.delete(`/stay-unit-types/${deleteUnitType._id}`).then(fetchUnitTypes)}
          onClose={() => setDeleteUnitTypeState(null)}
        />
      )}
    </div>
  )
}

function UnitTypeOverview({ unitType }: { unitType: StayUnitType }) {
  const { t } = useLocale()
  const translation = unitType.translations.find((tr) => tr.title) ?? unitType.translations[0]
  const amenities = unitType.amenities.filter((a): a is Amenity => typeof a === 'object')

  return (
    <div className="space-y-4">
      {translation?.description && <p className="text-sm text-muted-foreground">{translation.description}</p>}

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Field label={t('stayUnitTypes.type')} value={t(TYPE_LABEL_KEYS[unitType.type])} />
        <Field label={t('stayUnitTypes.basePrice')} value={`${unitType.currency} ${unitType.basePrice}`} />
        <Field label={t('stayUnitTypes.maxGuests')} value={String(unitType.maxGuests)} />
        <Field label={t('stayUnitTypes.bedrooms')} value={String(unitType.bedrooms)} />
        <Field label={t('stayUnitTypes.bathrooms')} value={String(unitType.bathrooms)} />
        <Field label={t('stayUnitTypes.beds')} value={String(unitType.beds)} />
        <Field
          label={t('stayUnitTypes.inventoryMode')}
          value={
            unitType.inventoryMode === 'quantity'
              ? `${t('stayUnitTypes.quantity')}: ${unitType.quantity}`
              : t('stayUnitTypes.inventoryModePhysicalUnits')
          }
        />
      </dl>

      {amenities.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-1.5 text-(--color-text-tertiary)">{t('stayUnitTypes.amenities')}</p>
          <div className="flex flex-wrap gap-1.5">
            {amenities.map((a) => (
              <Badge key={a._id} variant="neutral" className="rounded-full text-[11px] font-semibold">
                {getPreviewTitle(a.translations)}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {unitType.images.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-1.5 text-(--color-text-tertiary)">{t('stayUnitTypes.images')}</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {unitType.images.map((img) => (
              <div key={img} className="aspect-square rounded-lg overflow-hidden border">
                <img src={resolveMediaUrl('images', 'stayUnitType', img)} alt="" className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-(--color-text-tertiary)">{label}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{value}</p>
    </div>
  )
}

