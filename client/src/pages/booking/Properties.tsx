import { useState, useEffect, useCallback } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import { api } from '../../api/client'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { HomeIcon } from '../../components/icons'
import EmptyState from '../../components/ui/EmptyState'
import SkeletonTable from '../../components/ui/SkeletonTable'
import IdCell from '../../components/ui/IdCell'
import AdminPageHeader from '../../components/ui/AdminPageHeader'
import AdminTable, { AdminTableRow, AdminTableHeadCell } from '../../components/ui/AdminTable'
import { TableHeader, TableBody } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import StatusBadge from '../../components/ui/StatusBadge'
import CreatedAtCell from '../../components/ui/CreatedAtCell'
import { getPreviewTitle } from '../../utils/translations'
import type { AccommodationProperty } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'

export default function Properties() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { t } = useLocale()
  const [properties, setProperties] = useState<AccommodationProperty[]>([])
  const [loading, setLoading] = useState(true)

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
      />

      {loading ? (
        <SkeletonTable />
      ) : properties.length === 0 ? (
        <EmptyState
          icon={<HomeIcon size={28} />}
          title={t('properties.noPropertiesTitle')}
          description={t('properties.noPropertiesDescription')}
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
                  </div>
                </td>
              </AdminTableRow>
            ))}
          </TableBody>
        </AdminTable>
      )}
    </div>
  )
}
