import { useCallback, useEffect, useMemo, useState } from 'react'
import { DISHES } from '../data/dishes.js'
import { RESTAURANTS } from '../data/site.js'
import { buildCatalog, getCuisineMeta } from '../data/catalogMeta.js'
import { fetchCatalog } from '../lib/api.js'
import { CatalogContext } from './catalogContext.js'

function buildStaticFallback() {
  const restaurants = RESTAURANTS.map((restaurant) => ({
    ...restaurant,
    isOpen: true,
    is_open: true,
    open_hours: '10:00-23:00',
  }))
  const idByName = new Map(restaurants.map((r) => [r.name, r.id]))
  const dishes = DISHES.map((dish) => {
    const meta = getCuisineMeta(dish.category)
    const isVeg = dish.diet === 'veg'
    return {
      ...dish,
      restaurantId: idByName.get(dish.restaurant) || null,
      cuisine: dish.category,
      vegType: isVeg ? 'veg' : 'nonveg',
      vegLabel: isVeg ? 'Veg' : 'Non-veg',
      image: dish.image || meta.image,
      emoji: dish.emoji || meta.emoji,
      searchText: [dish.name, dish.restaurant, dish.city, dish.category]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    }
  })
  return { restaurants, dishes }
}

export function CatalogProvider({ children }) {
  const [dishes, setDishes] = useState([])
  const [restaurants, setRestaurants] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    fetchCatalog()
      .then((payload) => {
        if (cancelled) return
        const { restaurants: nextRestaurants, dishes: nextDishes } =
          buildCatalog(payload)
        setRestaurants(nextRestaurants)
        setDishes(nextDishes)
      })
      .catch((err) => {
        if (cancelled) return
        const fallback = buildStaticFallback()
        setRestaurants(fallback.restaurants)
        setDishes(fallback.dishes)
        setError(err?.message || 'Could not load the full menu.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const dishesById = useMemo(
    () => new Map(dishes.map((dish) => [dish.id, dish])),
    [dishes],
  )
  const restaurantsById = useMemo(
    () => new Map(restaurants.map((restaurant) => [restaurant.id, restaurant])),
    [restaurants],
  )

  const getDish = useCallback((id) => dishesById.get(id) || null, [dishesById])
  const getRestaurant = useCallback(
    (id) => restaurantsById.get(id) || null,
    [restaurantsById],
  )

  const value = useMemo(
    () => ({
      dishes,
      restaurants,
      dishesById,
      restaurantsById,
      loading,
      error,
      getDish,
      getRestaurant,
    }),
    [dishes, restaurants, dishesById, restaurantsById, loading, error, getDish, getRestaurant],
  )

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  )
}
