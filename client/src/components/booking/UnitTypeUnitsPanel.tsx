import { useState, useEffect, useCallback } from 'react'
import { api } from '../../api/client'
import { PlusIcon, EditIcon, TrashIcon } from '../icons'
import StayUnitModal from './StayUnitModal'
import ConfirmModal from '../ui/ConfirmModal'
import AdminTableActionButton from '../ui/AdminTableActionButton'
import SkeletonTable from '../ui/SkeletonTable'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { StayUnit, StayUnitType } from '../../types/booking'
import { useLocale } from '../../i18n/useLocale'

const STATUS_VARIANT: Record<StayUnit['status'], 'success' | 'neutral' | 'destructive'> = {
  active: 'success',
  maintenance: 'neutral',
  inactive: 'destructive',
}

export default function UnitTypeUnitsPanel({
  applicationId,
  unitType,
  canManage,
}: {
  applicationId: string
  unitType: StayUnitType
  canManage: boolean
}) {
  const { t } = useLocale()
  const [units, setUnits] = useState<StayUnit[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editUnit, setEditUnit] = useState<StayUnit | null>(null)
  const [deleteUnit, setDeleteUnitState] = useState<StayUnit | null>(null)

  const fetchUnits = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<StayUnit[]>(`/stay-units?application=${applicationId}&unitType=${unitType._id}`)
      setUnits(data)
    } finally {
      setLoading(false)
    }
  }, [applicationId, unitType._id])

  useEffect(() => { fetchUnits() }, [fetchUnits])

  if (unitType.inventoryMode !== 'physical_units') {
    return <p className="text-sm text-muted-foreground">{t('stayUnits.physicalUnitsOnlyHint')}</p>
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-(--color-text-tertiary)">{t('stayUnits.title')}</span>
        {canManage && (
          <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-xs gap-1.5" onClick={() => setShowCreate(true)}>
            <PlusIcon size={13} />
            {t('stayUnits.createUnit')}
          </Button>
        )}
      </div>

      {loading ? (
        <SkeletonTable rows={2} />
      ) : units.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('stayUnits.noUnitsDescription')}</p>
      ) : (
        <ul className="rounded-xl border divide-y">
          {units.map((unit) => (
            <li key={unit._id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm text-foreground">{unit.code}</span>
                  {unit.name && <span className="text-sm text-muted-foreground truncate">{unit.name}</span>}
                  <Badge variant={STATUS_VARIANT[unit.status]} className="rounded-full text-[10px] font-semibold">
                    {t(unit.status === 'active' ? 'stayUnits.statusActive' : unit.status === 'maintenance' ? 'stayUnits.statusMaintenance' : 'stayUnits.statusInactive')}
                  </Badge>
                </div>
                {unit.notes && <p className="text-xs text-(--color-text-tertiary) truncate">{unit.notes}</p>}
              </div>
              {canManage && (
                <div className="flex items-center gap-1 shrink-0">
                  <AdminTableActionButton onClick={() => setEditUnit(unit)} title={t('common.edit')} variant="accent">
                    <EditIcon size={13} />
                  </AdminTableActionButton>
                  <AdminTableActionButton onClick={() => setDeleteUnitState(unit)} title={t('common.delete')} variant="danger">
                    <TrashIcon size={13} />
                  </AdminTableActionButton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {(showCreate || editUnit) && (
        <StayUnitModal
          applicationId={applicationId}
          unitTypeId={unitType._id}
          unit={editUnit}
          onClose={() => { setShowCreate(false); setEditUnit(null) }}
          onSaved={fetchUnits}
        />
      )}
      {deleteUnit && (
        <ConfirmModal
          title={t('stayUnits.deleteConfirmTitle', { name: deleteUnit.code })}
          message={t('stayUnits.deleteConfirmMessage')}
          confirmLabel={t('stayUnits.deleteConfirmLabel')}
          loadingLabel={t('common.deleting')}
          onConfirm={() => api.delete(`/stay-units/${deleteUnit._id}`).then(fetchUnits)}
          onClose={() => setDeleteUnitState(null)}
        />
      )}
    </div>
  )
}
