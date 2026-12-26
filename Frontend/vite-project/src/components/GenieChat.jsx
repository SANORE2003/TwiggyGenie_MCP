import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { useCart } from '../context/useCart.js'
import { isProfileComplete } from '../lib/profileStatus.js'
import { fetchSuggestion, fetchUsual, resetAgentSession, streamAgentChat, streamOrderUpdates } from '../lib/api.js'
import { ArrowIcon } from './icons.jsx'
import SuggestionBox from './SuggestionBox.jsx'

const CHIPS = [
  { label: '🌿 Veg under ₹250', prompt: 'Order a veg dinner under ₹250' },
  { label: '🍛 Chicken biryani', prompt: 'Chicken biryani for one' },
  { label: '📦 Track my order', prompt: 'Where is my latest order?' },
  { label: '💸 Office order', prompt: 'Order 10 paneer biryanis for the office' },
]

const TOOL_LABELS = {
  search_restaurants: 'Searched menu',
  get_menu: 'Read menu',
  add_to_cart: 'Added to cart',
  remove_from_cart: 'Updated cart',
  view_cart: 'Checked cart',
  preview_order: 'Previewed bill',
  place_order: 'Placed order',
  track_order: 'Tracked order',
  cancel_order: 'Cancelled order',
}

const LIVE_STATUS_TEXT = {
  ACCEPTED: '✅ The restaurant accepted your order',
  PREPARING: '👨‍🍳 The kitchen is preparing your order',
  OUT_FOR_DELIVERY: '🛵 Your rider is on the way with order',
  DELIVERED: '🎉 Delivered! Enjoy your meal. Order',
  CANCELLED: '❌ Cancelled: order',
}

function liveStatusText({ id, status, eta_seconds: eta }) {
  const text = `${LIVE_STATUS_TEXT[status]} #${id.slice(-6).toUpperCase()}.`
  if (status === 'DELIVERED' || status === 'CANCELLED' || !(eta > 0)) return text
  const minutes = Math.ceil(eta / 60)
  return `${text} About ${minutes} minute${minutes === 1 ? '' : 's'} to go.`
}

/** Only shown when something blocks the chat; otherwise the user speaks first. */
function openingMessages(user) {
  if (!user) {
    return [{
      id: `hello-${Date.now()}`,
      bot: true,
      text: 'Hi! I’m Twiggy Genie 🧞 Log in to chat and place an order — I’ll always show you the bill and wait for your yes before ordering.',
      action: { label: 'Log in to chat', page: 'login' },
    }]
  }
  if (!isProfileComplete(user)) {
    const first = user.name?.trim().split(/\s+/)[0] || 'Foodie'
    return [{
      id: `hello-${Date.now()}`,
      bot: true,
      text: `Hi ${first}! Before I can take an order, please complete your food profile — delivery address, diet, allergens and a default budget.`,
      action: { label: 'Complete profile', page: 'profile' },
    }]
  }
  return []
}

let msgSeq = 0
const nextId = () => `m${Date.now()}-${(msgSeq += 1)}`

