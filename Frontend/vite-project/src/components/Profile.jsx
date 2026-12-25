import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { CITY_NAMES, getCityCenter } from '../data/catalogMeta.js'
import { useAddress } from '../context/useAddress.js'
import { useAuth } from '../context/useAuth.js'
import { PROFILE_FIELD_LABELS, missingProfileFields } from '../lib/profileStatus.js'
import Spinner from './Spinner.jsx'

const DIETS = [
  { value: 'veg', label: 'Vegetarian', emoji: '🥬' },
  { value: 'jain', label: 'Jain', emoji: '🪷' },
  { value: 'eggetarian', label: 'Eggetarian', emoji: '🥚' },
  { value: 'nonveg', label: 'Non-vegetarian', emoji: '🍗' },
]

const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'egg', 'soy', 'shellfish']

function buildAddressForm(user) {
  const address = user?.address || {}
  return {
    label: address.label || 'Home',
    line1: address.line1 || '',
    line2: address.line2 || '',
    landmark: address.landmark || '',
    city: address.city || user?.city || 'Bengaluru',
    state: address.state || '',
    pincode: address.pincode || '',
    phone: address.phone || '',
  }
}

const inputClass =
  'w-full rounded-xl border border-orange-100 bg-orange-50/40 px-4 py-2.5 text-sm text-stone-800 placeholder:text-stone-400 transition focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100'

const labelClass = 'mb-1.5 block text-sm font-semibold text-stone-700'

export default function Profile() {
  const { user, initializing } = useAuth()

  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <Spinner className="h-8 w-8 text-orange-500" />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: { pathname: '/profile' } }} />
  }

  return <ProfileEditor key={user.id} user={user} />
}

