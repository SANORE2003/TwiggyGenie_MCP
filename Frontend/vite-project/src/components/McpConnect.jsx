import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { createMcpToken, fetchMcpInfo } from '../lib/api.js'
import { useAuth } from '../context/useAuth.js'
import Spinner from './Spinner.jsx'

const CLIENTS = [
  { id: 'cursor', label: 'Cursor', hint: 'Add to ~/.cursor/mcp.json (or .cursor/mcp.json in a project)' },
  { id: 'claude-code', label: 'Claude Code', hint: 'Run this once in your terminal' },
  { id: 'claude-desktop', label: 'Claude Desktop', hint: 'Add to claude_desktop_config.json (bridged with mcp-remote)' },
  { id: 'inspector', label: 'Inspector / CLI', hint: 'Test the connection from a terminal' },
]

const TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'remove_from_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
]

function buildSnippet(client, url, token) {
  const auth = `Bearer ${token}`
  if (client === 'cursor') {
    return JSON.stringify(
      {
        mcpServers: {
          twiggy: {
            url,
            headers: { Authorization: auth },
          },
        },
      },
      null,
      2,
    )
  }
  if (client === 'claude-desktop') {
    return JSON.stringify(
      {
        mcpServers: {
          twiggy: {
            command: 'npx',
            args: ['-y', 'mcp-remote', url, '--header', `Authorization: ${auth}`],
          },
        },
      },
      null,
      2,
    )
  }
  if (client === 'claude-code') {
    return `claude mcp add --transport http twiggy ${url} --header "Authorization: ${auth}"`
  }
  return `npx -y @modelcontextprotocol/inspector --cli ${url} --header "Authorization: ${auth}" --method tools/list`
}

function CopyIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 012-2h9" />
    </svg>
  )
}

function CheckIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

export default function McpConnect() {
  const { user, token, initializing } = useAuth()

  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <Spinner className="h-8 w-8 text-orange-500" />
      </div>
    )
  }

  if (!user || !token) {
    return <Navigate to="/login" replace state={{ from: { pathname: '/connect' } }} />
  }

  return <ConnectPanel key={user.id} token={token} user={user} />
}