function ToolChips({ tools }) {
  if (!tools?.length) return null
  return (
    <div className="flex flex-wrap gap-1">
      {tools.map((tool, index) => (
        <span
          key={`${tool.name}-${index}`}
          title={tool.error || tool.name}
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            tool.blocked
              ? 'bg-rose-50 text-rose-600'
              : tool.ok
                ? 'bg-green-50 text-green-700'
                : 'bg-stone-100 text-stone-500'
          }`}
        >
          {tool.ok ? '✓' : tool.blocked ? '🛡️' : '⚠'} {TOOL_LABELS[tool.name] || tool.name}
        </span>
      ))}
    </div>
  )
}

/** The live cart: the same cart as the Cart page, updated as the Genie changes it. */
function CartPanel({ onOpenCart }) {
  const { items, totalItems, subtotal, addItem, decrementItem } = useCart()
  const [expanded, setExpanded] = useState(true)
  const delivery = subtotal >= 500 ? 0 : 40
  const total = items.length ? subtotal + delivery + Math.round(subtotal * 0.05) : 0

  return (
    <section className="border-b border-orange-100 bg-orange-50/60 px-4 py-2" aria-label="Your cart">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between text-xs font-bold text-stone-700"
      >
        <span>🛒 {totalItems ? `${totalItems} item${totalItems === 1 ? '' : 's'} in your cart` : 'Your cart is empty'}</span>
        {totalItems > 0 && (
          <span className="text-orange-700">
            ₹{total} {expanded ? '▴' : '▾'}
          </span>
        )}
      </button>
      {expanded && totalItems > 0 && (
        <>
          <ul className="genie-log-scroll mt-1.5 max-h-24 space-y-1 overflow-y-auto">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-2 text-[11.5px] text-stone-600">
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <button
                  type="button"
                  onClick={() => decrementItem(item.id)}
                  aria-label={`Remove one ${item.name}`}
                  className="grid h-6 w-6 place-items-center rounded-md border border-orange-200 bg-white font-bold text-orange-700"
                >
                  −
                </button>
                <span className="w-4 text-center font-bold text-stone-800">{item.qty}</span>
                <button
                  type="button"
                  onClick={() => addItem(item.id)}
                  aria-label={`Add one more ${item.name}`}
                  className="grid h-6 w-6 place-items-center rounded-md border border-orange-200 bg-white font-bold text-orange-700"
                >
                  +
                </button>
                <span className="w-12 text-right font-semibold text-stone-800">₹{item.lineTotal}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 flex justify-between text-[10.5px] text-stone-500">
            <span>Includes {delivery ? `₹${delivery}` : 'free'} delivery and 5% tax</span>
            <button type="button" onClick={onOpenCart} className="font-bold text-orange-700 underline">
              Open cart
            </button>
          </p>
        </>
      )}
    </section>
  )
}

export default function GenieChat({ onNavigate }) {
  const { user, token } = useAuth()
  const { cart, addItem, applyCartChange } = useCart()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msgs, setMsgs] = useState(() => openingMessages(user))
  const [conversationId, setConversationId] = useState(null)
  const [draft, setDraft] = useState({ text: '', tools: [] })
  const [unread, setUnread] = useState(0)
  const [usual, setUsual] = useState(null)
  const [suggestion, setSuggestion] = useState(null)
  // Which suggestion was closed; a page refresh or the next meal shows the box again.
  const [closedSuggestion, setClosedSuggestion] = useState(null)
  const end = useRef(null)
  const openRef = useRef(open)

  useEffect(() => {
    openRef.current = open
  }, [open])

  // Live order tracking: the server pushes each status change into the chat.
  useEffect(() => {
    if (!token) return undefined
    const controller = new AbortController()
    const known = new Map()
    streamOrderUpdates(token, {
      signal: controller.signal,
      onOrder: (order) => {
        const before = known.get(order.id)
        known.set(order.id, order.status)
        if (before === order.status || !LIVE_STATUS_TEXT[order.status]) return
        if (before === undefined && order.snapshot) return
        const finished = order.status === 'DELIVERED' || order.status === 'CANCELLED'
        setMsgs((prev) => [
          ...prev,
          { id: nextId(), bot: true, text: liveStatusText(order), order: finished ? null : { id: order.id } },
        ])
        if (!openRef.current) setUnread((count) => count + 1)
      },
    })
    return () => controller.abort()
  }, [token])

  // Preference memory: a shortcut for the dish this user orders most.
  useEffect(() => {
    if (!token || !open) return undefined
    let stale = false
    fetchUsual(token)
      .then((data) => {
        if (!stale) setUsual(data.usual)
      })
      .catch(() => {
        /* the shortcut is optional */
      })
    return () => {
      stale = true
    }
  }, [token, open])

  // A dish for this time of day and the weather in the user's city.
  useEffect(() => {
    if (!token || !isProfileComplete(user)) return undefined
    let stale = false
    fetchSuggestion(token)
      .then((data) => {
        if (!stale) setSuggestion(data.suggestion)
      })
      .catch(() => {
        /* the suggestion is optional */
      })
    return () => {
      stale = true
    }
  }, [token, user, open, pathname])

  const chips = [...CHIPS]
  if (usual) {
    chips.unshift({ label: `⭐ ${usual.times > 1 ? 'Your usual' : 'Last time'}: ${usual.name}`, prompt: 'Add my usual' })
  }
  if (suggestion) {
    const title = suggestion.title[0].toUpperCase() + suggestion.title.slice(1)
    chips.unshift({ label: `${suggestion.emoji} ${title}: ${suggestion.name}`, prompt: 'What should I eat right now?' })
  }

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [msgs, open, busy, draft])

  const push = (message) => setMsgs((prev) => [...prev, { id: nextId(), ...message }])

  const goToPage = (page) => {
    setOpen(false)
    if (onNavigate) onNavigate(page)
  }

  const startNewChat = async () => {
    if (busy) return
    const previous = conversationId
    setConversationId(null)
    setMsgs(openingMessages(user))
    setText('')
    if (token && previous) {
      try {
        await resetAgentSession(token, previous)
      } catch {
        /* starting a fresh local conversation still works */
      }
    }
  }

  async function submit(raw) {
    const input = (raw ?? text).trim()
    if (!input || busy) return
    setText('')
    push({ bot: false, text: input })

    if (!token) {
      push({
        bot: true,
        text: 'Please log in so I can use your profile (diet, allergens, budget and delivery address) and place orders for you.',
        action: { label: 'Log in', page: 'login' },
      })
      return
    }

    if (!isProfileComplete(user)) {
      push({
        bot: true,
        text: 'Please complete your food profile first — delivery address, diet, allergens and a default budget. I can start ordering as soon as that is saved.',
        action: { label: 'Complete profile', page: 'profile' },
      })
      return
    }

    setDraft({ text: '', tools: [] })
    setBusy(true)
    try {
      const data = await streamAgentChat(
        token,
        {
          conversation_id: conversationId || undefined,
          message: input,
          cart: Object.entries(cart).map(([id, qty]) => ({ id, qty })),
        },
        {
          onTool: (tool) => setDraft((prev) => ({ ...prev, tools: [...prev.tools, tool] })),
          onText: (delta) => setDraft((prev) => ({ ...prev, text: prev.text + delta })),
        },
      )
      if (Array.isArray(data.cart)) {
        applyCartChange(cart, Object.fromEntries(data.cart.map(({ id, qty }) => [id, qty])))
      }
      setConversationId(data.conversation_id || conversationId)
      if (data.placed_order?.id) {
        window.dispatchEvent(new CustomEvent('twiggy:order-placed'))
      }
      push({
        bot: true,
        text: data.reply || 'Done.',
        tools: data.tool_calls || [],
        order: data.placed_order || null,
      })
    } catch (error) {
      if (error?.status === 401) {
        push({
          bot: true,
          text: 'Your session expired. Please log in again and I’ll pick up where we left off.',
          action: { label: 'Log in', page: 'login' },
        })
      } else {
        push({
          bot: true,
          text: error?.message || 'That didn’t go through. Please try again in a moment.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const send = (e) => {
    e.preventDefault()
    submit()
  }

  return (
    <>
      {!open && pathname === '/' && suggestion && suggestion.title !== closedSuggestion && isProfileComplete(user) && (
        <SuggestionBox
          suggestion={suggestion}
          onClose={() => setClosedSuggestion(suggestion.title)}
          onAdd={addItem}
          onMore={() => {
            setOpen(true)
            submit('What should I eat right now?')
          }}
          onOpenCart={() => goToPage('cart')}
        />
      )}
    <div className="genie-root fixed bottom-4 right-4 z-[1000] flex flex-col items-end gap-3.5 sm:bottom-6 sm:right-6">
      <style>{css}</style>

      {open && (
        <section
          className="genie-panel flex h-[min(620px,calc(100dvh-7rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[26px] border border-orange-100 bg-white text-left"
          aria-label="Genie chat"
        >
          {/* ===== Header ===== */}
          <div className="relative overflow-hidden bg-linear-to-br from-orange-500 via-rose-500 to-amber-500 px-5 pb-5 pt-4 text-white">
            <span
              className="pointer-events-none absolute -right-8 -top-12 h-32 w-32 rounded-full bg-white/25 blur-2xl"
              aria-hidden="true"
            />
            <span
              className="pointer-events-none absolute -bottom-14 left-8 h-28 w-28 rounded-full bg-amber-200/35 blur-2xl"
              aria-hidden="true"
            />

            <div className="relative flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="genie-avatar grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/35 bg-white/20 text-2xl backdrop-blur">
                  🧞
                </span>
                <div>
                  <p className="text-base font-extrabold tracking-tight">Twiggy Genie</p>
                  <p className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/85">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime-300 opacity-75 motion-reduce:animate-none" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-lime-300" />
                    </span>
                    {busy ? 'Thinking & checking the menu…' : 'Online · MCP tools connected'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={startNewChat}
                  disabled={busy}
                  aria-label="Start a new chat"
                  title="Start a new chat"
                  className="grid h-9 w-9 place-items-center rounded-full border border-white/25 bg-white/15 text-base text-white backdrop-blur transition hover:bg-white/25 active:scale-90 disabled:opacity-50"
                >
                  ↺
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close chat"
                  className="genie-close grid h-9 w-9 place-items-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur transition hover:rotate-90 hover:bg-white/25 active:scale-90"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {token && isProfileComplete(user) && <CartPanel onOpenCart={() => goToPage('cart')} />}

          {/* ===== Messages ===== */}
          <div className="genie-log-bg genie-log-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
            {msgs.length === 0 && (
              <p className="px-6 py-10 text-center text-[13px] leading-relaxed text-stone-400">
                Ask about any dish, price or restaurant, or say “add masala dosa”.
                Nothing is ordered until you ask for it.
              </p>
            )}

            {msgs.map((m) => (
              <div
                key={m.id}
                className={`genie-msg mb-3 flex items-end gap-2 ${m.bot ? '' : 'flex-row-reverse'}`}
              >
                {m.bot && (
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-orange-200 bg-linear-to-br from-orange-100 to-amber-100 text-sm shadow-[0_6px_12px_-8px_rgba(154,52,18,.6),inset_0_1px_0_#fff]" aria-hidden="true">
                    🧞
                  </span>
                )}
                <div className={`flex max-w-[82%] flex-col gap-1.5 ${m.bot ? 'items-start' : 'items-end'}`}>
                  <p
                    className={`whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                      m.bot
                        ? 'rounded-bl-md border border-orange-100 bg-white text-stone-700 shadow-[0_10px_20px_-14px_rgba(154,52,18,.5),inset_0_1px_0_#fff]'
                        : 'rounded-br-md bg-linear-to-br from-orange-500 to-rose-500 font-medium text-white shadow-[0_12px_20px_-12px_rgba(234,88,12,.65),inset_0_1px_0_rgba(255,255,255,.35)]'
                    }`}
                  >
                    {m.text}
                  </p>

                  <ToolChips tools={m.tools} />

                  {m.order?.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false)
                        navigate(`/orders/${m.order.id}`)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-stone-800"
                    >
                      📍 Track order #{String(m.order.id).slice(-6).toUpperCase()} →
                    </button>
                  )}

                  {m.action && (
                    <button
                      type="button"
                      onClick={() => goToPage(m.action.page)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-stone-800"
                    >
                      {m.action.label} →
                    </button>
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div className="genie-msg mb-3 flex items-end gap-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-orange-200 bg-linear-to-br from-orange-100 to-amber-100 text-sm shadow-[0_6px_12px_-8px_rgba(154,52,18,.6),inset_0_1px_0_#fff]" aria-hidden="true">
                  🧞
                </span>
                <div className="flex max-w-[82%] flex-col items-start gap-1.5">
                  {draft.text ? (
                    <p className="whitespace-pre-line rounded-2xl rounded-bl-md border border-orange-100 bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-stone-700">
                      {draft.text}
                    </p>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md border border-orange-100 bg-white px-4 py-3 shadow-[0_10px_20px_-14px_rgba(154,52,18,.5),inset_0_1px_0_#fff]">
                      <span className="genie-dot h-1.5 w-1.5 rounded-full bg-orange-400" />
                      <span className="genie-dot h-1.5 w-1.5 rounded-full bg-rose-400" />
                      <span className="genie-dot h-1.5 w-1.5 rounded-full bg-amber-400" />
                    </span>
                  )}
                  <ToolChips tools={draft.tools} />
                </div>
              </div>
            )}

            <div ref={end} />
          </div>

          {/* ===== Composer ===== */}
          <div className="border-t border-orange-100 bg-white/95 px-3 pb-3 pt-2.5 backdrop-blur">
            <div className="genie-chips mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {chips.map((chip) => (
                <button
                  key={chip.prompt}
                  type="button"
                  disabled={busy}
                  onClick={() => submit(chip.prompt)}
                  className="shrink-0 rounded-full border border-orange-200 bg-orange-50/80 px-3 py-1.5 text-[11px] font-bold text-orange-700 transition hover:border-orange-300 hover:bg-orange-100 active:translate-y-px disabled:opacity-60"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={send}
              className="flex items-center gap-2 rounded-2xl border border-orange-100 bg-white p-1.5 pl-4 shadow-[inset_0_2px_6px_rgba(154,52,18,.08),0_1px_0_#fff] transition focus-within:border-orange-300 focus-within:ring-2 focus-within:ring-orange-200/60"
            >
              <input
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={token ? 'Ask a question or add a dish…' : 'Log in to order with the Genie…'}
                aria-label="Message"
                maxLength={2000}
                disabled={busy}
                className="min-w-0 flex-1 bg-transparent text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={busy || !text.trim()}
                aria-label="Send message"
                className="genie-send grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-orange-500 to-rose-500 text-white"
              >
                <ArrowIcon className="h-4.5 w-4.5" />
              </button>
            </form>
            <p className="mt-2 text-center text-[10px] font-medium text-stone-400">
              Guardrails enforced in code · I always preview your bill before placing an order
            </p>
          </div>
        </section>
      )}

      <div className={`genie-fab-wrap ${open ? 'is-open' : ''}`}>
        <button
          type="button"
          className={`genie-fab grid place-items-center text-white ${open ? 'is-open' : ''}`}
          onClick={() => {
            setOpen(!open)
            setUnread(0)
          }}
          aria-label={open ? 'Close chat' : unread ? `Ask the Genie, ${unread} new order updates` : 'Ask the Genie'}
          aria-expanded={open}
        >
          <span className="genie-fab-icon text-[26px] leading-none drop-shadow-[0_2px_2px_rgba(120,20,10,.35)]">
            {open ? '✕' : '🧞'}
          </span>
          {!open && unread > 0 && (
            <span
              className="absolute -right-1 -top-1 z-10 grid h-6 min-w-6 place-items-center rounded-full border-2 border-white bg-stone-900 px-1 text-[11px] font-bold text-white"
              aria-hidden="true"
            >
              {unread}
            </span>
          )}
        </button>
      </div>
    </div>
    </>
  )
}

const css = `
.genie-root{perspective:1200px}

.genie-panel{transform-origin:100% 100%;animation:genie-pop .45s cubic-bezier(.2,.9,.25,1.15) both;
  box-shadow:
    0 40px 90px -30px rgba(120,20,10,.5),
    0 18px 34px -18px rgba(0,0,0,.28),
    inset 0 1px 0 rgba(255,255,255,.7);
}
@keyframes genie-pop{
  0%{opacity:0;transform:rotateX(-16deg) rotateY(8deg) translateY(32px) scale(.88)}
  100%{opacity:1;transform:rotateX(0) rotateY(0) translateY(0) scale(1)}
}

.genie-avatar{box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 12px 20px -10px rgba(120,20,10,.5)}

.genie-log-bg{background-color:#fffaf5;background-image:radial-gradient(rgba(251,146,60,.16) 1px,transparent 1px);background-size:18px 18px}
.genie-log-scroll{scrollbar-width:thin;scrollbar-color:#fdba74 transparent}
.genie-log-scroll::-webkit-scrollbar{width:6px}
.genie-log-scroll::-webkit-scrollbar-thumb{background:#fdba74;border-radius:999px}
.genie-log-scroll::-webkit-scrollbar-track{background:transparent}

.genie-msg{animation:genie-msg-in .3s ease both}
@keyframes genie-msg-in{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}

.genie-chips{scrollbar-width:none}
.genie-chips::-webkit-scrollbar{display:none}

.genie-dot{animation:genie-bounce 1s infinite ease-in-out}
.genie-dot:nth-child(2){animation-delay:.15s}
.genie-dot:nth-child(3){animation-delay:.3s}
@keyframes genie-bounce{0%,80%,100%{transform:translateY(0);opacity:.45}40%{transform:translateY(-5px);opacity:1}}

.genie-send{box-shadow:0 4px 0 0 #9f1239,0 12px 18px -10px rgba(244,63,94,.6),inset 0 1px 0 rgba(255,255,255,.4);
  transition:transform .15s ease,box-shadow .15s ease,opacity .2s ease}
.genie-send:hover{transform:translateY(-1px);box-shadow:0 5px 0 0 #9f1239,0 16px 22px -10px rgba(244,63,94,.65),inset 0 1px 0 rgba(255,255,255,.4)}
.genie-send:active{transform:translateY(3px);box-shadow:0 1px 0 0 #9f1239,0 6px 10px -6px rgba(244,63,94,.5),inset 0 1px 0 rgba(255,255,255,.3)}
.genie-send:disabled{opacity:.6;transform:none;box-shadow:0 4px 0 0 #9f1239,inset 0 1px 0 rgba(255,255,255,.4)}

.genie-fab-wrap{position:relative;animation:genie-float 4.5s ease-in-out infinite}
.genie-fab-wrap::before{content:"";position:absolute;left:50%;bottom:-9px;width:46px;height:10px;transform:translateX(-50%);
  border-radius:50%;background:radial-gradient(ellipse,rgba(154,52,18,.35),transparent 70%);filter:blur(3px)}
.genie-fab-wrap.is-open{animation:none}

.genie-fab{position:relative;width:62px;height:62px;border-radius:50%;cursor:pointer;border:0;
  background:linear-gradient(140deg,#fb923c 0%,#f43f5e 55%,#f97316 100%);
  box-shadow:0 6px 0 0 #9f1239,0 22px 34px -14px rgba(234,88,12,.65),inset 0 1px 0 rgba(255,255,255,.5);
  transition:transform .18s ease,box-shadow .18s ease,filter .2s ease}
.genie-fab::after{content:"";position:absolute;inset:6px 10px auto 10px;height:16px;border-radius:50%;
  background:linear-gradient(180deg,rgba(255,255,255,.55),transparent);filter:blur(1px);pointer-events:none}
.genie-fab:hover{transform:translateY(-3px) rotate(-5deg) scale(1.05);
  box-shadow:0 9px 0 0 #9f1239,0 28px 40px -14px rgba(234,88,12,.7),inset 0 1px 0 rgba(255,255,255,.5)}
.genie-fab:active{transform:translateY(4px) scale(.98);
  box-shadow:0 2px 0 0 #9f1239,0 10px 18px -10px rgba(234,88,12,.6),inset 0 1px 0 rgba(255,255,255,.4)}
.genie-fab:focus-visible{outline:3px solid #fdba74;outline-offset:3px}
.genie-fab-icon{transition:transform .3s ease}
.genie-fab.is-open .genie-fab-icon{transform:rotate(90deg)}

@keyframes genie-float{0%,100%{transform:translate3d(0,0,0)}50%{transform:translate3d(0,-7px,0)}}

@media (prefers-reduced-motion: reduce){
  .genie-panel,.genie-msg,.genie-fab-wrap,.genie-dot{animation:none}
  .genie-fab,.genie-send{transition:none}
}
`
