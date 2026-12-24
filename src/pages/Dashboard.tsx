import { Truck, Users, MapPinned, IndianRupee, Fuel, AlertTriangle, Wallet, Phone, MessageCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import StatCard from '../components/StatCard'
import StatusBadge from '../components/StatusBadge'
import {
  drivers,
  financeSummary,
  formatInr,
  trips,
  trucks,
  truckById,
  driverById,
} from '../data/mock'
import type { Trip } from '../types'
import { daysUntil, dueInLabel, expiredAgoLabel, formatDateIn, isDueSoon, isExpired, overdueByLabel, todayIso } from '../utils/dates'
import { telHref, whatsappHref } from '../utils/phone'
import { kmSinceService, needsService } from '../utils/service'

function isEtaOverdue(trip: Trip, today = todayIso()) {
  return (
    (trip.status === 'in_transit' || trip.status === 'planned') &&
    trip.etaDate < today
  )
}

type DocAlert = {
  id: string
  label: string
  kind: 'fitness' | 'insurance' | 'service' | 'licence'
  detail: string
  severity: 'expired' | 'soon' | 'service'
  /** Orders alerts within a severity: oldest/nearest date first, or most km overdue first. */
  sortKey: number
}

export default function Dashboard() {
  const onTrip = trucks.filter((t) => t.status === 'on_trip').length
  const available = trucks.filter((t) => t.status === 'available').length
  const driversOnTrip = drivers.filter((d) => d.status === 'on_trip').length
  // Soonest ETA first so overdue and arriving-today trips sit at the top.
  const activeTrips = trips
    .filter((t) => t.status === 'in_transit' || t.status === 'planned')
    .sort((a, b) => a.etaDate.localeCompare(b.etaDate))
  const overdueEtaCount = activeTrips.filter((t) => isEtaOverdue(t)).length

  // Freight still owed after advance on anything not yet settled.
  const unsettledWithBalance = trips.filter(
    (t) => t.status !== 'settled' && t.freightInr - t.advanceInr > 0,
  )
  const toCollectInr = unsettledWithBalance.reduce(
    (sum, t) => sum + (t.freightInr - t.advanceInr),
    0,
  )

  const docAlerts: DocAlert[] = []
  for (const t of trucks) {
    if (isExpired(t.fitnessExpiry)) {
      docAlerts.push({
        id: `${t.id}-fitness`,
        label: t.plate,
        kind: 'fitness',
        detail: `fitness expired ${formatDateIn(t.fitnessExpiry)} (${expiredAgoLabel(t.fitnessExpiry)})`,
        severity: 'expired',
        sortKey: daysUntil(t.fitnessExpiry),
      })
    } else if (isDueSoon(t.fitnessExpiry)) {
      docAlerts.push({
        id: `${t.id}-fitness`,
        label: t.plate,
        kind: 'fitness',
        detail: `fitness due ${formatDateIn(t.fitnessExpiry)} (${dueInLabel(t.fitnessExpiry)})`,
        severity: 'soon',
        sortKey: daysUntil(t.fitnessExpiry),
      })
    }
    if (isExpired(t.insuranceExpiry)) {
      docAlerts.push({
        id: `${t.id}-insurance`,
        label: t.plate,
        kind: 'insurance',
        detail: `insurance expired ${formatDateIn(t.insuranceExpiry)} (${expiredAgoLabel(t.insuranceExpiry)})`,
        severity: 'expired',
        sortKey: daysUntil(t.insuranceExpiry),
      })
    } else if (isDueSoon(t.insuranceExpiry)) {
      docAlerts.push({
        id: `${t.id}-insurance`,
        label: t.plate,
        kind: 'insurance',
        detail: `insurance due ${formatDateIn(t.insuranceExpiry)} (${dueInLabel(t.insuranceExpiry)})`,
        severity: 'soon',
        sortKey: daysUntil(t.insuranceExpiry),
      })
    }
    if (needsService(t)) {
      docAlerts.push({
        id: `${t.id}-service`,
        label: t.plate,
        kind: 'service',
        detail: `${kmSinceService(t).toLocaleString('en-IN')} km since service`,
        severity: 'service',
        sortKey: -kmSinceService(t),
      })
    }
  }

  for (const d of drivers) {
    if (isExpired(d.licenceExpiry)) {
      docAlerts.push({
        id: `${d.id}-licence`,
        label: d.name,
        kind: 'licence',
        detail: `licence expired ${formatDateIn(d.licenceExpiry)} (${expiredAgoLabel(d.licenceExpiry)})`,
        severity: 'expired',
        sortKey: daysUntil(d.licenceExpiry),
      })
    } else if (isDueSoon(d.licenceExpiry)) {
      docAlerts.push({
        id: `${d.id}-licence`,
        label: d.name,
        kind: 'licence',
        detail: `licence due ${formatDateIn(d.licenceExpiry)} (${dueInLabel(d.licenceExpiry)})`,
        severity: 'soon',
        sortKey: daysUntil(d.licenceExpiry),
      })
    }
  }

  docAlerts.sort((a, b) => {
    const rank = { expired: 0, soon: 1, service: 2 }
    return rank[a.severity] - rank[b.severity] || a.sortKey - b.sortKey
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-sm text-slate-500 mt-1">
          Snapshot of fleet, trips, and cash for {financeSummary.monthLabel}
        </p>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Trucks on road"
          value={`${onTrip} / ${trucks.length}`}
          hint={`${available} available`}
          icon={Truck}
          to="/app/trucks?status=on_trip"
          linkLabel={`Trucks on road: ${onTrip} of ${trucks.length}, ${available} available. View trucks on trip`}
        />
        <StatCard
          label="Drivers rostered"
          value={String(drivers.length)}
          hint={`${driversOnTrip} on trip`}
          icon={Users}
          to="/app/drivers?status=on_trip"
          linkLabel={`Drivers rostered: ${drivers.length}, ${driversOnTrip} on trip. View drivers on trip`}
        />
        <StatCard
          label="Active trips"
          value={String(activeTrips.length)}
          hint="Planned + in transit"
          icon={MapPinned}
          to="/app/trips?sort=eta_asc"
          linkLabel={`Active trips: ${activeTrips.length} planned or in transit. View trips, soonest ETA first`}
        />
        <StatCard
          label="Month net"
          value={formatInr(financeSummary.netInr)}
          hint={`Revenue ${formatInr(financeSummary.revenueInr)}`}
          icon={IndianRupee}
          to="/app/finances"
          linkLabel={`Month net: ${formatInr(financeSummary.netInr)} on revenue of ${formatInr(financeSummary.revenueInr)}. View the cost breakdown in Finances`}
        />
      </div>

      {toCollectInr > 0 ? (
        <Link
          to="/app/trips?balance=1&sort=balance_desc"
          aria-label={`Cash to collect: ${formatInr(toCollectInr)} on ${unsettledWithBalance.length} unsettled trip${unsettledWithBalance.length === 1 ? '' : 's'}. View these trips, most due first`}
          className="rounded-xl border border-sky-200 bg-sky-50 px-5 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-sky-100/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
        >
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-sky-100 text-sky-800 flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-sky-950 text-sm">
                Cash to collect
              </h2>
              <p className="text-xs text-sky-800/80 mt-0.5">
                Freight still due after advance on{' '}
                {unsettledWithBalance.length} unsettled trip
                {unsettledWithBalance.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <p className="font-display text-xl font-bold text-sky-950">
            {formatInr(toCollectInr)}
          </p>
        </Link>
      ) : null}

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-slate-900">Live trips</h2>
            <span className="text-xs text-slate-500">
              {activeTrips.length} open
              {overdueEtaCount > 0 ? (
                <>
                  {' · '}
                  <Link
                    to="/app/trips?overdue=1"
                    className="rounded font-medium text-red-600 hover:text-red-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                  >
                    {overdueEtaCount} overdue ETA{overdueEtaCount === 1 ? '' : 's'}
                  </Link>
                </>
              ) : null}
            </span>
          </div>
          {activeTrips.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              No planned or in-transit trips right now.
            </p>
          ) : (
          <div className="divide-y divide-slate-100">
            {activeTrips.map((trip) => {
              const truck = truckById(trip.truckId)
              const driver = driverById(trip.driverId)
              const overdue = isEtaOverdue(trip)
              const callHref = telHref(driver?.phone)
              const waHref = whatsappHref(driver?.phone)
              return (
                <div
                  key={trip.id}
                  className={`px-5 py-4 flex flex-wrap items-center gap-3 justify-between ${
                    overdue ? 'bg-red-50/60' : ''
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-slate-900">
                        <Link
                          to={`/app/trips?trip=${encodeURIComponent(trip.id)}`}
                          className="rounded hover:text-sky-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                        >
                          {trip.origin} → {trip.destination}
                          <span className="sr-only"> — open trip in Trips</span>
                        </Link>
                      </p>
                      {overdue ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-800">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          ETA {overdueByLabel(trip.etaDate)}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {/* Plate and driver open that truck / driver, like the Trips cards. */}
                      {truck ? (
                        <Link
                          to={`/app/trucks?q=${encodeURIComponent(truck.plate)}`}
                          className="rounded hover:text-sky-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                        >
                          {truck.plate}
                          <span className="sr-only"> — open in Trucks</span>
                        </Link>
                      ) : null}
                      {truck && driver ? ' · ' : null}
                      {driver ? (
                        <Link
                          to={`/app/drivers?q=${encodeURIComponent(driver.name)}`}
                          className="rounded hover:text-sky-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                        >
                          {driver.name}
                          <span className="sr-only"> — open in Drivers</span>
                        </Link>
                      ) : null}
                      {(truck || driver) ? ' · ' : null}
                      {trip.cargo}
                    </p>
                    <p
                      className={`text-xs mt-0.5 ${
                        overdue ? 'text-red-700 font-medium' : 'text-slate-400'
                      }`}
                    >
                      ETA {formatDateIn(trip.etaDate)}
                      {overdue ? (
                        <span className="sr-only"> (ETA {overdueByLabel(trip.etaDate)})</span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {callHref && driver ? (
                      <a
                        href={callHref}
                        aria-label={`Call ${driver.name} (${driver.phone})`}
                        title={`Call ${driver.name}`}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 ${
                          overdue
                            ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                            : 'border-slate-200 bg-white text-sky-700 hover:bg-slate-50'
                        }`}
                      >
                        <Phone className="h-4 w-4" aria-hidden="true" />
                      </a>
                    ) : null}
                    {waHref && driver ? (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`WhatsApp ${driver.name} (opens in a new tab)`}
                        title={`WhatsApp ${driver.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-emerald-700 hover:bg-emerald-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      </a>
                    ) : null}
                    <span className="text-sm font-semibold text-slate-800">
                      {formatInr(trip.freightInr)}
                    </span>
                    <StatusBadge status={trip.status} />
                  </div>
                </div>
              )
            })}
          </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-5">
            <div className="flex items-center gap-2 text-amber-700 mb-3">
              <Fuel className="h-4 w-4" aria-hidden="true" />
              <h2 className="font-display font-semibold text-sm">Diesel & toll burn</h2>
            </div>
            <dl className="space-y-2 text-sm">
              {/* Diesel and toll each map to one expense category, so they open that list in Finances. */}
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  <Link
                    to="/app/finances?category=diesel"
                    className="rounded text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                  >
                    Diesel
                    <span className="sr-only"> — show diesel expenses in Finances</span>
                  </Link>
                </dt>
                <dd className="font-medium">{formatInr(financeSummary.dieselInr)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  <Link
                    to="/app/finances?category=toll"
                    className="rounded text-sky-700 hover:text-sky-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                  >
                    FASTag / toll
                    <span className="sr-only"> — show toll expenses in Finances</span>
                  </Link>
                </dt>
                <dd className="font-medium">{formatInr(financeSummary.tollInr)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2">
                <dt className="text-slate-500">Other ops</dt>
                <dd className="font-medium">{formatInr(financeSummary.otherExpenseInr)}</dd>
              </div>
            </dl>
          </div>

          {docAlerts.length > 0 ? (
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-5">
              <div className="flex items-center gap-2 text-orange-800 mb-2">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <h2 className="font-display font-semibold text-sm">
                  Docs, licences & service
                </h2>
              </div>
              <ul className="space-y-1.5 text-sm text-orange-900/80">
                {docAlerts.map((a) => (
                  <li key={a.id}>
                    {a.kind === 'licence' ? (
                      <Link
                        to={`/app/drivers?q=${encodeURIComponent(a.label)}`}
                        title={`Open ${a.label} in Drivers`}
                        className={`rounded underline decoration-orange-300 underline-offset-2 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 ${
                          a.severity === 'expired' ? 'font-semibold text-red-800' : ''
                        }`}
                      >
                        {a.label}
                      </Link>
                    ) : (
                      <Link
                        to={`/app/trucks?q=${encodeURIComponent(a.label)}`}
                        title={`Open ${a.label} in Trucks`}
                        className={`rounded underline decoration-orange-300 underline-offset-2 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 ${
                          a.severity === 'expired' ? 'font-semibold text-red-800' : ''
                        }`}
                      >
                        {a.label}
                      </Link>
                    )}{' '}
                    — {a.detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
