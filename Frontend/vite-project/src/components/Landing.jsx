import { lazy, Suspense, useRef } from 'react'
import { Link } from 'react-router-dom'
import { DISHES } from '../data/dishes.js'
import { PERKS, RESTAURANTS } from '../data/site.js'
import { gsap, prefersReducedMotion, revealStatic, useGSAP } from '../lib/gsap.js'
import { ArrowIcon, ClockIcon, PinIcon, StarIcon } from './icons.jsx'
import FoodImage from './FoodImage.jsx'
import Marquee from './Marquee.jsx'
import ScrollProgress from './ScrollProgress.jsx'
import TiltCard from './TiltCard.jsx'

const GenieStage = lazy(() => import('./three/GenieStage.jsx'))

const CUISINES = [
  'Masala Dosa',
  'Hyderabadi Biryani',
  'Butter Chicken',
  'Paneer Tikka',
  'Kathi Rolls',
  'Gulab Jamun',
  'Wood-fired Pizza',
  'Filter Coffee',
  'Chole Bhature',
  'Molten Brownies',
  'Thai Green Curry',
  'Mango Lassi',
]

export default function Landing() {
  const pageRef = useRef(null)

  useGSAP(
    () => {
      const scope = pageRef.current
      if (!scope) return

      const cleanup = revealStatic(scope)
      if (prefersReducedMotion()) return cleanup

      const q = (key) => scope.querySelectorAll(`[data-hero="${key}"]`)
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

      /* Hero entrance choreography */
      tl.fromTo(
        q('badge'),
        { opacity: 0, y: 16, scale: 0.88 },
        { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.7)' },
      )
        .fromTo(
          scope.querySelectorAll('[data-hero-line]'),
          { yPercent: 115, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.95, stagger: 0.13, ease: 'expo.out' },
          '-=0.22',
        )
        .fromTo(q('text'), { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.55 }, '-=0.6')
        .fromTo(
          q('cta').length ? scope.querySelectorAll('[data-hero="cta"] > *') : [],
          { opacity: 0, y: 18, scale: 0.92 },
          { opacity: 1, y: 0, scale: 1, duration: 0.5, stagger: 0.09, ease: 'back.out(1.6)' },
          '-=0.35',
        )
        .fromTo(
          scope.querySelectorAll('[data-hero="stats"] > *'),
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.45, stagger: 0.07 },
          '-=0.3',
        )
        .fromTo(
          q('stage'),
          { opacity: 0, scale: 0.84, y: 28 },
          { opacity: 1, scale: 1, y: 0, duration: 1.1, ease: 'expo.out' },
          0.2,
        )

      /* Counting stats */
      scope.querySelectorAll('[data-count]').forEach((el, index) => {
        const end = Number(el.dataset.count)
        const suffix = el.dataset.suffix || ''
        const proxy = { value: 0 }
        tl.to(
          proxy,
          {
            value: end,
            duration: 1.15,
            ease: 'power2.out',
            onStart: () => {
              el.textContent = `0${suffix}`
            },
            onUpdate: () => {
              el.textContent = `${Math.round(proxy.value).toLocaleString('en-IN')}${suffix}`
            },
          },
          0.6 + index * 0.1,
        )
      })

      /* Soft parallax on the hero glow blobs */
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

  return (
    <div
      ref={pageRef}
      className="min-h-screen bg-[#fffaf5] text-stone-800 selection:bg-orange-200 selection:text-stone-900"
    >
      <ScrollProgress />

      {/* ===== Guest navbar ===== */}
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
            <a href="#how-it-works" className="transition hover:text-orange-600">
              How it works
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link
              to="/login"
              className="hidden rounded-full px-3 py-2 text-sm font-semibold text-stone-700 transition hover:text-orange-600 sm:inline-flex sm:px-4"
            >
              Log in
            </Link>
            <Link
              to="/register"
              className="btn-3d rounded-full bg-linear-to-r from-orange-500 to-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600 sm:px-5"
            >
              Sign up
            </Link>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ===== Marketing hero ===== */}
        <section className="relative overflow-hidden bg-linear-to-b from-orange-50 via-amber-50/50 to-[#fffaf5]">
          <div
            data-parallax="28"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-orange-200/50 blur-3xl"
            aria-hidden="true"
          />
          <div
            data-parallax="-18"
            className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-rose-200/40 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 py-14 sm:px-6 md:grid-cols-[1.05fr_0.95fr] md:gap-8 lg:gap-10 lg:px-8 lg:py-20">
            <div>
              <span
                data-hero="badge"
                className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white/80 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-orange-600 shadow-sm"
              >
                ✨ AI-powered food delivery
              </span>

              <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                <span className="-mb-1 block overflow-hidden pb-1">
                  <span data-hero-line className="block text-stone-900">
                    Twiggy Genie
                  </span>
                </span>
                <span className="-mb-2 mt-2 block overflow-hidden pb-2">
                  <span
                    data-hero-line
                    className="block bg-linear-to-r from-orange-500 via-rose-500 to-amber-500 bg-clip-text text-transparent"
                  >
                    Wish it. Order it. Devour it.
                  </span>
                </span>
              </h1>

              <p
                data-hero="text"
                className="mt-5 max-w-xl text-base leading-relaxed text-stone-600 sm:text-lg"
              >
                Hot dosas, smoky biryanis and midnight brownies from the best
                kitchens near you — picked by your personal food genie and
                delivered before you finish deciding what to watch.
              </p>

              <div data-hero="cta" className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/login"
                  className="btn-3d inline-flex items-center gap-2 rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600"
                >
                  Log in to order
                  <ArrowIcon className="h-4 w-4" />
                </Link>
                <Link
                  to="/register"
                  className="btn-press inline-flex items-center gap-2 rounded-xl border border-orange-200 bg-white px-6 py-3 text-sm font-semibold text-stone-700 shadow-[0_6px_0_0_rgba(254,215,170,0.9),0_14px_24px_-14px_rgba(234,88,12,0.4)] transition hover:border-orange-300 hover:text-orange-600"
                >
                  Create an account
                </Link>
              </div>

              <dl data-hero="stats" className="mt-9 grid max-w-lg grid-cols-3 gap-4">
                <div>
                  <dt className="text-xs font-medium text-stone-500">Restaurants</dt>
                  <dd data-count="120" data-suffix="+" className="mt-0.5 text-2xl font-extrabold text-stone-900">
                    120+
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-stone-500">Dishes to wish for</dt>
                  <dd data-count="3000" data-suffix="+" className="mt-0.5 text-2xl font-extrabold text-stone-900">
                    3,000+
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-stone-500">Cities served</dt>
                  <dd data-count="6" className="mt-0.5 text-2xl font-extrabold text-stone-900">
                    6
                  </dd>
                </div>
              </dl>
            </div>

            {/* Hero visual — real 3D genie scene */}
            <div
              data-hero="stage"
              role="img"
              aria-label="A 3D genie emerging from a golden magic lamp, juggling dosa, biryani, gulab jamun, chai and samosa."
              className="relative mx-auto w-full max-w-md lg:max-w-lg"
            >
              <div
                className="pointer-events-none absolute inset-0 scale-110 rounded-full bg-[radial-gradient(circle_at_50%_45%,rgba(255,196,120,0.6),rgba(255,122,77,0.2)_48%,transparent_72%)] blur-2xl"
                aria-hidden="true"
              />

              <Suspense
                fallback={
                  <div
                    className="aspect-square w-full animate-pulse rounded-full bg-orange-100/40"
                    aria-hidden="true"
                  />
                }
              >
                <GenieStage className="relative aspect-square w-full" />
              </Suspense>
            </div>
          </div>
        </section>

        {/* ===== GSAP cuisine ticker ===== */}
        <section aria-label="Popular cuisines" className="border-y border-orange-100/80 bg-white/50 py-4">
          <Marquee items={CUISINES} />
        </section>

        {/* ===== Perks ===== */}
        <section id="how-it-works" className="scroll-mt-24 py-14 sm:py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div data-reveal-grid className="grid gap-5 md:grid-cols-3">
              {PERKS.map((perk) => (
                <div key={perk.title} data-reveal-item className="h-full">
                  <TiltCard maxTilt={6} className="h-full rounded-3xl">
                    <div className="h-full rounded-3xl border border-orange-100 bg-white p-6 shadow-[0_14px_30px_-18px_rgba(154,52,18,0.45)] transition-shadow hover:shadow-[0_28px_45px_-20px_rgba(234,88,12,0.4)]">
                      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-linear-to-br from-orange-100 to-amber-100 text-2xl shadow-inner">
                        {perk.emoji}
                      </span>
                      <h3 className="mt-4 text-lg font-bold text-stone-900">{perk.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-stone-500">{perk.text}</p>
                    </div>
                  </TiltCard>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== Showcase menu (read-only for guests) ===== */}
        <section id="menu" className="scroll-mt-24 pb-16 sm:pb-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div data-reveal className="text-center">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-500">
                Guest preview
              </p>
              <h2 className="mx-auto mt-2 max-w-2xl text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">
                A peek at what&apos;s cooking
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-stone-500 sm:text-base">
                Here&apos;s a taste of our veg and non-veg favourites. Log in to
                search, filter and order anything you like.
              </p>
            </div>

            <div data-reveal-grid className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {DISHES.map((dish) => {
                const isVeg = dish.diet === 'veg'

                return (
                  <div key={dish.id} data-reveal-item className="h-full">
                    <TiltCard maxTilt={7} glare className="group h-full rounded-3xl">
                      <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_14px_30px_-18px_rgba(154,52,18,0.45)] transition-shadow duration-300 hover:shadow-[0_30px_50px_-22px_rgba(234,88,12,0.42)]">
                        <div className="relative aspect-[4/3] overflow-hidden bg-orange-50">
                          <FoodImage
                            src={dish.image}
                            alt={dish.name}
                            emoji={dish.emoji}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />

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
                            {isVeg ? 'Veg' : 'Non-veg'}
                          </span>

                          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-stone-800 shadow">
                            <StarIcon className="h-3.5 w-3.5 text-amber-500" />
                            {dish.rating}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col p-5">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                            <span className="text-orange-500">{dish.category}</span>
                            <span className="inline-flex items-center gap-1">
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

                          <div className="mt-4 flex items-center justify-between gap-3 pt-1">
                            <p className="text-xl font-extrabold text-stone-900">
                              ₹{dish.price}
                            </p>
                            <Link
                              to="/login"
                              className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-sm font-semibold text-orange-600 transition hover:border-orange-300 hover:bg-orange-100"
                            >
                              Log in to add
                            </Link>
                          </div>
                        </div>
                      </article>
                    </TiltCard>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* ===== Restaurants ===== */}
        <section
          id="restaurants"
          className="scroll-mt-24 border-y border-orange-100 bg-linear-to-b from-orange-50/70 to-amber-50/40 py-16 sm:py-20"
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
                  Top restaurants
                </h2>
              </div>
              <p className="max-w-sm text-sm text-stone-500 sm:text-right">
                Handpicked kitchens across six cities, open late and cooking fresh.
              </p>
            </div>

            <div data-reveal-grid className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {RESTAURANTS.map((restaurant) => (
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
                          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-bold text-green-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                            Open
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
                          <Link
                            to="/login"
                            className="inline-flex items-center gap-1 font-bold text-orange-600 transition hover:gap-2 hover:text-orange-700"
                          >
                            Log in for menu
                            <ArrowIcon className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  </TiltCard>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== Final call to action ===== */}
        <section className="py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              data-reveal
              className="relative overflow-hidden rounded-[2.5rem] bg-linear-to-r from-orange-500 via-rose-500 to-amber-500 px-6 py-12 text-center text-white shadow-2xl shadow-orange-500/25 sm:px-12 sm:py-16"
            >
              <div
                className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-white/15 blur-2xl"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-20 -right-10 h-64 w-64 rounded-full bg-amber-200/25 blur-2xl"
                aria-hidden="true"
              />

              <p className="relative float-y text-4xl">🧞</p>
              <h2 className="relative mx-auto mt-3 max-w-2xl text-3xl font-black tracking-tight sm:text-4xl">
                Your cravings are one wish away
              </h2>
              <p className="relative mx-auto mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
                Log in or create a free account to unlock search, veg &amp;
                non-veg filters, your cart and live order tracking.
              </p>

              <div className="relative mt-7 flex flex-wrap items-center justify-center gap-3">
                <Link
                  to="/register"
                  className="btn-3d-light inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-orange-600 shadow-lg transition hover:bg-orange-50"
                >
                  Create free account
                  <ArrowIcon className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="btn-press inline-flex items-center gap-2 rounded-xl border border-white/60 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
                >
                  Log in
                </Link>
              </div>
            </div>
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
            <Link to="/login" className="transition hover:text-orange-400">
              Log in
            </Link>
            <Link to="/register" className="transition hover:text-orange-400">
              Sign up
            </Link>
          </nav>

          <p className="text-xs text-stone-500">
            © {new Date().getFullYear()} Twiggy Genie. Made with 🧡 and a little magic.
          </p>
        </div>
      </footer>
    </div>
  )
}