function ConnectPanel({ token, user }) {
  const { logout } = useAuth()
  const navigate = useNavigate()

  const [info, setInfo] = useState(null)
  const [infoError, setInfoError] = useState('')
  const [loadingInfo, setLoadingInfo] = useState(true)
  const [infoRetry, setInfoRetry] = useState(0)

  const [mcpToken, setMcpToken] = useState(null)
  const [generating, setGenerating] = useState(false)
  const [tokenError, setTokenError] = useState('')

  const [client, setClient] = useState('cursor')
  const [copied, setCopied] = useState('')
  const [copyError, setCopyError] = useState('')
  const copiedTimer = useRef(null)

  useEffect(() => {
    let cancelled = false
    fetchMcpInfo(token)
      .then((data) => {
        if (!cancelled) {
          setInfo(data)
          setInfoError('')
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setInfoError(err.message || 'Could not load the MCP server details. Please try again.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingInfo(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, infoRetry])

  const retryInfo = () => {
    setInfoError('')
    setLoadingInfo(true)
    setInfoRetry((count) => count + 1)
  }

  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])

  const handleGenerate = async () => {
    if (generating) return
    setGenerating(true)
    setTokenError('')
    setCopied('')
    try {
      const data = await createMcpToken(token)
      setMcpToken(data)
    } catch (err) {
      setTokenError(err.message || 'Could not create a connection token. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  const copyText = async (text, key) => {
    setCopyError('')
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const area = document.createElement('textarea')
        area.value = text
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
      }
      setCopied(key)
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(
        () => setCopied((current) => (current === key ? '' : current)),
        2000,
      )
    } catch {
      setCopyError('Could not copy automatically — select the text and copy it manually.')
    }
  }

  const mcpUrl = info?.url || '<YOUR_MCP_SERVER_URL>'
  const tokenPlaceholder = '<GENERATE_A_TOKEN_ABOVE>'
  const activeToken = mcpToken?.token || tokenPlaceholder

  const snippet = useMemo(
    () => buildSnippet(client, mcpUrl, activeToken),
    [client, mcpUrl, activeToken],
  )

  const activeClient = CLIENTS.find((item) => item.id === client) || CLIENTS[0]

  const copyButtonClass =
    'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-orange-100 bg-white px-3.5 py-1.5 text-xs font-bold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600'

  return (
    <div className="min-h-screen bg-[#fffaf5] text-stone-800 selection:bg-orange-200 selection:text-stone-900">
      <header className="sticky top-0 z-50 border-b border-orange-100/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-linear-to-br from-orange-500 to-rose-500 text-xl shadow-lg shadow-orange-500/30">
              🧞
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-lg font-extrabold tracking-tight text-stone-900">
                Twiggy Genie
              </span>
              <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-orange-500 sm:block">
                Food, wished &amp; delivered
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:text-sm"
            >
              ← Back to menu
            </Link>
            <button
              type="button"
              onClick={() => {
                logout()
                navigate('/')
              }}
              className="rounded-full border border-orange-100 bg-white px-3.5 py-2 text-xs font-semibold text-stone-600 shadow-sm transition hover:border-orange-300 hover:text-orange-600 sm:text-sm"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-linear-to-br from-orange-500 to-rose-500 text-xl shadow-lg shadow-orange-500/25">
              🔌
            </span>
            <h1 className="mt-4 text-3xl font-black tracking-tight text-stone-900">
              Connect Twiggy Genie to your AI apps
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-stone-500">
              Twiggy runs a remote MCP server. Copy the server URL and an access token into Cursor,
              Claude Code, Claude Desktop or any MCP-compatible app, and that assistant can search
              dishes, manage your cart, preview orders and track them — as you.
            </p>
          </div>
          <span className="rounded-full border border-orange-100 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-500">
            {user.email}
          </span>
        </div>

        {!user.profile_complete && (
          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-orange-200 bg-orange-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-orange-800">
              🧾 Complete your food profile first — ordering tools use your saved diet, allergens,
              budget and delivery address.
            </p>
            <Link
              to="/profile"
              className="btn-3d shrink-0 rounded-full bg-linear-to-r from-orange-500 to-rose-500 px-4 py-2 text-center text-xs font-bold text-white"
            >
              Complete profile
            </Link>
          </div>
        )}

        {/* Step 1 — Server URL */}
        <section className="mt-8 rounded-3xl border border-orange-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-orange-500 text-xs font-black text-white">
              1
            </span>
            <h2 className="text-lg font-extrabold text-stone-900">MCP server URL</h2>
          </div>
          <p className="mt-1.5 text-sm text-stone-500">
            Streamable HTTP endpoint. Every tool call is authenticated with your personal bearer
            token.
          </p>

          {loadingInfo ? (
            <div className="mt-4 flex items-center gap-2 text-sm text-stone-500">
              <Spinner className="h-4 w-4 text-orange-500" /> Loading server URL…
            </div>
          ) : infoError ? (
            <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-rose-700">{infoError}</p>
              <button type="button" onClick={retryInfo} className={copyButtonClass}>
                Retry
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-orange-100 bg-orange-50/50 p-3 sm:flex-row sm:items-center sm:justify-between">
              <code className="break-all font-mono text-sm font-semibold text-stone-800">
                {info?.url}
              </code>
              <button
                type="button"
                onClick={() => copyText(info?.url || '', 'url')}
                className={copyButtonClass}
              >
                {copied === 'url' ? (
                  <>
                    <CheckIcon /> Copied
                  </>
                ) : (
                  <>
                    <CopyIcon /> Copy URL
                  </>
                )}
              </button>
            </div>
          )}
        </section>

        {/* Step 2 — Personal token */}
        <section className="mt-5 rounded-3xl border border-orange-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-orange-500 text-xs font-black text-white">
              2
            </span>
            <h2 className="text-lg font-extrabold text-stone-900">Your access token</h2>
          </div>
          <p className="mt-1.5 max-w-2xl text-sm text-stone-500">
            This token identifies your Twiggy account to the MCP server. It is shown only here — if
            you leave or refresh the page, generate a new one. Keep it private.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="btn-3d inline-flex items-center gap-2 rounded-full bg-linear-to-r from-orange-500 to-rose-500 px-5 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed"
            >
              {generating ? (
                <>
                  <Spinner className="h-4 w-4 text-white" /> Generating…
                </>
              ) : mcpToken ? (
                'Generate a new token'
              ) : (
                'Generate connection token'
              )}
            </button>
            {mcpToken && (
              <span className="text-xs font-semibold text-stone-500">
                Valid {mcpToken.expires_in_days} day{mcpToken.expires_in_days === 1 ? '' : 's'} ·
                expires {new Date(mcpToken.expires_at).toLocaleString()}
              </span>
            )}
          </div>

          {tokenError && (
            <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
              {tokenError}
            </p>
          )}

          {mcpToken && (
            <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-orange-100 bg-orange-50/50 p-3 sm:flex-row sm:items-center sm:justify-between">
              <code className="break-all font-mono text-xs text-stone-800">{mcpToken.token}</code>
              <button
                type="button"
                onClick={() => copyText(mcpToken.token, 'token')}
                className={copyButtonClass}
              >
                {copied === 'token' ? (
                  <>
                    <CheckIcon /> Copied
                  </>
                ) : (
                  <>
                    <CopyIcon /> Copy token
                  </>
                )}
              </button>
            </div>
          )}

          {!mcpToken && !tokenError && (
            <p className="mt-3 text-xs text-stone-500">
              Tip: generate a token before copying a config below — it will be filled in
              automatically.
            </p>
          )}
        </section>

        {/* Step 3 — Client config */}
        <section className="mt-5 rounded-3xl border border-orange-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-orange-500 text-xs font-black text-white">
              3
            </span>
            <h2 className="text-lg font-extrabold text-stone-900">Paste the config into your app</h2>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {CLIENTS.map((item) => {
              const active = item.id === client
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setClient(item.id)}
                  aria-pressed={active}
                  className={
                    active
                      ? 'rounded-full bg-stone-900 px-4 py-2 text-xs font-bold text-white shadow-sm'
                      : 'rounded-full border border-orange-100 bg-white px-4 py-2 text-xs font-semibold text-stone-600 transition hover:border-orange-300 hover:text-orange-600'
                  }
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <p className="mt-3 text-xs font-semibold text-stone-500">{activeClient.hint}</p>

          {!mcpToken && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
              No token generated yet — the config below shows placeholders. Click{' '}
              <strong>Generate connection token</strong> above to fill in your real token.
            </p>
          )}

          <div className="relative mt-3">
            <pre className="overflow-x-auto rounded-2xl border border-stone-200 bg-stone-950 p-4 pr-24 font-mono text-xs leading-relaxed text-stone-100">
              <code>{snippet}</code>
            </pre>
            <button
              type="button"
              onClick={() => copyText(snippet, 'snippet')}
              className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-white/20"
            >
              {copied === 'snippet' ? (
                <>
                  <CheckIcon /> Copied
                </>
              ) : (
                <>
                  <CopyIcon /> Copy
                </>
              )}
            </button>
          </div>

          {copyError && <p className="mt-2 text-xs font-medium text-rose-600">{copyError}</p>}

          <p className="mt-3 text-xs leading-relaxed text-stone-500">
            After saving the config, restart the app (or reconnect the MCP server). Then ask it
            something like “Order something spicy under ₹300 that arrives in 30 minutes, no
            peanuts, I&apos;m vegetarian.” The assistant previews the cart and total and waits for
            your explicit yes before placing an order.
          </p>
        </section>

        {/* What the assistant can do */}
        <section className="mt-5 rounded-3xl border border-orange-100 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-extrabold text-stone-900">What it can do</h2>
          <p className="mt-1.5 text-sm text-stone-500">
            Your diet, allergens, budget, confirmation rule and closed-restaurant checks are enforced
            on the server for every tool call — not just in prompts.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {TOOLS.map((tool) => (
              <code
                key={tool}
                className="rounded-full border border-orange-100 bg-orange-50/60 px-3 py-1 font-mono text-[11px] font-semibold text-stone-700"
              >
                {tool}
              </code>
            ))}
          </div>
          <ul className="mt-4 space-y-1.5 text-sm text-stone-600">
            <li>• Always previews the cart and total and waits for your clear “yes” before placing an order.</li>
            <li>• Orders above ₹2,000 need a second explicit confirmation.</li>
            <li>• Allergen or diet violations, closed restaurants and over-budget carts are rejected in code.</li>
          </ul>
        </section>
      </main>
    </div>
  )
}
