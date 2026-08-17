import { useState, useEffect, useCallback } from 'react'
import { useOutletContext } from 'react-router-dom'
import { api } from '../../api/client'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { GearIcon, EditIcon, TrashIcon } from '../../components/icons'
import AmenityModal from '../../components/booking/AmenityModal'
import EmptyState from '../../components/ui/EmptyState'
import SkeletonTable from '../../components/ui/SkeletonTable'
import ConfirmModal from '../../components/ui/ConfirmModal'
import AdminPageHeader from '../../components/ui/AdminPageHeader'
import AdminTable, { AdminTableRow, AdminTableHeadCell } from '../../components/ui/AdminTable'
import { TableHeader, TableBody } from '@/components/ui/table'
import AdminTableActionButton from '../../components/ui/AdminTableActionButton'
import StatusBadge from '../../components/ui/StatusBadge'
import { TranslationBadges } from '../../components/ui/LanguageBadges'
import CreatedAtCell from '../../components/ui/CreatedAtCell'
import { useAppSelector } from '../../store/hooks'
import { selectUser } from '../../store/authSlice'
import { isAppAdmin } from '../../utils/permissions'
import { getPreviewTitle } from '../../utils/translations'
import { LANGUAGE_VALUES } from '../../types/content'
import type { Amenity } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'

export default function Amenities() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { t } = useLocale()
  const user = useAppSelector(selectUser)
  const canManage = !!app && isAppAdmin(user, app._id)
  const [amenities, setAmenities] = useState<Amenity[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editAmenity, setEditAmenity] = useState<Amenity | null>(null)
  const [deleteAmenity, setDeleteAmenityState] = useState<Amenity | null>(null)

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
        actionLabel={canManage ? t('amenities.createAmenity') : undefined}
        onAction={canManage ? () => setShowCreate(true) : undefined}
        actionDisabled={!app}
      />

      {loading ? (
        <SkeletonTable />
      ) : amenities.length === 0 ? (
        <EmptyState
          icon={<GearIcon size={28} />}
          title={t('amenities.noAmenitiesTitle')}
          description={t('amenities.noAmenitiesDescription')}
          actionLabel={canManage ? t('amenities.createAmenity') : undefined}
          onAction={canManage ? () => setShowCreate(true) : undefined}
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
              {canManage && <AdminTableHeadCell align="end">{t('common.actions')}</AdminTableHeadCell>}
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
                {canManage && (
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <AdminTableActionButton onClick={() => setEditAmenity(amenity)} title={t('common.edit')} variant="accent">
                        <EditIcon />
                      </AdminTableActionButton>
                      <AdminTableActionButton onClick={() => setDeleteAmenityState(amenity)} title={t('common.delete')} variant="danger">
                        <TrashIcon />
                      </AdminTableActionButton>
                    </div>
                  </td>
                )}
              </AdminTableRow>
            ))}
          </TableBody>
        </AdminTable>
      )}

      {(showCreate || editAmenity) && app && (
        <AmenityModal
          applicationId={app._id}
          allowedLanguages={app.languages ?? LANGUAGE_VALUES}
          amenity={editAmenity}
          onClose={() => { setShowCreate(false); setEditAmenity(null) }}
          onSaved={fetchAmenities}
        />
      )}
      {deleteAmenity && (
        <ConfirmModal
          title={t('amenities.deleteConfirmTitle', { name: getPreviewTitle(deleteAmenity.translations) })}
          message={t('amenities.deleteConfirmMessage')}
          confirmLabel={t('amenities.deleteConfirmLabel')}
          loadingLabel={t('common.deleting')}
          onConfirm={() => api.delete(`/amenities/${deleteAmenity._id}`).then(fetchAmenities)}
          onClose={() => setDeleteAmenityState(null)}
        />
      )}
    </div>
  )
}
