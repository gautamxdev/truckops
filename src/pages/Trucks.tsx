import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Download, Search, Wrench } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import { drivers, trips, trucks } from '../data/mock'
import type { Driver, Truck, TruckStatus } from '../types'

import { csvExportName, downloadCsv, toCsv } from '../utils/csv'
import { dueInLabel, expiredAgoLabel, formatDateIn, isDueSoon, isExpired, todayIso } from '../utils/dates'
import { plateMatches } from '../utils/plates'
import { isFlagParam, normalizeParam } from '../utils/params'
import { searchWords } from '../utils/search'
import { SERVICE_INTERVAL_KM, kmSinceService, kmUntilService, needsService } from '../utils/service'

/** The driver rostered on a truck, if any (Drivers holds the assignment). */
function assignedDriverFor(truckId: string): Driver | undefined {
  return drivers.find((d) => d.assignedTruckId === truckId)
}

/** Trips logged per truck, so each row can open that truck's trips in Trips. */
const TRIP_COUNT_BY_TRUCK = trips.reduce<Record<string, number>>((acc, trip) => {
  acc[trip.truckId] = (acc[trip.truckId] ?? 0) + 1
  return acc
}, {})

function needsAttention(t: {
  fitnessExpiry: string
  insuranceExpiry: string
  odometerKm: number
  lastServiceKm: number
}) {
  return (
    isExpired(t.fitnessExpiry) ||
    isExpired(t.insuranceExpiry) ||
    needsService(t)
  )
}

/** Fitness or insurance expired / due soon — docs only, not service km. */
function hasDocsAlert(t: { fitnessExpiry: string; insuranceExpiry: string }) {
  return (
    isExpired(t.fitnessExpiry) ||
    isDueSoon(t.fitnessExpiry) ||
    isExpired(t.insuranceExpiry) ||
    isDueSoon(t.insuranceExpiry)
  )
}

const STATUS_LABEL: Record<TruckStatus, string> = {
  on_trip: 'On trip',
  available: 'Available',
  maintenance: 'Workshop',
  idle: 'Idle',
}

const STATUS_FILTERS: { id: 'all' | TruckStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'on_trip', label: 'On trip' },
  { id: 'available', label: 'Available' },
  { id: 'maintenance', label: 'Workshop' },
  { id: 'idle', label: 'Idle' },
]

function parseStatusParam(value: string | null): 'all' | TruckStatus {
  const wanted = normalizeParam(value)
  return wanted && Object.hasOwn(STATUS_LABEL, wanted) ? (wanted as TruckStatus) : 'all'
}

type TruckSort =
  | 'plate_asc'
  | 'docs_asc'
  | 'capacity_desc'
  | 'service_desc'
  | 'odometer_desc'

/** Earliest of fitness / insurance expiry — the next paper that lapses. */
function nextDocExpiry(t: { fitnessExpiry: string; insuranceExpiry: string }) {
  return t.fitnessExpiry < t.insuranceExpiry ? t.fitnessExpiry : t.insuranceExpiry
}

const SORT_OPTIONS: { id: TruckSort; label: string }[] = [
  { id: 'plate_asc', label: 'Plate A–Z' },
  { id: 'docs_asc', label: 'Docs expiring first' },
  { id: 'capacity_desc', label: 'Highest capacity' },
  { id: 'service_desc', label: 'Most km since service' },
  { id: 'odometer_desc', label: 'Highest odometer' },
]

/** Read a sort order from ?sort= so links can open, e.g., docs expiring first. */
function parseSortParam(value: string | null): TruckSort {
  const wanted = normalizeParam(value)
  const match = SORT_OPTIONS.find((o) => o.id === wanted)
  return match ? match.id : 'plate_asc'
}

function compareTrucks(a: Truck, b: Truck, sort: TruckSort) {
  switch (sort) {
    case 'docs_asc':
      return (
        nextDocExpiry(a).localeCompare(nextDocExpiry(b)) ||
        a.plate.localeCompare(b.plate)
      )
    // Equal values fall back to plate order so ties list the same way every time.
    case 'capacity_desc':
      return b.capacityTons - a.capacityTons || a.plate.localeCompare(b.plate)
    case 'service_desc':
      return kmSinceService(b) - kmSinceService(a) || a.plate.localeCompare(b.plate)
    case 'odometer_desc':
      return b.odometerKm - a.odometerKm || a.plate.localeCompare(b.plate)
    case 'plate_asc':
    default:
      return a.plate.localeCompare(b.plate)
  }
}

