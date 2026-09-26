import { useEffect, useRef, useState } from 'react'
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { MapPin } from 'lucide-react'

export type LocationSelection = {
  latitude: number
  longitude: number
  address?: string
  placeName?: string
}

type GoogleLocationPickerProps = {
  value?: LocationSelection | null
  initialCenter?: { latitude: number; longitude: number } | null
  onChange: (location: LocationSelection) => void
  searchPlaceholder?: string
  className?: string
  mapClassName?: string
}

const DEFAULT_CENTER = { latitude: 33.57311, longitude: -7.589843 }
const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
let googleMapsPromise: Promise<typeof google> | null = null
let optionsConfigured = false
const MAP_LOAD_TIMEOUT_MS = 12000

function withMapLoadTimeout<T>(promise: Promise<T>) {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(() => {
        reject(
          new Error(
            'Google Maps took too long to load. Check the API key, referrer restrictions, and enabled Google Maps APIs.',
          ),
        )
      }, MAP_LOAD_TIMEOUT_MS)
    }),
  ])
}

function loadGoogleMaps() {
  if (!apiKey) {
    return Promise.reject(new Error('Missing NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.'))
  }

  if (!googleMapsPromise) {
    if (!optionsConfigured) {
      setOptions({ key: apiKey, v: 'weekly' })
      optionsConfigured = true
    }

    googleMapsPromise = withMapLoadTimeout(
      Promise.all([
        importLibrary('maps'),
        importLibrary('places'),
        importLibrary('geocoding'),
        importLibrary('marker'),
      ]).then(() => google),
    ).catch((error) => {
      googleMapsPromise = null
      throw error
    })
  }

  return googleMapsPromise
}

function toLatLngLiteral(location: { latitude: number; longitude: number }): google.maps.LatLngLiteral {
  return { lat: location.latitude, lng: location.longitude }
}

function normalizeLatLng(latLng: google.maps.LatLng | google.maps.LatLngLiteral): LocationSelection {
  const lat = typeof latLng.lat === 'function' ? latLng.lat() : latLng.lat
  const lng = typeof latLng.lng === 'function' ? latLng.lng() : latLng.lng
  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
  }
}

export function googleMapsUrl(location: Pick<LocationSelection, 'latitude' | 'longitude'>) {
  return `https://www.google.com/maps?q=${location.latitude.toFixed(6)},${location.longitude.toFixed(6)}`
}

export function GoogleLocationPicker({
  value,
  initialCenter,
  onChange,
  searchPlaceholder = 'Search for an address or place',
  className = '',
  mapClassName = 'h-80',
}: GoogleLocationPickerProps) {
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const markerRef = useRef<google.maps.Marker | null>(null)
  const geocoderRef = useRef<google.maps.Geocoder | null>(null)
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null)
  const latestOnChange = useRef(onChange)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  latestOnChange.current = onChange

  useEffect(() => {
    let cancelled = false

    loadGoogleMaps()
      .then(() => {
        if (cancelled || !mapElementRef.current || !inputRef.current) return

        const mapElement = mapElementRef.current
        const inputElement = inputRef.current
        const center = toLatLngLiteral(value ?? initialCenter ?? DEFAULT_CENTER)
        const map = new google.maps.Map(mapElement, {
          center,
          zoom: value ? 16 : 13,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        })
        const marker = new google.maps.Marker({
          map,
          position: center,
          draggable: true,
        })

        const geocoder = new google.maps.Geocoder()
        const autocomplete = new google.maps.places.Autocomplete(inputElement, {
          fields: ['formatted_address', 'geometry', 'name'],
        })

        const commitLocation = (location: LocationSelection, reverseGeocode = false) => {
          marker.setPosition(toLatLngLiteral(location))
          map.panTo(toLatLngLiteral(location))

          if (!reverseGeocode) {
            latestOnChange.current(location)
            return
          }

          geocoder.geocode({ location: toLatLngLiteral(location) }, (results, status) => {
            if (status === 'OK' && results?.[0]?.formatted_address) {
              latestOnChange.current({
                ...location,
                address: results[0].formatted_address,
                placeName: results[0].formatted_address,
              })
              return
            }
            latestOnChange.current(location)
          })
        }

        map.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (!event.latLng) return
          commitLocation(normalizeLatLng(event.latLng), true)
        })

        marker.addListener('dragend', () => {
          const position = marker.getPosition()
          if (!position) return
          commitLocation(normalizeLatLng(position), true)
        })

        autocomplete.addListener('place_changed', () => {
          const place = autocomplete.getPlace()
          const location = place.geometry?.location
          if (!location) return

          const selected = normalizeLatLng(location)
          const address = place.formatted_address || place.name || undefined
          commitLocation({
            ...selected,
            address,
            placeName: place.name || address,
          })
          map.setZoom(16)
        })

        mapRef.current = map
        markerRef.current = marker
        geocoderRef.current = geocoder
        autocompleteRef.current = autocomplete
        setLoading(false)
      })
      .catch((error) => {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : 'Could not load Google Maps.')
        setLoading(false)
      })

    return () => {
      cancelled = true
      autocompleteRef.current = null
      geocoderRef.current = null
      markerRef.current = null
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!value || !mapRef.current || !markerRef.current) return
    const position = toLatLngLiteral(value)
    markerRef.current.setPosition(position)
    mapRef.current.panTo(position)
  }, [value?.latitude, value?.longitude])

  return (
    <div className={className}>
      <div className="mb-3 flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
        <MapPin className="h-4 w-4 shrink-0 text-gray-500" />
        <input
          ref={inputRef}
          type="search"
          placeholder={searchPlaceholder}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
        />
      </div>

      <div className={`relative overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 ${mapClassName}`}>
        <div ref={mapElementRef} className="h-full w-full" />
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-sm text-gray-600">
            Loading map...
          </div>
        ) : null}
        {loadError ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white p-4 text-center text-sm text-red-600">
            {loadError}
          </div>
        ) : null}
      </div>

      <p className="mt-2 text-xs text-gray-500">
        Search for a place, click the map, or drag the pin to set the exact GPS location.
      </p>
    </div>
  )
}
