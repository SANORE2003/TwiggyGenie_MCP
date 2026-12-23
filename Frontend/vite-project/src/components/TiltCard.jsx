import { useRef } from 'react'
import { gsap, prefersReducedMotion, useGSAP } from '../lib/gsap.js'

/**
 * Gives any block a subtle 3D tilt that follows the mouse pointer using GSAP
 * quickTo (springy, interruptible), with an optional light glare that tracks
 * the cursor and lifts on hover.
 */
export default function TiltCard({
  children,
  className = '',
  maxTilt = 8,
  scale = 1.02,
  glare = false,
  style,
}) {
  const ref = useRef(null)
  const glareRef = useRef(null)
  const quick = useRef(null)

  useGSAP(
    () => {
      const el = ref.current
      if (!el || prefersReducedMotion()) return

      gsap.set(el, { transformPerspective: 1100, transformOrigin: '50% 50%' })
      quick.current = {
        rx: gsap.quickTo(el, 'rotationX', { duration: 0.55, ease: 'power3.out' }),
        ry: gsap.quickTo(el, 'rotationY', { duration: 0.55, ease: 'power3.out' }),
        sc: gsap.quickTo(el, 'scale', { duration: 0.55, ease: 'power3.out' }),
        glare:
          glare && glareRef.current
            ? gsap.quickTo(glareRef.current, 'opacity', {
                duration: 0.35,
                ease: 'power2.out',
              })
            : null,
      }

      return () => {
        quick.current = null
      }
    },
    { dependencies: [glare] },
  )

  const handleMove = (event) => {
    const el = ref.current
    const q = quick.current
    if (!el || !q) return

    const rect = el.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width
    const py = (event.clientY - rect.top) / rect.height

    q.rx((0.5 - py) * maxTilt * 2)
    q.ry((px - 0.5) * maxTilt * 2)
    q.sc(scale)

    if (q.glare && glareRef.current) {
      glareRef.current.style.background = `radial-gradient(circle at ${(px * 100).toFixed(
        1,
      )}% ${(py * 100).toFixed(1)}%, rgba(255,255,255,0.4), transparent 55%)`
      q.glare(1)
    }
  }

  const handleLeave = () => {
    const q = quick.current
    if (!q) return
    q.rx(0)
    q.ry(0)
    q.sc(1)
    if (q.glare) q.glare(0)
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={style}
      className={`relative will-change-transform [transform-style:preserve-3d] ${className}`}
    >
      {children}
      {glare && (
        <div
          ref={glareRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0"
        />
      )}
    </div>
  )
}
