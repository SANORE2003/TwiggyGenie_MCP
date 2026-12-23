import { useContext } from 'react'
import { AddressContext } from './addressContext.js'

export function useAddress() {
  const context = useContext(AddressContext)
  if (!context) {
    throw new Error('useAddress must be used inside <AddressProvider>')
  }
  return context
}
