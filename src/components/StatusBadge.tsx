import type { DriverStatus, TripStatus, TruckStatus } from '../types'

export type BadgeStatus = TruckStatus | DriverStatus | TripStatus

// Keyed by every status so a new one added to the types fails to compile until it has a style.
const styles: Record<BadgeStatus, string> = {
  on_trip: 'bg-sky-100 text-sky-800',
  available: 'bg-emerald-100 text-emerald-800',
  maintenance: 'bg-orange-100 text-orange-800',
  idle: 'bg-slate-200 text-slate-700',
  off_duty: 'bg-slate-200 text-slate-700',
  planned: 'bg-violet-100 text-violet-800',
  in_transit: 'bg-sky-100 text-sky-800',
  delivered: 'bg-amber-100 text-amber-900',
  settled: 'bg-emerald-100 text-emerald-800',
}

const labels: Record<BadgeStatus, string> = {
  on_trip: 'On trip',
  available: 'Available',
  maintenance: 'Workshop',
  idle: 'Idle',
  off_duty: 'Off duty',
  planned: 'Planned',
  in_transit: 'In transit',
  delivered: 'Delivered',
  settled: 'Settled',
}

export default function StatusBadge({ status }: { status: BadgeStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {labels[status]}
    </span>
  )
}
