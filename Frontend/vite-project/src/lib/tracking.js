export const TRACKING_TOTAL_SECONDS = 180

const PLACED_END = 8
const PREP_END = 25
const PICKUP_END = 38
const ARRIVING_START = 170
const DELIVERED_AT = 180

export const TRACKING_STEPS = [
  { key: 'placed', label: 'Order confirmed' },
  { key: 'preparing', label: 'Food is being prepared' },
  { key: 'picked_up', label: 'Picked up by rider' },
  { key: 'on_the_way', label: 'On the way' },
  { key: 'delivered', label: 'Delivered' },
]

const RIDERS = [
  { name: 'Ravi Kumar', rating: 4.9, vehicle: 'KA 01 AB 1234', emoji: '🧑🏽‍🦱', deliveries: 1284 },
  { name: 'Arjun Mehta', rating: 4.8, vehicle: 'MH 12 CD 5678', emoji: '👨🏽‍🦱', deliveries: 986 },
  { name: 'Priya Nair', rating: 4.9, vehicle: 'TN 09 EF 3456', emoji: '👩🏽', deliveries: 1432 },
  { name: 'Imran Shaikh', rating: 4.7, vehicle: 'TS 08 GH 9012', emoji: '🧔🏽', deliveries: 754 },
  { name: 'Neha Verma', rating: 4.8, vehicle: 'DL 03 IJ 2468', emoji: '👩🏽‍🦱', deliveries: 1105 },
]

function hashString(value) {
  let hash = 0
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0
  }
  return Math.abs(hash)
}

export function getRider(order) {
  return RIDERS[hashString(String(order?.id || 'twiggy')) % RIDERS.length]
}

export function formatEta(seconds) {
  const safe = Math.max(0, Math.ceil(seconds))
  if (safe >= 60) {
    const minutes = Math.floor(safe / 60)
    const rest = safe % 60
    return `${minutes}m ${String(rest).padStart(2, '0')}s`
  }
  return `${safe}s`
}

export function computeTracking(order, now = Date.now()) {
  const rider = getRider(order)

  if (order?.status === 'cancelled') {
    return {
      cancelled: true,
      statusKey: 'cancelled',
      label: 'Order cancelled',
      subtitle: 'This order was cancelled and will not be delivered.',
      activeStep: -1,
      progress: 0,
      etaSeconds: 0,
      rider,
      steps: TRACKING_STEPS.map((step) => ({ ...step, done: false, active: false })),
    }
  }

  const created = Date.parse(order?.created_at || '')
  const elapsed = Number.isFinite(created)
    ? Math.max(0, (now - created) / 1000)
    : 0
  const etaSeconds = Math.max(0, DELIVERED_AT - elapsed)
  let statusKey = 'placed'
  let label = 'Order confirmed'
  let subtitle = 'The restaurant is accepting your order.'
  let activeStep = 0
  let progress = 0

  if (elapsed >= DELIVERED_AT) {
    statusKey = 'delivered'
    label = 'Delivered'
    subtitle = 'Enjoy your meal! Bon appétit.'
    activeStep = 4
    progress = 1
  } else if (elapsed >= ARRIVING_START) {
    statusKey = 'arriving'
    label = 'Arriving at your door'
    subtitle = `Your rider is just around the corner.`
    activeStep = 3
    progress = Math.min(1, (elapsed - PICKUP_END) / (DELIVERED_AT - PICKUP_END))
  } else if (elapsed >= PICKUP_END) {
    statusKey = 'on_the_way'
    label = 'Rider is on the way'
    subtitle = `${rider.name} is racing to your doorstep.`
    activeStep = 3
    progress = Math.min(1, (elapsed - PICKUP_END) / (DELIVERED_AT - PICKUP_END))
  } else if (elapsed >= PREP_END) {
    statusKey = 'picked_up'
    label = 'Rider picked up your order'
    subtitle = `${rider.name} has your food and is heading out.`
    activeStep = 2
    progress = 0
  } else if (elapsed >= PLACED_END) {
    statusKey = 'preparing'
    label = 'Food is being prepared'
    subtitle = 'The kitchen is freshly cooking your meal.'
    activeStep = 1
    progress = 0
  }

  return {
    cancelled: false,
    statusKey,
    label,
    subtitle,
    activeStep,
    progress,
    etaSeconds,
    rider,
    steps: TRACKING_STEPS.map((step, index) => ({
      ...step,
      done: index < activeStep || statusKey === 'delivered',
      active: index === activeStep && statusKey !== 'delivered',
    })),
  }
}

function toPoint(point) {
  if (Array.isArray(point)) return { lat: Number(point[0]), lng: Number(point[1]) }
  return { lat: Number(point?.lat), lng: Number(point?.lng) }
}

/** Point on a gently curved route between two coordinates, as [lat, lng]. */
export function interpolateRoute(start, end, t) {
  const a = toPoint(start)
  const b = toPoint(end)
  const clamped = Math.max(0, Math.min(1, Number(t) || 0))

  if (
    !Number.isFinite(a.lat) ||
    !Number.isFinite(a.lng) ||
    !Number.isFinite(b.lat) ||
    !Number.isFinite(b.lng)
  ) {
    return [a.lat || 0, a.lng || 0]
  }

  const dLat = b.lat - a.lat
  const dLng = b.lng - a.lng
  const midLat = (a.lat + b.lat) / 2
  const midLng = (a.lng + b.lng) / 2
  const controlLat = midLat - dLng * 0.12
  const controlLng = midLng + dLat * 0.12
  const inv = 1 - clamped
  const lat =
    inv * inv * a.lat + 2 * inv * clamped * controlLat + clamped * clamped * b.lat
  const lng =
    inv * inv * a.lng + 2 * inv * clamped * controlLng + clamped * clamped * b.lng
  return [lat, lng]
}

export function buildRoutePoints(start, end, count = 40) {
  const points = []
  for (let i = 0; i <= count; i += 1) {
    points.push(interpolateRoute(start, end, i / count))
  }
  return points
}
