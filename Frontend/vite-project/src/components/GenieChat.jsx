import { useEffect, useRef, useState } from 'react'
import { DISHES } from '../data/dishes'
import { ArrowIcon } from './icons.jsx'

// What the Genie says about each page. Edit to match your real screens.
const PAGES = {
  landing: 'Landing page: the introduction to TwiggyGenie.',
  login: 'Login page: sign in with your account.',
  register: 'Register page: create a new account.',
  home: 'Home page: browse dishes, restaurants and prices.',
  cart: 'Cart page: check your items before ordering.',
}
const TOUR = Object.keys(PAGES)
const YES = /^(yes|y|ok|okay|confirm|sure)[.! ]*$/i
const STOP = new Set('i me want to the a an some show find get with for in of and please food dish under below veg non'.split(' '))

const CHIPS = [
  { label: '🌿 Veg under ₹200', prompt: 'veg under 200' },
  { label: '🍛 Biryani', prompt: 'biryani' },
  { label: '🛒 Show cart', prompt: 'cart' },
  { label: '✨ Tour', prompt: 'tour' },
]

function search(text) {
  const t = text.toLowerCase()
  const max = Number(t.match(/(?:under|below|less than|within)\D{0,4}(\d+)/)?.[1]) || Infinity
  const diet = /non[- ]?veg/.test(t) ? 'nonveg' : /\bveg/.test(t) ? 'veg' : null
  const hay = (d) => `${d.name} ${d.restaurant} ${d.city} ${d.category}`.toLowerCase()
  const words = (t.match(/[a-z]+/g) || []).filter(
    (w) => w.length > 2 && !STOP.has(w) && DISHES.some((d) => hay(d).includes(w)),
  )
  if (!words.length && !diet && max === Infinity) return null
  return DISHES.filter(
    (d) => d.price <= max && (!diet || d.diet === diet) && words.every((w) => hay(d).includes(w)),
  ).sort((a, b) => b.rating - a.rating).slice(0, 4)
}

const line = (d) => `${d.name}, ${d.restaurant} (${d.city}), ₹${d.price}, rated ${d.rating}`
const summary = (items) =>
  items.map((i) => `${i.qty || i.quantity || 1} × ${i.name}, ₹${i.price}`).join('\n') +
  `\nTotal: ₹${items.reduce((s, i) => s + i.price * (i.qty || i.quantity || 1), 0)}`