function DocDate({ value, label }: { value: string; label: string }) {
  const expired = isExpired(value)
  const soon = isDueSoon(value)
  const tone = expired
    ? 'text-red-700 font-medium'
    : soon
      ? 'text-orange-700 font-medium'
      : 'text-slate-600'
  // Say how long ago it lapsed, like overdue ETAs say how late they are.
  const hint = expired ? expiredAgoLabel(value) : soon ? `due ${dueInLabel(value)}` : null

  return (
    <span className={`whitespace-nowrap ${tone}`}>
      {formatDateIn(value)}
      {hint ? (
        <span className="sr-only">
          {' '}
          ({label} {hint})
        </span>
      ) : null}
      {hint ? (
        <span
          className={`ml-1.5 inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
            expired ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'
          }`}
          aria-hidden="true"
        >
          {hint}
        </span>
      ) : null}
    </span>
  )
}

export default function Trucks() {
  // /app/trucks?q=MH12AB1234 opens with that plate already searched (dashboard alerts link here).
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '')
  // ?status=on_trip|available|maintenance|idle opens with that status chip selected.
  const [statusFilter, setStatusFilter] = useState<'all' | TruckStatus>(() =>
    parseStatusParam(searchParams.get('status')),
  )
  // ?alerts=1 opens with "Needs attention" on; ?docs=1 with "Docs alert" on. Ignored when no
  // truck qualifies, since the chip is hidden then and the filter could not be switched off.
  const [alertsOnly, setAlertsOnly] = useState(
    () => isFlagParam(searchParams.get('alerts')) && trucks.some((t) => needsAttention(t)),
  )
  const [docsOnly, setDocsOnly] = useState(
    () => isFlagParam(searchParams.get('docs')) && trucks.some((t) => hasDocsAlert(t)),
  )
  // ?sort=docs_asc|capacity_desc|service_desc|odometer_desc picks the order; unknown values keep plate A–Z.
  const [sort, setSort] = useState<TruckSort>(() => parseSortParam(searchParams.get('sort')))
  const searchRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => {
    const words = searchWords(query)
    const matches = trucks.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (alertsOnly && !needsAttention(t)) return false
      if (docsOnly && !hasDocsAlert(t)) return false
      if (words.length === 0) return true
      // Every word must match some field, so "signa ramesh" finds the Signa driven by Ramesh.
      return words.every(
        (w) =>
          plateMatches(t.plate, w) ||
          t.model.toLowerCase().includes(w) ||
          (assignedDriverFor(t.id)?.name.toLowerCase().includes(w) ?? false),
      )
    })
    return matches.sort((a, b) => compareTrucks(a, b, sort))
  }, [query, statusFilter, alertsOnly, docsOnly, sort])

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
    setAlertsOnly(false)
    setDocsOnly(false)
    // Clearing brings the table back, which removes this button and would drop keyboard
    // focus on <body>. Move it to the search box instead.
    searchRef.current?.focus()
  }

  /** Export the trucks currently shown for the workshop / RTO desk. */
  const exportCsv = () => {
    const header = [
      'Plate',
      'Model',
      'Capacity (T)',
      'Status',
      'Assigned driver',
      'Fitness expiry',
      'Insurance expiry',
      'Odometer (km)',
      'Km since service',
      'Km until service',
    ]
    const rows = filtered.map((t) => [
      t.plate,
      t.model,
      t.capacityTons,
      STATUS_LABEL[t.status],
      assignedDriverFor(t.id)?.name ?? '',
      t.fitnessExpiry,
      t.insuranceExpiry,
      t.odometerKm,
      kmSinceService(t),
      kmUntilService(t),
    ])
    const filename = csvExportName(
      'truckops-trucks',
      [
        statusFilter !== 'all' && statusFilter.replace('_', '-'),
        alertsOnly && 'needs-attention',
        docsOnly && 'docs-alert',
      ],
      query,
      todayIso(),
    )
    downloadCsv(filename, toCsv([header, ...rows]))
  }

  const serviceDueCount = useMemo(
    () => trucks.filter((t) => needsService(t)).length,
    [],
  )

  const alertCount = useMemo(() => trucks.filter((t) => needsAttention(t)).length, [])

  const docsAlertCount = useMemo(() => trucks.filter((t) => hasDocsAlert(t)).length, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Trucks</h1>
          <p className="text-sm text-slate-500 mt-1">
            Registration, capacity, fitness & insurance across the fleet
            {serviceDueCount > 0 ? (
              <span className="ml-1 text-red-600 font-medium">
                · {serviceDueCount} due for service
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
            <span className="sr-only"> of the {filtered.length} trucks shown</span>
          </button>
          <button
            type="button"
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            Add truck
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="truck-search" className="sr-only">
            Search trucks by plate, model or driver
          </label>
          <input
            ref={searchRef}
            id="truck-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plate, model, driver"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter by truck status"
          >
            {STATUS_FILTERS.map((f) => {
              const active = statusFilter === f.id
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(f.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
          {alertCount > 0 ? (
            <button
              type="button"
              aria-pressed={alertsOnly}
              onClick={() => setAlertsOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                alertsOnly
                  ? 'bg-orange-600 text-white'
                  : 'bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100'
              }`}
            >
              Needs attention ({alertCount})
            </button>
          ) : null}
          {docsAlertCount > 0 ? (
            <button
              type="button"
              aria-pressed={docsOnly}
              onClick={() => setDocsOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                docsOnly
                  ? 'bg-red-700 text-white'
                  : 'bg-red-50 text-red-800 border border-red-200 hover:bg-red-100'
              }`}
            >
              Docs alert ({docsAlertCount})
            </button>
          ) : null}
          <label htmlFor="truck-sort" className="sr-only">
            Sort trucks
          </label>
          <select
            id="truck-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as TruckSort)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {/* The table is wider than the card on most screens. Making the scroller focusable lets
            keyboard users scroll sideways to the fitness, insurance and service columns. */}
        {/* relative: the sr-only texts in the cells are position:absolute. Without a positioned
            scroller they are placed against the page, escape this scroll area and the card's
            overflow-hidden, and stretch the whole page sideways on phones and laptops. */}
        <div
          className="relative overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
          role="region"
          aria-label="Trucks table, scroll sideways for more columns"
          tabIndex={0}
        >
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Plate</th>
                <th scope="col" className="px-5 py-3 font-medium">Model</th>
                <th scope="col" className="px-5 py-3 font-medium">Capacity</th>
                <th scope="col" className="px-5 py-3 font-medium">Status</th>
                <th scope="col" className="px-5 py-3 font-medium">Driver</th>
                <th scope="col" className="px-5 py-3 font-medium">Fitness</th>
                <th scope="col" className="px-5 py-3 font-medium">Insurance</th>
                <th scope="col" className="px-5 py-3 font-medium">Odometer</th>
                <th scope="col" className="px-5 py-3 font-medium" title={`Service every ${SERVICE_INTERVAL_KM.toLocaleString('en-IN')} km`}>
                  Until service
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-5 py-10 text-center text-sm text-slate-500"
                  >
                    <p>No trucks match this search, status, attention, or docs filter.</p>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const since = kmSinceService(t)
                  const until = kmUntilService(t)
                  const due = needsService(t)
                  const driver = assignedDriverFor(t.id)
                  const tripCount = TRIP_COUNT_BY_TRUCK[t.id] ?? 0
                  const serviceTone = due
                    ? 'text-red-700 font-medium'
                    : since >= SERVICE_INTERVAL_KM * 0.8
                      ? 'text-orange-700 font-medium'
                      : 'text-slate-600'
                  return (
                    <tr
                      key={t.id}
                      className={
                        needsAttention(t)
                          ? 'bg-orange-50/40 hover:bg-orange-50/70'
                          : 'hover:bg-slate-50/80'
                      }
                    >
                      <td className="px-5 py-3.5 font-semibold text-slate-900 whitespace-nowrap">
                        {t.plate}
                        {tripCount > 0 ? (
                          <Link
                            to={`/app/trips?q=${encodeURIComponent(t.plate)}`}
                            className="block w-fit rounded text-xs font-medium text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                          >
                            {tripCount} trip{tripCount === 1 ? '' : 's'}
                            <span className="sr-only"> for {t.plate} — open in Trips</span>
                          </Link>
                        ) : null}
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">{t.model}</td>
                      <td className="px-5 py-3.5 text-slate-600">{t.capacityTons} T</td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {driver ? (
                          <Link
                            to={`/app/drivers?q=${encodeURIComponent(driver.name)}`}
                            className="font-medium text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 rounded"
                          >
                            {driver.name}
                            <span className="sr-only"> — open in Drivers</span>
                          </Link>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <DocDate value={t.fitnessExpiry} label="fitness" />
                      </td>
                      <td className="px-5 py-3.5">
                        <DocDate value={t.insuranceExpiry} label="insurance" />
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 whitespace-nowrap">
                        {t.odometerKm.toLocaleString('en-IN')} km
                        {t.status === 'maintenance' ? (
                          <span className="ml-2 inline-flex items-center gap-1 text-orange-600 text-xs">
                            <Wrench className="h-3 w-3" aria-hidden="true" /> workshop
                          </span>
                        ) : null}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className={serviceTone}>
                          {due
                            ? `${Math.abs(until).toLocaleString('en-IN')} km overdue`
                            : `${until.toLocaleString('en-IN')} km left`}
                          <span className="sr-only">
                            {' '}
                            ({since.toLocaleString('en-IN')} km since last service, interval{' '}
                            {SERVICE_INTERVAL_KM.toLocaleString('en-IN')} km)
                          </span>
                          {due ? (
                            <span
                              className="ml-1.5 inline-flex rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-800"
                              aria-hidden="true"
                            >
                              due
                            </span>
                          ) : since >= SERVICE_INTERVAL_KM * 0.8 ? (
                            <span
                              className="ml-1.5 inline-flex rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-800"
                              aria-hidden="true"
                            >
                              soon
                            </span>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <div role="status" aria-live="polite" className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500">
          Showing {filtered.length} of {trucks.length} trucks
        </div>
      </div>
    </div>
  )
}
