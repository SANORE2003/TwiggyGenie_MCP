import { useCallback, useEffect, useMemo, useState } from 'react'
import { CartContext } from './cartContext.js'
import { useCatalog } from './useCatalog.js'

const STORAGE_KEY = 'twiggy_genie_cart'

function readStoredCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    if (!parsed || typeof parsed !== 'object') return {}

    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([id, qty]) =>
          typeof id === 'string' && Number.isInteger(qty) && qty > 0,
      ),
    )
  } catch {
    return {}
  }
}

export function CartProvider({ children }) {
  const { dishesById } = useCatalog()
  const [cart, setCart] = useState(readStoredCart)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cart))
  }, [cart])

  const addItem = useCallback(
    (id, amount = 1) => {
      if (!dishesById.has(id)) return
      setCart((prev) => ({ ...prev, [id]: (prev[id] || 0) + amount }))
    },
    [dishesById],
  )

  const decrementItem = useCallback((id) => {
    setCart((prev) => {
      const current = prev[id] || 0
      if (current <= 1) {
        const next = { ...prev }
        delete next[id]
        return next
      }
      return { ...prev, [id]: current - 1 }
    })
  }, [])

  const removeItem = useCallback((id) => {
    setCart((prev) => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
  }, [])

  const clearCart = useCallback(() => setCart({}), [])

  /** Apply what the Genie changed, keeping edits made while it was replying. */
  const applyCartChange = useCallback((before, after) => {
    setCart((prev) => {
      const next = { ...prev }
      for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const qty = (prev[id] || 0) + (after[id] || 0) - (before[id] || 0)
        if (qty > 0) next[id] = qty
        else delete next[id]
      }
      return next
    })
  }, [])

  const items = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => {
          const dish = dishesById.get(id)
          return dish ? { ...dish, qty, lineTotal: dish.price * qty } : null
        })
        .filter(Boolean),
    [cart, dishesById],
  )

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.qty, 0),
    [items],
  )

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.lineTotal, 0),
    [items],
  )

  const value = useMemo(
    () => ({
      cart,
      items,
      totalItems,
      subtotal,
      addItem,
      decrementItem,
      removeItem,
      clearCart,
      applyCartChange,
    }),
    [cart, items, totalItems, subtotal, addItem, decrementItem, removeItem, clearCart, applyCartChange],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
