import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MatchCard } from './MatchCard'
import { tr } from '../lib/i18n'

export function PitchMap({ matches, onOpen, onJoin, joinedIds, squadsFor }) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const [selectedId, setSelectedId] = useState(matches[0]?.id || null)

  useEffect(() => {
    setSelectedId((current) => current || matches[0]?.id || null)
  }, [matches])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const latitudes = matches.map((match) => match.lat).filter(Number.isFinite)
    const longitudes = matches.map((match) => match.lng).filter(Number.isFinite)
    const center = latitudes.length
      ? [latitudes.reduce((a, b) => a + b, 0) / latitudes.length, longitudes.reduce((a, b) => a + b, 0) / longitudes.length]
      : [33.5731, -7.5898]
    const map = L.map(containerRef.current, { zoomControl: false }).setView(center, 12)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map)
    L.control.zoom({ position: 'topright' }).addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markersRef.current.forEach((marker) => marker.remove())
    markersRef.current = matches.map((match) => {
      const marker = L.circleMarker([match.lat, match.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 0.95,
      }).addTo(map)
      marker.on('click', () => setSelectedId(match.id))
      marker.bindTooltip(match.venue, { direction: 'top' })
      return marker
    })
  }, [matches])

  const selected = matches.find((match) => match.id === selectedId) || matches[0]

  return (
    <div className="anim-fade-in">
      <div
        ref={containerRef}
        className="h-[420px] overflow-hidden rounded-2xl border border-white/10 bg-[#0a1220]"
      />
      <p className="mt-2 flex items-center gap-1.5 text-[10px] text-white/40">
        {matches.length}{' '}{tr("pitches nearby · tap a pin to select")}{' '}</p>

      {selected && (
        <div className="mt-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40">{' '}{tr("Selected pitch")}{' '}</p>
            <p className="text-[10px] text-white/40">{selected.neighborhood}</p>
          </div>
          <MatchCard
            compact
            match={selected}
            squadsFor={squadsFor}
            joined={joinedIds.includes(selected.id)}
            onOpen={onOpen}
            onJoin={onJoin}
          />
        </div>
      )}
    </div>
  )
}