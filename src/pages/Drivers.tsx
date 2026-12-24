import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Download, MessageCircle, Search } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import { drivers, trips, truckById } from '../data/mock'
import type { Driver, DriverStatus, Trip } from '../types'

import { csvExportName, downloadCsv, toCsv } from '../utils/csv'
import { dueInLabel, expiredAgoLabel, formatDateIn, isDueSoon, isExpired, overdueByLabel, todayIso } from '../utils/dates'
import { normalizePlate, plateMatches } from '../utils/plates'
import { phoneDigits, telHref, whatsappHref } from '../utils/phone'
import { isFlagParam, normalizeParam } from '../utils/params'
import { searchWords } from '../utils/search'

const STATUS_LABEL: Record<DriverStatus, string> = {
  on_trip: 'On trip',
  available: 'Available',
  off_duty: 'Off duty',
}

const STATUS_FILTERS: { id: 'all' | DriverStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'on_trip', label: 'On trip' },
  { id: 'available', label: 'Available' },
  { id: 'off_duty', label: 'Off duty' },
]

/** Reads ?status= into a chip id, ignoring anything that is not a known driver status. */
function parseStatusParam(value: string | null): 'all' | DriverStatus {
  const wanted = normalizeParam(value)
  return wanted && Object.hasOwn(STATUS_LABEL, wanted) ? (wanted as DriverStatus) : 'all'
}

type DriverSort = 'name_asc' | 'experience_desc' | 'licence_asc'

const SORT_OPTIONS: { id: DriverSort; label: string }[] = [
  { id: 'name_asc', label: 'Name A–Z' },
  { id: 'experience_desc', label: 'Most experience' },
  { id: 'licence_asc', label: 'Licence expiring soonest' },
]

/** Read a sort order from ?sort= so links can open, e.g., licences expiring soonest first. */
function parseSortParam(value: string | null): DriverSort {
  const wanted = normalizeParam(value)
  const match = SORT_OPTIONS.find((o) => o.id === wanted)
  return match ? match.id : 'name_asc'
}

function compareDrivers(a: Driver, b: Driver, sort: DriverSort) {
  switch (sort) {
    // Equal values fall back to name order so ties list the same way every time.
    case 'experience_desc':
      return b.experienceYears - a.experienceYears || a.name.localeCompare(b.name)
    case 'licence_asc':
      return a.licenceExpiry.localeCompare(b.licenceExpiry) || a.name.localeCompare(b.name)
    case 'name_asc':
    default:
      return a.name.localeCompare(b.name)
  }
}

/** The trip a driver is currently driving (in transit), if any. */
function activeTripFor(driverId: string): Trip | undefined {
  return trips.find((t) => t.driverId === driverId && t.status === 'in_transit')
}

function CurrentTrip({ trip, driverName }: { trip: Trip; driverName: string }) {
  const late = isExpired(trip.etaDate)
  return (
    <dd className="text-right">
      <Link
        to={`/app/trips?trip=${encodeURIComponent(trip.id)}`}
        className="font-medium text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 rounded"
      >
        {trip.origin} → {trip.destination}
        <span className="sr-only"> — open {driverName}'s current trip in Trips</span>
      </Link>
      <span className={`block text-xs ${late ? 'text-red-700 font-medium' : 'text-slate-500'}`}>
        ETA {formatDateIn(trip.etaDate)}
        {late ? ` · ${overdueByLabel(trip.etaDate)}` : null}
      </span>
    </dd>
  )
}

function hasLicenceAlert(licenceExpiry: string) {
  return isExpired(licenceExpiry) || isDueSoon(licenceExpiry)
}

/** Drop a leading 0 or 00 91 dialling prefix from phone digits, e.g. "09822011455" or "098220". */
function withoutDialPrefix(digits: string) {
  if (/^0091[6-9]/.test(digits)) return digits.slice(4)
  if (/^0[6-9]/.test(digits)) return digits.slice(1)
  return digits
}

/**
 * True when a search looks like a phone number and its digits appear in the driver's phone,
 * so "9822011455", "+919822011455" and "98220-11455" all find "+91 98220 11455".
 * Numbers dialled with a trunk 0 ("09822011455") or the 00 91 prefix are compared without it,
 * since the stored +91 number has no 0 before the mobile digits.
 */
function phoneMatches(phone: string, query: string) {
  if (!/^[\d\s+().-]+$/.test(query)) return false
  const digits = phoneDigits(query)
  if (digits.length < 4) return false
  const stored = phoneDigits(phone)
  // Match as typed first, so partial +91 searches still work, then retry without a dialling prefix.
  if (stored.includes(digits)) return true
  const national = withoutDialPrefix(digits)
  return national.length >= 4 && stored.includes(national)
}

