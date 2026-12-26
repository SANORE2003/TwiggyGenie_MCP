import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAddress } from '../context/useAddress.js'
import { useAuth } from '../context/useAuth.js'
import { useCart } from '../context/useCart.js'
import { useCatalog } from '../context/useCatalog.js'
import {
  batchReveal,
  gsap,
  prefersReducedMotion,
  revealStatic,
  useGSAP,
} from '../lib/gsap.js'
import {
  ArrowIcon,
  CartIcon,
  ClockIcon,
  MinusIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
} from './icons.jsx'
import FoodImage from './FoodImage.jsx'
import LocationChip from './LocationChip.jsx'
import ProfileCompletionModal from './ProfileCompletionModal.jsx'
import ScrollProgress from './ScrollProgress.jsx'
import TiltCard from './TiltCard.jsx'
import { isProfileComplete, missingProfileFields } from '../lib/profileStatus.js'

const ScooterStage = lazy(() => import('./three/ScooterStage.jsx'))

const DIET_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'veg', label: 'Veg' },
  { value: 'nonveg', label: 'Non-veg' },
]

const FREE_DELIVERY_THRESHOLD = 500
const PAGE_SIZE = 24
const RESTAURANT_PAGE_SIZE = 24
const SEARCH_PAGE_SIZE = 600
const MAX_SUGGESTIONS = 24

const SEARCH_STOP_WORDS = new Set([
  'a', 'an', 'the', 'some', 'any', 'food', 'dish', 'dishes', 'item', 'items',
  'show', 'me', 'find', 'get', 'want', 'need', 'order', 'please', 'for', 'in',
  'near', 'around', 'with', 'and', 'or', 'of', 'to', 'from', 'at', 'on', 'my',
  'i', 'am', 'is', 'are', 'under', 'below', 'less', 'than', 'within', 'upto',
  'up', 'rupees', 'rupee', 'rs', 'inr', 'budget', 'price', 'only', 'something',
  'eat', 'hungry', 'search', 'all', 'connected', 'available',
])

function parseSearch(query) {
  let text = String(query || '').trim().toLowerCase()
  let maxPrice = null

  const priceMatch = text.match(
    /(?:under|below|less than|within|upto|up to|<=)\s*(?:₹|rs\.?|inr)?\s*(\d+)/,
  )
  if (priceMatch) {
    maxPrice = Number(priceMatch[1])
    text = text.replace(priceMatch[0], ' ')
  }

  text = text.replace(/\bnon[\s-]*veg(?:etarian)?\b/g, 'nonveg')
  const tokens = text.split(/[^a-z0-9]+/).filter(Boolean)

  let queryDiet = null
  let jainOnly = false
  let spicyOnly = false
  let excludeTerm = null
  const terms = []

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (SEARCH_STOP_WORDS.has(token)) continue
    if (token === 'veg' || token === 'vegetarian') {
      queryDiet = 'veg'
      continue
    }
    if (token === 'nonveg' || token === 'nonvegetarian') {
      queryDiet = 'nonveg'
      continue
    }
    if (token === 'jain') {
      jainOnly = true
      continue
    }
    if (token === 'spicy') {
      spicyOnly = true
      continue
    }
    if (['no', 'without', 'avoid'].includes(token) && tokens[index + 1]) {
      excludeTerm = tokens[index + 1]
      index += 1
      continue
    }
    terms.push(token)
  }

  return {
    phrase: terms.join(' '),
    terms,
    maxPrice,
    queryDiet,
    jainOnly,
    spicyOnly,
    excludeTerm,
  }
}

function dishMatchesSearch(dish, parsed) {
  if (parsed.maxPrice !== null && dish.price > parsed.maxPrice) return false
  if (parsed.queryDiet && dish.diet !== parsed.queryDiet) return false
  if (parsed.jainOnly && !dish.jainFriendly) return false
  if (parsed.spicyOnly && dish.spiceLevel < 3) return false
  if (parsed.excludeTerm && dish.searchText.includes(parsed.excludeTerm)) {
    return false
  }
  return parsed.terms.every((term) => dish.searchText.includes(term))
}

function relevanceScore(dish, phrase) {
  if (!phrase) return 0
  const name = dish.name.toLowerCase()
  if (name === phrase) return 5
  if (name.startsWith(phrase)) return 4
  if (name.includes(phrase)) return 3
  if (dish.restaurant.toLowerCase().includes(phrase)) return 2
  if (dish.category.toLowerCase().includes(phrase)) return 1
  if (dish.city.toLowerCase().includes(phrase)) return 1
  return 0
}

function restaurantSearchTokens(query) {
  return String(query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !SEARCH_STOP_WORDS.has(token))
}

