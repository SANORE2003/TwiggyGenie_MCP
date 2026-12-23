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

export function createOrder(token, payload) {
  return request('/api/orders', { method: 'POST', token, body: payload })
}

export function fetchOrder(token, orderId) {
  return request(`/api/orders/${orderId}`, { token })
}

export function fetchOrders(token) {
  return request('/api/orders', { token })
}
