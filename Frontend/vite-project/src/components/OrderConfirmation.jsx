import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { useCatalog } from '../context/useCatalog.js'
import { getCityCenter } from '../data/catalogMeta.js'
import { fetchOrder, cancelOrder } from '../lib/api.js'
import { gsap, prefersReducedMotion, useGSAP } from '../lib/gsap.js'
import { formatEta, interpolateRoute, computeTracking } from '../lib/tracking.js'
import DeliveryMap from './DeliveryMap.jsx'
import FoodImage from './FoodImage.jsx'
import { PinIcon, StarIcon } from './icons.jsx'
import Spinner from './Spinner.jsx'

const PAYMENT_LABELS = {
  cod: 'Cash on delivery',
  upi: 'UPI',
  card: 'Credit / debit card',
}

function CheckIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 13l4 4L19 7" />
    </svg>
  )
}

function isValidPoint(point) {
  return (
    point &&
    Number.isFinite(Number(point.lat)) &&
    Number.isFinite(Number(point.lng))
  )
}

function formatAddressLines(address) {
  if (!address) return []
  const street = [address.line1, address.line2, address.landmark]
    .filter(Boolean)
    .join(', ')
  const region = [address.city, address.state, address.pincode]
    .filter(Boolean)
    .join(' · ')
  return [street, region].filter(Boolean)
}

