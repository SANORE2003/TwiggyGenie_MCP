import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAddress } from '../context/useAddress.js'
import { useAuth } from '../context/useAuth.js'
import { useCart } from '../context/useCart.js'
import { useCatalog } from '../context/useCatalog.js'
import { DISHES } from '../data/dishes.js'
import { cancelOrder, fetchOrders } from '../lib/api.js'
import { gsap, prefersReducedMotion, useGSAP } from '../lib/gsap.js'
import FoodImage from './FoodImage.jsx'
import LocationChip from './LocationChip.jsx'
import ScrollProgress from './ScrollProgress.jsx'
import Spinner from './Spinner.jsx'
import TiltCard from './TiltCard.jsx'

const LampStage = lazy(() => import('./three/LampStage.jsx'))

const FREE_DELIVERY_THRESHOLD = 500
const DELIVERY_FEE = 40
const TAX_RATE = 0.05

const SUGGESTED = DISHES.slice(0, 4)

const PAYMENT_LABELS = {
  cod: 'Cash on delivery',
  upi: 'UPI',
  card: 'Credit / debit card',
}

const ORDER_STATUS_LABELS = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

const ORDER_STATUS_STYLES = {
  PLACED: 'bg-orange-50 text-orange-600',
  ACCEPTED: 'bg-amber-50 text-amber-700',
  PREPARING: 'bg-amber-50 text-amber-700',
  OUT_FOR_DELIVERY: 'bg-blue-50 text-blue-700',
  DELIVERED: 'bg-green-50 text-green-700',
  CANCELLED: 'bg-stone-100 text-stone-500',
}

/* ---------- Icons ---------- */

function CartIcon({ className = 'h-5 w-5' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 4h2l2.4 11.2a2 2 0 002 1.6h7.7a2 2 0 002-1.6L20.5 8H6.2" />
      <circle cx="10" cy="20" r="1.4" />
      <circle cx="17" cy="20" r="1.4" />
    </svg>
  )
}

function TrashIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 7h16M9 7V4h6v3M6.5 7l.8 12.2A2 2 0 009.3 21h5.4a2 2 0 002-1.8L17.5 7M10 11v6M14 11v6" />
    </svg>
  )
}

function MinusIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 12h14" />
    </svg>
  )
}

function PlusIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function ArrowLeftIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  )
}

function ArrowRightIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function PinIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 21s7-5.6 7-11a7 7 0 10-14 0c0 5.4 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

function ShieldIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 10-4.1-1.7-7-5.6-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  )
}

/* ---------- Cart page ---------- */

