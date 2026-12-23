export const CITY_NAMES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
]

export const CITY_CENTERS = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
}

export const CUISINE_META = {
  'South Indian': {
    image:
      'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80',
    emoji: '🥞',
  },
  Biryani: {
    image:
      'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
    emoji: '🍛',
  },
  Chinese: {
    image:
      'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80',
    emoji: '🥡',
  },
  'Street Food': {
    image:
      'https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=800&q=80',
    emoji: '🌮',
  },
  Desserts: {
    image:
      'https://images.unsplash.com/photo-1601050690117-94f5f6fa8bd7?auto=format&fit=crop&w=800&q=80',
    emoji: '🍮',
  },
  'North Indian': {
    image:
      'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
    emoji: '🍲',
  },
  Healthy: {
    image:
      'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80',
    emoji: '🥗',
  },
  Seafood: {
    image:
      'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=800&q=80',
    emoji: '🐟',
  },
}

const DEFAULT_META = {
  image:
    'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80',
  emoji: '🍽️',
}

export function getCuisineMeta(cuisine) {
  return CUISINE_META[cuisine] || DEFAULT_META
}

// Some dishes deserve their own picture instead of the generic cuisine one.
const DISH_NAME_META = [
  { test: /dosa|idli|vada|upma|uttapam/i, cuisine: 'South Indian', emoji: '🥞' },
  { test: /biryani/i, cuisine: 'Biryani', emoji: '🍛' },
  { test: /noodle|manchurian|chilli paneer|kung pao|fried rice|schezwan/i, cuisine: 'Chinese', emoji: '🍜' },
  { test: /bhel|pani puri|dabeli|vada pav|pav bhaji|kathi roll|chaat/i, cuisine: 'Street Food', emoji: '🌮' },
  { test: /gulab jamun|rasmalai|brownie|custard|chikki|halwa|kheer|jamun/i, cuisine: 'Desserts', emoji: '🍮' },
  { test: /paneer|butter chicken|dal makhani|rogan josh|paratha|chole|thali|chettinad|kadai/i, cuisine: 'North Indian', emoji: '🍲' },
  { test: /salad|khichdi|sprouts|grilled/i, cuisine: 'Healthy', emoji: '🥗' },
  { test: /fish|crab|prawn|seafood/i, cuisine: 'Seafood', emoji: '🐟' },
]

export function getDishMeta(name, cuisine) {
  const matched = DISH_NAME_META.find((row) => row.test.test(name || ''))
  if (!matched) return getCuisineMeta(cuisine)
  const base = getCuisineMeta(matched.cuisine)
  return { ...base, emoji: matched.emoji }
}

export function getCityCenter(city) {
  return CITY_CENTERS[city] || CITY_CENTERS.Bengaluru
}

/** Haversine distance in km between two {lat, lng} points. */
export function distanceKm(a, b) {
  if (!a || !b) return Infinity
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

/** Closest city from the six delivery cities (useful when reverse geocoding fails). */
export function getNearestCity(lat, lng) {
  let best = CITY_NAMES[0]
  let bestDistance = Infinity
  for (const city of CITY_NAMES) {
    const center = CITY_CENTERS[city]
    const d = distanceKm({ lat, lng }, center)
    if (d < bestDistance) {
      bestDistance = d
      best = city
    }
  }
  return best
}

/** Turn the backend /api/catalog payload into the row shape the UI uses. */
export function buildCatalog(payload) {
  const restaurants = (payload?.restaurants || []).map((restaurant) => {
    const meta = getCuisineMeta(restaurant.cuisine)
    return {
      ...restaurant,
      description: `${restaurant.cuisine || 'Fresh'} favourites in ${restaurant.city}, cooked fresh.`,
      hours: String(restaurant.open_hours || '10:00-23:00').replace('-', ' – '),
      isOpen: restaurant.is_open !== false,
      image: meta.image,
      emoji: meta.emoji,
    }
  })

  const restaurantById = new Map(restaurants.map((r) => [r.id, r]))

  const dishes = (payload?.dishes || []).map((dish) => {
    const restaurant = restaurantById.get(dish.restaurant_id) || {}
    const category = dish.cuisine || restaurant.cuisine || 'Special'
    const meta = getDishMeta(dish.name, category)
    const vegType = String(dish.veg_type || 'nonveg').toLowerCase()
    const isVeg = vegType === 'veg'
    const diet = isVeg ? 'veg' : 'nonveg'
    const allergens = Array.isArray(dish.allergens) ? dish.allergens : []
    const spiceLevel = Number(dish.spice_level) || 0
    const searchText = [
      dish.name,
      dish.restaurant_name || restaurant.name,
      dish.city || restaurant.city,
      category,
      ...allergens,
      dish.jain_friendly ? 'jain jain-friendly' : '',
      spiceLevel >= 3 ? 'spicy' : '',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return {
      id: dish.id,
      name: dish.name,
      restaurant: dish.restaurant_name || restaurant.name || '',
      restaurantId: dish.restaurant_id,
      city: dish.city || restaurant.city || '',
      category,
      cuisine: category,
      diet,
      vegType,
      vegLabel: vegType === 'egg' ? 'Egg' : isVeg ? 'Veg' : 'Non-veg',
      rating: Number(dish.rating) || 0,
      price: Number(dish.price) || 0,
      prepMinutes: Number(dish.prep_minutes) || 0,
      image: meta.image,
      emoji: meta.emoji,
      allergens,
      jainFriendly: Boolean(dish.jain_friendly),
      spiceLevel,
      searchText,
    }
  })

  return { restaurants, dishes }
}
