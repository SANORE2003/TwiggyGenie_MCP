import { useState } from 'react'

/**
 * A small dialog with one dish for this time of day and weather. It never blocks
 * the page: it sits bottom left, opposite the Genie button.
 */
export default function SuggestionBox({ suggestion, onClose, onAdd, onMore, onOpenCart }) {
  const [added, setAdded] = useState(null)
  const { emoji, title, temperature, mood, city } = suggestion
  const why =
    temperature === null
      ? 'Picked for this time of day'
      : `It’s ${temperature}°C${mood ? ` and ${mood}` : ''} in ${city}`
  const isAdded = added === suggestion.item_id

  return (
    <section
      role="dialog"
      aria-label="Suggestion for you"
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="genie-msg fixed bottom-4 left-4 z-[1000] w-[min(300px,calc(100vw-7rem))] sm:bottom-6 sm:left-6 rounded-3xl border border-orange-100 bg-white p-4 text-left shadow-[0_24px_50px_-20px_rgba(120,20,10,.5)]"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close suggestion"
        title="Close"
        className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-stone-100 text-sm font-bold text-stone-600 transition hover:bg-stone-200"
      >
        ✕
      </button>
      <p className="pr-9 text-xs font-bold text-orange-700">
        {emoji} {title[0].toUpperCase() + title.slice(1)} idea
      </p>
      <p className="mt-0.5 pr-9 text-[11px] text-stone-500">{why}</p>
      <p className="mt-2.5 text-base font-extrabold leading-snug text-stone-900">{suggestion.name}</p>
      <p className="mt-0.5 text-xs text-stone-500">
        ₹{suggestion.price} · {suggestion.restaurant_name} · ⭐ {suggestion.rating}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (isAdded) {
              onOpenCart()
              return
            }
            onAdd(suggestion.item_id)
            setAdded(suggestion.item_id)
          }}
          className="flex-1 rounded-xl bg-stone-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-stone-800"
        >
          {isAdded ? '✓ Added · View cart' : 'Add to cart'}
        </button>
        <button
          type="button"
          onClick={() => {
            onClose()
            onMore()
          }}
          className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-bold text-orange-700 transition hover:bg-orange-100"
        >
          More ideas
        </button>
      </div>
    </section>
  )
}
