import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { buildRoutePoints } from '../lib/tracking.js'

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char])
}

function coords(point) {
  if (Array.isArray(point)) return [Number(point[0]), Number(point[1])]
  return [Number(point?.lat), Number(point?.lng)]
}

function pinIcon(emoji, tone) {
  return L.divIcon({
    className: 'twg-map-icon',
    html: `<span class="twg-map-pin twg-map-pin--${tone}">${emoji}</span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  })
}

const riderIcon = L.divIcon({
  className: 'twg-map-icon',
  html: '<span class="twg-map-rider"><span class="twg-map-rider-ping"></span><span class="twg-map-rider-body">🛵</span></span>',
  iconSize: [54, 54],
  iconAnchor: [27, 27],
})

export default function DeliveryMap({
  restaurant,
  destination,
  riderPosition,
  restaurantLabel = 'Restaurant',
  destinationLabel = 'Delivery address',
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const riderMarkerRef = useRef(null)
  const [restLat, restLng] = coords(restaurant)
  const [destLat, destLng] = coords(destination)
  const [riderLat, riderLng] = coords(riderPosition)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined
    if (![restLat, restLng, destLat, destLng].every(Number.isFinite)) {
      return undefined
    }

    const map = L.map(container, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
      minZoom: 3,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map)

    L.control.zoom({ position: 'bottomright' }).addTo(map)

    const start = [restLat, restLng]
    const end = [destLat, destLng]
    const routePoints = buildRoutePoints(start, end, 48)

    L.polyline(routePoints, {
      color: '#ffffff',
      weight: 9,
      opacity: 0.9,
      lineCap: 'round',
    }).addTo(map)

    L.polyline(routePoints, {
      color: '#f97316',
      weight: 4,
      opacity: 0.95,
      dashArray: '9 11',
      lineCap: 'round',
    }).addTo(map)

    L.marker(start, {
      icon: pinIcon('🍳', 'kitchen'),
      title: `Restaurant: ${restaurantLabel}`,
    })
      .addTo(map)
      .bindTooltip(
        `<strong>Kitchen</strong><br/>${escapeHtml(restaurantLabel)}`,
        { direction: 'top', offset: [0, -20], className: 'twg-map-tooltip' },
      )

    L.marker(end, {
      icon: pinIcon('🏠', 'home'),
      title: `Deliver to: ${destinationLabel}`,
    })
      .addTo(map)
      .bindTooltip(
        `<strong>Deliver to</strong><br/>${escapeHtml(destinationLabel)}`,
        { direction: 'top', offset: [0, -20], className: 'twg-map-tooltip' },
      )

    const initialRider = Number.isFinite(riderLat)
      ? [riderLat, Number.isFinite(riderLng) ? riderLng : restLng]
      : start

    riderMarkerRef.current = L.marker(initialRider, {
      icon: riderIcon,
      zIndexOffset: 1000,
      title: 'Delivery partner',
    })
      .addTo(map)
      .bindTooltip('Your delivery partner', {
        direction: 'top',
        offset: [0, -24],
        className: 'twg-map-tooltip',
      })

    const bounds = L.latLngBounds([start, end])
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [58, 58], maxZoom: 15 })
    } else {
      map.setView(end, 14)
    }
    mapRef.current = map

    const resizeTimer = setTimeout(() => map.invalidateSize(), 180)

    return () => {
      clearTimeout(resizeTimer)
      map.remove()
      mapRef.current = null
      riderMarkerRef.current = null
    }
    // Coordinates and labels define the map instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restLat, restLng, destLat, destLng, restaurantLabel, destinationLabel])

  useEffect(() => {
    if (
      riderMarkerRef.current &&
      Number.isFinite(riderLat) &&
      Number.isFinite(riderLng)
    ) {
      riderMarkerRef.current.setLatLng([riderLat, riderLng])
    }
  }, [riderLat, riderLng])

  return (
    <div
      role="img"
      aria-label={`Map showing the delivery route from ${restaurantLabel} to ${destinationLabel}, with the delivery partner moving along it.`}
      className="delivery-map relative h-full min-h-[320px] w-full"
    >
      <div ref={containerRef} className="h-full min-h-[320px] w-full" />
    </div>
  )
}
