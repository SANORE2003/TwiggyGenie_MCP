export const TRACKING_TOTAL_SECONDS = 180

export const TRACKING_STEPS = [
  { key: 'placed', label: 'Order confirmed' },
  { key: 'accepted', label: 'Restaurant accepted' },
  { key: 'preparing', label: 'Food is being prepared' },
  { key: 'out_for_delivery', label: 'Out for delivery' },
  { key: 'delivered', label: 'Delivered' },
]

const STATUS_STEP = {
  PLACED: 0,
  ACCEPTED: 1,
  PREPARING: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
}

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

const STEP_COPY = [
  {
    key: 'placed',
    label: 'Order confirmed',
    subtitle: 'The restaurant is reviewing your order.',
  },
  {
    key: 'accepted',
    label: 'Restaurant accepted',
    subtitle: 'Your order is accepted and queued for the kitchen.',
  },
  {
    key: 'preparing',
    label: 'Food is being prepared',
    subtitle: 'The kitchen is freshly cooking your meal.',
  },
  {
    key: 'out_for_delivery',
    label: 'Out for delivery',
    subtitle: 'Your rider picked up the food and is on the way.',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    subtitle: 'Enjoy your meal! Bon appétit.',
  },
]

/**
 * Tracking state comes from the server-driven order lifecycle
 * (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED / CANCELLED),
 * including the remaining ETA (`eta_seconds`) and stage progress.
 */
export function computeTracking(order, now = Date.now()) {
  const rider = getRider(order)
  const status = String(order?.status || '').trim().toUpperCase()

  if (status === 'CANCELLED') {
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

  let activeStep = STATUS_STEP[status]
  let progress = Number(order?.status_progress)
  let etaSeconds = Number(order?.eta_seconds)

  if (activeStep === undefined) {
    // Fallback for legacy orders without lifecycle status fields: derive the
    // stage from created_at + the simulated ETA window.
    const created = Date.parse(order?.created_at || '')
    const totalSeconds = Number(order?.sim_eta_seconds) || TRACKING_TOTAL_SECONDS
    const elapsed = Number.isFinite(created)
      ? Math.max(0, (now - created) / 1000)
      : 0
    const ratio = totalSeconds > 0 ? Math.min(1, elapsed / totalSeconds) : 1
    if (!Number.isFinite(progress)) progress = ratio
    if (!Number.isFinite(etaSeconds)) {
      etaSeconds = Math.max(0, totalSeconds - elapsed)
    }
    if (ratio >= 1) activeStep = 4
    else if (ratio >= 0.5) activeStep = 3
    else if (ratio >= 0.2) activeStep = 2
    else if (ratio >= 0.08) activeStep = 1
    else activeStep = 0
  }

  if (!Number.isFinite(progress)) progress = activeStep / 4
  if (!Number.isFinite(etaSeconds)) etaSeconds = 0
  progress = Math.max(0, Math.min(1, progress))

  if (activeStep >= 4) {
    activeStep = 4
    progress = 1
    etaSeconds = 0
  }

  const copy = STEP_COPY[activeStep]
  const subtitle =
    copy.key === 'out_for_delivery'
      ? `${rider.name} is racing to your doorstep.`
      : copy.subtitle

  return {
    cancelled: false,
    statusKey: copy.key,
    label: copy.label,
    subtitle,
    activeStep,
    progress,
    etaSeconds,
    rider,
    steps: TRACKING_STEPS.map((step, index) => ({
      ...step,
      done: index < activeStep || copy.key === 'delivered',
      active: index === activeStep && copy.key !== 'delivered',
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
