export const PROFILE_FIELD_LABELS = {
  address: 'Delivery address',
  diet: 'Diet preference',
  allergens: 'Allergens',
  budget: 'Default order budget',
}

/** Server-computed flag (see _profile_missing_fields in Backend/auth.py). */
export function isProfileComplete(user) {
  return Boolean(user?.profile_complete)
}

/** Missing fields reported by the API, with a safe fallback for old cached users. */
export function missingProfileFields(user) {
  if (Array.isArray(user?.missing_profile_fields)) {
    return user.missing_profile_fields
  }
  const missing = []
  const address = user?.address || {}
  if (!String(address.line1 || address.formatted || '').trim() && address.lat == null) {
    missing.push('address')
  }
  const budget = Number(user?.budget)
  if (!user?.budget || !Number.isFinite(budget)) missing.push('budget')
  return missing
}
