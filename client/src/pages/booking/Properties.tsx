import { useState, useEffect, useCallback } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import { api } from '../../api/client'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { HomeIcon, EditIcon, TrashIcon } from '../../components/icons'
import PropertyModal from '../../components/booking/PropertyModal'
import EmptyState from '../../components/ui/EmptyState'
import SkeletonTable from '../../components/ui/SkeletonTable'
import ConfirmModal from '../../components/ui/ConfirmModal'
import IdCell from '../../components/ui/IdCell'
import AdminPageHeader from '../../components/ui/AdminPageHeader'
import AdminTable, { AdminTableRow, AdminTableHeadCell } from '../../components/ui/AdminTable'
import { TableHeader, TableBody } from '@/components/ui/table'
import AdminTableActionButton from '../../components/ui/AdminTableActionButton'
import { Button } from '@/components/ui/button'
import StatusBadge from '../../components/ui/StatusBadge'
import CreatedAtCell from '../../components/ui/CreatedAtCell'
import { useAppSelector } from '../../store/hooks'
import { selectUser } from '../../store/authSlice'
import { isAppAdmin } from '../../utils/permissions'
import { getPreviewTitle } from '../../utils/translations'
import { LANGUAGE_VALUES } from '../../types/content'
import type { AccommodationProperty } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'

export default function Properties() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { t } = useLocale()
  const user = useAppSelector(selectUser)
  const canManage = !!app && isAppAdmin(user, app._id)
  const [properties, setProperties] = useState<AccommodationProperty[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editProperty, setEditProperty] = useState<AccommodationProperty | null>(null)
  const [deleteProperty, setDeletePropertyState] = useState<AccommodationProperty | null>(null)

  const fetchProperties = useCallback(async () => {
    if (!app) return
    setLoading(true)
    try {
      const data = await api.get<AccommodationProperty[]>(`/accommodation-properties?application=${app._id}`)
      setProperties(data)
    } finally {
      setLoading(false)
    }
  }, [app])

  useEffect(() => { fetchProperties() }, [fetchProperties])

  return (
    <div className="mx-10 my-10">
      <AdminPageHeader
        title={t('properties.title')}
        subtitle={loading || !app ? '…' : t(properties.length === 1 ? 'properties.subtitleOne' : 'properties.subtitleOther', { count: properties.length, app: app.name })}
        actionLabel={canManage ? t('properties.createProperty') : undefined}
        onAction={canManage ? () => setShowCreate(true) : undefined}
        actionDisabled={!app}
      />

      {loading ? (
        <SkeletonTable />
      ) : properties.length === 0 ? (
        <EmptyState
          icon={<HomeIcon size={28} />}
          title={t('properties.noPropertiesTitle')}
          description={t('properties.noPropertiesDescription')}
          actionLabel={canManage ? t('properties.createProperty') : undefined}
          onAction={canManage ? () => setShowCreate(true) : undefined}
        />
      ) : (
        <AdminTable>
          <TableHeader>
            <tr>
              <AdminTableHeadCell>{t('table.title')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('table.publicId')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('properties.currency')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('common.status')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('table.created')}</AdminTableHeadCell>
              <AdminTableHeadCell align="end">{t('common.actions')}</AdminTableHeadCell>
            </tr>
          </TableHeader>
          <TableBody>
            {properties.map((property) => (
              <AdminTableRow key={property._id}>
                <td className="px-5 py-3">
                  <Link to={`/applications/${app!._id}/booking/properties/${property._id}`} className="font-medium text-foreground hover:underline">
                    {getPreviewTitle(property.translations)}
                  </Link>
                </td>
                <td className="px-5 py-3">
                  <IdCell id={property.publicId} />
                </td>
                <td className="px-5 py-3 text-(--color-text-tertiary)">{property.currency}</td>
                <td className="px-5 py-3">
                  <StatusBadge active={property.status === 'active'} />
                </td>
                <CreatedAtCell date={property.createdAt} />
                <td className="px-5 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                      <Link to={`/applications/${app!._id}/booking/properties/${property._id}`}>{t('properties.manage')}</Link>
                    </Button>
                    {canManage && (
                      <>
                        <AdminTableActionButton onClick={() => setEditProperty(property)} title={t('common.edit')} variant="accent">
                          <EditIcon />
                        </AdminTableActionButton>
                        <AdminTableActionButton onClick={() => setDeletePropertyState(property)} title={t('common.delete')} variant="danger">
                          <TrashIcon />
                        </AdminTableActionButton>
                      </>
                    )}
                  </div>
                </td>
              </AdminTableRow>
            ))}
          </TableBody>
        </AdminTable>
      )}

      {(showCreate || editProperty) && app && (
        <PropertyModal
          applicationId={app._id}
          property={editProperty}
          allowedLanguages={app.languages ?? LANGUAGE_VALUES}
          onClose={() => { setShowCreate(false); setEditProperty(null) }}
          onSaved={fetchProperties}
        />
      )}
      {deleteProperty && (
        <ConfirmModal
          title={t('properties.deleteConfirmTitle', { name: getPreviewTitle(deleteProperty.translations) })}
          message={t('properties.deleteConfirmMessage')}
          confirmLabel={t('properties.deleteConfirmLabel')}
          loadingLabel={t('common.deleting')}
          onConfirm={() => api.delete(`/accommodation-properties/${deleteProperty._id}`).then(fetchProperties)}
          onClose={() => setDeletePropertyState(null)}
        />
      )}
    </div>
  )
}