function ProfileEditor({ user }) {
  const { updateProfile, logout } = useAuth()
  const { selectedAddress } = useAddress()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const onboarding = searchParams.get('onboarding') === '1'
  const missingFields = missingProfileFields(user)

  const [form, setForm] = useState(() => ({
    name: user.name || '',
    diet: user.diet || 'nonveg',
    allergens: user.allergens || [],
    budget: user.budget ?? '',
    city: user.city || 'Bengaluru',
    address: buildAddressForm(user),
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const update = (key, value) => {
    setSaved(false)
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const updateAddress = (key, value) => {
    setSaved(false)
    setForm((prev) => ({ ...prev, address: { ...prev.address, [key]: value } }))
  }

  const toggleAllergen = (allergen) => {
    setSaved(false)
    setForm((prev) => ({
      ...prev,
      allergens: prev.allergens.includes(allergen)
        ? prev.allergens.filter((item) => item !== allergen)
        : [...prev.allergens, allergen],
    }))
  }

  const fillFromSavedAddress = () => {
    if (!selectedAddress) return
    setSaved(false)
    setForm((prev) => ({
      ...prev,
      city: selectedAddress.city || prev.city,
      address: {
        label: selectedAddress.label || 'Home',
        line1: selectedAddress.line1 || '',
        line2: selectedAddress.line2 || '',
        landmark: selectedAddress.landmark || '',
        city: selectedAddress.city || prev.city,
        state: selectedAddress.state || '',
        pincode: selectedAddress.pincode || '',
        phone: selectedAddress.phone || '',
      },
    }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (saving) return
    setError('')
    setSaved(false)

    const name = form.name.trim()
    if (!name) {
      setError('Please tell us your name.')
      return
    }

    let budget
    if (String(form.budget).trim() === '') {
      setError('Please set a default order budget (₹50 – ₹10,00,000). It is required to complete your profile.')
      return
    }
    budget = Number(form.budget)
    if (!Number.isFinite(budget) || budget < 50 || budget > 1000000) {
      setError('Budget must be between ₹50 and ₹10,00,000.')
      return
    }

    if (!String(form.address.line1).trim()) {
      setError('Please add your default delivery address (flat / house / street) to complete your profile.')
      return
    }

    const payload = {
      name,
      diet: form.diet,
      allergens: form.allergens,
      budget,
      city: form.city,
    }

    const address = form.address
    if (String(address.line1).trim()) {
      const city = CITY_NAMES.includes(address.city) ? address.city : form.city
      const current = user.address || {}
      const samePlace =
        current.line1 === address.line1.trim() &&
        (current.pincode || '') === address.pincode.trim() &&
        (current.city || '') === city
      let coords = samePlace
        ? { lat: current.lat, lng: current.lng }
        : null
      if (!coords && selectedAddress && selectedAddress.line1 === address.line1.trim()) {
        coords = { lat: selectedAddress.lat, lng: selectedAddress.lng }
      }
      if (!coords || !Number.isFinite(Number(coords.lat)) || !Number.isFinite(Number(coords.lng))) {
        coords = getCityCenter(city)
      }
      payload.city = city
      payload.address = {
        label: address.label.trim() || 'Home',
        line1: address.line1.trim(),
        line2: address.line2.trim(),
        landmark: address.landmark.trim(),
        city,
        state: address.state.trim(),
        pincode: address.pincode.trim(),
        phone: address.phone.trim(),
        formatted: [
          address.line1.trim(),
          address.line2.trim(),
          address.landmark.trim(),
          city,
          address.state.trim(),
          address.pincode.trim(),
        ]
          .filter(Boolean)
          .join(', '),
        lat: Number(coords.lat),
        lng: Number(coords.lng),
      }
    }

    setSaving(true)
    try {
      const updated = await updateProfile(payload)
      if (!updated?.profile_complete) {
        const stillMissing = missingProfileFields(updated)
          .map((key) => PROFILE_FIELD_LABELS[key] || key)
          .join(', ')
        setError(`Profile saved, but it is still missing: ${stillMissing}.`)
        return
      }
      if (onboarding) {
        navigate('/', { replace: true })
        return
      }
      setSaved(true)
    } catch (err) {
      setError(err.message || 'Could not save your profile. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#fffaf5] text-stone-800 selection:bg-orange-200 selection:text-stone-900">
      <header className="sticky top-0 z-50 border-b border-orange-100/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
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
          <div className="flex items-center gap-2">
            <Link
              to="/connect"
              title="Connect Twiggy to your AI apps"
              className="rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:text-sm"
            >
              🔌 Connect apps
            </Link>
            <Link
              to="/"
              className="rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:text-sm"
            >
              ← Back to menu
            </Link>
            <button
              type="button"
              onClick={() => {
                logout()
                navigate('/')
              }}
              className="rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:text-sm"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-linear-to-br from-orange-500 to-rose-500 text-lg font-black text-white shadow-lg shadow-orange-500/25">
              {user.name?.trim().charAt(0).toUpperCase() || 'F'}
            </span>
            <h1 className="mt-4 text-3xl font-black tracking-tight text-stone-900">
              Your food profile
            </h1>
            <p className="mt-1.5 text-sm text-stone-500">
              The Genie and every order follow these preferences — diet, allergens, budget and your
              default delivery address.
            </p>
          </div>
          <span className="rounded-full border border-orange-100 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-500">
            {user.email}
          </span>
        </div>

        {!user.profile_complete && (
          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-orange-200 bg-orange-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-bold text-orange-800">
                🧾 One quick step before you can order
              </p>
              <p className="mt-1 text-xs leading-relaxed text-orange-700/90">
                {missingFields.length > 0
                  ? `Still needed: ${missingFields
                      .map((key) => PROFILE_FIELD_LABELS[key] || key)
                      .join(', ')}.`
                  : 'Add your delivery address, diet, allergens and default order budget.'}{' '}
                Save the form and ordering unlocks right away.
              </p>
            </div>
            <span className="shrink-0 self-start rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-orange-600 shadow-sm sm:self-center">
              Profile incomplete
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-8 grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-6">
            <section className="rounded-3xl border border-orange-100 bg-white p-5 shadow-[0_18px_40px_-24px_rgba(154,52,18,0.45)] sm:p-6">
              <h2 className="text-lg font-bold text-stone-900">Basics</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-name" className={labelClass}>
                    Name
                  </label>
                  <input
                    id="profile-name"
                    value={form.name}
                    onChange={(event) => update('name', event.target.value)}
                    className={inputClass}
                    maxLength={80}
                    autoComplete="name"
                  />
                </div>
                <div>
                  <label htmlFor="profile-city" className={labelClass}>
                    City
                  </label>
                  <select
                    id="profile-city"
                    value={form.city}
                    onChange={(event) => {
                      update('city', event.target.value)
                      updateAddress('city', event.target.value)
                    }}
                    className={inputClass}
                  >
                    {CITY_NAMES.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="profile-budget" className={labelClass}>
                    Default order budget (₹) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="profile-budget"
                    type="number"
                    min="50"
                    max="1000000"
                    step="1"
                    inputMode="numeric"
                    placeholder="e.g. 500"
                    value={form.budget}
                    onChange={(event) => update('budget', event.target.value)}
                    className={inputClass}
                  />
                  <p className="mt-1 text-[11px] text-stone-400">
                    Required. Orders whose total exceeds this are blocked (₹50 – ₹10,00,000).
                  </p>
                </div>
                <div>
                  <span className={labelClass}>Diet</span>
                  <div className="grid grid-cols-2 gap-2">
                    {DIETS.map((diet) => {
                      const active = form.diet === diet.value
                      return (
                        <button
                          key={diet.value}
                          type="button"
                          onClick={() => update('diet', diet.value)}
                          aria-pressed={active}
                          className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                            active
                              ? 'border-orange-400 bg-orange-50 text-orange-700 ring-2 ring-orange-200'
                              : 'border-orange-100 bg-white text-stone-600 hover:border-orange-300'
                          }`}
                        >
                          <span className="mr-1.5">{diet.emoji}</span>
                          {diet.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-5">
                <span className={labelClass}>Allergens to avoid</span>
                <div className="flex flex-wrap gap-2">
                  {ALLERGENS.map((allergen) => {
                    const active = form.allergens.includes(allergen)
                    return (
                      <button
                        key={allergen}
                        type="button"
                        onClick={() => toggleAllergen(allergen)}
                        aria-pressed={active}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-bold capitalize transition ${
                          active
                            ? 'border-rose-400 bg-rose-50 text-rose-700'
                            : 'border-orange-100 bg-white text-stone-600 hover:border-orange-300'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {allergen.replace('_', ' ')}
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>

            <section className="rounded-3xl border border-orange-100 bg-white p-5 shadow-[0_18px_40px_-24px_rgba(154,52,18,0.45)] sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-stone-900">Default delivery address</h2>
                {selectedAddress && (
                  <button
                    type="button"
                    onClick={fillFromSavedAddress}
                    className="rounded-full border border-orange-200 bg-orange-50 px-3.5 py-1.5 text-xs font-bold text-orange-600 transition hover:border-orange-300 hover:bg-orange-100"
                  >
                    Use current delivery address
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs text-stone-500">
                Used for delivery ETA and as the address when the Genie places an order.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="addr-line1" className={labelClass}>
                    Flat / house / street
                  </label>
                  <input
                    id="addr-line1"
                    value={form.address.line1}
                    onChange={(event) => updateAddress('line1', event.target.value)}
                    placeholder="e.g. 12, 3rd Cross, Indiranagar"
                    className={inputClass}
                    autoComplete="address-line1"
                  />
                </div>
                <div>
                  <label htmlFor="addr-line2" className={labelClass}>
                    Area / locality
                  </label>
                  <input
                    id="addr-line2"
                    value={form.address.line2}
                    onChange={(event) => updateAddress('line2', event.target.value)}
                    placeholder="Indiranagar"
                    className={inputClass}
                    autoComplete="address-line2"
                  />
                </div>
                <div>
                  <label htmlFor="addr-pincode" className={labelClass}>
                    Pincode
                  </label>
                  <input
                    id="addr-pincode"
                    value={form.address.pincode}
                    onChange={(event) => updateAddress('pincode', event.target.value)}
                    placeholder="560038"
                    className={inputClass}
                    autoComplete="postal-code"
                  />
                </div>
                <div>
                  <label htmlFor="addr-city" className={labelClass}>
                    Address city
                  </label>
                  <select
                    id="addr-city"
                    value={form.address.city}
                    onChange={(event) => updateAddress('city', event.target.value)}
                    className={inputClass}
                  >
                    {CITY_NAMES.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="addr-state" className={labelClass}>
                    State
                  </label>
                  <input
                    id="addr-state"
                    value={form.address.state}
                    onChange={(event) => updateAddress('state', event.target.value)}
                    placeholder="Karnataka"
                    className={inputClass}
                    autoComplete="address-level1"
                  />
                </div>
                <div>
                  <label htmlFor="addr-phone" className={labelClass}>
                    Phone
                  </label>
                  <input
                    id="addr-phone"
                    value={form.address.phone}
                    onChange={(event) => updateAddress('phone', event.target.value)}
                    placeholder="9876543210"
                    className={inputClass}
                    autoComplete="tel"
                  />
                </div>
                <div>
                  <label htmlFor="addr-label" className={labelClass}>
                    Save as
                  </label>
                  <input
                    id="addr-label"
                    value={form.address.label}
                    onChange={(event) => updateAddress('label', event.target.value)}
                    placeholder="Home"
                    className={inputClass}
                  />
                </div>
              </div>
            </section>
          </div>

          <aside className="lg:sticky lg:top-24">
            <div className="rounded-3xl border border-orange-100 bg-white p-6 shadow-[0_24px_50px_-24px_rgba(154,52,18,0.5),0_8px_16px_-10px_rgba(0,0,0,0.08)]">
              <h2 className="text-lg font-bold text-stone-900">How this is used</h2>
              <ul className="mt-4 space-y-3 text-sm leading-relaxed text-stone-600">
                <li className="flex gap-2.5">
                  <span aria-hidden="true">🥬</span>
                  <span>
                    Every cart item and order is checked against your diet — e.g. vegetarian carts
                    can&apos;t contain non-veg dishes.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden="true">🚫</span>
                  <span>Dishes containing your allergens are rejected on add and at checkout.</span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden="true">💸</span>
                  <span>Order totals above your budget are blocked.</span>
                </li>
                <li className="flex gap-2.5">
                  <span aria-hidden="true">📍</span>
                  <span>
                    Your city and address set the delivery distance, ETA and where orders are
                    delivered.
                  </span>
                </li>
              </ul>

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium leading-relaxed text-red-600"
                >
                  {error}
                </div>
              )}
              {saved && (
                <div className="mt-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-xs font-semibold text-green-700">
                  ✓ Profile saved. New orders will follow these preferences.
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="btn-3d mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {saving ? (
                  <>
                    <Spinner />
                    Saving…
                  </>
                ) : (
                  'Save profile'
                )}
              </button>
              <Link
                to="/"
                className="mt-3 inline-flex w-full items-center justify-center rounded-xl border border-orange-100 bg-white px-5 py-3 text-sm font-semibold text-stone-700 transition hover:border-orange-300 hover:text-orange-600"
              >
                Back to ordering
              </Link>
            </div>
          </aside>
        </form>
      </main>
    </div>
  )
}