export default function GenieChat({ onNavigate, cart = [], onAddToCart, onPlaceOrder }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msgs, setMsgs] = useState([
    { bot: true, text: 'Hi! Tell me what you want to eat, like "veg under 200". You can also say "tour", "cart" or "login".' },
  ])
  const memory = useRef({ results: [], pending: null, tour: -1 })
  const end = useRef(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [msgs, open])

  const say = (t, bot = true) => setMsgs((m) => [...m, { bot, text: t }])
  const go = (page) => onNavigate?.(page)

  function showCart(items) {
    go('cart')
    if (!items.length) return say('Cart page. Your cart is empty. What would you like to eat?')
    memory.current.pending = { type: 'order' }
    say(`Cart page. You have:\n${summary(items)}\n\nPlace this order? (yes / no)`)
  }

  async function reply(input) {
    const mem = memory.current
    const t = input.toLowerCase()
    const pending = mem.pending
    mem.pending = null // only an immediate "yes" confirms

    if (pending && YES.test(t)) {
      if (pending.type === 'add') {
        if (!onAddToCart) return say("I can't add to the cart yet. It isn't connected.")
        await onAddToCart(pending.dish)
        return showCart([...cart, pending.dish])
      }
      if (!onPlaceOrder) return say("I can't place orders yet. Please use the button on the Cart page.")
      await onPlaceOrder()
      return say('Your order is placed.')
    }
    if (/^(no|nope|cancel|stop)\b/.test(t)) {
      mem.tour = -1
      return say('Okay, nothing was changed. What next?')
    }
    if (/tour|^next\b/.test(t)) {
      mem.tour = t.includes('tour') ? 0 : mem.tour + 1
      const page = TOUR[mem.tour]
      if (!page) return say('That was the last page. What would you like to eat?')
      go(page)
      return say(`${PAGES[page]}\n\nSay "next" to continue or "stop".`)
    }
    const pick = mem.results[Number(t.trim()) - 1]
    if (pick) {
      mem.pending = { type: 'add', dish: pick }
      return say(`${line(pick)}. Ready in about ${pick.prepMinutes} min.\n\nAdd it to your cart? (yes / no)`)
    }
    if (/cart|checkout|place.*order/.test(t)) return showCart(cart)
    const page = TOUR.find((p) => t.includes(p))
    if (page) {
      go(page)
      return say(PAGES[page])
    }
    const found = search(t)
    if (!found) return say('I didn\'t get that. Try "biryani in Delhi", "veg under 200", "cart" or "tour".')
    mem.results = found
    if (!found.length) return say('Nothing matches. Try a higher price or another dish.')
    go('home')
    say(`Home page. Top matches:\n${found.map((d, i) => `${i + 1}. ${line(d)}`).join('\n')}\n\nReply with a number.`)
  }

  async function submit(raw) {
    const input = (raw ?? text).trim()
    if (!input || busy) return
    setText('')
    say(input, false)
    setBusy(true)
    try {
      await reply(input)
    } catch {
      say('That didn\'t go through. Check your cart or orders before trying again.')
    } finally {
      setBusy(false)
    }
  }

  const send = (e) => {
    e.preventDefault()
    submit()
  }

  return (
    <div className="genie-root fixed bottom-4 right-4 z-[1000] flex flex-col items-end gap-3.5 sm:bottom-6 sm:right-6">
      <style>{css}</style>

      {open && (
        <section
          className="genie-panel flex h-[min(600px,calc(100dvh-7rem))] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[26px] border border-orange-100 bg-white text-left"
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
                    Online · ready to serve
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close chat"
                className="genie-close grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur transition hover:rotate-90 hover:bg-white/25 active:scale-90"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
          </div>

          {/* ===== Messages ===== */}
          <div className="genie-log-bg genie-log-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
            {msgs.map((m, i) => (
              <div
                key={i}
                className={`genie-msg mb-3 flex items-end gap-2 ${m.bot ? '' : 'flex-row-reverse'}`}
              >
                {m.bot && (
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-orange-200 bg-linear-to-br from-orange-100 to-amber-100 text-sm shadow-[0_6px_12px_-8px_rgba(154,52,18,.6),inset_0_1px_0_#fff]" aria-hidden="true">
                    🧞
                  </span>
                )}
                <p
                  className={`max-w-[82%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                    m.bot
                      ? 'rounded-bl-md border border-orange-100 bg-white text-stone-700 shadow-[0_10px_20px_-14px_rgba(154,52,18,.5),inset_0_1px_0_#fff]'
                      : 'rounded-br-md bg-linear-to-br from-orange-500 to-rose-500 font-medium text-white shadow-[0_12px_20px_-12px_rgba(234,88,12,.65),inset_0_1px_0_rgba(255,255,255,.35)]'
                  }`}
                >
                  {m.text}
                </p>
              </div>
            ))}

            {busy && (
              <div className="genie-msg mb-3 flex items-end gap-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-orange-200 bg-linear-to-br from-orange-100 to-amber-100 text-sm shadow-[0_6px_12px_-8px_rgba(154,52,18,.6),inset_0_1px_0_#fff]" aria-hidden="true">
                  🧞
                </span>
                <span className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md border border-orange-100 bg-white px-4 py-3 shadow-[0_10px_20px_-14px_rgba(154,52,18,.5),inset_0_1px_0_#fff]">
                  <span className="genie-dot h-1.5 w-1.5 rounded-full bg-orange-400" />
                  <span className="genie-dot h-1.5 w-1.5 rounded-full bg-rose-400" />
                  <span className="genie-dot h-1.5 w-1.5 rounded-full bg-amber-400" />
                </span>
              </div>
            )}

            <div ref={end} />
          </div>

          {/* ===== Composer ===== */}
          <div className="border-t border-orange-100 bg-white/95 px-3 pb-3 pt-2.5 backdrop-blur">
            <div className="genie-chips mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {CHIPS.map((chip) => (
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
                placeholder="Ask for biryani, veg under 200…"
                aria-label="Message"
                className="min-w-0 flex-1 bg-transparent text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                aria-label="Send message"
                className="genie-send grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-orange-500 to-rose-500 text-white"
              >
                <ArrowIcon className="h-4.5 w-4.5" />
              </button>
            </form>
          </div>
        </section>
      )}

      <div className={`genie-fab-wrap ${open ? 'is-open' : ''}`}>
        <button
          type="button"
          className={`genie-fab grid place-items-center text-white ${open ? 'is-open' : ''}`}
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Close chat' : 'Ask the Genie'}
          aria-expanded={open}
        >
          <span className="genie-fab-icon text-[26px] leading-none drop-shadow-[0_2px_2px_rgba(120,20,10,.35)]">
            {open ? '✕' : '🧞'}
          </span>
        </button>
      </div>
    </div>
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
