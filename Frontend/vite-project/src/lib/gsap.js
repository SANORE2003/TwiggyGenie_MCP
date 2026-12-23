import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'

gsap.registerPlugin(ScrollTrigger, useGSAP)

export { gsap, ScrollTrigger, useGSAP }

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * Scroll-triggered reveal for a grid/list of items. Items fade + rise in
 * staggered rows the first time they enter the viewport.
 * Returns a cleanup function that kills the triggers (call it from an effect).
 */
export function batchReveal(
  items,
  { y = 26, scale = 0.96, stagger = 0.06, start = 'top 90%', duration = 0.6 } = {},
) {
  const list = Array.from(items || [])
  if (list.length === 0 || prefersReducedMotion()) return () => {}

  gsap.set(list, { opacity: 0, y, scale })
  const triggers = ScrollTrigger.batch(list, {
    start,
    once: true,
    onEnter: (batch) =>
      gsap.to(batch, {
        opacity: 1,
        y: 0,
        scale: 1,
        duration,
        ease: 'power3.out',
        stagger,
        overwrite: true,
      }),
  })

  return () => {
    triggers.forEach((trigger) => trigger.kill())
    gsap.killTweensOf(list)
    gsap.set(list, { clearProps: 'opacity,transform' })
  }
}

/**
 * Reveals every [data-reveal] element inside the scope with a gentle fade-up,
 * plus every [data-reveal-grid]'s children with a row-by-row stagger.
 * Returns a cleanup function.
 */
export function revealStatic(scope) {
  if (!scope || prefersReducedMotion()) return () => {}

  const cleanups = []
  const tweens = []

  scope.querySelectorAll('[data-reveal]').forEach((el) => {
    const tween = gsap.fromTo(
      el,
      { opacity: 0, y: 26 },
      {
        opacity: 1,
        y: 0,
        duration: 0.65,
        ease: 'power3.out',
        delay: Number(el.dataset.revealDelay || 0),
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
      },
    )
    tweens.push(tween)
  })

  scope.querySelectorAll('[data-reveal-grid]').forEach((grid) => {
    cleanups.push(batchReveal(grid.children))
  })

  return () => {
    tweens.forEach((tween) => {
      tween.scrollTrigger?.kill()
      tween.kill()
    })
    cleanups.forEach((cleanup) => cleanup())
  }
}
