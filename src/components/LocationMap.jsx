import { useEffect, useRef, useState } from 'react'
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import { Modal } from './ui'
import { DEFAULT_CENTER, formatCoords } from '../lib/geo'
import { tr } from '../lib/i18n'

const PIN_HTML =
  '<span style="display:block;width:18px;height:18px;border-radius:9999px;background:#10b981;border:3px solid #fff;box-shadow:0 0 0 7px rgba(16,185,129,.28)"></span>'

export function LocationMap({ open, value, onClose, onConfirm }) {
  const holderRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const leafletRef = useRef(null)
  const [point, setPoint] = useState(value || null)
  const [ready, setReady] = useState(false)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    if (!open) return
    setPoint(value || null)
    setError('')
  }, [open, value])

  useEffect(() => {
    if (!open) return
    let cancelled = false

    import('leaflet').then(({ default: L }) => {
      if (cancelled || !holderRef.current) return
      leafletRef.current = L
      const center = value ? [value.lat, value.lng] : [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng]
      const map = L.map(holderRef.current, { zoomControl: false }).setView(center, value ? 16 : 12)
      // Satellite imagery makes pitches, buildings and landmarks easy to recognise.
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
        },
      ).addTo(map)
      L.control.zoom({ position: 'bottomright' }).addTo(map)
      map.on('click', (event) => {
        setPoint({ lat: event.latlng.lat, lng: event.latlng.lng })
      })
      mapRef.current = map
      setReady(true)
      setTimeout(() => map.invalidateSize(), 80)
    })

    return () => {
      cancelled = true
      mapRef.current?.remove()
      mapRef.current = null
      markerRef.current = null
      leafletRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    if (!L || !map || !ready) return
    if (!point) {
      markerRef.current?.remove()
      markerRef.current = null
      return
    }
    if (markerRef.current) {
      markerRef.current.setLatLng([point.lat, point.lng])
      return
    }
    const marker = L.marker([point.lat, point.lng], {
      draggable: true,
      keyboard: false,
      icon: L.divIcon({ className: '', html: PIN_HTML, iconSize: [18, 18], iconAnchor: [9, 9] }),
    }).addTo(map)
    marker.on('dragend', () => {
      const next = marker.getLatLng()
      setPoint({ lat: next.lat, lng: next.lng })
    })
    markerRef.current = marker
  }, [point, ready])

  const searchPlace = async () => {
    const term = query.trim()
    if (!term) return
    setSearching(true)
    setError('')
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(term)}&limit=1`,
        { headers: { accept: 'application/json' } },
      )
      if (!response.ok) throw new Error('search failed')
      const results = await response.json()
      if (!Array.isArray(results) || results.length === 0) {
        setError('No field found — try a different name or tap the map.')
        return
      }
      const first = results[0]
      const next = { lat: Number(first.lat), lng: Number(first.lon) }
      setPoint(next)
      mapRef.current?.setView([next.lat, next.lng], 16)
    } catch {
      setError('Could not search right now. Tap the map instead.')
    } finally {
      setSearching(false)
    }
  }

  const locate = () => {
    if (!navigator.geolocation) {
      setError('This device cannot share its location. Tap the map to drop the pin.')
      return
    }
    setLocating(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = { lat: position.coords.latitude, lng: position.coords.longitude }
        setPoint(next)
        mapRef.current?.setView([next.lat, next.lng], 16)
        setLocating(false)
      },
      () => {
        setError('We could not read your location. Tap the pitch on the map instead.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr("Pin the pitch")}
      footer={
        <div className="space-y-2">
          <button
            onClick={() => point && onConfirm(point)}
            disabled={!point}
            className="w-full rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 py-3 text-[12.5px] font-bold text-[#04130d] disabled:opacity-40"
          >
            {point ? tr("Use this location") : tr("Tap the map to drop a pin")}
          </button>
          <p className="text-center text-[9.5px] leading-relaxed text-white/30">{' '}{tr("Players get a tap-to-navigate pin, so nobody ends up at the wrong pitch.")}{' '}</p>
        </div>
      }
    >
      <div className="mb-2.5 flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={13} className="absolute left-3 top-3 text-emerald-400/70" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                searchPlace()
              }
            }}
            placeholder={tr("Search for a field or place")}
            className="w-full rounded-xl border border-white/10 bg-white/[0.05] py-2.5 pl-9 pr-3 text-[12.5px] text-white placeholder:text-white/30 focus:border-emerald-400/40 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={searchPlace}
          disabled={searching || !query.trim()}
          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 py-2.5 text-[11px] font-bold text-emerald-300 disabled:opacity-40"
        >
          {searching ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}{' '}{tr("Search")}{' '}</button>
      </div>

      <div className="relative z-0 h-[290px] w-full overflow-hidden rounded-xl border border-white/10">
        <div ref={holderRef} className="h-full w-full" />
        {!ready && (
          <div className="absolute inset-0 z-[500] grid place-items-center bg-[#0a1220] text-white/40">
            <Loader2 size={18} className="animate-spin" />
          </div>
        )}
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <button
          onClick={locate}
          disabled={locating}
          className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-2 text-[10.5px] font-semibold text-white/75 disabled:opacity-50"
        >
          {locating ? (
            <Loader2 size={12} className="animate-spin text-emerald-400" />
          ) : (
            <Crosshair size={12} className="text-emerald-400" />
          )}{' '}{tr("Use my location")}{' '}</button>
        <p className="flex min-w-0 items-center gap-1.5 text-[10px] text-white/45">
          <MapPin size={11} className="shrink-0 text-emerald-400/70" />
          <span className="truncate">
            {point ? formatCoords(point.lat, point.lng) : tr("Tap the map or drag the pin")}
          </span>
        </p>
      </div>

      {error && (
        <p className="mt-2 rounded-lg border border-rose-400/20 bg-rose-500/10 px-2.5 py-1.5 text-[10px] text-rose-200">
          {error}
        </p>
      )}
    </Modal>
  )
}
