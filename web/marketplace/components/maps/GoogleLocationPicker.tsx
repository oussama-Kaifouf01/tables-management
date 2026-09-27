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

const MUTED_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { featureType: 'all', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#5f6670' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#eef0f2' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#667085' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#f3f4f6' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d8dee8' }] },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
]

function loadGoogleMaps() {
  if (!apiKey) {
    return Promise.reject(new Error('Missing NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.'))
  }

  if (!googleMapsPromise) {
    if (!optionsConfigured) {
      setOptions({ key: apiKey, v: 'weekly' })
      optionsConfigured = true
    }

    googleMapsPromise = importLibrary('maps').then(() => google)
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
  const autocompleteElementRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const geocoderRef = useRef<google.maps.Geocoder | null>(null)
  const autocompleteRef = useRef<HTMLElement | null>(null)
  const resizeObserverRef = useRef<ResizeObserver | null>(null)
  const latestOnChange = useRef(onChange)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  latestOnChange.current = onChange

  useEffect(() => {
    let cancelled = false

    loadGoogleMaps()
      .then(async () => {
        if (cancelled || !mapElementRef.current || !autocompleteElementRef.current) return

        const mapElement = mapElementRef.current
        const autocompleteContainer = autocompleteElementRef.current
        const center = toLatLngLiteral(value ?? initialCenter ?? DEFAULT_CENTER)
        const map = new google.maps.Map(mapElement, {
          center,
          zoom: value ? 16 : 13,
          styles: MUTED_MAP_STYLES,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          gestureHandling: 'greedy',
        })
        const refreshMapLayout = () => {
          google.maps.event.trigger(map, 'resize')
          map.setCenter(center)
        }
        requestAnimationFrame(refreshMapLayout)
        window.setTimeout(refreshMapLayout, 250)
        window.setTimeout(refreshMapLayout, 750)
        window.setTimeout(refreshMapLayout, 1400)
        resizeObserverRef.current = new ResizeObserver(refreshMapLayout)
        resizeObserverRef.current.observe(mapElement)

        const fallbackInput = document.createElement('input')
        fallbackInput.type = 'search'
        fallbackInput.disabled = true
        fallbackInput.placeholder = searchPlaceholder
        fallbackInput.className = 'h-9 min-w-0 w-full bg-transparent text-sm text-gray-400 focus:outline-none'
        autocompleteContainer.replaceChildren(fallbackInput)

        const commitLocation = (location: LocationSelection, reverseGeocode = false, panMap = false) => {
          if (panMap) map.panTo(toLatLngLiteral(location))
          if (!reverseGeocode || !geocoderRef.current) {
            latestOnChange.current(location)
            return
          }

          geocoderRef.current.geocode({ location: toLatLngLiteral(location) }, (results, status) => {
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

        map.addListener('idle', () => {
          const position = map.getCenter()
          if (!position) return
          commitLocation(normalizeLatLng(position), true)
        })

        void importLibrary('geocoding')
          .then(() => {
            if (!cancelled) geocoderRef.current = new google.maps.Geocoder()
          })
          .catch(() => undefined)

        void importLibrary('places')
          .then(() => {
            if (cancelled || !autocompleteElementRef.current) return
            const autocomplete = new google.maps.places.PlaceAutocompleteElement({})
            autocomplete.placeholder = searchPlaceholder
            autocomplete.className = 'block w-full'
            autocompleteElementRef.current.replaceChildren(autocomplete)
            autocomplete.addEventListener('gmp-select', async (event: Event) => {
              const selectEvent = event as Event & {
                place?: any
                placePrediction?: { toPlace: () => any }
              }
              const place = selectEvent.place ?? selectEvent.placePrediction?.toPlace()
              if (!place) return

              if (typeof place.fetchFields === 'function') {
                await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] })
              }

              const location = place.location ?? place.geometry?.location
              if (!location) return

              const selected = normalizeLatLng(location)
              const address = place.formattedAddress || place.formatted_address || place.displayName || place.name || undefined
              commitLocation({
                ...selected,
                address,
                placeName: place.displayName || place.name || address,
              }, false, true)
              map.setZoom(16)
            })
            autocompleteRef.current = autocomplete
          })
          .catch(() => undefined)

        mapRef.current = map
        setLoading(false)
      })
      .catch((error) => {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : 'Could not load Google Maps.')
        setLoading(false)
      })

    return () => {
      cancelled = true
      resizeObserverRef.current?.disconnect()
      resizeObserverRef.current = null
      autocompleteRef.current = null
      geocoderRef.current = null
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!value || !mapRef.current) return
    const position = toLatLngLiteral(value)
    mapRef.current.panTo(position)
  }, [value?.latitude, value?.longitude])

  return (
    <div className={className}>
      <div className="mb-3 flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
        <MapPin className="h-4 w-4 shrink-0 text-gray-500" />
        <div ref={autocompleteElementRef} className="min-w-0 flex-1" />
      </div>

      <div className={`relative overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 ${mapClassName}`}>
        <div ref={mapElementRef} className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="relative -mt-7">
            <MapPin className="h-10 w-10 fill-white text-gray-950 drop-shadow-lg" strokeWidth={2.4} />
            <span className="absolute left-1/2 top-[34px] h-2 w-2 -translate-x-1/2 rounded-full bg-gray-950/25 blur-[1px]" />
          </div>
        </div>
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm ring-1 ring-black/5">
          Move the map to adjust
        </div>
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
        Search for a place, then move the map until the pin is exactly on the delivery location.
      </p>
    </div>
  )
}
