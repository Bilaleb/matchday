export const DEFAULT_CENTER = { lat: 33.5731, lng: -7.5898 }

export function mapsLink(lat, lng) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
}

export function formatCoords(lat, lng) {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
}

// Best-effort label for a dropped pin, used to prefill the neighbourhood field.
// Fails silently: the pin itself is what matters.
export async function reverseGeocode(lat, lng) {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
      { headers: { accept: 'application/json' } },
    )
    if (!response.ok) return null
    const data = await response.json()
    const address = data.address || {}
    return {
      neighborhood:
        address.neighbourhood ||
        address.suburb ||
        address.quarter ||
        address.city_district ||
        address.road ||
        '',
      city: address.city || address.town || address.village || '',
    }
  } catch {
    return null
  }
}
