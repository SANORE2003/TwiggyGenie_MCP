import { useEffect, useState } from 'react'
import { CITY_NAMES } from '../data/catalogMeta.js'
import { useAddress } from '../context/useAddress.js'
import Spinner from './Spinner.jsx'

const EMPTY_FORM = {
  label: 'Home',
  line1: '',
  line2: '',
  landmark: '',
  city: 'Bengaluru',
  state: '',
  pincode: '',
  phone: '',
  lat: null,
  lng: null,
  formatted: '',
  source: 'manual',
}

const LABELS = ['Home', 'Work', 'Other']

function CloseIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" className={className}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function TrashIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M4 7h16M9 7V4h6v3M6.5 7l.8 12.2A2 2 0 009.3 21h5.4a2 2 0 002-1.8L17.5 7M10 11v6M14 11v6" />
    </svg>
  )
}

function PencilIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M4 20h4l10.5-10.5a2.1 2.1 0 00-3-3L5 17v3zM14.5 6.5l3 3" />
    </svg>
  )
}

function CrosshairIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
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

export default function AddressModal() {
  const { modalOpen, editingId, closeAddressModal } = useAddress()

  useEffect(() => {
    if (!modalOpen) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeAddressModal()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [modalOpen, closeAddressModal])

  if (!modalOpen) return null

  // Remounting per editing target initialises the form from that address
  // without needing a state-syncing effect.
  return <AddressDialog key={editingId || 'new'} editingId={editingId} />
}

function AddressDialog({ editingId }) {
  const {
    addresses,
    selectedId,
    closeAddressModal,
    saveAddress,
    deleteAddress,
    selectAddress,
    openAddressModal,
    getCurrentLocationAddress,
    geoBusy,
    geoError,
  } = useAddress()

  const initialEditing = editingId
    ? addresses.find((address) => address.id === editingId)
    : null

  const [form, setForm] = useState(() =>
    initialEditing ? { ...EMPTY_FORM, ...initialEditing } : EMPTY_FORM,
  )
  const [showForm, setShowForm] = useState(
    () => Boolean(initialEditing) || addresses.length === 0,
  )
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    if (formError) setFormError('')
  }

  const startNew = () => {
    setForm(EMPTY_FORM)
    setFormError('')
    setNotice('')
    setShowForm(true)
  }

  const editAddress = (address) => {
    openAddressModal(address)
  }

  const handleUseLocation = async () => {
    setFormError('')
    setNotice('')
    try {
      const draft = await getCurrentLocationAddress()
      setForm((prev) => ({
        ...prev,
        ...draft,
        label: prev.label || 'Home',
        phone: prev.phone || '',
      }))
      setShowForm(true)
      setNotice('Location detected. Add flat / landmark details if needed, then save.')
    } catch (error) {
      setFormError(error?.message || 'Could not get your current location.')
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setNotice('')

    if (!form.line1.trim()) {
      setFormError('Please enter your flat / house number and street.')
      return
    }
    if (!form.city) {
      setFormError('Please choose your city.')
      return
    }
    if (form.pincode.trim() && !/^\d{6}$/.test(form.pincode.trim())) {
      setFormError('PIN code should be 6 digits (or leave it blank).')
      return
    }
    if (form.phone.trim() && !/^[0-9+\-\s()]{6,20}$/.test(form.phone.trim())) {
      setFormError('Please enter a valid phone number or leave it blank.')
      return
    }

    setSaving(true)
    try {
      await saveAddress({ ...form, label: form.label || 'Home' })
      closeAddressModal()
    } catch (error) {
      setFormError(error?.message || 'Could not save the address. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleSelect = (address) => {
    selectAddress(address.id)
    closeAddressModal()
  }

  const shownError = formError || geoError

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-end justify-center bg-stone-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeAddressModal()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="address-modal-title"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-orange-100 bg-white p-5 shadow-[0_30px_80px_-20px_rgba(28,25,23,0.55)] sm:rounded-3xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-500">
              Delivery details
            </p>
            <h2 id="address-modal-title" className="mt-1 text-2xl font-black tracking-tight text-stone-900">
              {showForm ? 'Add delivery address' : 'Your addresses'}
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              {showForm
                ? 'Use Chrome’s current location or type it in manually.'
                : 'Choose where you want your order delivered.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAddressModal}
            aria-label="Close address dialog"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-orange-50 text-orange-600 transition hover:bg-orange-100"
          >
            <CloseIcon />
          </button>
        </div>

        {!showForm && (
          <div className="mt-5 space-y-3">
            {addresses.map((address) => {
              const active = address.id === selectedId
              return (
                <div
                  key={address.id}
                  className={`flex items-start gap-2 rounded-2xl border p-3.5 transition ${
                    active
                      ? 'border-orange-300 bg-orange-50/70'
                      : 'border-orange-100 bg-white hover:border-orange-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelect(address)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  >
                    <span
                      className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border ${
                        active
                          ? 'border-orange-500 bg-orange-500 text-white'
                          : 'border-stone-300 bg-white text-transparent'
                      }`}
                    >
                      <CheckIcon />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-stone-900">
                          {address.label}
                        </span>
                        {address.source === 'gps' && (
                          <span className="rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-bold text-green-700">
                            Current location
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block text-sm leading-relaxed text-stone-600">
                        {[address.line1, address.line2, address.landmark]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                      <span className="mt-0.5 block text-xs font-medium text-stone-500">
                        {[address.city, address.state, address.pincode]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {address.phone && (
                        <span className="mt-0.5 block text-xs text-stone-400">
                          📞 {address.phone}
                        </span>
                      )}
                    </span>
                  </button>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => editAddress(address)}
                      aria-label={`Edit ${address.label} address`}
                      title="Edit address"
                      className="grid h-8 w-8 place-items-center rounded-full text-stone-400 transition hover:bg-orange-50 hover:text-orange-600"
                    >
                      <PencilIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAddress(address.id)}
                      aria-label={`Delete ${address.label} address`}
                      title="Delete address"
                      className="grid h-8 w-8 place-items-center rounded-full text-stone-400 transition hover:bg-red-50 hover:text-red-600"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              )
            })}

            <button
              type="button"
              onClick={startNew}
              className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-orange-300 bg-orange-50/50 px-4 py-3 text-sm font-bold text-orange-600 transition hover:border-orange-400 hover:bg-orange-50"
            >
              <span className="text-lg leading-none">+</span>
              Add a new address
            </button>
          </div>
        )}

        {showForm && (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <button
              type="button"
              onClick={handleUseLocation}
              disabled={geoBusy || saving}
              className="btn-3d flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-orange-500 to-rose-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/20 transition hover:from-orange-600 hover:to-rose-600 disabled:cursor-wait disabled:opacity-70"
            >
              {geoBusy ? <Spinner /> : <CrosshairIcon className="h-4.5 w-4.5" />}
              {geoBusy
                ? 'Asking Chrome for your current location…'
                : 'Use my current location'}
            </button>
            <p className="-mt-1 text-center text-[11px] text-stone-400">
              Chrome will ask for permission to share your location.
            </p>

            {notice && (
              <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-medium text-green-700">
                📍 {notice}
              </div>
            )}

            {shownError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium leading-relaxed text-red-600"
              >
                {shownError}
              </div>
            )}

            <div>
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-stone-500">
                Save as
              </span>
              <div className="flex gap-2">
                {LABELS.map((label) => {
                  const active = form.label === label
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => updateField('label', label)}
                      aria-pressed={active}
                      className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                        active
                          ? 'bg-stone-900 text-white shadow-md shadow-stone-900/20'
                          : 'border border-orange-100 bg-orange-50/50 text-stone-600 hover:border-orange-300'
                      }`}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label htmlFor="addr-line1" className="mb-1 block text-xs font-bold text-stone-700">
                Flat / house no. &amp; street <span className="text-red-500">*</span>
              </label>
              <input
                id="addr-line1"
                value={form.line1}
                onChange={(event) => updateField('line1', event.target.value)}
                placeholder="e.g. 12, 4th Cross, Indiranagar"
                autoComplete="address-line1"
                className="w-full rounded-xl border border-orange-100 bg-orange-50/30 px-3.5 py-2.5 text-sm text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="addr-line2" className="mb-1 block text-xs font-bold text-stone-700">
                  Area / locality
                </label>
                <input
                  id="addr-line2"
                  value={form.line2}
                  onChange={(event) => updateField('line2', event.target.value)}
                  placeholder="e.g. Indiranagar"
                  autoComplete="address-line2"
                  className="w-full rounded-xl border border-orange-100 bg-orange-50/30 px-3.5 py-2.5 text-sm text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100"
                />
              </div>
              <div>
                <label htmlFor="addr-landmark" className="mb-1 block text-xs font-bold text-stone-700">
                  Landmark
                </label>
                <input
                  id="addr-landmark"
                  value={form.landmark}
                  onChange={(event) => updateField('landmark', event.target.value)}
                  placeholder="Near metro station"
                  className="w-full rounded-xl border border-orange-100 bg-orange-50/30 px-3.5 py-2.5 text-sm text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="addr-city" className="mb-1 block text-xs font-bold text-stone-700">
                  City <span className="text-red-500">*</span>
                </label>
                <select
                  id="addr-city"
                  value={form.city}
                  onChange={(event) => updateField('city', event.target.value)}
                  className="w-full rounded-xl border border-orange-100 bg-orange-50/30 px-3.5 py-2.5 text-sm text-stone-800 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100"
                >
                  {CITY_NAMES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="addr-pincode" className="mb-1 block text-xs font-bold text-stone-700">
                  PIN code
                </label>
                <input
                  id="addr-pincode"
                  value={form.pincode}
                  onChange={(event) =>
                    updateField('pincode', event.target.value.replace(/[^\d]/g, '').slice(0, 6))
                  }
                  placeholder="560038"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  className="w-full rounded-xl border border-orange-100 bg-orange-50/30 px-3.5 py-2.5 text-sm text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="addr-state" className="mb-1 block text-xs font-bold text-stone-700">
                  State
                </label>
                <input
                  id="addr-state"
                  value={form.state}
                  onChange={(event) => updateField('state', event.target.value)}
                  placeholder="Karnataka"
                  autoComplete="address-level1"
                  className="w-full rounded-xl border border-orange-100 bg-orange-50/30 px-3.5 py-2.5 text-sm text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100"
                />
              </div>
              <div>
                <label htmlFor="addr-phone" className="mb-1 block text-xs font-bold text-stone-700">
                  Phone for rider
                </label>
                <input
                  id="addr-phone"
                  value={form.phone}
                  onChange={(event) => updateField('phone', event.target.value)}
                  placeholder="+91 98765 43210"
                  inputMode="tel"
                  autoComplete="tel"
                  className="w-full rounded-xl border border-orange-100 bg-orange-50/30 px-3.5 py-2.5 text-sm text-stone-800 placeholder:text-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-100"
                />
              </div>
            </div>

            {form.source === 'gps' && Number.isFinite(form.lat) && (
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-green-700">
                <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                GPS pin saved at {Number(form.lat).toFixed(4)}, {Number(form.lng).toFixed(4)}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
              {addresses.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false)
                    setFormError('')
                    setNotice('')
                  }}
                  className="btn-press inline-flex flex-1 items-center justify-center rounded-xl border border-orange-100 bg-white px-5 py-3 text-sm font-semibold text-stone-600 transition hover:border-orange-300 hover:text-orange-600"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={saving || geoBusy}
                className="btn-3d inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {saving && <Spinner />}
                {saving ? 'Saving address…' : 'Save address'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
