import { useEffect } from 'react'
import { Link } from 'react-router-dom'

const STEPS = [
  {
    key: 'address',
    emoji: '📍',
    title: 'Delivery address',
    desc: 'House / street and city, used for delivery and ETA.',
  },
  {
    key: 'diet',
    emoji: '🥬',
    title: 'Diet preference',
    desc: 'Veg, Jain, eggetarian or non-veg.',
  },
  {
    key: 'allergens',
    emoji: '🚫',
    title: 'Allergens to avoid',
    desc: 'Pick any that apply, or none.',
  },
  {
    key: 'budget',
    emoji: '💸',
    title: 'Default order budget',
    desc: 'Orders above this total are blocked.',
  },
]

export default function ProfileCompletionModal({ open, onClose, missing = [] }) {
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const needed = new Set(missing)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-completion-title"
      className="fixed inset-0 z-[1200] flex items-center justify-center overflow-y-auto bg-stone-950/60 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div className="relative my-8 w-full max-w-lg overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-[0_30px_70px_-20px_rgba(154,52,18,0.55)]">
        <div className="bg-linear-to-br from-orange-500 via-rose-500 to-amber-500 px-6 py-6 text-white sm:px-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em]">
            Step 1 of 1 · Before you order
          </span>
          <h2
            id="profile-completion-title"
            className="mt-3 text-2xl font-black leading-tight tracking-tight sm:text-[28px]"
          >
            Complete your food profile first
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-white/85">
            The Genie uses your saved profile to keep every dish safe and within budget.
            It takes about a minute — then ordering unlocks instantly.
          </p>
        </div>

        <div className="px-6 py-5 sm:px-8">
          <ul className="space-y-2.5">
            {STEPS.map((step) => {
              const isNeeded = needed.has(step.key)
              return (
                <li
                  key={step.key}
                  className="flex items-start gap-3 rounded-2xl border border-orange-100 bg-orange-50/40 px-4 py-3"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-lg shadow-sm"
                  >
                    {step.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-stone-900">
                      {step.title}
                      {isNeeded && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                          Needed
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{step.desc}</p>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              to="/profile?onboarding=1"
              onClick={onClose}
              className="btn-3d inline-flex w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-orange-500 to-rose-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-600 hover:to-rose-600"
            >
              Complete profile →
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-orange-100 bg-white px-5 py-3 text-sm font-semibold text-stone-600 transition hover:border-orange-300 hover:text-orange-600"
            >
              Browse the menu for now
            </button>
          </div>

          <p className="mt-4 text-center text-[11px] leading-relaxed text-stone-400">
            You can browse, but adding items, chatting with the Genie and checkout stay
            locked until your profile is complete.
          </p>
        </div>
      </div>
    </div>
  )
}