/**
 * True when a search matches a driving licence number, ignoring case, spaces and dashes,
 * so "MH14 20110012345" or "mh-14-2011-0012345" copied off the card finds "MH1420110012345".
 */
function licenceMatches(licenceNo: string, query: string) {
  const q = normalizePlate(query)
  return q.length > 0 && normalizePlate(licenceNo).includes(q)
}

function LicenceDate({ value }: { value: string }) {
  const expired = isExpired(value)
  const soon = isDueSoon(value)
  const tone = expired
    ? 'text-red-700 font-medium'
    : soon
      ? 'text-orange-700 font-medium'
      : 'text-slate-700'
  // Say how long ago it lapsed, like overdue ETAs say how late they are.
  const hint = expired ? expiredAgoLabel(value) : soon ? `due ${dueInLabel(value)}` : null

  return (
    <dd className={tone}>
      <span className="whitespace-nowrap">{formatDateIn(value)}</span>
      {hint ? (
        <span className="sr-only"> (licence {hint})</span>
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
    </dd>
  )
}

export default function Drivers() {
  // /app/drivers?q=Ramesh opens with that driver already searched; ?status=on_trip|available|off_duty
  // opens with that status chip selected, matching how Trips and Trucks accept deep links.
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '')
  const [statusFilter, setStatusFilter] = useState<'all' | DriverStatus>(() =>
    parseStatusParam(searchParams.get('status')),
  )
  // ?licence=1 opens with "Licence alerts" on; ?unassigned=1 with "Unassigned" on. Ignored when
  // no driver qualifies, since the chip is hidden then and the filter could not be switched off.
  const [licenceAlertsOnly, setLicenceAlertsOnly] = useState(
    () =>
      isFlagParam(searchParams.get('licence')) &&
      drivers.some((d) => hasLicenceAlert(d.licenceExpiry)),
  )
  const [unassignedOnly, setUnassignedOnly] = useState(
    () => isFlagParam(searchParams.get('unassigned')) && drivers.some((d) => !d.assignedTruckId),
  )
  // ?sort=experience_desc|licence_asc picks the order; unknown values keep name A–Z.
  const [sort, setSort] = useState<DriverSort>(() => parseSortParam(searchParams.get('sort')))
  const searchRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => {
    const words = searchWords(query)
    const matches = drivers.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false
      if (licenceAlertsOnly && !hasLicenceAlert(d.licenceExpiry)) return false
      if (unassignedOnly && d.assignedTruckId) return false
      if (words.length === 0) return true
      const plate = d.assignedTruckId ? truckById(d.assignedTruckId)?.plate : undefined
      // Every word must match some field, so "ramesh pune" finds Ramesh Patil from Pune.
      return words.every(
        (w) =>
          plateMatches(plate, w) ||
          d.name.toLowerCase().includes(w) ||
          d.phone.toLowerCase().includes(w) ||
          phoneMatches(d.phone, w) ||
          d.homeBase.toLowerCase().includes(w) ||
          licenceMatches(d.licenceNo, w),
      )
    })
    return matches.sort((a, b) => compareDrivers(a, b, sort))
  }, [query, statusFilter, licenceAlertsOnly, unassignedOnly, sort])

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
    setLicenceAlertsOnly(false)
    setUnassignedOnly(false)
    // Clearing brings the list back, which removes this button and would drop keyboard
    // focus on <body>. Move it to the search box instead.
    searchRef.current?.focus()
  }

  /** Export the drivers currently shown for the roster / compliance desk. */
  const exportCsv = () => {
    const header = [
      'Name',
      'Phone',
      'Status',
      'Home base',
      'Experience (yrs)',
      'Licence no',
      'Licence expiry',
      'Assigned truck',
      'Current trip',
      'Current trip ETA',
    ]
    const rows = filtered.map((d) => {
      const truck = d.assignedTruckId ? truckById(d.assignedTruckId) : undefined
      const trip = activeTripFor(d.id)
      return [
        d.name,
        d.phone,
        STATUS_LABEL[d.status],
        d.homeBase,
        d.experienceYears,
        d.licenceNo,
        d.licenceExpiry,
        truck?.plate ?? '',
        trip ? `${trip.origin} → ${trip.destination}` : '',
        trip?.etaDate ?? '',
      ]
    })
    const filename = csvExportName(
      'truckops-drivers',
      [
        statusFilter !== 'all' && statusFilter.replace('_', '-'),
        licenceAlertsOnly && 'licence-alerts',
        unassignedOnly && 'unassigned',
      ],
      query,
      todayIso(),
    )
    downloadCsv(filename, toCsv([header, ...rows]))
  }

  const expiredCount = useMemo(
    () => drivers.filter((d) => isExpired(d.licenceExpiry)).length,
    [],
  )

  const licenceAlertCount = useMemo(
    () => drivers.filter((d) => hasLicenceAlert(d.licenceExpiry)).length,
    [],
  )

  const unassignedCount = useMemo(
    () => drivers.filter((d) => !d.assignedTruckId).length,
    [],
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Drivers</h1>
          <p className="text-sm text-slate-500 mt-1">
            Licence, home base, assignment — keep the roster current
            {expiredCount > 0 ? (
              <span className="ml-1 text-red-600 font-medium">
                · {expiredCount} licence{expiredCount === 1 ? '' : 's'} expired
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
            <span className="sr-only"> of the {filtered.length} drivers shown</span>
          </button>
          <button
            type="button"
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            Add driver
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="driver-search" className="sr-only">
            Search drivers by name, phone, base, licence, or truck plate
          </label>
          <input
            ref={searchRef}
            id="driver-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, phone, plate…"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter by driver status"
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
          <label htmlFor="driver-sort" className="sr-only">
            Sort drivers
          </label>
          <select
            id="driver-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as DriverSort)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          {licenceAlertCount > 0 ? (
            <button
              type="button"
              aria-pressed={licenceAlertsOnly}
              onClick={() => setLicenceAlertsOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                licenceAlertsOnly
                  ? 'bg-orange-600 text-white'
                  : 'bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100'
              }`}
            >
              Licence alerts ({licenceAlertCount})
            </button>
          ) : null}
          {unassignedCount > 0 ? (
            <button
              type="button"
              aria-pressed={unassignedOnly}
              onClick={() => setUnassignedOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                unassignedOnly
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              Unassigned ({unassignedCount})
            </button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-500 shadow-sm">
          <p>No drivers match this search, status, licence alert, or unassigned filter.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((d) => {
            const truck = d.assignedTruckId ? truckById(d.assignedTruckId) : null
            const licenceBad = hasLicenceAlert(d.licenceExpiry)
            const wa = whatsappHref(d.phone)
            const tel = telHref(d.phone)
            const activeTrip = activeTripFor(d.id)
            return (
              <div
                key={d.id}
                className={`rounded-xl border bg-white p-5 shadow-sm space-y-3 ${
                  licenceBad ? 'border-orange-200' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display font-semibold text-slate-900">{d.name}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {d.homeBase} · {d.experienceYears} yrs
                    </p>
                  </div>
                  <StatusBadge status={d.status} />
                </div>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex justify-between gap-2 items-start">
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="font-medium text-slate-800 text-right space-y-1">
                      <div>
                        {tel ? (
                          <a
                            href={tel}
                            className="text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 rounded"
                          >
                            {d.phone}
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </div>
                      {wa ? (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 rounded"
                          aria-label={`WhatsApp ${d.name} (opens in a new tab)`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          WhatsApp
                        </a>
                      ) : null}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Licence</dt>
                    <dd className="font-mono text-xs text-slate-700">{d.licenceNo}</dd>
                  </div>
                  <div className="flex justify-between gap-2 items-center">
                    <dt className="text-slate-500">Valid till</dt>
                    <LicenceDate value={d.licenceExpiry} />
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Truck</dt>
                    <dd className="font-medium text-slate-800">
                      {truck ? (
                        <Link
                          to={`/app/trucks?q=${encodeURIComponent(truck.plate)}`}
                          className="text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 rounded"
                        >
                          {truck.plate}
                          <span className="sr-only"> — open in Trucks</span>
                        </Link>
                      ) : (
                        'Unassigned'
                      )}
                    </dd>
                  </div>
                  {activeTrip ? (
                    <div className="flex justify-between gap-2 items-start">
                      <dt className="text-slate-500">Current trip</dt>
                      <CurrentTrip trip={activeTrip} driverName={d.name} />
                    </div>
                  ) : null}
                </dl>
              </div>
            )
          })}
        </div>
      )}

      <p role="status" aria-live="polite" className="text-xs text-slate-500">
        Showing {filtered.length} of {drivers.length} drivers
      </p>
    </div>
  )
}
