import { useLayoutEffect } from 'react'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import AddressModal from './components/AddressModal.jsx'
import Cart from './components/Cart.jsx'
import Checkout from './components/Checkout.jsx'
import GenieChat from './components/GenieChat.jsx'
import Home from './components/Home.jsx'
import Landing from './components/Landing.jsx'
import Login from './components/Login.jsx'
import McpConnect from './components/McpConnect.jsx'
import OrderConfirmation from './components/OrderConfirmation.jsx'
import Profile from './components/Profile.jsx'
import Register from './components/Register.jsx'
import Spinner from './components/Spinner.jsx'
import { AddressProvider } from './context/AddressContext.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { CartProvider } from './context/CartContext.jsx'
import { CatalogProvider } from './context/CatalogContext.jsx'
import { useAuth } from './context/useAuth.js'

/** Every route change starts at the top of the new page. */
function ScrollToTop() {
  const { pathname } = useLocation()

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return null
}

function HomeRoute() {
  const { user, initializing } = useAuth()

  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <Spinner className="h-8 w-8 text-orange-500" />
      </div>
    )
  }

  // Guests see the marketing landing page; logged-in users get the ordering dashboard.
  return user ? <Home /> : <Landing />
}

/** Cart, checkout and ordering stay locked until the profile is complete. */
function RequireCompleteProfile({ children }) {
  const { user, initializing } = useAuth()

  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fffaf5]">
        <Spinner className="h-8 w-8 text-orange-500" />
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (!user.profile_complete) {
    // Home shows the profile-completion prompt for incomplete profiles.
    return <Navigate to="/" replace />
  }
  return children
}

const GENIE_PATHS = {
  landing: '/',
  home: '/',
  cart: '/cart',
  login: '/login',
  register: '/register',
  profile: '/profile',
}

/** Lets the chatbot change pages; remounts (fresh chat) when the user changes. */
function GenieBridge() {
  const navigate = useNavigate()
  const { token } = useAuth()

  return (
    <GenieChat
      key={token || 'guest'}
      onNavigate={(page) => navigate(GENIE_PATHS[page] ?? '/')}
    />
  )
}

function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <AddressProvider>
          <CatalogProvider>
            <CartProvider>
              <Routes>
                <Route path="/" element={<HomeRoute />} />
                <Route path="/cart" element={<RequireCompleteProfile><Cart /></RequireCompleteProfile>} />
                <Route path="/checkout" element={<RequireCompleteProfile><Checkout /></RequireCompleteProfile>} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/connect" element={<McpConnect />} />
                <Route path="/mcp" element={<Navigate to="/connect" replace />} />
                <Route path="/orders/:orderId" element={<OrderConfirmation />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <GenieBridge />
              <AddressModal />
            </CartProvider>
          </CatalogProvider>
        </AddressProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App