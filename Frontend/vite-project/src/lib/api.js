const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(
  /\/$/,
  '',
)

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function request(path, { method = 'GET', body, token } = {}) {
  let response

  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(
      'Could not reach the server. Make sure the backend is running.',
      0,
    )
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new ApiError(
      data.message || 'Something went wrong. Please try again.',
      response.status,
    )
  }

  return data
}

export function fetchCatalog() {
  return request('/api/catalog')
}

export function reverseGeocodeRemote(lat, lng) {
  return request(
    `/api/geo/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
  )
}

export function searchAddressRemote(query) {
  return request(`/api/geo/search?q=${encodeURIComponent(query)}`)
}

export function registerUser(payload) {
  return request('/api/auth/register', { method: 'POST', body: payload })
}

export function loginUser(payload) {
  return request('/api/auth/login', { method: 'POST', body: payload })
}

export function fetchCurrentUser(token) {
  return request('/api/auth/me', { token })
}

export function updateCurrentUser(token, payload) {
  return request('/api/auth/me', { method: 'PUT', token, body: payload })
}

export function createOrder(token, payload) {
  return request('/api/orders', { method: 'POST', token, body: payload })
}

export function previewOrder(token, payload = {}) {
  return request('/api/orders/preview', { method: 'POST', token, body: payload })
}

export function fetchOrder(token, orderId) {
  return request(`/api/orders/${orderId}`, { token })
}

export function cancelOrder(token, orderId) {
  return request(`/api/orders/${orderId}/cancel`, { method: 'POST', token })
}

const wait = (ms, signal) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    }, { once: true })
  })

/** Reads Server-Sent Events from a fetch response: onEvent(name, data). */
async function readEvents(response, onEvent) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += value
    const events = buffer.split('\n\n')
    buffer = events.pop()
    for (const event of events) {
      const lines = event.split('\n')
      const name = lines.find((line) => line.startsWith('event: '))?.slice(7)
      const data = lines.find((line) => line.startsWith('data: '))?.slice(6)
      if (name && data) onEvent(name, JSON.parse(data))
    }
  }
}

/**
 * Calls `onOrder` for every order event the server pushes, reconnecting until
 * `signal` aborts. Uses fetch because EventSource cannot send the auth header.
 */
export async function streamOrderUpdates(token, { signal, onOrder }) {
  while (!signal.aborted) {
    try {
      const response = await fetch(`${API_URL}/api/orders/stream`, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      })
      if (response.status === 401) return
      if (response.ok) {
        await readEvents(response, (name, data) => {
          if (name === 'order') onOrder(data)
        })
      }
    } catch {
      /* aborted or connection lost: the loop decides whether to retry */
    }
    if (!signal.aborted) await wait(3000, signal)
  }
}

export function fetchUsual(token) {
  return request('/api/agent/usual', { token })
}

export function fetchSuggestion(token) {
  return request('/api/agent/suggestion', { token })
}

export function fetchOrders(token) {
  return request('/api/orders', { token })
}

/** One chat turn. `onTool` and `onText` fire while the Genie is still working. */
export async function streamAgentChat(token, payload, { onTool, onText }) {
  let result = null
  try {
    const response = await fetch(`${API_URL}/api/agent/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    })
    if (response.ok) {
      await readEvents(response, (name, data) => {
        if (name === 'tool') onTool(data)
        else if (name === 'text') onText(data.delta)
        else if (name === 'done') result = data
      })
    } else {
      result = { status: response.status, data: await response.json().catch(() => ({})) }
    }
  } catch {
    result = null
  }
  if (!result) {
    throw new ApiError('The connection was interrupted. Please check your cart and try again.', 0)
  }
  if (result.status >= 400) {
    throw new ApiError(result.data.message || 'Something went wrong. Please try again.', result.status)
  }
  return result.data
}

export function resetAgentSession(token, conversationId) {
  return request('/api/agent/reset', {
    method: 'POST',
    token,
    body: { conversation_id: conversationId },
  })
}

export function fetchMcpInfo(token) {
  return request('/api/agent/mcp-info', { token })
}

export function createMcpToken(token) {
  return request('/api/auth/mcp-token', { method: 'POST', token })
}
