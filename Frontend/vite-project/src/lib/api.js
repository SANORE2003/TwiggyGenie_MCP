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
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
        let buffer = ''
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += value
          const events = buffer.split('\n\n')
          buffer = events.pop()
          for (const event of events) {
            const data = event.split('\n').find((line) => line.startsWith('data: '))
            if (data) onOrder(JSON.parse(data.slice(6)))
          }
        }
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

export function fetchOrders(token) {
  return request('/api/orders', { token })
}

export function agentChat(token, payload) {
  return request('/api/agent/chat', { method: 'POST', token, body: payload })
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
