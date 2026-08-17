import { useEffect, useState } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import type { AdminOutletContext } from '../../components/AdminLayout'
import { api } from '../../api/client'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import AdminPageHeader from '../../components/ui/AdminPageHeader'
import { HomeIcon, GearIcon, ArrowUpDownIcon } from '../../components/icons'
import type { AccommodationProperty, StayUnitType } from '../../types/booking'
import type { PaginatedResult } from '../../types/pagination'
import type { Reservation } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'

export default function BookingDashboard() {
  const { app } = useOutletContext<AdminOutletContext>()
  const { t } = useLocale()
  const [propertyCount, setPropertyCount] = useState<number | null>(null)
  const [unitTypeCount, setUnitTypeCount] = useState<number | null>(null)
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [approvedCount, setApprovedCount] = useState<number | null>(null)

  useEffect(() => {
    if (!app) return
    api.get<AccommodationProperty[]>(`/accommodation-properties?application=${app._id}`).then((rows) => setPropertyCount(rows.length))
    api.get<StayUnitType[]>(`/stay-unit-types?application=${app._id}`).then((rows) => setUnitTypeCount(rows.length))
    api
      .get<PaginatedResult<Reservation>>(`/reservations?application=${app._id}&status=pending_approval&limit=1`)
      .then((res) => setPendingCount(res.total))
    api
      .get<PaginatedResult<Reservation>>(`/reservations?application=${app._id}&status=approved&limit=1`)
      .then((res) => setApprovedCount(res.total))
  }, [app])

  return (
    <div className="mx-10 my-10">
      <AdminPageHeader
        title={t('booking.title')}
        subtitle={app ? t('booking.dashboardSubtitle', { app: app.name }) : t('dashboard.loadingApplication')}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        <StatCard label={t('booking.totalProperties')} value={propertyCount} />
        <StatCard label={t('booking.totalUnitTypes')} value={unitTypeCount} />
        <StatCard label={t('booking.pendingReservations')} value={pendingCount} />
        <StatCard label={t('booking.approvedReservations')} value={approvedCount} valueClassName="text-(--color-success)" />
      </div>

      {app && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <SectionLink to={`/applications/${app._id}/booking/properties`} icon={<HomeIcon size={20} />} label={t('booking.properties')} />
          <SectionLink to={`/applications/${app._id}/booking/amenities`} icon={<GearIcon size={20} />} label={t('booking.amenities')} />
          <SectionLink to={`/applications/${app._id}/booking/reservations`} icon={<ArrowUpDownIcon size={20} />} label={t('booking.reservations')} />
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value, valueClassName }: { label: string; value: number | null; valueClassName?: string }) {
  return (
    <Card className="py-5 gap-0">
      <CardContent className="px-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-(--color-text-tertiary)">
          {label}
        </p>
        <p className={`mt-2 text-2xl font-semibold truncate ${valueClassName ?? 'text-foreground'}`}>
          {value === null ? '…' : value}
        </p>
      </CardContent>
    </Card>
  )
}

function SectionLink({ to, icon, label }: { to: string; icon: React.ReactNode; label: string }) {
  const { t } = useLocale()
  return (
    <Card className="py-5 gap-0">
      <CardContent className="px-5 flex items-center justify-between">
        <span className="flex items-center gap-3 text-sm font-medium text-foreground">
          <span className="w-9 h-9 rounded-lg flex items-center justify-center border-(--color-accent-border-soft) bg-(--color-accent-bg-soft) border">
            {icon}
          </span>
          {label}
        </span>
        <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs">
          <Link to={to}>{t('booking.viewAll')}</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
