import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Download, MessageCircle, Phone, Search, X } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import { driverById, expenses, formatInr, tripById, trips, truckById } from '../data/mock'
import type { Trip, TripStatus } from '../types'

import { csvExportName, downloadCsv, toCsv } from '../utils/csv'
import { formatDateIn, overdueByLabel, todayIso } from '../utils/dates'
import { telHref, whatsappHref } from '../utils/phone'
import { plateMatches } from '../utils/plates'
import { isFlagParam, normalizeParam } from '../utils/params'
import { searchWords } from '../utils/search'

const STATUS_LABEL: Record<TripStatus, string> = {
  planned: 'Planned',
  in_transit: 'In transit',
  delivered: 'Delivered',
  settled: 'Settled',
}

const STATUS_FILTERS: { id: 'all' | TripStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'planned', label: STATUS_LABEL.planned },
  { id: 'in_transit', label: STATUS_LABEL.in_transit },
  { id: 'delivered', label: STATUS_LABEL.delivered },
  { id: 'settled', label: STATUS_LABEL.settled },
]

function parseStatusParam(value: string | null): 'all' | TripStatus {
  const wanted = normalizeParam(value)
  const match = STATUS_FILTERS.find((f) => f.id !== 'all' && f.id === wanted)
  return match ? (match.id as TripStatus) : 'all'
}

function isEtaOverdue(trip: Trip, today = todayIso()) {
  return (
    (trip.status === 'in_transit' || trip.status === 'planned') &&
    trip.etaDate < today
  )
}

/** Logged expense lines per trip, so cards can link to that trip's costs in Finances. */
const EXPENSE_COUNT_BY_TRIP = expenses.reduce<Record<string, number>>((acc, e) => {
  if (e.tripId) acc[e.tripId] = (acc[e.tripId] ?? 0) + 1
  return acc
}, {})

function margin(trip: Trip) {
  return trip.freightInr - trip.dieselInr - trip.tollInr
}

function marginPct(trip: Trip) {
  if (trip.freightInr <= 0) return null
  return Math.round((margin(trip) / trip.freightInr) * 100)
}

/** Thin margin after diesel + toll — flag lanes that barely cover variable cost. */
const THIN_MARGIN_PCT = 25

function isThinMargin(trip: Trip) {
  const pct = marginPct(trip)
  return pct != null && pct < THIN_MARGIN_PCT
}

function dieselPerKm(trip: Trip) {
  if (trip.distanceKm <= 0) return null
  return Math.round(trip.dieselInr / trip.distanceKm)
}

/** Broker freight rate per km — compare lanes before accepting a load. */
function freightPerKm(trip: Trip) {
  if (trip.distanceKm <= 0) return null
  return Math.round(trip.freightInr / trip.distanceKm)
}

/** Cash still to collect after driver advance (common Indian trip settlement). */
function balanceDue(trip: Trip) {
  return trip.freightInr - trip.advanceInr
}

/** Balance still to collect on a trip: freight minus advance, or 0 once it is settled. */
function outstandingBalance(trip: Trip) {
  return trip.status === 'settled' ? 0 : balanceDue(trip)
}

/** Unsettled trips that still owe freight after the driver advance. */
function hasBalanceDue(trip: Trip) {
  return trip.status !== 'settled' && balanceDue(trip) > 0
}

type TripSort = 'departure_desc' | 'eta_asc' | 'margin_pct_desc' | 'balance_desc'

const SORT_OPTIONS: { id: TripSort; label: string }[] = [
  { id: 'departure_desc', label: 'Latest departure' },
  { id: 'eta_asc', label: 'ETA soonest' },
  { id: 'margin_pct_desc', label: 'Highest margin %' },
  { id: 'balance_desc', label: 'Most balance due' },
]

/** Read a sort order from ?sort= so links can open, e.g., most balance due first. */
function parseSortParam(value: string | null): TripSort {
  const wanted = normalizeParam(value)
  const match = SORT_OPTIONS.find((o) => o.id === wanted)
  return match ? match.id : 'departure_desc'
}

