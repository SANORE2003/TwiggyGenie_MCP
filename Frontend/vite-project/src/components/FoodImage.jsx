import { useState } from 'react'

export default function FoodImage({ src, alt, emoji, className = '', eager = false }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-linear-to-br from-orange-100 via-amber-100 to-rose-100 text-5xl ${className}`}
      >
        {emoji}
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
      className={className}
    />
  )
}