export default function Cart() {
  const { user, token, logout, initializing } = useAuth()
  const { items, totalItems, subtotal, addItem, decrementItem, removeItem, clearCart } =
    useCart()
  const { loading: catalogLoading } = useCatalog()
  const { selectedAddress, openAddressModal } = useAddress()
  const navigate = useNavigate()
  const [orders, setOrders] = useState([])
  const [ordersError, setOrdersError] = useState('')
  const [cancellingId, setCancellingId] = useState('')
  const [cancelError, setCancelError] = useState('')

  const pageRef = useRef(null)
  const isEmpty = items.length === 0
  const bodyKey = user ? (isEmpty ? 'empty' : 'filled') : 'guest'

  // Orders placed through the Genie/MCP live on the backend; load them here so
  // they show up in the cart with full details and can be cancelled.
  useEffect(() => {
    if (!token) return undefined
    let cancelled = false
    const loadOrders = () => {
      fetchOrders(token)
        .then((data) => {
          if (cancelled) return
          setOrders(data.orders || [])
          setOrdersError('')
        })
        .catch((err) => {
          if (!cancelled) {
            setOrdersError(err.message || 'Could not load your orders.')
          }
        })
    }
    loadOrders()
    const timer = setInterval(loadOrders, 5000)
    window.addEventListener('focus', loadOrders)
    window.addEventListener('twiggy:order-placed', loadOrders)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('focus', loadOrders)
      window.removeEventListener('twiggy:order-placed', loadOrders)
    }
  }, [token])

  const handleCancelOrder = async (orderId) => {
    if (!token || cancellingId) return
    setCancellingId(orderId)
    setCancelError('')
    try {
      await cancelOrder(token, orderId)
      const data = await fetchOrders(token)
      setOrders(data.orders || [])
    } catch (err) {
      setCancelError(err.message || 'Could not cancel this order.')
    } finally {
      setCancellingId('')
    }
  }

  /* GSAP: heading entrance */
  useGSAP(
    () => {
      const scope = pageRef.current
      if (!scope || prefersReducedMotion()) return

      const head = scope.querySelectorAll('[data-cart="head"]')
      if (head.length === 0) return

      gsap.fromTo(
        head,
        { opacity: 0, y: 20 },
        {
          opacity: 1,
          y: 0,
          duration: 0.55,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'transform',
        },
      )
    },
    { scope: pageRef },
  )

  /* GSAP: empty-state pop vs. filled-cart stagger (replays on state switch) */
  useGSAP(
    () => {
      const scope = pageRef.current
      if (!scope || !user || prefersReducedMotion()) return

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

      if (isEmpty) {
        const box = scope.querySelector('[data-cart="empty"]')
        const suggestHead = scope.querySelector('[data-cart="suggest-head"]')
        const cards = scope.querySelectorAll('[data-cart="suggested"] > *')

        if (box) {
          tl.fromTo(
            box,
            { opacity: 0, y: 28, scale: 0.97 },
            { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: 'back.out(1.3)' },
          )
        }
        if (suggestHead) {
          tl.fromTo(
            suggestHead,
            { opacity: 0, y: 16 },
            { opacity: 1, y: 0, duration: 0.5 },
            '-=0.35',
          )
        }
        if (cards.length > 0) {
          tl.fromTo(
            cards,
            { opacity: 0, y: 26, scale: 0.95 },
            { opacity: 1, y: 0, scale: 1, duration: 0.6, stagger: 0.07 },
            '-=0.3',
          )
        }
      } else {
        const bar = scope.querySelector('[data-cart="filled-head"]')
        const rows = scope.querySelectorAll('[data-cart="item"]')
        const summary = scope.querySelector('[data-cart="summary"]')

        if (bar) {
          tl.fromTo(bar, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45 })
        }
        if (rows.length > 0) {
          tl.fromTo(
            rows,
            { opacity: 0, y: 24, scale: 0.98 },
            { opacity: 1, y: 0, scale: 1, duration: 0.55, stagger: 0.08 },
            '-=0.2',
          )
        }
        if (summary) {
          tl.fromTo(
            summary,
            { opacity: 0, y: 30 },
            { opacity: 1, y: 0, duration: 0.65, ease: 'expo.out' },
            '-=0.42',
          )
        }
      }
    },
    { scope: pageRef, dependencies: [bodyKey], revertOnUpdate: true },
  )

  // The cart is only available to logged-in users.
  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <Spinner className="h-8 w-8 text-orange-500" />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: { pathname: '/cart' } }} />
  }

  if (catalogLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <div className="flex flex-col items-center gap-3">
          <Spinner className="h-8 w-8 text-orange-500" />
          <p className="text-sm font-medium text-stone-500">Loading your cart…</p>
        </div>
      </div>
    )
  }

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Foodie'

  const deliveryFee =
    items.length === 0 ? 0 : subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE
  const taxes = Math.round(subtotal * TAX_RATE)
  const total = subtotal + deliveryFee + taxes

  const amountForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal)
  const freeDeliveryProgress = Math.min(
    100,
    Math.round((subtotal / FREE_DELIVERY_THRESHOLD) * 100),
  )

  const handleCheckout = () => {
    if (items.length === 0) return
    navigate('/checkout')
  }

  const ordersPanel = orders.length > 0 && (
    <section aria-label="Your orders" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-500">
            Order history
          </p>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-stone-900">
            Your orders
          </h2>
        </div>
        <p className="text-xs font-medium text-stone-500">
          Orders placed through the Genie or MCP appear here with live status.
        </p>
      </div>

      {ordersError && (
        <p role="alert" className="mt-3 text-xs font-medium text-red-600">
          {ordersError}
        </p>
      )}
      {cancelError && (
        <p role="alert" className="mt-3 text-xs font-medium text-red-600">
          {cancelError}
        </p>
      )}

      <div className="mt-5 space-y-4">
        {orders.map((order) => {
          const status = String(order.status || '').toUpperCase()
          const statusLabel = ORDER_STATUS_LABELS[status] || status || 'Placed'
          const statusStyle =
            ORDER_STATUS_STYLES[status] || 'bg-orange-50 text-orange-600'
          const canCancel = status === 'PLACED'
          const address = order.delivery_address
          const addressLine = address
            ? [
                address.line1,
                address.line2,
                address.landmark,
                address.city,
                address.state,
                address.pincode,
              ]
                .filter(Boolean)
                .join(', ')
            : ''
          const restaurantName = order.restaurant?.name
          const restaurantCity = order.restaurant?.city || address?.city || ''
          const paymentLabel =
            PAYMENT_LABELS[order.payment_method || 'cod'] || PAYMENT_LABELS.cod
          const cancelling = cancellingId === order.id

          return (
            <article
              key={order.id}
              data-cart="order"
              className="overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_18px_40px_-24px_rgba(154,52,18,0.45)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-50 px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-black text-stone-900">
                    Order #{String(order.id).slice(-6).toUpperCase()}
                  </h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusStyle}`}
                  >
                    {statusLabel}
                  </span>
                  {order.created_at && (
                    <span className="text-xs font-medium text-stone-400">
                      {new Date(order.created_at).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  )}
                </div>
                <Link
                  to={`/orders/${order.id}`}
                  className="rounded-full bg-stone-900 px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-stone-800"
                >
                  Track order →
                </Link>
              </div>

              <div className="grid gap-5 px-5 py-4 sm:px-6 lg:grid-cols-[1.4fr_0.6fr]">
                <div>
                  <ul className="divide-y divide-orange-50">
                    {(order.items || []).map((item) => (
                      <li
                        key={item.dish_id || item.name}
                        className="flex items-center justify-between gap-3 py-2 text-sm"
                      >
                        <span className="min-w-0 font-semibold text-stone-800">
                          <span className="text-stone-500">{item.qty} × </span>
                          {item.name}
                        </span>
                        <span className="shrink-0 font-bold text-stone-900">
                          ₹{item.line_total}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                    {restaurantName && (
                      <span>
                        <span className="font-semibold text-stone-600">Kitchen:</span>{' '}
                        {restaurantName}
                        {restaurantCity ? `, ${restaurantCity}` : ''}
                      </span>
                    )}
                    <span>
                      <span className="font-semibold text-stone-600">Payment:</span>{' '}
                      {paymentLabel}
                    </span>
                    {addressLine && (
                      <span className="basis-full">
                        <span className="font-semibold text-stone-600">Deliver to:</span>{' '}
                        {addressLine}
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-orange-50/60 p-4">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-3">
                      <dt className="text-stone-500">Subtotal</dt>
                      <dd className="font-semibold text-stone-800">₹{order.subtotal}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-stone-500">Delivery fee</dt>
                      <dd className="font-semibold text-stone-800">
                        {order.delivery_fee === 0 ? 'Free' : `₹${order.delivery_fee}`}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-stone-500">Taxes</dt>
                      <dd className="font-semibold text-stone-800">₹{order.taxes}</dd>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-dashed border-orange-100 pt-2 text-sm">
                      <dt className="font-extrabold text-stone-900">Total</dt>
                      <dd className="font-extrabold text-stone-900">₹{order.total}</dd>
                    </div>
                  </dl>

                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(order.id)}
                      disabled={cancelling}
                      className="btn-press mt-4 inline-flex w-full items-center justify-center rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-600 transition hover:border-red-300 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {cancelling ? 'Cancelling…' : 'Cancel order'}
                    </button>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )

  return (
    <div
      ref={pageRef}
      className="min-h-screen bg-[#fffaf5] text-stone-800 selection:bg-orange-200 selection:text-stone-900"
    >
      <ScrollProgress />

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

          <nav className="hidden items-center gap-8 text-sm font-medium text-stone-500 md:flex">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 transition hover:text-orange-600"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Back to menu
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <LocationChip className="hidden lg:inline-flex" />

            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-2 rounded-full border border-orange-100 bg-white py-1.5 pl-1.5 pr-3.5 text-xs font-semibold text-stone-700 shadow-sm md:inline-flex">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-linear-to-br from-orange-500 to-rose-500 text-xs font-bold text-white">
                    {firstName.charAt(0).toUpperCase()}
                  </span>
                  Hi, {firstName}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  to="/login"
                  className="hidden rounded-full px-3 py-2 text-sm font-semibold text-stone-700 transition hover:text-orange-600 sm:inline-flex sm:px-4"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  className="rounded-full bg-linear-to-r from-orange-500 to-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600"
                >
                  Sign up
                </Link>
              </div>
            )}

            <Link
              to="/cart"
              aria-current="page"
              aria-label={`Cart, ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
              className="btn-press relative inline-flex items-center gap-2 rounded-full bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_5px_0_0_rgba(28,25,23,0.35),0_14px_22px_-12px_rgba(0,0,0,0.5)] transition hover:bg-stone-800"
            >
              <CartIcon className="h-4.5 w-4.5" />
              <span className="hidden sm:inline">Cart</span>
              {totalItems > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange-500 px-1 text-[11px] font-bold text-white">
                  {totalItems}
                </span>
              )}
            </Link>

            {user && (
              <button
                type="button"
                onClick={logout}
                className="btn-press rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:px-4 sm:py-2.5 sm:text-sm"
              >
                Log out
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        {/* Page heading */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <nav
              data-cart="head"
              className="mb-2 flex items-center gap-2 text-xs font-medium text-stone-400"
            >
              <Link to="/" className="transition hover:text-orange-600">
                Home
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-stone-600">Cart</span>
            </nav>
            <h1
              data-cart="head"
              className="flex items-center gap-3 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl"
            >
              Your cart
              {totalItems > 0 && (
                <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-bold text-orange-600">
                  {totalItems} {totalItems === 1 ? 'item' : 'items'}
                </span>
              )}
            </h1>
            <p data-cart="head" className="mt-2 text-sm text-stone-500 sm:text-base">
              {items.length > 0
                ? 'Almost there — review your wish list and proceed to checkout.'
                : 'Your next favourite meal is only one wish away.'}
            </p>
          </div>
        </div>

        {items.length === 0 ? (
          /* ===== Empty cart ===== */
          <div className="mt-10">
            {ordersPanel}
            <div
              data-cart="empty"
              className="rounded-3xl border border-dashed border-orange-200 bg-white/70 px-6 py-12 text-center"
            >
              <div
                role="img"
                aria-label="A 3D golden magic lamp with sparkles rising from its spout."
                className="mx-auto h-52 w-64"
              >
                <Suspense fallback={<div className="h-full w-full" aria-hidden="true" />}>
                  <LampStage className="h-full w-full" />
                </Suspense>
              </div>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-stone-900">
                Your cart is feeling light
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-stone-500">
                Looks like you haven&apos;t added anything yet. Explore the menu and
                let the genie grant your hunger wish.
              </p>
              <Link
                to="/"
                className="btn-3d mt-6 inline-flex items-center gap-2 rounded-full bg-linear-to-r from-orange-500 to-rose-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600"
              >
                Explore the menu
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>

            {/* Suggested dishes */}
            <div className="mt-12">
              <div data-cart="suggest-head" className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-500">
                    Genie suggests
                  </p>
                  <h2 className="mt-2 text-2xl font-black tracking-tight text-stone-900">
                    Popular picks to get you started
                  </h2>
                </div>
              </div>

              <div data-cart="suggested" className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {SUGGESTED.map((dish) => (
                  <div key={dish.id} className="h-full">
                    <TiltCard maxTilt={7} glare className="group h-full rounded-3xl">
                      <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_14px_30px_-18px_rgba(154,52,18,0.45)] transition-shadow duration-300 hover:shadow-[0_30px_50px_-22px_rgba(234,88,12,0.42)]">
                        <div className="relative aspect-[4/3] overflow-hidden bg-orange-50">
                          <FoodImage
                            src={dish.image}
                            alt={dish.name}
                            emoji={dish.emoji}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        </div>
                        <div className="flex flex-1 flex-col p-4">
                          <h3 className="text-sm font-bold leading-snug text-stone-900">
                            {dish.name}
                          </h3>
                          <p className="mt-1 text-xs text-stone-500">
                            {dish.restaurant} · {dish.city}
                          </p>
                          <div className="mt-3 flex items-center justify-between gap-3">
                            <p className="text-base font-extrabold text-stone-900">
                              ₹{dish.price}
                            </p>
                            <button
                              type="button"
                              onClick={() => addItem(dish.id)}
                              className="btn-press inline-flex items-center gap-1 rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white shadow-md shadow-orange-500/25 transition hover:bg-orange-600"
                            >
                              <PlusIcon className="h-3.5 w-3.5" />
                              Add
                            </button>
                          </div>
                        </div>
                      </article>
                    </TiltCard>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* ===== Filled cart ===== */
          <>
            <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1.65fr_1fr]">
            {/* Items */}
            <section aria-label="Cart items">
              <div data-cart="filled-head" className="mb-4 flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-stone-600">
                  {items.length} {items.length === 1 ? 'dish' : 'dishes'} in your cart
                </p>
                <button
                  type="button"
                  onClick={() => clearCart()}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-stone-500 transition hover:bg-red-50 hover:text-red-600"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Clear cart
                </button>
              </div>

              <ul className="space-y-4">
                {items.map((item) => {
                  const isVeg = item.diet === 'veg'

                  return (
                    <li
                      key={item.id}
                      data-cart="item"
                      className="lift-3d rounded-3xl border border-orange-100 bg-white p-4 shadow-[0_14px_30px_-18px_rgba(154,52,18,0.45)] sm:p-5"
                    >
                      <div className="flex gap-4 sm:gap-5">
                        <Link
                          to="/"
                          className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-orange-50 sm:h-28 sm:w-28"
                        >
                          <FoodImage
                            src={item.image}
                            alt={item.name}
                            emoji={item.emoji}
                            className="h-full w-full object-cover"
                          />
                        </Link>

                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    isVeg
                                      ? 'bg-green-50 text-green-700'
                                      : 'bg-red-50 text-red-700'
                                  }`}
                                >
                                  <span
                                    className={`grid h-2.5 w-2.5 place-items-center border ${
                                      isVeg ? 'border-green-600' : 'border-red-600'
                                    }`}
                                  >
                                    <span
                                      className={`h-1 w-1 rounded-full ${
                                        isVeg ? 'bg-green-600' : 'bg-red-600'
                                      }`}
                                    />
                                  </span>
                                  {isVeg ? 'Veg' : 'Non-veg'}
                                </span>
                                <span className="text-[11px] font-semibold uppercase tracking-wide text-orange-500">
                                  {item.category}
                                </span>
                              </div>

                              <h3 className="mt-1.5 truncate text-base font-bold text-stone-900 sm:text-lg">
                                {item.name}
                              </h3>
                              <p className="mt-0.5 text-sm text-stone-500">
                                {item.restaurant} · {item.city}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              aria-label={`Remove ${item.name} from cart`}
                              title="Remove from cart"
                              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-400 transition hover:bg-red-50 hover:text-red-600"
                            >
                              <TrashIcon className="h-4.5 w-4.5" />
                            </button>
                          </div>

                          <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-4">
                            <div className="flex items-center gap-3">
                              <div className="inline-flex items-center rounded-full border border-orange-100 bg-orange-50/50 p-1">
                                <button
                                  type="button"
                                  onClick={() => decrementItem(item.id)}
                                  aria-label={`Decrease quantity of ${item.name}`}
                                  className="btn-press grid h-8 w-8 place-items-center rounded-full bg-white text-stone-600 shadow-sm transition hover:text-orange-600"
                                >
                                  <MinusIcon className="h-3.5 w-3.5" />
                                </button>
                                <span
                                  className="w-8 text-center text-sm font-bold text-stone-900"
                                  aria-live="polite"
                                >
                                  {item.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addItem(item.id)}
                                  aria-label={`Increase quantity of ${item.name}`}
                                  className="btn-press grid h-8 w-8 place-items-center rounded-full bg-white text-stone-600 shadow-sm transition hover:text-orange-600"
                                >
                                  <PlusIcon className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <span className="text-xs font-medium text-stone-400">
                                ₹{item.price} each
                              </span>
                            </div>

                            <p className="text-lg font-extrabold text-stone-900">
                              ₹{item.lineTotal}
                            </p>
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>

              <Link
                to="/"
                className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-stone-600 transition hover:text-orange-600"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                Continue shopping
              </Link>
            </section>

            {/* Summary */}
            <aside className="space-y-4 lg:sticky lg:top-24">
              <div className="rounded-3xl border border-orange-100 bg-white p-5 shadow-[0_18px_40px_-24px_rgba(154,52,18,0.45)]">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-orange-50 text-orange-500">
                      <PinIcon className="h-4 w-4" />
                    </span>
                    Delivering to
                  </h2>
                  <button
                    type="button"
                    onClick={() => openAddressModal()}
                    className="rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-[11px] font-bold text-orange-600 transition hover:border-orange-300 hover:bg-orange-100"
                  >
                    {selectedAddress ? 'Change' : '+ Add'}
                  </button>
                </div>
                {selectedAddress ? (
                  <div className="mt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-stone-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        {selectedAddress.label}
                      </span>
                      {selectedAddress.source === 'gps' && (
                        <span className="rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-bold text-green-700">
                          📍 Current location
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-semibold leading-snug text-stone-800">
                      {[selectedAddress.line1, selectedAddress.line2, selectedAddress.landmark]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    <p className="mt-0.5 text-xs text-stone-500">
                      {[selectedAddress.city, selectedAddress.state, selectedAddress.pincode]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAddressModal()}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-orange-300 bg-orange-50/40 px-3 py-3 text-xs font-bold text-orange-600 transition hover:bg-orange-50"
                  >
                    + Add a delivery address
                  </button>
                )}
              </div>

              <div
                data-cart="summary"
                className="rounded-3xl border border-orange-100 bg-white p-6 shadow-[0_24px_50px_-24px_rgba(154,52,18,0.5),0_8px_16px_-10px_rgba(0,0,0,0.08)]"
              >
                <h2 className="text-lg font-bold text-stone-900">Bill details</h2>

                <dl className="mt-5 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-stone-500">
                      Subtotal ({totalItems} {totalItems === 1 ? 'item' : 'items'})
                    </dt>
                    <dd className="font-semibold text-stone-900">₹{subtotal}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-stone-500">Delivery fee</dt>
                    <dd
                      className={
                        deliveryFee === 0
                          ? 'font-bold text-green-600'
                          : 'font-semibold text-stone-900'
                      }
                    >
                      {deliveryFee === 0 ? 'Free' : `₹${deliveryFee}`}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-stone-500">Taxes (5%)</dt>
                    <dd className="font-semibold text-stone-900">₹{taxes}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-dashed border-orange-100 pt-3 text-base">
                    <dt className="font-extrabold text-stone-900">To pay</dt>
                    <dd className="font-extrabold text-stone-900">₹{total}</dd>
                  </div>
                </dl>

                {/* Free delivery progress */}
                <div className="mt-5 rounded-2xl bg-orange-50/70 p-4">
                  <p
                    className={`text-xs font-semibold ${
                      amountForFreeDelivery === 0 ? 'text-green-600' : 'text-orange-600'
                    }`}
                  >
                    {amountForFreeDelivery === 0
                      ? '🎉 Yay! You have unlocked free delivery.'
                      : `Add ₹${amountForFreeDelivery} more for free delivery`}
                  </p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-100">
                    <div
                      className="h-full rounded-full bg-linear-to-r from-orange-500 to-rose-500 transition-all duration-500"
                      style={{ width: `${freeDeliveryProgress}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCheckout}
                  className="btn-3d mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600"
                >
                  Proceed to billing
                  <ArrowRightIcon className="h-4 w-4" />
                </button>

                <Link
                  to="/"
                  className="btn-press mt-3 inline-flex w-full items-center justify-center rounded-xl border border-orange-100 bg-white px-5 py-3 text-sm font-semibold text-stone-700 shadow-[0_5px_0_0_rgba(254,215,170,0.85)] transition hover:border-orange-300 hover:text-orange-600"
                >
                  Add more items
                </Link>

                <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-medium text-stone-400">
                  <ShieldIcon className="h-3.5 w-3.5" />
                  100% secure payments · Easy refunds
                </p>
              </div>

              {!user && (
                <p className="mt-4 text-center text-xs text-stone-500">
                  You&apos;ll be asked to log in before checkout.
                </p>
              )}
            </aside>
          </div>
          {ordersPanel}
            </>
        )}
      </main>

      {/* ===== Footer ===== */}
      <footer className="mt-16 bg-stone-950 text-stone-400">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-linear-to-br from-orange-500 to-rose-500 text-xl">
              🧞
            </span>
            <div>
              <p className="text-base font-extrabold text-white">Twiggy Genie</p>
              <p className="text-xs text-stone-500">Food, wished &amp; delivered.</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <Link to="/" className="transition hover:text-orange-400">
              Home
            </Link>
            <Link to="/cart" className="transition hover:text-orange-400">
              Cart
            </Link>
            <Link to="/login" className="transition hover:text-orange-400">
              Log in
            </Link>
          </nav>

          <p className="text-xs text-stone-500">
            © {new Date().getFullYear()} Twiggy Genie. Made with 🧡 and a little magic.
          </p>
        </div>
      </footer>
    </div>
  )
}