/** Signed difference that treats two -Infinity values (no margin) as equal instead of NaN. */
function numberDesc(a: number, b: number) {
  return a === b ? 0 : b - a
}

/** Ties fall back to the latest departure, then trip id, so equal values keep a stable order. */
function byDepartureDesc(a: Trip, b: Trip) {
  return b.departureDate.localeCompare(a.departureDate) || a.id.localeCompare(b.id)
}

function compareTrips(a: Trip, b: Trip, sort: TripSort) {
  switch (sort) {
    case 'eta_asc':
      return a.etaDate.localeCompare(b.etaDate) || byDepartureDesc(a, b)
    case 'margin_pct_desc':
      return (
        numberDesc(marginPct(a) ?? -Infinity, marginPct(b) ?? -Infinity) || byDepartureDesc(a, b)
      )
    case 'balance_desc':
      // Settled trips are already paid, so they rank as nothing to collect, like the
      // Collect badge and the to-collect total, instead of by freight minus advance.
      return outstandingBalance(b) - outstandingBalance(a) || byDepartureDesc(a, b)
    case 'departure_desc':
    default:
      return byDepartureDesc(a, b)
  }
}

export default function Trips() {
  // Deep links, e.g. /app/trips?balance=1, ?overdue=1, ?thin=1, ?status=in_transit
  // or ?q=<driver name>, open with that filter on. Unknown statuses fall back to All.
  const [searchParams] = useSearchParams()
  const [statusFilter, setStatusFilter] = useState<'all' | TripStatus>(() =>
    parseStatusParam(searchParams.get('status')),
  )
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '')
  // Flag deep links are ignored when no trip qualifies: the chip is hidden then, so the
  // filter could not be switched off and the page would open on an empty list.
  const [overdueOnly, setOverdueOnly] = useState(
    () => isFlagParam(searchParams.get('overdue')) && trips.some((t) => isEtaOverdue(t)),
  )
  const [thinMarginOnly, setThinMarginOnly] = useState(
    () => isFlagParam(searchParams.get('thin')) && trips.some((t) => isThinMargin(t)),
  )
  const [balanceDueOnly, setBalanceDueOnly] = useState(
    () => isFlagParam(searchParams.get('balance')) && trips.some((t) => hasBalanceDue(t)),
  )
  // ?sort=eta_asc|margin_pct_desc|balance_desc picks the order; unknown values keep latest departure.
  const [sort, setSort] = useState<TripSort>(() => parseSortParam(searchParams.get('sort')))
  // ?trip=<trip id> narrows the list to that one trip (Finances, Dashboard and Drivers link here).
  // Unknown ids are ignored so a stale link still opens the full list.
  const [tripFilter, setTripFilter] = useState<string | null>(() => {
    const id = normalizeParam(searchParams.get('trip'))
    return id && tripById(id) ? id : null
  })
  const filterTrip = tripFilter ? tripById(tripFilter) : undefined
  const searchRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => {
    const words = searchWords(query)
    const matches = trips.filter((t) => {
      if (tripFilter && t.id !== tripFilter) return false
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (overdueOnly && !isEtaOverdue(t)) return false
      if (thinMarginOnly && !isThinMargin(t)) return false
      if (balanceDueOnly && !hasBalanceDue(t)) return false
      if (words.length === 0) return true
      const truck = truckById(t.truckId)
      const driver = driverById(t.driverId)
      // Every word must match some field, so words can come from different fields.
      return words.every(
        (w) =>
          t.origin.toLowerCase().includes(w) ||
          t.destination.toLowerCase().includes(w) ||
          t.cargo.toLowerCase().includes(w) ||
          plateMatches(truck?.plate, w) ||
          (driver?.name.toLowerCase().includes(w) ?? false),
      )
    })
    return matches.sort((a, b) => compareTrips(a, b, sort))
  }, [tripFilter, statusFilter, query, overdueOnly, thinMarginOnly, balanceDueOnly, sort])

  const clearFilters = () => {
    setQuery('')
    setTripFilter(null)
    setStatusFilter('all')
    setOverdueOnly(false)
    setThinMarginOnly(false)
    setBalanceDueOnly(false)
    // Clearing brings the list back, which removes this button and would drop keyboard
    // focus on <body>. Move it to the search box instead.
    searchRef.current?.focus()
  }

  const clearTripFilter = () => {
    setTripFilter(null)
    // The trip chip removes itself, so keep focus on the page by moving it to the search box.
    searchRef.current?.focus()
  }

  /** Export the trips currently shown as a P&L sheet for the accountant or broker. */
  const exportCsv = () => {
    const header = [
      'Trip ID',
      'Origin',
      'Destination',
      'Status',
      'Cargo',
      'Truck',
      'Driver',
      'Departure',
      'ETA',
      'Distance (km)',
      'Freight (INR)',
      'Diesel (INR)',
      'Toll (INR)',
      'Advance (INR)',
      'Balance due (INR)',
      'Freight per km (INR)',
      'Diesel per km (INR)',
      'Est. margin (INR)',
      'Margin %',
    ]
    const rows = filtered.map((t) => {
      const pct = marginPct(t)
      // Same per-km rates as the cards, so lanes can be compared in the sheet too.
      const fpk = freightPerKm(t)
      const dpk = dieselPerKm(t)
      return [
        t.id,
        t.origin,
        t.destination,
        // Same wording as the status chips, not the raw "in_transit" key.
        STATUS_LABEL[t.status],
        t.cargo,
        truckById(t.truckId)?.plate ?? '',
        driverById(t.driverId)?.name ?? '',
        t.departureDate,
        t.etaDate,
        t.distanceKm,
        t.freightInr,
        t.dieselInr,
        t.tollInr,
        t.advanceInr,
        // Settled trips are already paid; export 0 so the column sums to what is still to collect.
        t.status === 'settled' ? 0 : balanceDue(t),
        fpk ?? '',
        dpk ?? '',
        margin(t),
        pct ?? '',
      ]
    })
    const filename = csvExportName(
      'truckops-trips',
      [
        statusFilter !== 'all' && statusFilter.replace('_', '-'),
        overdueOnly && 'overdue-eta',
        thinMarginOnly && 'thin-margin',
        balanceDueOnly && 'balance-due',
        filterTrip && `trip-${filterTrip.id}`,
      ],
      query,
      todayIso(),
    )
    downloadCsv(filename, toCsv([header, ...rows]))
  }

  // Money on the trips currently shown, so a filtered view reads as a mini P&L.
  const shownTotals = useMemo(
    () =>
      filtered.reduce(
        (acc, t) => ({
          freight: acc.freight + t.freightInr,
          balance: acc.balance + (hasBalanceDue(t) ? balanceDue(t) : 0),
        }),
        { freight: 0, balance: 0 },
      ),
    [filtered],
  )

  const overdueCount = useMemo(
    () => trips.filter((t) => isEtaOverdue(t)).length,
    [],
  )

  const thinMarginCount = useMemo(
    () => trips.filter((t) => isThinMargin(t)).length,
    [],
  )

  const balanceDueCount = useMemo(
    () => trips.filter((t) => hasBalanceDue(t)).length,
    [],
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Trips</h1>
          <p className="text-sm text-slate-500 mt-1">
            Lanes, freight, diesel ₹ & FASTag — trip P&L at a glance
            {overdueCount > 0 ? (
              <span className="ml-1 text-red-600 font-medium">
                · {overdueCount} overdue ETA{overdueCount === 1 ? '' : 's'}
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
            <span className="sr-only"> of the {filtered.length} trips shown</span>
          </button>
          <button
            type="button"
            className="rounded-lg bg-amber-500 px-3.5 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2"
          >
            Plan trip
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="trip-search" className="sr-only">
            Search trips by lane, cargo, plate, or driver
          </label>
          <input
            ref={searchRef}
            id="trip-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lane, cargo, plate…"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter by trip status"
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
          <label htmlFor="trip-sort" className="sr-only">
            Sort trips
          </label>
          <select
            id="trip-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as TripSort)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          {overdueCount > 0 ? (
            <button
              type="button"
              aria-pressed={overdueOnly}
              onClick={() => setOverdueOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                overdueOnly
                  ? 'bg-red-600 text-white'
                  : 'bg-red-50 text-red-800 border border-red-200 hover:bg-red-100'
              }`}
            >
              Overdue ETA ({overdueCount})
            </button>
          ) : null}
          {thinMarginCount > 0 ? (
            <button
              type="button"
              aria-pressed={thinMarginOnly}
              onClick={() => setThinMarginOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                thinMarginOnly
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100'
              }`}
            >
              Thin margin &lt;{THIN_MARGIN_PCT}% ({thinMarginCount})
            </button>
          ) : null}
          {balanceDueCount > 0 ? (
            <button
              type="button"
              aria-pressed={balanceDueOnly}
              onClick={() => setBalanceDueOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 ${
                balanceDueOnly
                  ? 'bg-sky-700 text-white'
                  : 'bg-sky-50 text-sky-900 border border-sky-200 hover:bg-sky-100'
              }`}
            >
              Balance due ({balanceDueCount})
            </button>
          ) : null}
          {filterTrip ? (
            <button
              type="button"
              onClick={clearTripFilter}
              aria-label={`Remove trip filter: ${filterTrip.origin} to ${filterTrip.destination}`}
              className="inline-flex items-center gap-1 rounded-full bg-sky-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
            >
              Trip: {filterTrip.origin} → {filterTrip.destination}
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-500 shadow-sm">
          <p>No trips match this search, trip, status, overdue ETA, thin-margin, or balance-due filter.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Trips">
          {filtered.map((trip) => {
            const truck = truckById(trip.truckId)
            const driver = driverById(trip.driverId)
            const m = margin(trip)
            const dpk = dieselPerKm(trip)
            const fpk = freightPerKm(trip)
            const mp = marginPct(trip)
            const due = balanceDue(trip)
            const overdue = isEtaOverdue(trip)
            const thin = isThinMargin(trip)
            const owes = hasBalanceDue(trip)
            const expenseCount = EXPENSE_COUNT_BY_TRIP[trip.id] ?? 0
            const canReachDriver =
              trip.status === 'planned' || trip.status === 'in_transit'
            const callHref = canReachDriver ? telHref(driver?.phone) : null
            const waHref = canReachDriver ? whatsappHref(driver?.phone) : null
            return (
              <li
                key={trip.id}
                className={`rounded-xl border bg-white p-5 shadow-sm ${
                  overdue ? 'border-red-200' : thin ? 'border-amber-200' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display text-lg font-semibold text-slate-900">
                        {trip.origin} → {trip.destination}
                      </h2>
                      <StatusBadge status={trip.status} />
                      {overdue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-800">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          ETA {overdueByLabel(trip.etaDate)}
                        </span>
                      ) : null}
                      {thin ? (
                        <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900">
                          Thin margin
                          <span className="sr-only">
                            {' '}
                            (under {THIN_MARGIN_PCT}% after diesel and toll)
                          </span>
                        </span>
                      ) : null}
                      {owes ? (
                        <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-900">
                          Collect
                          <span className="sr-only">
                            {' '}
                            ({formatInr(due)} still due after advance)
                          </span>
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-slate-500 mt-1">
                      {trip.cargo} · {trip.distanceKm.toLocaleString('en-IN')} km
                      {truck ? (
                        <>
                          {' · '}
                          <Link
                            to={`/app/trucks?q=${encodeURIComponent(truck.plate)}`}
                            className="rounded text-slate-600 hover:text-sky-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                          >
                            {truck.plate}
                            <span className="sr-only"> — open in Trucks</span>
                          </Link>
                        </>
                      ) : null}
                      {driver ? (
                        <>
                          {' · '}
                          <Link
                            to={`/app/drivers?q=${encodeURIComponent(driver.name)}`}
                            className="rounded text-slate-600 hover:text-sky-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                          >
                            {driver.name}
                            <span className="sr-only"> — open in Drivers</span>
                          </Link>
                        </>
                      ) : null}
                      {(callHref || waHref) && driver ? (
                        <span className="ml-2 inline-flex items-center gap-2">
                          {callHref ? (
                            <a
                              href={callHref}
                              aria-label={`Call ${driver.name} (${driver.phone})`}
                              className="inline-flex items-center gap-1 rounded text-xs font-medium text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                            >
                              <Phone className="h-3 w-3" aria-hidden="true" />
                              Call
                            </a>
                          ) : null}
                          {waHref ? (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`WhatsApp ${driver.name} (opens in a new tab)`}
                              className="inline-flex items-center gap-1 rounded text-xs font-medium text-emerald-700 hover:text-emerald-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                            >
                              <MessageCircle className="h-3 w-3" aria-hidden="true" />
                              WhatsApp
                            </a>
                          ) : null}
                        </span>
                      ) : null}
                    </p>
                    <p
                      className={`text-xs mt-1 ${
                        overdue ? 'text-red-700 font-medium' : 'text-slate-400'
                      }`}
                    >
                      Dep {formatDateIn(trip.departureDate)} · ETA {formatDateIn(trip.etaDate)}
                      {overdue ? (
                        <span className="sr-only"> (ETA {overdueByLabel(trip.etaDate)})</span>
                      ) : null}
                    </p>
                    {expenseCount > 0 ? (
                      <Link
                        to={`/app/finances?trip=${encodeURIComponent(trip.id)}`}
                        className="mt-1 inline-block rounded text-xs font-medium text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                      >
                        {expenseCount} expense{expenseCount === 1 ? '' : 's'} logged
                        <span className="sr-only">
                          {' '}
                          for {trip.origin} to {trip.destination} — open in Finances
                        </span>
                      </Link>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Freight</p>
                    <p className="font-display text-xl font-bold text-slate-900">
                      {formatInr(trip.freightInr)}
                    </p>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-8 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Diesel</dt>
                    <dd className="font-medium">{formatInr(trip.dieselInr)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Toll / FASTag</dt>
                    <dd className="font-medium">{formatInr(trip.tollInr)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Advance</dt>
                    <dd className="font-medium">{formatInr(trip.advanceInr)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">
                      {trip.status === 'settled' ? 'Balance' : 'Balance due'}
                    </dt>
                    <dd
                      className={`font-semibold ${
                        // Settled trips are already paid, so their balance is not flagged as owed.
                        owes ? 'text-amber-800' : due < 0 ? 'text-red-600' : 'text-slate-700'
                      }`}
                    >
                      {formatInr(due)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Freight ₹/km</dt>
                    <dd className="font-medium">{fpk != null ? formatInr(fpk) : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Diesel ₹/km</dt>
                    <dd className="font-medium">{dpk != null ? formatInr(dpk) : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Est. margin</dt>
                    <dd className={`font-semibold ${m >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {formatInr(m)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Margin %</dt>
                    <dd
                      className={`font-semibold ${
                        (mp ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {mp != null ? `${mp}%` : '—'}
                    </dd>
                  </div>
                </dl>
              </li>
            )
          })}
        </ul>
      )}

      <p role="status" aria-live="polite" aria-atomic="true" className="text-xs text-slate-500">
        Showing {filtered.length} of {trips.length} trips
        {filtered.length > 0 ? (
          <>
            {' · '}
            {formatInr(shownTotals.freight)} freight
            {shownTotals.balance > 0 ? <> · {formatInr(shownTotals.balance)} to collect</> : null}
          </>
        ) : null}
      </p>
    </div>
  )
}
