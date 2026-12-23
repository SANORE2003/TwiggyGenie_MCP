import { useRef } from 'react'
import { ScrollTrigger, gsap, prefersReducedMotion, useGSAP } from '../lib/gsap.js'

/**
 * Thin gradient bar at the very top of the page, scrubbed by scroll.
 * Also refreshes ScrollTrigger whenever the document height changes
 * (filters, cart items) so the bar and scroll reveals stay in sync.
 */
export default function ScrollProgress() {
  const barRef = useRef(null)

  useGSAP(() => {
    const ro = new ResizeObserver(() => ScrollTrigger.refresh())
    ro.observe(document.body)

    const bar = barRef.current
    if (!bar || prefersReducedMotion()) {
      return () => ro.disconnect()
    }

    const tween = gsap.fromTo(
      bar,
      { scaleX: 0 },
      {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { start: 0, end: 'max', scrub: 0.25, invalidateOnRefresh: true },
      },
    )

    return () => {
      ro.disconnect()
      tween.scrollTrigger?.kill()
      tween.kill()
    }
  }, [])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px]"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left scale-x-0 bg-linear-to-r from-orange-500 via-rose-500 to-amber-400"
      />
    </div>
  )
}
