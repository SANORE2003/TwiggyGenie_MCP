import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { gsap, prefersReducedMotion, useGSAP } from '../lib/gsap.js'

const SIDE_IMAGE =
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80'

export default function AuthLayout({ title, subtitle, children }) {
  const rootRef = useRef(null)

  useGSAP(
    () => {
      const scope = rootRef.current
      if (!scope || prefersReducedMotion()) return

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

      tl.fromTo(
        scope.querySelectorAll('[data-auth="blob"]'),
        { opacity: 0, scale: 0.8 },
        { opacity: 1, scale: 1, duration: 1.1, stagger: 0.12, ease: 'expo.out' },
      )
        .fromTo(
          scope.querySelectorAll('[data-auth="card"]'),
          { opacity: 0, y: 34, scale: 0.975 },
          { opacity: 1, y: 0, scale: 1, duration: 0.85, ease: 'expo.out' },
          0.1,
        )
        .fromTo(
          scope.querySelectorAll('[data-auth="visual-item"]'),
          { opacity: 0, y: 22 },
          { opacity: 1, y: 0, duration: 0.6, stagger: 0.08 },
          0.35,
        )
        .fromTo(
          scope.querySelectorAll('[data-auth="field"]'),
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: 0.55, stagger: 0.075 },
          0.4,
        )

      /* Slow, endless drift on the background glow blobs */
      scope.querySelectorAll('[data-auth="blob"]').forEach((el, index) => {
        gsap.to(el, {
          y: index % 2 ? -26 : 30,
          x: index % 2 ? -18 : 14,
          duration: 7 + index * 1.6,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
          delay: 0.6,
        })
      })
    },
    { scope: rootRef },
  )

  return (
    <div
      ref={rootRef}
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-linear-to-br from-orange-50 via-amber-50 to-rose-50 px-4 py-10 sm:px-6"
    >
      <div
        data-auth="blob"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-orange-200/60 blur-3xl"
        aria-hidden="true"
      />
      <div
        data-auth="blob"
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-rose-200/50 blur-3xl"
        aria-hidden="true"
      />

      <div
        data-auth="card"
        className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-[0_45px_90px_-35px_rgba(154,52,18,0.55),0_20px_35px_-20px_rgba(0,0,0,0.25)] lg:grid-cols-[1.05fr_1fr]"
      >
        {/* Visual panel */}
        <div className="relative hidden min-h-[580px] flex-col justify-between overflow-hidden bg-linear-to-br from-orange-500 via-rose-500 to-amber-500 p-10 text-white lg:flex">
          <div
            className="absolute inset-0 bg-cover bg-center opacity-35"
            style={{ backgroundImage: `url(${SIDE_IMAGE})` }}
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-linear-to-t from-stone-950/85 via-stone-950/35 to-orange-900/20"
            aria-hidden="true"
          />

          <Link
            to="/"
            data-auth="visual-item"
            className="relative flex w-fit items-center gap-2.5"
          >
            <span className="float-y grid h-11 w-11 place-items-center rounded-2xl bg-white/15 text-xl shadow-[0_14px_24px_-10px_rgba(0,0,0,0.5)] backdrop-blur">
              🧞
            </span>
            <span className="text-xl font-extrabold tracking-tight">Twiggy Genie</span>
          </Link>

          <div className="relative">
            <p
              data-auth="visual-item"
              className="text-3xl font-black leading-tight tracking-tight"
            >
              Your cravings,
              <br />
              one wish away.
            </p>
            <p
              data-auth="visual-item"
              className="mt-3 max-w-sm text-sm leading-relaxed text-white/80"
            >
              Save your favourites, track every order and let the genie pick the
              perfect meal for you.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm font-medium text-white/90">
              <li data-auth="visual-item" className="flex items-center gap-2.5">
                <span>⚡</span> Faster checkout with saved details
              </li>
              <li data-auth="visual-item" className="flex items-center gap-2.5">
                <span>🧾</span> All your orders in one place
              </li>
              <li data-auth="visual-item" className="flex items-center gap-2.5">
                <span>✨</span> Personal wishes picked for your taste
              </li>
            </ul>
          </div>

          <p data-auth="visual-item" className="relative text-xs text-white/60">
            Hot food. Cold drinks. Zero wait for magic.
          </p>
        </div>

        {/* Form panel */}
        <div className="flex flex-col justify-center px-6 py-10 sm:px-10 lg:px-12">
          <Link
            to="/"
            data-auth="field"
            className="mb-8 inline-flex w-fit items-center gap-2 text-sm font-bold text-stone-600 transition hover:text-orange-600 lg:hidden"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-linear-to-br from-orange-500 to-rose-500 text-base">
              🧞
            </span>
            Twiggy Genie
          </Link>

          <h1
            data-auth="field"
            className="text-2xl font-black tracking-tight text-stone-900 sm:text-3xl"
          >
            {title}
          </h1>
          <p data-auth="field" className="mt-2 text-sm text-stone-500">
            {subtitle}
          </p>

          <div data-auth="field" className="mt-7">
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
