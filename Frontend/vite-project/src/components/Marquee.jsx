import { useRef } from 'react'
import { gsap, prefersReducedMotion, useGSAP } from '../lib/gsap.js'

/**
 * GSAP-powered infinite ticker. Duplicates the items once and slides the
 * track by -50% in a loop; slows down while hovered. Purely decorative.
 */
export default function Marquee({ items, speed = 32, className = '' }) {
  const trackRef = useRef(null)
  const tweenRef = useRef(null)

  useGSAP(() => {
    const track = trackRef.current
    if (!track || prefersReducedMotion()) return

    const tween = gsap.to(track, {
      xPercent: -50,
      duration: speed,
      ease: 'none',
      repeat: -1,
    })
    tweenRef.current = tween

    return () => {
      tween.kill()
      tweenRef.current = null
    }
  }, { dependencies: [speed] })

  const slowDown = () => {
    if (tweenRef.current) {
      gsap.to(tweenRef.current, { timeScale: 0.2, duration: 0.6, overwrite: true })
    }
  }

  const speedUp = () => {
    if (tweenRef.current) {
      gsap.to(tweenRef.current, { timeScale: 1, duration: 0.6, overwrite: true })
    }
  }

  return (
    <div
      aria-hidden="true"
      onPointerEnter={slowDown}
      onPointerLeave={speedUp}
      className={`relative overflow-hidden ${className}`}
    >
      <div ref={trackRef} className="flex w-max items-center">
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0 items-center gap-3 pr-3">
            {items.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-3 whitespace-nowrap rounded-full border border-orange-100 bg-white px-4 py-1.5 text-sm font-semibold text-stone-600 shadow-[0_6px_0_0_rgba(254,215,170,0.7),0_12px_18px_-12px_rgba(234,88,12,0.45)]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-linear-to-br from-orange-500 to-rose-500" />
                {item}
              </span>
            ))}
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-linear-to-r from-[#fffaf5] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-linear-to-l from-[#fffaf5] to-transparent" />
    </div>
  )
}
