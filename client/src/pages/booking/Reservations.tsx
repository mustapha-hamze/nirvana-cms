import { useState, useEffect, useCallback } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import { api } from '../../api/client'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { ArrowUpDownIcon } from '../../components/icons'
import EmptyState from '../../components/ui/EmptyState'
import SkeletonTable from '../../components/ui/SkeletonTable'
import AdminPageHeader from '../../components/ui/AdminPageHeader'
import AdminTable, { AdminTableRow, AdminTableHeadCell, EmptyResultsRow } from '../../components/ui/AdminTable'
import { TableHeader, TableBody } from '@/components/ui/table'
import Pagination from '../../components/ui/Pagination'
import ReservationStatusBadge from '../../components/ui/ReservationStatusBadge'
import { SelectField, TextField } from '../../components/ui/FormField'
import { getPreviewTitle } from '../../utils/translations'
import type {
  Reservation,
  ReservationStatus,
  ReservationGuestRef,
  ReservationPropertyRef,
  ReservationUnitTypeRef,
  AccommodationProperty,
} from '../../types/booking'
import type { PaginatedResult } from '../../types/pagination'
import { useLocale } from '../../i18n/useLocale'

type StatusFilter = ReservationStatus | 'all'
const ALL_PROPERTIES = 'all'

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function Reservations() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { t } = useLocale()
  const [status, setStatus] = useState<StatusFilter>('all')
  const [propertyId, setPropertyId] = useState(ALL_PROPERTIES)
  const [checkInFrom, setCheckInFrom] = useState('')
  const [checkInTo, setCheckInTo] = useState('')
  const [properties, setProperties] = useState<AccommodationProperty[]>([])
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<PaginatedResult<Reservation>>({ items: [], total: 0, page: 1, limit: 20, totalPages: 1 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!app) return
    api.get<AccommodationProperty[]>(`/accommodation-properties?application=${app._id}`).then(setProperties)
  }, [app])

  const fetchReservations = useCallback(async () => {
    if (!app) return
    setLoading(true)
    try {
      const params = new URLSearchParams({ application: app._id, page: String(page) })
      if (status !== 'all') params.set('status', status)
      if (propertyId !== ALL_PROPERTIES) params.set('property', propertyId)
      if (checkInFrom) params.set('checkInFrom', checkInFrom)
      if (checkInTo) params.set('checkInTo', checkInTo)
      const data = await api.get<PaginatedResult<Reservation>>(`/reservations?${params}`)
      setResult(data)
    } finally {
      setLoading(false)
    }
  }, [app, status, propertyId, checkInFrom, checkInTo, page])

  useEffect(() => { fetchReservations() }, [fetchReservations])
  useEffect(() => { setPage(1) }, [status, propertyId, checkInFrom, checkInTo])

  const { items, total, totalPages, limit } = result

  return (
    <div className="mx-10 my-10">
      <AdminPageHeader
        title={t('reservations.title')}
        subtitle={loading || !app ? '…' : t(total === 1 ? 'reservations.subtitleOne' : 'reservations.subtitleOther', { count: total, app: app.name })}
      />

      <div className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl">
        <SelectField<StatusFilter>
          label={t('reservations.filterStatus')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('reservations.allStatuses') },
            { value: 'pending_approval', label: t('reservations.statusPendingApproval') },
            { value: 'approved', label: t('reservations.statusApproved') },
            { value: 'rejected', label: t('reservations.statusRejected') },
            { value: 'cancelled', label: t('reservations.statusCancelled') },
            { value: 'expired', label: t('reservations.statusExpired') },
          ]}
        />
        <SelectField<string>
          label={t('reservations.filterProperty')}
          value={propertyId}
          onChange={setPropertyId}
          options={[
            { value: ALL_PROPERTIES, label: t('reservations.allProperties') },
            ...properties.map((p) => ({ value: p._id, label: getPreviewTitle(p.translations) })),
          ]}
        />
        <TextField label={t('reservations.checkInFrom')} type="date" value={checkInFrom} onChange={setCheckInFrom} dir="ltr" />
        <TextField label={t('reservations.checkInTo')} type="date" value={checkInTo} onChange={setCheckInTo} dir="ltr" />
      </div>

      {loading ? (
        <SkeletonTable />
      ) : total === 0 ? (
        <EmptyState
          icon={<ArrowUpDownIcon size={28} />}
          title={t('reservations.noReservationsTitle')}
          description={t('reservations.noReservationsDescription')}
        />
      ) : items.length === 0 ? (
        <EmptyResultsRow message={t('reservations.noReservationsTitle')} />
      ) : (
        <AdminTable
          footer={<Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} />}
        >
          <TableHeader>
            <tr>
              <AdminTableHeadCell>{t('reservations.guest')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('reservations.property')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('reservations.unitType')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('reservations.dates')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('reservations.total')}</AdminTableHeadCell>
              <AdminTableHeadCell>{t('common.status')}</AdminTableHeadCell>
              <AdminTableHeadCell align="end">{t('common.actions')}</AdminTableHeadCell>
            </tr>
          </TableHeader>
          <TableBody>
            {items.map((reservation) => {
              const guest = reservation.guest as ReservationGuestRef
              const property = reservation.property as ReservationPropertyRef
              const unitType = reservation.unitType as ReservationUnitTypeRef
              return (
                <AdminTableRow key={reservation._id}>
                  <td className="px-5 py-3">
                    <span className="font-medium text-foreground">{guest?.name ?? '—'}</span>
                    <p className="text-xs text-(--color-text-tertiary)">{guest?.contactEmail}</p>
                  </td>
                  <td className="px-5 py-3 text-(--color-text-tertiary)">
                    {property?.translations ? getPreviewTitle(property.translations) : (property?.slug ?? '—')}
                  </td>
                  <td className="px-5 py-3 text-(--color-text-tertiary)">
                    {unitType?.translations ? getPreviewTitle(unitType.translations) : (unitType?.slug ?? '—')}
                  </td>
                  <td className="px-5 py-3 text-(--color-text-tertiary)">
                    {formatDate(reservation.checkIn)} — {formatDate(reservation.checkOut)}
                  </td>
                  <td className="px-5 py-3 text-foreground font-medium">
                    {reservation.currency} {reservation.total}
                  </td>
                  <td className="px-5 py-3">
                    <ReservationStatusBadge status={reservation.status} />
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end">
                      <Link
                        to={`/applications/${app!._id}/booking/reservations/${reservation._id}`}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        {t('common.view')}
                      </Link>
                    </div>
                  </td>
                </AdminTableRow>
              )
            })}
          </TableBody>
        </AdminTable>
      )}
    </div>
  )
}
