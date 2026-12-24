import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CITY_NAMES,
  getCityCenter,
  getNearestCity,
} from '../data/catalogMeta.js'
import { reverseGeocodeRemote, searchAddressRemote } from '../lib/api.js'
import { useAuth } from './useAuth.js'
import { AddressContext } from './addressContext.js'

const STORAGE_KEY = 'twiggy_genie_addresses_v1'
const GEO_PROMPTED_KEY = 'twiggy_genie_geo_prompted'

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || !Array.isArray(parsed.addresses)) {
      return { addresses: [], selectedId: null }
    }
    return {
      addresses: parsed.addresses.filter((a) => a && a.id),
      selectedId: parsed.selectedId || parsed.addresses[0]?.id || null,
    }
  } catch {
    return { addresses: [], selectedId: null }
  }
}

function makeId() {
  return `addr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function hasCoords(lat, lng) {
  return (
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng)) &&
    Number(lat) >= -90 &&
    Number(lat) <= 90 &&
    Number(lng) >= -180 &&
    Number(lng) <= 180
  )
}

function normalizeCity(rawCity, lat, lng) {
  const text = String(rawCity || '').toLowerCase()
  const match = CITY_NAMES.find((city) => text.includes(city.toLowerCase()))
  if (match) return match
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return getNearestCity(lat, lng)
  }
  return CITY_NAMES[0]
}

async function reverseGeocode(lat, lng) {
  const fallbackCity = getNearestCity(lat, lng)
  const fallback = {
    line1: 'Current location',
    line2: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    city: fallbackCity,
    state: '',
    pincode: '',
    formatted: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    lat,
    lng,
    source: 'gps',
  }

  try {
    const payload = await reverseGeocodeRemote(lat, lng)
    const data = payload?.result
    if (!data || typeof data !== 'object') return fallback
    const address = data.address || {}
    const road =
      address.road ||
      address.pedestrian ||
      address.neighbourhood ||
      address.suburb ||
      ''
    const line1 =
      [address.house_number, road].filter(Boolean).join(', ') ||
      address.suburb ||
      'Current location'
    const line2Parts = [address.suburb, address.neighbourhood].filter(
      (part) => part && !line1.toLowerCase().includes(part.toLowerCase()),
    )
    return {
      line1,
      line2: [...new Set(line2Parts)].join(', '),
      city: normalizeCity(
        address.city || address.town || address.village || address.state_district,
        lat,
        lng,
      ),
      state: address.state || '',
      pincode: address.postcode || '',
      formatted:
        data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lat,
      lng,
      source: 'gps',
    }
  } catch {
    return fallback
  }
}

async function forwardGeocode(address) {
  const query = [
    address.line1,
    address.line2,
    address.landmark,
    address.city,
    address.state,
    address.pincode,
  ]
    .filter(Boolean)
    .join(', ')
  if (!query.trim()) return null

  try {
    const payload = await searchAddressRemote(query)
    const results = payload?.results
    const first = Array.isArray(results) ? results[0] : null
    if (!first) return null
    const lat = Number(first.lat)
    const lng = Number(first.lon)
    return hasCoords(lat, lng) ? { lat, lng } : null
  } catch {
    return null
  }
}

function browserLocation() {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.reject(
      new Error('Location is not supported by this browser. Add your address manually.'),
    )
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      (error) => {
        if (error.code === 1) {
          reject(
            new Error(
              'Location permission was blocked. Allow location access in Chrome, or add your address manually.',
            ),
          )
        } else if (error.code === 2) {
          reject(
            new Error(
              "Couldn't determine your location. Turn on location services, or add your address manually.",
            ),
          )
        } else if (error.code === 3) {
          reject(
            new Error(
              'Location request timed out. Try again, or add your address manually.',
            ),
          )
        } else {
          reject(new Error('Could not get your current location.'))
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  })
}

export function AddressProvider({ children }) {
  const { user, updateProfile } = useAuth()
  const [stored, setStored] = useState(readStored)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [geoBusy, setGeoBusy] = useState(false)
  const [geoError, setGeoError] = useState('')
  const autoPrompted = useRef(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
    } catch {
      /* storage could be unavailable in private mode — keep in-memory state */
    }
  }, [stored])

  const selectedAddress = useMemo(
    () =>
      stored.addresses.find((address) => address.id === stored.selectedId) ||
      stored.addresses[0] ||
      null,
    [stored],
  )

  const saveAddress = useCallback(async (draft, { select = true } = {}) => {
    const city =
      CITY_NAMES.includes(draft.city) ? draft.city : normalizeCity(draft.city)
    let lat = Number(draft.lat)
    let lng = Number(draft.lng)
    let source = draft.source || 'manual'

    if (!hasCoords(lat, lng)) {
      const geocoded = await forwardGeocode({ ...draft, city })
      if (geocoded) {
        lat = geocoded.lat
        lng = geocoded.lng
      } else {
        const center = getCityCenter(city)
        lat = center.lat
        lng = center.lng
      }
      source = 'manual'
    }

    const line1 = String(draft.line1 || '').trim().slice(0, 160)
    const line2 = String(draft.line2 || '').trim().slice(0, 160)
    const landmark = String(draft.landmark || '').trim().slice(0, 120)
    const pincode = String(draft.pincode || '').trim().slice(0, 12)
    const formatted =
      String(draft.formatted || '').trim().slice(0, 300) ||
      [line1, line2, landmark, city, draft.state, pincode]
        .filter(Boolean)
        .join(', ')

    const saved = {
      id: draft.id || makeId(),
      label: String(draft.label || 'Home').trim().slice(0, 30) || 'Home',
      line1: line1 || 'Address',
      line2,
      landmark,
      city,
      state: String(draft.state || '').trim().slice(0, 80),
      pincode,
      phone: String(draft.phone || '').trim().slice(0, 20),
      formatted,
      lat,
      lng,
      source,
      updatedAt: Date.now(),
      createdAt: draft.createdAt || Date.now(),
    }

    setStored((prev) => {
      const exists = prev.addresses.some((a) => a.id === saved.id)
      const addresses = exists
        ? prev.addresses.map((a) => (a.id === saved.id ? saved : a))
        : [...prev.addresses, saved]
      return {
        addresses,
        selectedId: select ? saved.id : prev.selectedId,
      }
    })

    // Keep the account profile's delivery address in sync with the address
    // book so the Genie and orders placed on other devices use the same one.
    if (updateProfile && user) {
      const profileAddress = user.address || {}
      const sameAsProfile =
        profileAddress.line1 === saved.line1 &&
        (profileAddress.pincode || '') === (saved.pincode || '') &&
        (profileAddress.city || '') === (saved.city || '')
      if (!sameAsProfile) {
        try {
          await updateProfile({
            city: saved.city,
            address: {
              label: saved.label,
              line1: saved.line1,
              line2: saved.line2,
              landmark: saved.landmark,
              city: saved.city,
              state: saved.state,
              pincode: saved.pincode,
              phone: saved.phone,
              formatted: saved.formatted,
              lat: saved.lat,
              lng: saved.lng,
            },
          })
        } catch {
          /* local address book still works if profile sync fails */
        }
      }
    }

    return saved
  }, [updateProfile, user])

  // Pull the saved profile address into the local address book (and select it)
  // whenever a logged-in user has one on the server.
  useEffect(() => {
    const profile = user?.address
    if (!user || !profile || typeof profile !== 'object' || !profile.line1) return

    // Sync the server profile address into the localStorage-backed book.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStored((prev) => {
      const incoming = {
        id: 'profile_address',
        label: profile.label || 'Home',
        line1: String(profile.line1 || 'Address'),
        line2: profile.line2 || '',
        landmark: profile.landmark || '',
        city: profile.city || 'Bengaluru',
        state: profile.state || '',
        pincode: profile.pincode || '',
        phone: profile.phone || '',
        formatted:
          profile.formatted ||
          [profile.line1, profile.line2, profile.city, profile.state, profile.pincode]
            .filter(Boolean)
            .join(', '),
        lat: profile.lat,
        lng: profile.lng,
        source: 'profile',
      }
      const index = prev.addresses.findIndex((a) => a.id === 'profile_address')
      if (index >= 0) {
        const existing = prev.addresses[index]
        const same = ['label', 'line1', 'line2', 'landmark', 'city', 'state', 'pincode', 'phone'].every(
          (key) => (existing[key] || '') === (incoming[key] || ''),
        )
        if (same) return prev
        const duplicateElsewhere = prev.addresses.some(
          (a, i) =>
            i !== index &&
            a.line1 === incoming.line1 &&
            (a.pincode || '') === incoming.pincode &&
            (a.city || '') === incoming.city,
        )
        if (duplicateElsewhere) {
          const addresses = prev.addresses.filter((_, i) => i !== index)
          return {
            addresses,
            selectedId:
              prev.selectedId === 'profile_address'
                ? addresses[0]?.id ?? null
                : prev.selectedId,
          }
        }
        return {
          addresses: prev.addresses.map((a, i) => (i === index ? incoming : a)),
          selectedId:
            prev.selectedId === 'profile_address'
              ? 'profile_address'
              : prev.selectedId || 'profile_address',
        }
      }
      const duplicate = prev.addresses.some(
        (a) =>
          a.line1 === incoming.line1 &&
          (a.pincode || '') === incoming.pincode &&
          (a.city || '') === incoming.city,
      )
      if (duplicate) return prev
      return {
        addresses: [...prev.addresses, incoming],
        selectedId: incoming.id,
      }
    })
  }, [user])

  const deleteAddress = useCallback((id) => {
    setStored((prev) => {
      const addresses = prev.addresses.filter((a) => a.id !== id)
      const selectedId =
        prev.selectedId === id ? (addresses[0]?.id ?? null) : prev.selectedId
      return { addresses, selectedId }
    })
  }, [])

  const selectAddress = useCallback((id) => {
    setStored((prev) => {
      if (!prev.addresses.some((a) => a.id === id)) return prev
      return { ...prev, selectedId: id }
    })
  }, [])

  const openAddressModal = useCallback((address = null) => {
    setEditingId(address?.id || null)
    setGeoError('')
    setModalOpen(true)
  }, [])

  const closeAddressModal = useCallback(() => {
    setModalOpen(false)
  }, [])

  const getCurrentLocationAddress = useCallback(async () => {
    setGeoBusy(true)
    setGeoError('')
    try {
      const coords = await browserLocation()
      return await reverseGeocode(coords.latitude, coords.longitude)
    } catch (error) {
      setGeoError(error?.message || 'Could not get your current location.')
      throw error
    } finally {
      setGeoBusy(false)
    }
  }, [])

  // Once per session, ask Chrome for the current location when a logged-in
  // user has no saved address yet. This triggers Chrome's location prompt.
  useEffect(() => {
    if (!user || selectedAddress || autoPrompted.current) return
    if (typeof window === 'undefined' || !('geolocation' in navigator)) return

    try {
      if (sessionStorage.getItem(GEO_PROMPTED_KEY)) return
    } catch {
      /* ignore */
    }

    autoPrompted.current = true
    let cancelled = false

    const timer = setTimeout(async () => {
      try {
        if (navigator.permissions?.query) {
          const permission = await navigator.permissions.query({
            name: 'geolocation',
          })
          if (permission.state === 'denied') return
        }
        if (cancelled) return
        try {
          sessionStorage.setItem(GEO_PROMPTED_KEY, '1')
        } catch {
          /* ignore */
        }
        const draft = await getCurrentLocationAddress()
        if (!cancelled) {
          await saveAddress({ ...draft, label: 'Current location' })
        }
      } catch {
        /* geoError is set for the address modal; manual entry still works */
      }
    }, 700)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [user, selectedAddress, getCurrentLocationAddress, saveAddress])

  const value = useMemo(
    () => ({
      addresses: stored.addresses,
      selectedId: stored.selectedId,
      selectedAddress,
      modalOpen,
      editingId,
      openAddressModal,
      closeAddressModal,
      saveAddress,
      deleteAddress,
      selectAddress,
      getCurrentLocationAddress,
      geoBusy,
      geoError,
      setGeoError,
    }),
    [
      stored,
      selectedAddress,
      modalOpen,
      editingId,
      openAddressModal,
      closeAddressModal,
      saveAddress,
      deleteAddress,
      selectAddress,
      getCurrentLocationAddress,
      geoBusy,
      geoError,
    ],
  )

  return (
    <AddressContext.Provider value={value}>{children}</AddressContext.Provider>
  )
}
