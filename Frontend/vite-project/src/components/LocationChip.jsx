import { useAddress } from '../context/useAddress.js'
import { PinIcon } from './icons.jsx'

export default function LocationChip({ className = '' }) {
  const { selectedAddress, openAddressModal } = useAddress()
  const label = selectedAddress?.city || 'Set location'

  return (
    <button
      type="button"
      onClick={() => openAddressModal()}
      title={
        selectedAddress
          ? `${selectedAddress.label}: ${selectedAddress.formatted}`
          : 'Add your delivery address'
      }
      aria-label={
        selectedAddress
          ? `Delivery address: ${selectedAddress.city}. Change address`
          : 'Set your delivery address'
      }
      className={`inline-flex items-center gap-1.5 rounded-full border border-orange-100 bg-orange-50/70 px-3.5 py-2 text-xs font-semibold text-stone-600 transition hover:border-orange-300 hover:text-orange-600 ${className}`}
    >
      <PinIcon className="h-4 w-4 shrink-0 text-orange-500" />
      <span className="max-w-[110px] truncate">{label}</span>
    </button>
  )
}
