import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAddress } from '../context/useAddress.js'
import { useAuth } from '../context/useAuth.js'
import { useCart } from '../context/useCart.js'
import { useCatalog } from '../context/useCatalog.js'
import { createOrder, previewOrder } from '../lib/api.js'
import FoodImage from './FoodImage.jsx'
import LocationChip from './LocationChip.jsx'
import Spinner from './Spinner.jsx'

const FREE_DELIVERY_THRESHOLD = 500
const DELIVERY_FEE = 40
const TAX_RATE = 0.05

const PAYMENT_METHODS = [
  {
    id: 'cod',
    emoji: '💵',
    label: 'Cash on delivery',
    desc: 'Pay the rider when your food arrives',
  },
  {
    id: 'upi',
    emoji: '📱',
    label: 'UPI',
    desc: 'Google Pay / PhonePe / Paytm (demo)',
  },
  {
    id: 'card',
    emoji: '💳',
    label: 'Credit / debit card',
    desc: 'Visa, Mastercard, RuPay (demo)',
  },
]

// Share one in-flight preview per (user, cart, approval flags). React
// StrictMode mounts effects twice in development; without this the two
// requests raced and could hand the button a confirmation id the other
// request had just replaced, so "Place order" failed as "already used".
const inflightPreviews = new Map()

function requestPreview(token, payload, key) {
  const cacheKey = `${token}:${key}:${payload.confirm_high_value === true ? 'hv' : 'std'}:${payload.confirm_over_budget === true ? 'ob' : 'std'}`
  if (inflightPreviews.has(cacheKey)) return inflightPreviews.get(cacheKey)
  const promise = previewOrder(token, payload).finally(() => {
    if (inflightPreviews.get(cacheKey) === promise) inflightPreviews.delete(cacheKey)
  })
  inflightPreviews.set(cacheKey, promise)
  return promise
}

function ArrowLeftIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  )
}

function PinIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M12 21s7-5.6 7-11a7 7 0 10-14 0c0 5.4 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

function ShieldIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 10-4.1-1.7-7-5.6-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  )
}

function CheckIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M5 13l4 4L19 7" />
    </svg>
  )
}