function restaurantMatchesSearch(restaurant, terms) {
  if (!terms.length) return true
  const text = [
    restaurant.name,
    restaurant.city,
    restaurant.cuisine,
    restaurant.description,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return terms.every((term) => text.includes(term))
}

function restaurantRelevanceScore(restaurant, phrase) {
  if (!phrase) return 0
  const name = String(restaurant.name || '').toLowerCase()
  const cuisine = String(restaurant.cuisine || '').toLowerCase()
  const city = String(restaurant.city || '').toLowerCase()
  if (name === phrase) return 5
  if (name.startsWith(phrase)) return 4
  if (name.includes(phrase)) return 3
  if (cuisine.includes(phrase)) return 2
  if (city.includes(phrase)) return 1
  return 0
}

function CloseIcon({ className = 'h-4 w-4' }) {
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
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

/* ---------- Logged-in home (dashboard) ---------- */

export default function Home() {
  const { user, logout } = useAuth()
  const { cart, totalItems, subtotal, addItem, decrementItem } = useCart()
  const {
    dishes,
    restaurants,
    loading: catalogLoading,
    error: catalogError,
  } = useCatalog()
  const { selectedAddress, openAddressModal } = useAddress()

  const profileComplete = isProfileComplete(user)
  const missingFields = missingProfileFields(user)
  const [profileGateOpen, setProfileGateOpen] = useState(true)

  const requireProfile = () => {
    if (profileComplete) return true
    setProfileGateOpen(true)
    return false
  }

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Foodie'
  const deliveryCity = selectedAddress?.city || null

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [diet, setDiet] = useState('all')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [restaurantQuery, setRestaurantQuery] = useState('')
  const [visibleRestaurantCount, setVisibleRestaurantCount] = useState(
    RESTAURANT_PAGE_SIZE,
  )

  const pageRef = useRef(null)
  const searchWrapRef = useRef(null)
  const inputRef = useRef(null)
  const gridRef = useRef(null)
  const cartBadgeRef = useRef(null)
  const cartCountRef = useRef(null)

  const trimmedQuery = query.trim()
  const hasQuery = trimmedQuery.length > 0
  const parsedSearch = useMemo(() => parseSearch(query), [query])

  const categories = useMemo(() => {
    const unique = new Set(
      dishes.map((dish) => dish.category).filter(Boolean),
    )
    return ['All', ...Array.from(unique).sort((a, b) => a.localeCompare(b))]
  }, [dishes])

  // If the catalog reloads without the selected cuisine, fall back to All
  // without needing a state-syncing effect.
  const activeCategory =
    category === 'All' || categories.includes(category) ? category : 'All'

  const filteredDishes = useMemo(() => {
    const rows = dishes.filter((dish) => {
      const matchesCategory =
        activeCategory === 'All' || dish.category === activeCategory
      const matchesDiet = diet === 'all' || dish.diet === diet
      const matchesQuery = !hasQuery || dishMatchesSearch(dish, parsedSearch)
      return matchesCategory && matchesDiet && matchesQuery
    })

    if (hasQuery) {
      rows.sort(
        (a, b) =>
          relevanceScore(b, parsedSearch.phrase) -
            relevanceScore(a, parsedSearch.phrase) || b.rating - a.rating,
      )
    } else {
      rows.sort((a, b) => b.rating - a.rating || a.price - b.price)
    }

    return rows
  }, [activeCategory, diet, dishes, hasQuery, parsedSearch])

  const popularDishes = useMemo(
    () =>
      [...dishes]
        .sort((a, b) => b.rating - a.rating || a.price - b.price)
        .slice(0, 6),
    [dishes],
  )

  const suggestionData = useMemo(() => {
    if (!hasQuery) {
      return { rows: popularDishes, total: popularDishes.length, isQuery: false }
    }

    const rows = dishes.filter((dish) => dishMatchesSearch(dish, parsedSearch))
    rows.sort(
      (a, b) =>
        relevanceScore(b, parsedSearch.phrase) -
          relevanceScore(a, parsedSearch.phrase) || b.rating - a.rating,
    )

    return {
      rows: rows.slice(0, MAX_SUGGESTIONS),
      total: rows.length,
      isQuery: true,
    }
  }, [dishes, hasQuery, parsedSearch, popularDishes])

  const suggestions = suggestionData.rows

  // With a search, show all matching dishes immediately (up to 300 at a time);
  // when just browsing, paginate through the full catalog in pages of 24.
  const effectiveLimit = hasQuery
    ? Math.max(visibleCount, SEARCH_PAGE_SIZE)
    : visibleCount
  const visibleDishes = filteredDishes.slice(0, effectiveLimit)

  const trimmedRestaurantQuery = restaurantQuery.trim()
  const hasRestaurantQuery = trimmedRestaurantQuery.length > 0
  const restaurantTerms = useMemo(
    () => restaurantSearchTokens(restaurantQuery),
    [restaurantQuery],
  )

  const filteredRestaurants = useMemo(() => {
    const rows = restaurants.filter((restaurant) =>
      restaurantMatchesSearch(restaurant, restaurantTerms),
    )
    const phrase = restaurantTerms.join(' ')
    rows.sort((a, b) => {
      if (phrase) {
        const scoreDiff =
          restaurantRelevanceScore(b, phrase) - restaurantRelevanceScore(a, phrase)
        if (scoreDiff) return scoreDiff
      }
      const aLocal = deliveryCity && a.city === deliveryCity ? 1 : 0
      const bLocal = deliveryCity && b.city === deliveryCity ? 1 : 0
      return bLocal - aLocal || b.rating - a.rating
    })
    return rows
  }, [restaurants, restaurantTerms, deliveryCity])

  const effectiveRestaurantLimit = hasRestaurantQuery
    ? Math.max(visibleRestaurantCount, restaurants.length)
    : visibleRestaurantCount
  const visibleRestaurants = filteredRestaurants.slice(0, effectiveRestaurantLimit)
  const remainingRestaurants = filteredRestaurants.length - visibleRestaurants.length

  const handleRestaurantQueryChange = (event) => {
    setRestaurantQuery(event.target.value)
    setVisibleRestaurantCount(RESTAURANT_PAGE_SIZE)
  }

  const clearRestaurantQuery = () => {
    setRestaurantQuery('')
    setVisibleRestaurantCount(RESTAURANT_PAGE_SIZE)
  }

  // Only category/diet changes replay the grid wave; typing in search keeps results steady.
  const gridKey = `${category}|${diet}`

  /* GSAP: dashboard intro timeline + scroll reveals + glow parallax */
  useGSAP(
    () => {
      const scope = pageRef.current
      if (!scope) return

      const cleanup = revealStatic(scope)
      if (prefersReducedMotion()) return cleanup

      const q = (key) => scope.querySelectorAll(`[data-hero="${key}"]`)
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.fromTo(
        q('badge'),
        { opacity: 0, y: 16, scale: 0.9 },
        { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.7)' },
      )
        .fromTo(q('title'), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.65 }, '-=0.25')
        .fromTo(q('text'), { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5 }, '-=0.4')
        .fromTo(
          q('search'),
          { opacity: 0, y: 20, scale: 0.96 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.6,
            ease: 'back.out(1.4)',
            clearProps: 'transform',
          },
          '-=0.35',
        )
        .fromTo(q('meta'), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.45 }, '-=0.35')
        .fromTo(
          q('stage'),
          { opacity: 0, scale: 0.82, y: 28 },
          { opacity: 1, scale: 1, y: 0, duration: 1.05, ease: 'expo.out' },
          0.15,
        )
        .fromTo(
          q('card'),
          { opacity: 0, y: 30, scale: 0.95 },
          { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: 'back.out(1.4)' },
          0.5,
        )

      scope.querySelectorAll('[data-parallax]').forEach((el) => {
        gsap.to(el, {
          yPercent: Number(el.dataset.parallax),
          ease: 'none',
          scrollTrigger: {
            trigger: el.closest('section'),
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        })
      })

      return cleanup
    },
    { scope: pageRef },
  )

  /* GSAP: dish grid waves in on load and re-waves when category/diet filters change */
  useGSAP(
    () => {
      const grid = gridRef.current
      if (!grid || catalogLoading) return
      return batchReveal(grid.children, { y: 24, scale: 0.95, stagger: 0.055 })
    },
    {
      scope: pageRef,
      dependencies: [gridKey, catalogLoading],
      revertOnUpdate: true,
    },
  )

  /* GSAP: cart badge + snapshot count bump when items are added */
  useGSAP(
    () => {
      if (prefersReducedMotion()) return
      if (totalItems > 0 && cartBadgeRef.current) {
        gsap.fromTo(
          cartBadgeRef.current,
          { scale: 1.6, rotate: -12 },
          { scale: 1, rotate: 0, duration: 0.6, ease: 'elastic.out(1, 0.45)' },
        )
      }
      if (cartCountRef.current) {
        gsap.fromTo(
          cartCountRef.current,
          { scale: 1.14 },
          { scale: 1, duration: 0.45, ease: 'back.out(2)' },
        )
      }
    },
    { dependencies: [totalItems] },
  )

  const resetFilters = () => {
    setQuery('')
    setCategory('All')
    setDiet('all')
    setVisibleCount(PAGE_SIZE)
    setActiveIndex(-1)
    setSearchOpen(false)
  }

  const handleCategoryChange = (nextCategory) => {
    setCategory(nextCategory)
    setVisibleCount(hasQuery ? SEARCH_PAGE_SIZE : PAGE_SIZE)
  }

  const handleDietChange = (nextDiet) => {
    setDiet(nextDiet)
    setVisibleCount(hasQuery ? SEARCH_PAGE_SIZE : PAGE_SIZE)
  }

  const scrollToMenu = () => {
    document.getElementById('menu')?.scrollIntoView({ behavior: 'smooth' })
  }

  const closeSearch = () => {
    setSearchOpen(false)
    setActiveIndex(-1)
  }

  const handleSearch = (event) => {
    event.preventDefault()
    closeSearch()
    inputRef.current?.blur()
    scrollToMenu()
  }

  const handleQueryChange = (event) => {
    const nextQuery = event.target.value
    setQuery(nextQuery)
    setVisibleCount(nextQuery.trim() ? SEARCH_PAGE_SIZE : PAGE_SIZE)
    setActiveIndex(-1)
    setSearchOpen(true)
  }

  const clearQuery = () => {
    setQuery('')
    setVisibleCount(PAGE_SIZE)
    setActiveIndex(-1)
    setSearchOpen(true)
    inputRef.current?.focus()
  }

  const pickSuggestion = (dish) => {
    setQuery(dish.name)
    setVisibleCount(SEARCH_PAGE_SIZE)
    // Reset filters so the picked dish is guaranteed to show in the menu.
    setCategory('All')
    setDiet('all')
    closeSearch()
    inputRef.current?.blur()
    scrollToMenu()
  }

  const handleSearchBlur = (event) => {
    if (!searchWrapRef.current?.contains(event.relatedTarget)) closeSearch()
  }

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Escape') {
      closeSearch()
      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!searchOpen) setSearchOpen(true)
      if (!suggestions.length) return

      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index) => {
        const next = index + step
        return next < 0 ? suggestions.length - 1 : next >= suggestions.length ? 0 : next
      })
      return
    }

    if (event.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      event.preventDefault()
      pickSuggestion(suggestions[activeIndex])
    }
  }

  const amountForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal)
  const freeDeliveryProgress = Math.min(
    100,
    Math.round((subtotal / FREE_DELIVERY_THRESHOLD) * 100),
  )
  const showLoadMore = filteredDishes.length > visibleDishes.length
  const remaining = filteredDishes.length - visibleDishes.length

  return (
    <div
      ref={pageRef}
      className="min-h-screen bg-[#fffaf5] text-stone-800 selection:bg-orange-200 selection:text-stone-900"
    >
      <ScrollProgress />

      {/* ===== Logged-in navbar ===== */}
      <header className="sticky top-0 z-50 border-b border-orange-100/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="#top" className="flex items-center gap-2.5">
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
          </a>

          <nav className="hidden items-center gap-8 text-sm font-medium text-stone-500 md:flex">
            <a href="#menu" className="transition hover:text-orange-600">
              Menu
            </a>
            <a href="#restaurants" className="transition hover:text-orange-600">
              Restaurants
            </a>
            <Link to="/connect" className="transition hover:text-orange-600">
              Connect apps
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <LocationChip className="hidden sm:inline-flex" />

            <Link
              to="/profile"
              title="Edit your food profile"
              className="hidden items-center gap-2 rounded-full border border-orange-100 bg-white py-1.5 pl-1.5 pr-3.5 text-xs font-semibold text-stone-700 shadow-sm transition hover:border-orange-300 hover:text-orange-600 md:inline-flex"
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-linear-to-br from-orange-500 to-rose-500 text-xs font-bold text-white">
                {firstName.charAt(0).toUpperCase()}
              </span>
              Hi, {firstName}
            </Link>

            <Link
              to="/cart"
              aria-label={`Cart, ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
              className="btn-press relative inline-flex items-center gap-2 rounded-full bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_5px_0_0_rgba(28,25,23,0.35),0_14px_22px_-12px_rgba(0,0,0,0.5)] transition hover:bg-stone-800"
            >
              <CartIcon className="h-4.5 w-4.5" />
              <span className="hidden sm:inline">Cart</span>
              {totalItems > 0 && (
                <span
                  ref={cartBadgeRef}
                  className="grid h-5 min-w-5 place-items-center rounded-full bg-orange-500 px-1 text-[11px] font-bold text-white"
                >
                  {totalItems}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={logout}
              className="btn-press rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ===== Welcome dashboard banner ===== */}
        <section className="relative z-20 bg-linear-to-br from-orange-500 via-rose-500 to-amber-500">
          {/* Glow blobs are clipped here so the search dropdown can overflow the hero. */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            <div
              data-parallax="26"
              className="absolute -left-20 -top-24 h-80 w-80 rounded-full bg-white/15 blur-3xl"
            />
            <div
              data-parallax="-18"
              className="absolute -bottom-24 right-1/3 h-72 w-72 rounded-full bg-amber-200/25 blur-3xl"
            />
          </div>

          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 text-white sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8 lg:py-16">
            <div>
              <span
                data-hero="badge"
                className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/15 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] backdrop-blur"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime-300 opacity-75 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-lime-300" />
                </span>
                Chip is fuelled up &amp; ready
              </span>

              <h1
                data-hero="title"
                className="mt-4 text-3xl font-black leading-tight tracking-tight sm:text-4xl lg:text-5xl"
              >
                Welcome back, {firstName}!
              </h1>
              <p
                data-hero="text"
                className="mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base"
              >
                What are you craving today? Search thousands of dishes, filter by
                veg or non-veg, and add your favourites to the cart.
              </p>

              {!profileComplete && (
                <div className="mt-5 flex max-w-xl flex-col gap-3 rounded-2xl border border-white/30 bg-white/15 px-4 py-3 text-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between">
                  <span className="font-medium text-white/95">
                    🧾 One quick step first — complete your food profile to start ordering.
                  </span>
                  <button
                    type="button"
                    onClick={() => setProfileGateOpen(true)}
                    className="btn-press shrink-0 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-orange-600 shadow-md transition hover:bg-orange-50"
                  >
                    Complete profile
                  </button>
                </div>
              )}

              {/* Search */}
              <div
                ref={searchWrapRef}
                data-hero="search"
                onBlur={handleSearchBlur}
                className="relative z-30 mt-6 max-w-xl"
              >
                <form
                  onSubmit={handleSearch}
                  role="search"
                  className="relative flex items-center gap-2 rounded-2xl bg-white p-2 shadow-2xl shadow-orange-900/20"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-500">
                    <SearchIcon className="h-5 w-5" />
                  </span>
                  <input
                    ref={inputRef}
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    spellCheck="false"
                    value={query}
                    onChange={handleQueryChange}
                    onFocus={() => setSearchOpen(true)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Search dosa, biryani, paneer…"
                    aria-label="Search dishes or restaurants"
                    role="combobox"
                    aria-expanded={searchOpen}
                    aria-controls="home-search-suggestions"
                    aria-autocomplete="list"
                    aria-activedescendant={
                      activeIndex >= 0 && suggestions[activeIndex]
                        ? `search-suggestion-${suggestions[activeIndex].id}`
                        : undefined
                    }
                    className="min-w-0 flex-1 bg-transparent text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none sm:text-base"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={clearQuery}
                      aria-label="Clear search"
                      title="Clear search"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-orange-50 hover:text-orange-600"
                    >
                      <CloseIcon />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="btn-press shrink-0 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_4px_0_0_rgba(28,25,23,0.45)] transition hover:bg-stone-800 sm:px-5"
                  >
                    Find food
                  </button>
                </form>

                {searchOpen && (
                  <div
                    id="home-search-suggestions"
                    className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-[0_30px_60px_-18px_rgba(28,25,23,0.55),0_12px_24px_-12px_rgba(154,52,18,0.35)]"
                  >
                    <div className="flex items-center justify-between gap-3 px-4 pb-1.5 pt-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-orange-500">
                        {suggestionData.isQuery ? 'Top matches' : 'Popular right now'}
                      </p>
                      {suggestionData.isQuery ? (
                        <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[10px] font-bold text-orange-600">
                          {suggestionData.total}{' '}
                          {suggestionData.total === 1 ? 'dish' : 'dishes'} found
                        </span>
                      ) : (
                        <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[10px] font-bold text-orange-600">
                          Top rated
                        </span>
                      )}
                    </div>

                    {suggestions.length > 0 ? (
                      <div
                        role="listbox"
                        aria-label="Dish suggestions"
                        className="max-h-72 overflow-y-auto px-1.5"
                      >
                        {suggestions.map((dish, index) => (
                          <button
                            key={dish.id}
                            type="button"
                            id={`search-suggestion-${dish.id}`}
                            role="option"
                            aria-selected={index === activeIndex}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => pickSuggestion(dish)}
                            onMouseEnter={() => setActiveIndex(index)}
                            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${
                              index === activeIndex ? 'bg-orange-50' : 'bg-white hover:bg-orange-50/70'
                            }`}
                          >
                            <span
                              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-orange-50 text-lg"
                              aria-hidden="true"
                            >
                              {dish.emoji}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-stone-800">
                                {dish.name}
                              </span>
                              <span className="block truncate text-xs text-stone-500">
                                {dish.restaurant} · {dish.city} · {dish.category}
                              </span>
                            </span>
                            <span className="shrink-0 text-sm font-bold text-stone-900">
                              ₹{dish.price}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="px-4 py-6 text-center">
                        {catalogLoading ? (
                          <p className="text-sm font-semibold text-stone-600">
                            Loading the full menu…
                          </p>
                        ) : (
                          <>
                            <p className="text-sm font-semibold text-stone-700">
                              {hasQuery
                                ? `No dishes match “${trimmedQuery}”`
                                : 'No dishes available right now.'}
                            </p>
                            {hasQuery && (
                              <p className="mt-1 text-xs text-stone-500">
                                Try dosa, biryani, paneer, a restaurant name or a city.
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {suggestions.length > 0 && (
                      <div className="flex items-center justify-between gap-3 border-t border-orange-50 bg-white px-4 py-2.5">
                        <p className="text-[11px] font-medium text-stone-400">
                          {suggestionData.isQuery
                            ? suggestions.length < suggestionData.total
                              ? `Showing top ${suggestions.length} of ${suggestionData.total} matches`
                              : `${suggestionData.total} ${suggestionData.total === 1 ? 'match' : 'matches'} — press Enter to view in menu`
                            : 'Start typing to search the full menu'}
                        </p>
                        {suggestionData.isQuery && (
                          <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              closeSearch()
                              inputRef.current?.blur()
                              scrollToMenu()
                            }}
                            className="shrink-0 rounded-full bg-stone-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-stone-800"
                          >
                            View all {suggestionData.total}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div
                data-hero="meta"
                className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-white/80 sm:text-sm"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ClockIcon className="h-4 w-4" />
                  Avg. delivery 18 min
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <StarIcon className="h-4 w-4 text-amber-200" />
                  4.8 from 10k+ foodies
                </span>
                <button
                  type="button"
                  onClick={() => openAddressModal()}
                  className="inline-flex items-center gap-1.5 underline decoration-white/40 underline-offset-4 transition hover:text-white"
                >
                  <PinIcon className="h-4 w-4" />
                  Delivering to {deliveryCity || 'set your location'}
                </button>
              </div>
            </div>

            {/* 3D delivery scooter + cart snapshot */}
            <div className="relative">
              <div
                className="pointer-events-none absolute inset-x-2 top-0 h-72 rounded-full bg-[radial-gradient(circle_at_50%_48%,rgba(255,236,190,0.45),transparent_70%)] blur-2xl"
                aria-hidden="true"
              />

              <div
                data-hero="stage"
                role="img"
                aria-label="Chip, a 3D delivery robot in a coral cap and scarf, riding a hovering orange scooter with a glowing food box, surrounded by a floating burger, pizza slice, chai and samosa."
                className="relative"
              >
                <Suspense
                  fallback={
                    <div
                      className="mx-auto h-72 w-full max-w-lg animate-pulse rounded-full bg-white/10 sm:h-80"
                      aria-hidden="true"
                    />
                  }
                >
                  <ScooterStage className="relative mx-auto h-72 w-full max-w-lg sm:h-80" />
                </Suspense>
              </div>

              {/* Cart snapshot card */}
              <div data-hero="card" className="relative z-10 mt-2">
                <TiltCard maxTilt={8} glare className="rounded-3xl">
                  <div className="rounded-3xl border border-white/25 bg-white/15 p-6 shadow-[0_30px_60px_-25px_rgba(120,20,10,0.65),inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-xl">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/75">
                        Your cart
                      </p>
                      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/20 text-white">
                        <CartIcon className="h-5 w-5" />
                      </span>
                    </div>

                    <p
                      ref={cartCountRef}
                      className="mt-3 origin-left text-4xl font-black tracking-tight"
                    >
                      {totalItems}{' '}
                      <span className="text-lg font-bold text-white/80">
                        {totalItems === 1 ? 'item' : 'items'}
                      </span>
                    </p>

                    {totalItems > 0 ? (
                      <>
                        <p className="mt-1 text-sm font-semibold text-white/90">
                          Subtotal ₹{subtotal}
                        </p>

                        <div className="mt-4">
                          <p className="text-xs font-medium text-white/85">
                            {amountForFreeDelivery === 0
                              ? '🎉 Free delivery unlocked!'
                              : `Add ₹${amountForFreeDelivery} more for free delivery`}
                          </p>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
                            <div
                              className="h-full rounded-full bg-white transition-all duration-500"
                              style={{ width: `${freeDeliveryProgress}%` }}
                            />
                          </div>
                        </div>

                        <Link
                          to="/cart"
                          className="btn-3d-light mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-orange-600 shadow-lg transition hover:bg-orange-50"
                        >
                          View cart &amp; checkout
                          <ArrowIcon className="h-4 w-4" />
                        </Link>
                      </>
                    ) : (
                      <>
                        <p className="mt-1 text-sm leading-relaxed text-white/80">
                          Nothing in your cart yet. Explore today&apos;s menu below and
                          add something delicious.
                        </p>
                        <a
                          href="#menu"
                          className="btn-3d-light mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-orange-600 shadow-lg transition hover:bg-orange-50"
                        >
                          Browse the menu
                          <ArrowIcon className="h-4 w-4" />
                        </a>
                      </>
                    )}
                  </div>
                </TiltCard>
              </div>
            </div>
          </div>
        </section>

        {/* ===== Menu ===== */}
        <section id="menu" className="relative z-10 scroll-mt-24 py-12 sm:py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              data-reveal
              className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
            >
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-500">
                  {hasQuery ? 'Search results' : 'Handpicked for you'}
                </p>
                <h2 className="mt-2 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">
                  {hasQuery ? (
                    <>
                      Dishes matching{' '}
                      <span className="text-orange-600">“{trimmedQuery}”</span>
                    </>
                  ) : (
                    "What's cooking today?"
                  )}
                </h2>
                <p className="mt-2 max-w-xl text-sm text-stone-500 sm:text-base">
                  {hasQuery
                    ? `${filteredDishes.length} ${
                        filteredDishes.length === 1 ? 'dish' : 'dishes'
                      } found across all cuisines, restaurants and cities.`
                    : 'Search, filter by food type or cuisine, and add your favourites straight to the cart.'}
                </p>
              </div>

              <div
                role="group"
                aria-label="Filter by food type"
                className="inline-flex w-fit items-center gap-1 rounded-full border border-orange-100 bg-white p-1 shadow-sm"
              >
                {DIET_FILTERS.map((option) => {
                  const active = diet === option.value

                  const activeClasses =
                    option.value === 'veg'
                      ? 'bg-green-600 text-white shadow-md shadow-green-600/20'
                      : option.value === 'nonveg'
                        ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                        : 'bg-stone-900 text-white shadow-md shadow-stone-900/20'

                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => handleDietChange(option.value)}
                      aria-pressed={active}
                      className={`btn-press inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
                        active ? activeClasses : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {option.value !== 'all' && (
                        <span
                          className={`grid h-3.5 w-3.5 place-items-center border ${
                            option.value === 'veg'
                              ? active
                                ? 'border-white'
                                : 'border-green-600'
                              : active
                                ? 'border-white'
                                : 'border-red-600'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              option.value === 'veg'
                                ? active
                                  ? 'bg-white'
                                  : 'bg-green-600'
                                : active
                                  ? 'bg-white'
                                  : 'bg-red-600'
                            }`}
                          />
                        </span>
                      )}
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Cuisine pills */}
            <div data-reveal data-reveal-delay="0.08" className="mt-7 flex gap-2 overflow-x-auto pb-2">
              {categories.map((cat) => {
                const active = activeCategory === cat
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleCategoryChange(cat)}
                    aria-pressed={active}
                    className={`btn-press shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
                      active
                        ? 'bg-orange-500 text-white shadow-md shadow-orange-500/25'
                        : 'border border-orange-100 bg-white text-stone-600 hover:border-orange-300 hover:text-orange-600'
                    }`}
                  >
                    {cat}
                  </button>
                )
              })}
            </div>

            {/* Result summary */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-stone-500 sm:text-sm">
              <p>
                {catalogLoading ? (
                  'Loading full menu…'
                ) : (
                  <>
                    Showing{' '}
                    <strong className="font-bold text-stone-800">
                      {visibleDishes.length}
                    </strong>{' '}
                    of{' '}
                    <strong className="font-bold text-stone-800">
                      {filteredDishes.length}
                    </strong>{' '}
                    {filteredDishes.length === 1 ? 'dish' : 'dishes'}
                    {hasQuery ? ` matching “${trimmedQuery}”` : ' across all cities'}
                  </>
                )}
              </p>
              {(hasQuery || activeCategory !== 'All' || diet !== 'all') && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-full border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-bold text-orange-600 transition hover:border-orange-300 hover:bg-orange-50"
                >
                  Clear search &amp; filters
                </button>
              )}
            </div>

            {catalogError && (
              <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
                Could not load the full menu ({catalogError}). Showing a small sample
                instead — make sure the backend is running and refresh.
              </div>
            )}

            {/* Dish grid */}
            {catalogLoading ? (
              <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div
                    key={index}
                    className="h-96 animate-pulse rounded-3xl border border-orange-100 bg-white"
                  >
                    <div className="aspect-[4/3] rounded-t-3xl bg-orange-100/70" />
                    <div className="space-y-3 p-5">
                      <div className="h-3 w-1/3 rounded bg-orange-100" />
                      <div className="h-4 w-3/4 rounded bg-orange-100" />
                      <div className="h-3 w-1/2 rounded bg-orange-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                ref={gridRef}
                className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
              >
                {visibleDishes.map((dish) => {
                  const qty = cart[dish.id] || 0
                  const isVeg = dish.diet === 'veg'

                  return (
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

                            {/* Veg / non-veg / egg badge */}
                            <span
                              className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold shadow ${
                                isVeg ? 'text-green-700' : 'text-red-700'
                              }`}
                            >
                              <span
                                className={`grid h-3 w-3 place-items-center border ${
                                  isVeg ? 'border-green-600' : 'border-red-600'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isVeg ? 'bg-green-600' : 'bg-red-600'
                                  }`}
                                />
                              </span>
                              {dish.vegLabel || (isVeg ? 'Veg' : 'Non-veg')}
                            </span>

                            {/* Rating */}
                            <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-stone-800 shadow">
                              <StarIcon className="h-3.5 w-3.5 text-amber-500" />
                              {dish.rating}
                            </span>
                          </div>

                          <div className="flex flex-1 flex-col p-5">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                              <span className="truncate text-orange-500">{dish.category}</span>
                              <span className="inline-flex shrink-0 items-center gap-1">
                                <ClockIcon className="h-3.5 w-3.5" />
                                {dish.prepMinutes} min
                              </span>
                            </div>

                            <h3 className="mt-2 text-base font-bold leading-snug text-stone-900">
                              {dish.name}
                            </h3>
                            <p className="mt-1 text-sm text-stone-500">
                              {dish.restaurant} · {dish.city}
                            </p>

                            <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                              <p className="text-xl font-extrabold text-stone-900">
                                ₹{dish.price}
                              </p>
                              <div className="flex items-center gap-1.5">
                                {qty > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => decrementItem(dish.id)}
                                    aria-label={`Decrease quantity of ${dish.name}`}
                                    title="Remove one"
                                    className="btn-press grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-green-200 bg-green-50 text-green-700 transition hover:border-green-300 hover:bg-green-100"
                                  >
                                    <MinusIcon className="h-4 w-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!requireProfile()) return
                                    addItem(dish.id)
                                  }}
                                  aria-label={`Add ${dish.name} to cart`}
                                  className={`btn-press inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                                    qty > 0
                                      ? 'bg-green-600 text-white shadow-md shadow-green-600/20 hover:bg-green-700'
                                      : 'bg-orange-500 text-white shadow-md shadow-orange-500/25 hover:bg-orange-600'
                                  }`}
                                >
                                  <PlusIcon className="h-4 w-4" />
                                  {qty > 0 ? `Added · ${qty}` : 'Add'}
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      </TiltCard>
                    </div>
                  )
                })}

                {filteredDishes.length === 0 && (
                  <div className="col-span-full rounded-3xl border border-dashed border-orange-200 bg-orange-50/50 px-6 py-14 text-center">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-orange-100 text-orange-500 shadow-inner">
                      <SearchIcon className="h-6 w-6" />
                    </span>
                    <h3 className="mt-3 text-lg font-bold text-stone-900">
                      No dishes match your wish
                    </h3>
                    <p className="mt-1 text-sm text-stone-500">
                      Try another dish, category or switch the food type back to All.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="btn-press mt-5 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800"
                    >
                      Clear filters
                    </button>
                  </div>
                )}
              </div>
            )}

            {!catalogLoading && showLoadMore && (
              <div className="mt-10 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((count) => count + (hasQuery ? SEARCH_PAGE_SIZE : PAGE_SIZE))
                  }
                  className="btn-press rounded-full bg-stone-900 px-6 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-stone-800"
                >
                  Show more dishes ({remaining} remaining)
                </button>
                <p className="text-xs text-stone-400">
                  Showing {visibleDishes.length} of {filteredDishes.length}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* ===== Restaurants ===== */}
        <section
          id="restaurants"
          className="relative z-0 scroll-mt-24 border-y border-orange-100 bg-linear-to-b from-orange-50/70 to-amber-50/40 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              data-reveal
              className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
            >
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-500">
                  Kitchens near you
                </p>
                <h2 className="mt-2 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">
                  All restaurants
                </h2>
              </div>
              <p className="max-w-sm text-sm text-stone-500 sm:text-right">
                {deliveryCity
                  ? `Browse every kitchen in ${deliveryCity} and across all six cities, or search by name, cuisine or city.`
                  : 'Browse every kitchen across all six cities, or search by name, cuisine or city.'}
              </p>
            </div>

            <div
              data-reveal
              className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <form
                role="search"
                onSubmit={(event) => event.preventDefault()}
                className="relative w-full max-w-xl"
              >
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone-400">
                  <SearchIcon className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  spellCheck="false"
                  value={restaurantQuery}
                  onChange={handleRestaurantQueryChange}
                  placeholder="Search all restaurants, cuisines or cities..."
                  aria-label="Search all restaurants"
                  className="w-full rounded-2xl border border-orange-100 bg-white py-3 pl-11 pr-11 text-sm text-stone-800 shadow-sm placeholder:text-stone-400 focus:border-orange-300 focus:outline-none focus:ring-2 focus:ring-orange-200/60"
                />
                {restaurantQuery && (
                  <button
                    type="button"
                    onClick={clearRestaurantQuery}
                    aria-label="Clear restaurant search"
                    title="Clear restaurant search"
                    className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-stone-400 transition hover:bg-orange-50 hover:text-orange-600"
                  >
                    <CloseIcon />
                  </button>
                )}
              </form>

              <p className="text-xs font-medium text-stone-500 sm:text-sm">
                {catalogLoading ? (
                  'Loading all restaurants...'
                ) : (
                  <>
                    Showing{' '}
                    <strong className="font-bold text-stone-800">
                      {visibleRestaurants.length}
                    </strong>{' '}
                    of{' '}
                    <strong className="font-bold text-stone-800">
                      {filteredRestaurants.length}
                    </strong>{' '}
                    {filteredRestaurants.length === 1 ? 'restaurant' : 'restaurants'}
                    {hasRestaurantQuery
                      ? ` matching "${trimmedRestaurantQuery}"`
                      : ' across all cities'}
                  </>
                )}
              </p>
            </div>

            <div data-reveal-grid className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {visibleRestaurants.map((restaurant) => (
                <div key={restaurant.id} data-reveal-item className="h-full">
                  <TiltCard maxTilt={6} glare className="group h-full rounded-3xl">
                    <article className="h-full overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_14px_30px_-18px_rgba(154,52,18,0.45)] transition-shadow duration-300 hover:shadow-[0_30px_50px_-22px_rgba(234,88,12,0.42)]">
                      <div className="relative aspect-[16/10] overflow-hidden bg-orange-50">
                        <FoodImage
                          src={restaurant.image}
                          alt={restaurant.name}
                          emoji={restaurant.emoji}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-stone-700 shadow">
                          {restaurant.cuisine}
                        </span>
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-stone-800 shadow">
                          <StarIcon className="h-3.5 w-3.5 text-amber-500" />
                          {restaurant.rating}
                        </span>
                      </div>

                      <div className="p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="text-base font-bold text-stone-900">
                              {restaurant.name}
                            </h3>
                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-stone-500">
                              <PinIcon className="h-3.5 w-3.5 text-orange-500" />
                              {restaurant.city}
                            </p>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                              restaurant.isOpen
                                ? 'bg-green-50 text-green-700'
                                : 'bg-stone-100 text-stone-500'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                restaurant.isOpen ? 'bg-green-500' : 'bg-stone-400'
                              }`}
                            />
                            {restaurant.isOpen ? 'Open' : 'Closed'}
                          </span>
                        </div>

                        <p className="mt-3 text-sm leading-relaxed text-stone-500">
                          {restaurant.description}
                        </p>

                        <div className="mt-4 flex items-center justify-between border-t border-orange-50 pt-3 text-xs text-stone-500">
                          <span className="inline-flex items-center gap-1.5">
                            <ClockIcon className="h-3.5 w-3.5" />
                            {restaurant.hours}
                          </span>
                          <a
                            href="#menu"
                            className="inline-flex items-center gap-1 font-bold text-orange-600 transition hover:gap-2 hover:text-orange-700"
                          >
                            View menu
                            <ArrowIcon className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    </article>
                  </TiltCard>
                </div>
              ))}

              {!catalogLoading && filteredRestaurants.length === 0 && (
                <div className="col-span-full rounded-3xl border border-dashed border-orange-200 bg-white/70 px-6 py-14 text-center">
                  <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-orange-100 text-orange-500 shadow-inner">
                    <SearchIcon className="h-6 w-6" />
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-stone-900">
                    No restaurants match your search
                  </h3>
                  <p className="mt-1 text-sm text-stone-500">
                    Try another restaurant name, cuisine or city.
                  </p>
                  <button
                    type="button"
                    onClick={clearRestaurantQuery}
                    className="btn-press mt-5 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800"
                  >
                    Clear restaurant search
                  </button>
                </div>
              )}
            </div>

            {!catalogLoading && remainingRestaurants > 0 && (
              <div className="mt-10 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleRestaurantCount((count) => count + RESTAURANT_PAGE_SIZE)
                  }
                  className="btn-press rounded-full bg-stone-900 px-6 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-stone-800"
                >
                  Show more restaurants ({remainingRestaurants} remaining)
                </button>
                <p className="text-xs text-stone-400">
                  Showing {visibleRestaurants.length} of {filteredRestaurants.length}
                </p>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* ===== Footer ===== */}
      <footer className="bg-stone-950 text-stone-400">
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
            <a href="#menu" className="transition hover:text-orange-400">
              Menu
            </a>
            <a href="#restaurants" className="transition hover:text-orange-400">
              Restaurants
            </a>
            <Link to="/cart" className="transition hover:text-orange-400">
              Cart
            </Link>
          </nav>

          <p className="text-xs text-stone-500">
            © {new Date().getFullYear()} Twiggy Genie. Made with 🧡 and a little magic.
          </p>
        </div>
      </footer>

      <ProfileCompletionModal
        open={!profileComplete && profileGateOpen}
        onClose={() => setProfileGateOpen(false)}
        missing={missingFields}
      />
    </div>
  )
}