export default function OrderConfirmation() {
  const { orderId } = useParams()
  const location = useLocation()
  const { user, token, initializing } = useAuth()
  const { dishesById } = useCatalog()

  const [order, setOrder] = useState(location.state?.order ?? null)
  const [error, setError] = useState('')
  const [cancelError, setCancelError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const pageRef = useRef(null)
  const orderKey = order?.id

  // The checkout button may have been scrolled into view; make sure the
  // confirmation page (and its map) always starts at the very top.
  useEffect(() => {
    if (!orderKey) return undefined
    window.scrollTo(0, 0)
    const raf = requestAnimationFrame(() => window.scrollTo(0, 0))
    const timer = setTimeout(() => window.scrollTo(0, 0), 140)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
    }
  }, [orderKey])

  /* GSAP: celebratory confirmation entrance once the order is available */
  useGSAP(
    () => {
      const scope = pageRef.current
      if (!scope || !orderKey || prefersReducedMotion()) return

      const q = (key) => scope.querySelector(`[data-order="${key}"]`)
      if (!q('check')) return

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

      tl.fromTo(
        q('check'),
        { opacity: 0, scale: 0.4, rotate: -30, y: 12 },
        {
          opacity: 1,
          scale: 1,
          rotate: 0,
          y: 0,
          duration: 0.75,
          ease: 'back.out(2.2)',
          clearProps: 'transform',
        },
      )
        .fromTo(
          scope.querySelectorAll('[data-order="head"]'),
          { opacity: 0, y: 20 },
          { opacity: 1, y: 0, duration: 0.55, stagger: 0.08 },
          '-=0.42',
        )
        .fromTo(
          scope.querySelectorAll('[data-order="meta"] > *'),
          { opacity: 0, y: 12, scale: 0.92 },
          { opacity: 1, y: 0, scale: 1, duration: 0.45, stagger: 0.06, ease: 'back.out(1.8)' },
          '-=0.35',
        )
        .fromTo(
          q('eta'),
          { opacity: 0, y: 24 },
          { opacity: 1, y: 0, duration: 0.55 },
          '-=0.3',
        )
        .fromTo(
          q('details'),
          { opacity: 0, y: 30 },
          { opacity: 1, y: 0, duration: 0.65, ease: 'expo.out' },
          '-=0.36',
        )
        .fromTo(
          q('actions'),
          { opacity: 0, y: 16 },
          { opacity: 1, y: 0, duration: 0.5 },
          '-=0.4',
        )

      /* Gentle levitation once the pop has landed */
      gsap.to(q('check'), {
        y: -7,
        duration: 2.1,
        ease: 'sine.inOut',
        repeat: -1,
        yoyo: true,
        delay: 0.9,
      })
    },
    { scope: pageRef, dependencies: [orderKey], revertOnUpdate: true },
  )

  useEffect(() => {
    if (order || !token) return

    let cancelled = false

    fetchOrder(token, orderId)
      .then((data) => {
        if (!cancelled) setOrder(data.order)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Could not load this order.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [order, orderId, token])

  // Live clock — re-renders the ETA countdown between server polls.
  useEffect(() => {
    if (!order) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [order])

  // Poll the backend while the order is still in flight. The server computes
  // the lifecycle stage (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY →
  // DELIVERED) from the order's real timeline.
  const currentStatus = String(order?.status || '').toUpperCase()
  useEffect(() => {
    if (!token || !orderId) return undefined
    if (currentStatus === 'DELIVERED' || currentStatus === 'CANCELLED') return undefined
    let cancelled = false
    const poll = () => {
      fetchOrder(token, orderId)
        .then((data) => {
          if (!cancelled && data?.order) setOrder(data.order)
        })
        .catch(() => {
          /* transient network error — keep the last known state and retry */
        })
    }
    const timer = setInterval(poll, 2000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [orderId, token, currentStatus])

  const handleCancel = async () => {
    if (cancelling || !token) return
    setCancelling(true)
    setCancelError('')
    try {
      await cancelOrder(token, orderId)
      const data = await fetchOrder(token, orderId)
      setOrder(data.order)
    } catch (err) {
      setCancelError(err.message || 'Could not cancel this order.')
    } finally {
      setCancelling(false)
    }
  }

  const tracking = useMemo(
    () => (order ? computeTracking(order, now) : null),
    [order, now],
  )

  const restaurantPoint = useMemo(() => {
    if (!order) return null
    if (isValidPoint(order.restaurant)) {
      return { lat: Number(order.restaurant.lat), lng: Number(order.restaurant.lng) }
    }
    return getCityCenter(order.delivery_address?.city || 'Bengaluru')
  }, [order])

  const destinationPoint = useMemo(() => {
    if (!order) return null
    if (isValidPoint(order.delivery_location)) {
      return {
        lat: Number(order.delivery_location.lat),
        lng: Number(order.delivery_location.lng),
      }
    }
    return getCityCenter(order.delivery_address?.city || 'Bengaluru')
  }, [order])

  const riderPosition = useMemo(() => {
    if (!restaurantPoint || !destinationPoint || !tracking) return restaurantPoint
    return interpolateRoute(
      restaurantPoint,
      destinationPoint,
      tracking.cancelled ? 0 : tracking.progress,
    )
  }, [restaurantPoint, destinationPoint, tracking])

  const displayError =
    !order && !token && !initializing ? 'Please log in to view this order.' : error
  const loading = !order && !displayError && (initializing || Boolean(token))

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Foodie'

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-orange-100 bg-white px-10 py-14 shadow-sm">
          <Spinner className="h-8 w-8 text-orange-500" />
          <p className="text-sm font-medium text-stone-500">Fetching your order…</p>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5] px-4 py-14">
        <div className="w-full max-w-lg rounded-3xl border border-orange-100 bg-white px-6 py-16 text-center shadow-sm">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-orange-50 text-3xl">
            🧞
          </div>
          <h1 className="mt-5 text-2xl font-black tracking-tight text-stone-900">
            We couldn&apos;t find that order
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-500">{displayError}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/"
              className="rounded-full bg-linear-to-r from-orange-500 to-rose-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600"
            >
              Back to home
            </Link>
            {!user && (
              <Link
                to="/login"
                className="rounded-full border border-orange-100 bg-white px-6 py-3 text-sm font-semibold text-stone-700 transition hover:border-orange-300 hover:text-orange-600"
              >
                Log in
              </Link>
            )}
          </div>
        </div>
      </div>
    )
  }

  const addressLines = formatAddressLines(order.delivery_address)
  const destinationLabel =
    order.delivery_address?.formatted ||
    addressLines.join(', ') ||
    'Your delivery address'
  const restaurantLabel = order.restaurant?.name || 'Twiggy Genie kitchen'
  const restaurantCity = order.restaurant?.city || order.delivery_address?.city || ''
  const progressPercent = tracking.cancelled
    ? 0
    : Math.min(100, Math.max(0, Math.round(tracking.progress * 100)))
  const etaLabel = tracking.cancelled
    ? 'Cancelled'
    : tracking.statusKey === 'delivered'
      ? 'Delivered'
      : formatEta(tracking.etaSeconds)
  const riderStatus = tracking.cancelled
    ? 'Order cancelled'
    : tracking.statusKey === 'delivered'
      ? 'Delivered your order'
      : ['placed', 'accepted', 'preparing'].includes(tracking.statusKey)
        ? 'Assigned · waiting at the kitchen'
        : 'Heading to your address'
  const paymentLabel =
    PAYMENT_LABELS[order.payment_method || 'cod'] || PAYMENT_LABELS.cod
  // Same rule as the server: cancellable until the rider leaves the kitchen.
  const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(currentStatus)

  return (
    <div
      ref={pageRef}
      className="min-h-screen bg-[#fffaf5] text-stone-800 selection:bg-orange-200 selection:text-stone-900"
    >
      {/* ===== Navbar ===== */}
      <header className="sticky top-0 z-50 border-b border-orange-100/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-linear-to-br from-orange-500 to-rose-500 text-xl shadow-lg shadow-orange-500/30">
              🧞
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-lg font-extrabold tracking-tight text-stone-900">
                Twiggy Genie
              </span>
              <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-orange-500 sm:block">
                Food, wished &amp; delivered
              </span>
            </span>
          </Link>

          <Link
            to="/"
            className="rounded-full bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800"
          >
            Order more food
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        {/* Success header */}
        <div className="text-center">
          <div
            data-order="check"
            className={`relative mx-auto grid h-20 w-20 place-items-center rounded-full text-white ${
              tracking.cancelled
                ? 'bg-linear-to-br from-stone-400 to-stone-500 shadow-[0_22px_35px_-12px_rgba(120,113,108,0.65),inset_0_2px_0_rgba(255,255,255,0.35)]'
                : 'bg-linear-to-br from-green-400 to-emerald-500 shadow-[0_22px_35px_-12px_rgba(16,185,129,0.65),inset_0_2px_0_rgba(255,255,255,0.45)]'
            }`}
          >
            {tracking.cancelled ? (
              <span className="text-3xl font-black">×</span>
            ) : (
              <CheckIcon className="h-9 w-9" />
            )}
          </div>
          <p
            data-order="head"
            className={`mt-5 text-xs font-bold uppercase tracking-[0.2em] ${
              tracking.cancelled ? 'text-stone-500' : 'text-green-600'
            }`}
          >
            {tracking.cancelled ? 'Order cancelled' : 'Order confirmed'}
          </p>
          <h1
            data-order="head"
            className="mt-2 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl"
          >
            {tracking.cancelled ? `Order cancelled, ${firstName}` : `Thank you, ${firstName}!`}
          </h1>
          <p
            data-order="head"
            className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-stone-500 sm:text-base"
          >
            {tracking.cancelled
              ? 'This order was cancelled before it left the kitchen, so you will not be charged.'
              : 'Your wish has been granted — the kitchen has started cooking. Follow your rider live on the map below.'}
          </p>

          <div
            data-order="meta"
            className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold"
          >
            <span className="rounded-full border border-orange-100 bg-white px-3.5 py-1.5 text-stone-600 shadow-sm">
              Order #{order.id.slice(-6).toUpperCase()}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3.5 py-1.5 text-green-700">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  tracking.cancelled
                    ? 'bg-red-500'
                    : tracking.statusKey === 'delivered'
                      ? 'bg-green-500'
                      : 'bg-orange-500'
                }`}
              />
              {tracking.cancelled
                ? 'Cancelled'
                : tracking.statusKey === 'delivered'
                  ? 'Delivered'
                  : tracking.label}
            </span>
            <span className="rounded-full bg-orange-50 px-3.5 py-1.5 text-stone-500">
              {new Date(order.created_at).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
            <span className="rounded-full bg-orange-50 px-3.5 py-1.5 text-stone-500">
              {paymentLabel}
            </span>
          </div>
        </div>

        {/* ===== Live tracking ===== */}
        <section
          data-order="eta"
          aria-label="Live order tracking"
          className="mt-8 overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_26px_50px_-26px_rgba(154,52,18,0.5)]"
        >
          <div className="flex flex-col gap-3 border-b border-orange-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-red-600">
                <span className="relative flex h-2 w-2">
                  {tracking.statusKey !== 'delivered' && !tracking.cancelled && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75 motion-reduce:animate-none" />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      tracking.statusKey === 'delivered'
                        ? 'bg-green-500'
                        : tracking.cancelled
                          ? 'bg-stone-400'
                          : 'bg-red-500'
                    }`}
                  />
                </span>
                {tracking.cancelled
                  ? 'Cancelled'
                  : tracking.statusKey === 'delivered'
                    ? 'Completed'
                    : 'Live tracking'}
              </span>
              <h2 className="text-lg font-black tracking-tight text-stone-900 sm:text-xl">
                {tracking.label}
              </h2>
            </div>
            <div className="flex items-baseline gap-2 sm:text-right">
              <span className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                {tracking.statusKey === 'delivered' ? 'Status' : 'Arriving in'}
              </span>
              <span
                className={`text-2xl font-black tabular-nums tracking-tight ${
                  tracking.statusKey === 'delivered' ? 'text-green-600' : 'text-orange-600'
                }`}
              >
                {etaLabel}
              </span>
            </div>
          </div>

          <div className="grid gap-0 lg:grid-cols-[1.25fr_0.75fr]">
            {/* Map */}
            <div className="relative h-[360px] overflow-hidden bg-orange-50 sm:h-[440px]">
              <DeliveryMap
                restaurant={restaurantPoint}
                destination={destinationPoint}
                riderPosition={riderPosition}
                restaurantLabel={`${restaurantLabel}${restaurantCity ? `, ${restaurantCity}` : ''}`}
                destinationLabel={destinationLabel}
              />
              <div className="pointer-events-none absolute left-3 top-3 z-[500] flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-stone-700 shadow">
                <span aria-hidden="true">🛵</span>
                {tracking.rider.name} is {tracking.statusKey === 'delivered' ? 'at your door' : 'on the route'}
              </div>
            </div>

            {/* Status timeline + rider */}
            <div className="flex flex-col gap-5 border-t border-orange-50 p-5 sm:p-6 lg:border-l lg:border-t-0">
              <div>
                <p className="text-sm font-semibold text-stone-700">
                  {tracking.subtitle}
                </p>
                <div
                  role="progressbar"
                  aria-label="Delivery progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPercent}
                  className="mt-3 h-2 overflow-hidden rounded-full bg-orange-100"
                >
                  <div
                    className="h-full rounded-full bg-linear-to-r from-orange-500 to-rose-500 transition-all duration-700"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              <ol className="space-y-3" aria-label="Delivery stages">
                {tracking.steps.map((step, index) => (
                  <li key={step.key} className="flex items-center gap-3">
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold transition ${
                        step.done
                          ? 'bg-green-500 text-white'
                          : step.active
                            ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30'
                            : 'border border-orange-100 bg-white text-stone-400'
                      }`}
                    >
                      {step.done ? <CheckIcon className="h-3.5 w-3.5" /> : index + 1}
                    </span>
                    <span
                      className={`text-sm ${
                        step.done || step.active
                          ? 'font-bold text-stone-900'
                          : 'font-medium text-stone-400'
                      }`}
                    >
                      {step.label}
                    </span>
                    {step.active && (
                      <span className="ml-auto rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-orange-600">
                        Now
                      </span>
                    )}
                  </li>
                ))}
              </ol>

              {/* Delivery partner card */}
              <div className="mt-auto rounded-2xl border border-orange-100 bg-orange-50/50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-orange-500">
                  Your delivery partner
                </p>
                <div className="mt-2.5 flex items-center gap-3">
                  <span
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-2xl shadow-sm"
                    aria-hidden="true"
                  >
                    {tracking.rider.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black text-stone-900">
                      {tracking.rider.name}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
                      <span className="inline-flex items-center gap-1 font-semibold text-stone-700">
                        <StarIcon className="h-3.5 w-3.5 text-amber-500" />
                        {tracking.rider.rating}
                      </span>
                      <span>·</span>
                      <span>{tracking.rider.deliveries.toLocaleString('en-IN')} deliveries</span>
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs">
                  <span className="font-semibold text-stone-600">
                    🛵 {tracking.rider.vehicle}
                  </span>
                  <span className="font-bold text-green-600">{riderStatus}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ===== Details grid ===== */}
        <div data-order="details" className="mt-6 grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
          {/* Order items */}
          <section className="overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_26px_50px_-26px_rgba(154,52,18,0.5)]">
            <div className="flex items-center justify-between gap-3 border-b border-orange-50 px-5 py-4 sm:px-6">
              <h2 className="text-base font-bold text-stone-900">Order details</h2>
              <Link
                to="/"
                className="text-xs font-bold text-orange-600 transition hover:text-orange-700"
              >
                Add more items
              </Link>
            </div>

            <ul className="divide-y divide-orange-50 px-5 sm:px-6">
              {order.items.map((item) => {
                const dish = dishesById.get(item.dish_id)

                return (
                  <li key={item.dish_id} className="flex items-center gap-4 py-4">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-orange-50">
                      <FoodImage
                        src={dish?.image}
                        alt={item.name}
                        emoji={dish?.emoji || '🍽️'}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-stone-900">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {item.qty} × ₹{item.price}
                        {dish?.restaurant ? ` · ${dish.restaurant}` : ''}
                      </p>
                      {dish?.city && (
                        <p className="mt-0.5 text-[11px] text-stone-400">{dish.city}</p>
                      )}
                    </div>
                    <p className="shrink-0 text-sm font-extrabold text-stone-900">
                      ₹{item.line_total}
                    </p>
                  </li>
                )
              })}
            </ul>

            <dl className="space-y-2.5 border-t border-orange-50 bg-orange-50/40 px-5 py-5 text-sm sm:px-6">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-stone-500">Subtotal</dt>
                <dd className="font-semibold text-stone-900">₹{order.subtotal}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-stone-500">Delivery fee</dt>
                <dd
                  className={
                    order.delivery_fee === 0
                      ? 'font-bold text-green-600'
                      : 'font-semibold text-stone-900'
                  }
                >
                  {order.delivery_fee === 0 ? 'Free' : `₹${order.delivery_fee}`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-stone-500">Taxes (5%)</dt>
                <dd className="font-semibold text-stone-900">₹{order.taxes}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-dashed border-orange-100 pt-3 text-base">
                <dt className="font-extrabold text-stone-900">Total paid</dt>
                <dd className="font-extrabold text-stone-900">₹{order.total}</dd>
              </div>
            </dl>
          </section>

          {/* Delivery + kitchen info */}
          <div className="space-y-6">
            <section className="rounded-3xl border border-orange-100 bg-white p-5 shadow-[0_26px_50px_-26px_rgba(154,52,18,0.5)] sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-stone-900">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-orange-50 text-orange-500">
                  <PinIcon />
                </span>
                Delivering to
              </h2>
              {order.delivery_address?.label && (
                <span className="mt-3 inline-block rounded-full bg-stone-900 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                  {order.delivery_address.label}
                </span>
              )}
              {addressLines.length > 0 ? (
                <>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-stone-800">
                    {addressLines[0]}
                  </p>
                  {addressLines[1] && (
                    <p className="mt-0.5 text-sm text-stone-500">{addressLines[1]}</p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm text-stone-500">
                  No delivery address was saved for this order.
                </p>
              )}
              {order.delivery_address?.phone && (
                <p className="mt-1.5 text-xs font-medium text-stone-500">
                  📞 {order.delivery_address.phone}
                </p>
              )}
            </section>

            <section className="rounded-3xl border border-orange-100 bg-white p-5 shadow-[0_26px_50px_-26px_rgba(154,52,18,0.5)] sm:p-6">
              <h2 className="text-base font-bold text-stone-900">Preparing kitchen</h2>
              <div className="mt-3 flex items-start gap-3 rounded-2xl bg-orange-50/60 p-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-xl shadow-sm">
                  🍳
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-stone-900">{restaurantLabel}</p>
                  {restaurantCity && (
                    <p className="mt-0.5 text-xs text-stone-500">{restaurantCity}</p>
                  )}
                  <p className="mt-1 text-[11px] font-medium text-stone-400">
                    Your food is freshly prepared and handed to the rider.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-orange-100 px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-stone-500">Payment</span>
                <span className="font-bold text-stone-800">
                  {paymentLabel} · ₹{order.total}
                </span>
              </div>
            </section>
          </div>
        </div>

        <div
          data-order="actions"
          className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center"
        >
          <Link
            to="/"
            className="btn-3d inline-flex w-full items-center justify-center rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600 sm:w-auto"
          >
            Order more food
          </Link>
          {canCancel && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancelling}
              className="btn-press inline-flex w-full items-center justify-center rounded-xl border border-red-200 bg-red-50 px-6 py-3 text-sm font-semibold text-red-600 transition hover:border-red-300 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {cancelling ? 'Cancelling…' : 'Cancel order'}
            </button>
          )}
          <Link
            to="/cart"
            className="btn-press inline-flex w-full items-center justify-center rounded-xl border border-orange-100 bg-white px-6 py-3 text-sm font-semibold text-stone-700 shadow-[0_5px_0_0_rgba(254,215,170,0.85)] transition hover:border-orange-300 hover:text-orange-600 sm:w-auto"
          >
            View cart
          </Link>
        </div>

        {cancelError && (
          <p role="alert" className="mt-3 text-center text-xs font-medium text-red-600">
            {cancelError}
          </p>
        )}
        {!canCancel && !tracking.cancelled && tracking.statusKey !== 'delivered' && (
          <p className="mt-3 text-center text-xs text-stone-400">
            Your order is already on its way, so it can no longer be cancelled.
          </p>
        )}

        <p className="mt-6 text-center text-xs text-stone-400">
          A copy of this order is saved to your Twiggy Genie account.
        </p>
      </main>
    </div>
  )
}
