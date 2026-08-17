import { useState, useEffect, useCallback } from 'react'
import { useOutletContext } from 'react-router-dom'
import { api } from '../../api/client'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { GearIcon } from '../../components/icons'
import EmptyState from '../../components/ui/EmptyState'
import SkeletonTable from '../../components/ui/SkeletonTable'
import AdminPageHeader from '../../components/ui/AdminPageHeader'
import AdminTable, { AdminTableRow, AdminTableHeadCell } from '../../components/ui/AdminTable'
import { TableHeader, TableBody } from '@/components/ui/table'
import StatusBadge from '../../components/ui/StatusBadge'
import { TranslationBadges } from '../../components/ui/LanguageBadges'
import CreatedAtCell from '../../components/ui/CreatedAtCell'
import { getPreviewTitle } from '../../utils/translations'
import type { Amenity } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'

export default function Amenities() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { t } = useLocale()
  const [amenities, setAmenities] = useState<Amenity[]>([])
  const [loading, setLoading] = useState(true)

  const fetchAmenities = useCallback(async () => {
    if (!app) return
    setLoading(true)
    try {
      const data = await api.get<Amenity[]>(`/amenities?application=${app._id}`)
      setAmenities(data)
    } finally {
      setLoading(false)
    }
  }, [app])

  useEffect(() => { fetchAmenities() }, [fetchAmenities])

  return (
    <div className="mx-10 my-10">
      <AdminPageHeader
        title={t('amenities.title')}
        subtitle={loading || !app ? '…' : t(amenities.length === 1 ? 'amenities.subtitleOne' : 'amenities.subtitleOther', { count: amenities.length, app: app.name })}
      />

      {loading ? (
        <SkeletonTable />
      ) : amenities.length === 0 ? (
        <EmptyState
          icon={<GearIcon size={28} />}
          title={t('amenities.noAmenitiesTitle')}
          description={t('amenities.noAmenitiesDescription')}
        />
      ) : (
        <AdminTable>
          <TableHeader>
            <tr>
              <AdminTableHeadCell>{t('table.title')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('amenities.icon')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('table.languages')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('common.status')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('table.created')}</AdminTableHeadCell>
            </tr>
          </TableHeader>
          <TableBody>
            {amenities.map((amenity) => (
              <AdminTableRow key={amenity._id}>
                <td className="px-5 py-3">
                  <span className="font-medium text-foreground">{getPreviewTitle(amenity.translations)}</span>
                </td>
                <td className="px-5 py-3 text-(--color-text-tertiary)">{amenity.icon || '—'}</td>
                <td className="px-5 py-3">
                  <TranslationBadges translations={amenity.translations} />
                </td>
                <td className="px-5 py-3">
                  <StatusBadge active={amenity.status === 'active'} />
                </td>
                <CreatedAtCell date={amenity.createdAt} />
              </AdminTableRow>
            ))}
          </TableBody>
        </AdminTable>
      )}
    </div>
  )
}