function ConfirmDialog({ title, message, onCancel, onConfirm }) {
  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-black/50 px-4"
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
      >
        <h2 id="confirm-title" className="text-lg font-bold text-stone-900">
          {title}
        </h2>
        <p id="confirm-message" className="mt-2 text-sm text-stone-600">
          {message}
        </p>
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="flex-1 rounded-xl border border-stone-200 py-3 text-sm font-bold text-stone-600 transition hover:bg-stone-50"
          >
            Stop
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-orange-500 py-3 text-sm font-bold text-white transition hover:bg-orange-600"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Checkout() {
  const { user, token, initializing } = useAuth()
  const { items, totalItems, subtotal, clearCart } = useCart()
  const { loading: catalogLoading } = useCatalog()
  const { selectedAddress, openAddressModal } = useAddress()
  const navigate = useNavigate()

  const [payment, setPayment] = useState('cod')
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const [previewKey, setPreviewKey] = useState('')
  const [previewError, setPreviewError] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [previewNonce, setPreviewNonce] = useState(0)

  const itemsKey = useMemo(
    () => JSON.stringify(items.map((item) => [item.id, item.qty])),
    [items],
  )

  // Price the cart on the server (authoritative totals, guardrail checks and a
  // single-use confirmation id bound to this user). Re-run whenever the cart changes.
  useEffect(() => {
    if (!token || items.length === 0 || catalogLoading) return undefined
    let cancelled = false
    requestPreview(
      token,
      { items: items.map((item) => ({ id: item.id, qty: item.qty })) },
      itemsKey,
    )
      .then((data) => {
        if (cancelled) return
        setPreview(data)
        setPreviewKey(itemsKey)
        setPreviewError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setPreviewError({
          key: itemsKey,
          message: err.message || 'Could not price your cart. Please try again.',
        })
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, itemsKey, catalogLoading, previewNonce])

  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <Spinner className="h-8 w-8 text-orange-500" />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: { pathname: '/checkout' } }} />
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

  const localDeliveryFee =
    items.length === 0 ? 0 : subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE
  const localTaxes = Math.round(subtotal * TAX_RATE)
  const livePreview = preview && previewKey === itemsKey ? preview : null
  const billSubtotal = livePreview?.subtotal ?? subtotal
  const deliveryFee = livePreview?.delivery_fee ?? localDeliveryFee
  const taxes = livePreview?.taxes ?? localTaxes
  const total = livePreview?.total ?? subtotal + localDeliveryFee + localTaxes
  const needsHighValueConfirm = Boolean(livePreview?.requires_reconfirmation)
  const previewErrorText = previewError?.key === itemsKey ? previewError.message : ''
  const previewLoading =
    Boolean(token) &&
    items.length > 0 &&
    !livePreview &&
    previewError?.key !== itemsKey
  const shownError = error || previewErrorText
  const amountForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - billSubtotal)
  const freeDeliveryProgress = Math.min(
    100,
    Math.round((billSubtotal / FREE_DELIVERY_THRESHOLD) * 100),
  )

  const handlePlaceOrder = async ({ overBudgetOk = false, highValueOk = false } = {}) => {
    if (placing || items.length === 0) return

    if (!token) {
      navigate('/login', { state: { from: { pathname: '/checkout' } } })
      return
    }

    if (!selectedAddress) {
      setError('Please add a delivery address before placing your order.')
      openAddressModal()
      return
    }

    setDialog(null)
    setError('')
    setPlacing(true)

    const askHighValue = (amount) => {
      setDialog({
        title: 'High order value',
        message: `Your total is ₹${amount}. Do you want to continue to payment?`,
        approvals: { overBudgetOk, highValueOk: true },
      })
      setPlacing(false)
    }

    try {
      if (needsHighValueConfirm && !highValueOk) {
        askHighValue(total)
        return
      }

      const payload = { items: items.map((item) => ({ id: item.id, qty: item.qty })) }
      if (highValueOk) payload.confirm_high_value = true
      if (overBudgetOk) payload.confirm_over_budget = true

      // Always get a fresh, unused confirmation id
      const pv = await requestPreview(token, payload, itemsKey)
      setPreviewError(null)

      // Don't place the order if the user hasn't seen this total
      if (livePreview && pv.total !== livePreview.total) {
        setPreview(pv)
        setPreviewKey(itemsKey)
        setError(`Your total is now ₹${pv.total}. Please review and try again.`)
        setPlacing(false)
        return
      }

      if (pv.requires_reconfirmation) {
        askHighValue(pv.total)
        return
      }

      if (!pv.confirmation_id) {
        throw new Error('Could not get an order confirmation. Please try again.')
      }

      const { label, line1, line2, landmark, city, state, pincode, phone, formatted, lat, lng } =
        selectedAddress

      const data = await createOrder(token, {
        confirmation_id: pv.confirmation_id,
        address: { label, line1, line2, landmark, city, state, pincode, phone, formatted },
        delivery_location: { lat, lng },
        payment_method: payment,
      })

      clearCart()
      navigate(`/orders/${data.order.id}`, { replace: true, state: { order: data.order } })
    } catch (err) {
      if (!overBudgetOk && /exceed your budget/i.test(err.message)) {
        setDialog({
          title: 'Over your budget',
          message: `${err.message} Your total is ₹${total}. Continue anyway?`,
          approvals: { overBudgetOk: true, highValueOk },
        })
      } else {
        setError(err.message || 'Could not place your order. Please try again.')
        setPreview(null)
        setPreviewKey('')
        setPreviewNonce((value) => value + 1)
      }
      setPlacing(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#fffaf5] text-stone-800 selection:bg-orange-200 selection:text-stone-900">
      {/* Navbar */}
      <header className="sticky top-0 z-50 border-b border-orange-100/80 bg-white/90 backdrop-blur-md">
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

          <div className="flex items-center gap-2 sm:gap-3">
            <LocationChip className="hidden sm:inline-flex" />
            <Link
              to="/cart"
              className="inline-flex items-center gap-1.5 rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:text-sm"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Back to cart
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Checkout steps */}
        <ol className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wide sm:text-xs" aria-label="Checkout progress">
          <li className="inline-flex items-center gap-1.5 text-green-600">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-green-100 text-green-700">
              <CheckIcon />
            </span>
            Cart
          </li>
          <li aria-hidden="true" className="h-px w-6 bg-orange-200 sm:w-10" />
          <li className="inline-flex items-center gap-1.5 text-orange-600">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-orange-500 text-[11px] text-white shadow-md shadow-orange-500/30">
              2
            </span>
            Billing &amp; address
          </li>
          <li aria-hidden="true" className="h-px w-6 bg-orange-200 sm:w-10" />
          <li className="inline-flex items-center gap-1.5 text-stone-400">
            <span className="grid h-6 w-6 place-items-center rounded-full border border-stone-200 bg-white text-[11px]">
              3
            </span>
            Live tracking
          </li>
        </ol>

        <div className="mt-4">
          <h1 className="text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">
            Billing &amp; checkout
          </h1>
          <p className="mt-1.5 text-sm text-stone-500">
            Check your delivery address and bill, then place your order to watch it arrive live on the map.
          </p>
        </div>

        {items.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-orange-100 bg-white px-6 py-14 text-center shadow-sm">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-orange-50 text-3xl">
              🛒
            </div>
            <h2 className="mt-4 text-2xl font-black text-stone-900">
              Your cart is empty
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-stone-500">
              Add a few dishes before heading to billing.
            </p>
            <Link
              to="/"
              className="btn-3d mt-6 inline-flex items-center gap-2 rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600"
            >
              Browse the menu
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1.5fr_1fr]">
            <div className="space-y-6">
              {/* Delivery address */}
              <section className="rounded-3xl border border-orange-100 bg-white p-5 shadow-[0_18px_40px_-24px_rgba(154,52,18,0.45)] sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-stone-900">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-orange-50 text-orange-500">
                      <PinIcon />
                    </span>
                    Delivery address
                  </h2>
                  <button
                    type="button"
                    onClick={() => openAddressModal()}
                    className="rounded-full border border-orange-200 bg-orange-50 px-3.5 py-1.5 text-xs font-bold text-orange-600 transition hover:border-orange-300 hover:bg-orange-100"
                  >
                    {selectedAddress ? 'Change / add address' : '+ Add address'}
                  </button>
                </div>

                {selectedAddress ? (
                  <div className="mt-4 rounded-2xl bg-orange-50/60 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-stone-900 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        {selectedAddress.label}
                      </span>
                      {selectedAddress.source === 'gps' && (
                        <span className="rounded-full bg-green-50 px-2.5 py-0.5 text-[10px] font-bold text-green-700">
                          📍 Current location
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-semibold leading-relaxed text-stone-800">
                      {[selectedAddress.line1, selectedAddress.line2, selectedAddress.landmark]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    <p className="mt-0.5 text-sm text-stone-500">
                      {[selectedAddress.city, selectedAddress.state, selectedAddress.pincode]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {selectedAddress.phone && (
                      <p className="mt-1 text-xs font-medium text-stone-500">
                        📞 {selectedAddress.phone}
                      </p>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAddressModal()}
                    className="mt-4 flex w-full flex-col items-center gap-1 rounded-2xl border border-dashed border-orange-300 bg-orange-50/40 px-4 py-6 text-center transition hover:bg-orange-50"
                  >
                    <span className="text-2xl">📍</span>
                    <span className="text-sm font-bold text-orange-600">
                      Add a delivery address
                    </span>
                    <span className="text-xs text-stone-500">
                      Use Chrome’s current location or enter it manually.
                    </span>
                  </button>
                )}
              </section>

              {/* Order items */}
              <section className="overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_18px_40px_-24px_rgba(154,52,18,0.45)]">
                <div className="flex items-center justify-between gap-3 border-b border-orange-50 px-5 py-4 sm:px-6">
                  <h2 className="text-lg font-bold text-stone-900">
                    Your order{' '}
                    <span className="text-sm font-semibold text-stone-400">
                      ({totalItems} {totalItems === 1 ? 'item' : 'items'})
                    </span>
                  </h2>
                  <Link
                    to="/cart"
                    className="text-xs font-bold text-orange-600 transition hover:text-orange-700"
                  >
                    Edit cart
                  </Link>
                </div>
                <ul className="divide-y divide-orange-50 px-5 sm:px-6">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-center gap-4 py-4">
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-orange-50">
                        <FoodImage
                          src={item.image}
                          alt={item.name}
                          emoji={item.emoji}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-stone-900">
                          {item.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-stone-500">
                          {item.restaurant} · {item.city}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-stone-400">
                          {item.qty} × ₹{item.price}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-extrabold text-stone-900">
                        ₹{item.lineTotal}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Payment method */}
              <section className="rounded-3xl border border-orange-100 bg-white p-5 shadow-[0_18px_40px_-24px_rgba(154,52,18,0.45)] sm:p-6">
                <h2 className="text-lg font-bold text-stone-900">Payment method</h2>
                <p className="mt-1 text-xs text-stone-500">
                  Demo checkout — no real payment is charged.
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {PAYMENT_METHODS.map((method) => {
                    const active = payment === method.id
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => setPayment(method.id)}
                        aria-pressed={active}
                        className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-left transition ${
                          active
                            ? 'border-orange-400 bg-orange-50 ring-2 ring-orange-200'
                            : 'border-orange-100 bg-white hover:border-orange-300'
                        }`}
                      >
                        <span className="text-xl" aria-hidden="true">
                          {method.emoji}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-stone-900">
                            {method.label}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-stone-500">
                            {method.desc}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            </div>

            {/* Bill details */}
            <aside className="lg:sticky lg:top-24">
              <div className="rounded-3xl border border-orange-100 bg-white p-6 shadow-[0_24px_50px_-24px_rgba(154,52,18,0.5),0_8px_16px_-10px_rgba(0,0,0,0.08)]">
                <h2 className="flex items-center justify-between text-lg font-bold text-stone-900">
                  Bill details
                  <span className="rounded-full bg-orange-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-orange-600">
                    {totalItems} {totalItems === 1 ? 'item' : 'items'}
                  </span>
                </h2>

                <dl className="mt-5 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-stone-500">Item total</dt>
                    <dd className="font-semibold text-stone-900">₹{billSubtotal}</dd>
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
                    <dt className="text-stone-500">Taxes &amp; charges (5%)</dt>
                    <dd className="font-semibold text-stone-900">₹{taxes}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-dashed border-orange-100 pt-3 text-lg">
                    <dt className="font-extrabold text-stone-900">To pay</dt>
                    <dd className="font-extrabold text-stone-900">₹{total}</dd>
                  </div>
                </dl>

                <div className="mt-5 rounded-2xl bg-orange-50/70 p-4">
                  <p
                    className={`text-xs font-semibold ${
                      amountForFreeDelivery === 0
                        ? 'text-green-600'
                        : 'text-orange-600'
                    }`}
                  >
                    {amountForFreeDelivery === 0
                      ? '🎉 Yay! Free delivery unlocked.'
                      : `Add ₹${amountForFreeDelivery} more for free delivery`}
                  </p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-100">
                    <div
                      className="h-full rounded-full bg-linear-to-r from-orange-500 to-rose-500 transition-all duration-500"
                      style={{ width: `${freeDeliveryProgress}%` }}
                    />
                  </div>
                </div>

                {shownError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium leading-relaxed text-red-600"
                  >
                    {shownError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handlePlaceOrder()}
                  disabled={placing || previewLoading}
                  className="btn-3d mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-5 py-4 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {placing ? (
                    <>
                      <Spinner />
                      Placing your order…
                    </>
                  ) : previewLoading ? (
                    <>
                      <Spinner />
                      Fetching live total…
                    </>
                  ) : (
                    <>
                      Place order · ₹{total}
                      <span aria-hidden="true">→</span>
                    </>
                  )}
                </button>

                {!selectedAddress && (
                  <p className="mt-2 text-center text-[11px] font-medium text-orange-600">
                    Add a delivery address to place your order.
                  </p>
                )}

                <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-medium text-stone-400">
                  <ShieldIcon className="h-3.5 w-3.5" />
                  Secure checkout · Live order tracking included
                </p>
              </div>

              <p className="mt-4 px-2 text-center text-xs leading-relaxed text-stone-400">
                After placing your order you&apos;ll see a live map with your delivery partner heading to your address.
              </p>
            </aside>
          </div>
        )}
      </main>

      {dialog && (
        <ConfirmDialog
          title={dialog.title}
          message={dialog.message}
          onCancel={() => setDialog(null)}
          onConfirm={() => handlePlaceOrder(dialog.approvals)}
        />
      )}
    </div>
  )
}