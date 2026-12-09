import { translateUi, useUiLanguage } from '@/lib/uiTranslation'
import { useEffect, useRef, useState } from 'react'
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { MapPin, Search } from 'lucide-react'

export type LocationSelection = {
  latitude: number
  longitude: number
  address?: string
  placeName?: string
  addressComponents?: Array<{
    long_name: string
    short_name: string
    types: string[]
  }>
}

type GoogleLocationPickerProps = {
  value?: LocationSelection | null
  initialCenter?: { latitude: number; longitude: number } | null
  onChange: (location: LocationSelection) => void
  onSettlingChange?: (settling: boolean) => void
  searchPlaceholder?: string
  className?: string
  mapClassName?: string
}

const DEFAULT_CENTER = { latitude: 33.57311, longitude: -7.589843 }
const PRIMARY_GOLD = '#b77a12'
const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
let googleMapsPromise: Promise<typeof google> | null = null
let optionsConfigured = false

const READABLE_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#f5f3ef' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#2f343b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }, { weight: 3 }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'on' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ visibility: 'on' }, { saturation: -80 }, { lightness: 12 }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#3f4650' }] },
  { featureType: 'poi.business', elementType: 'labels', stylers: [{ visibility: 'on' }] },
  { featureType: 'poi.medical', elementType: 'labels', stylers: [{ visibility: 'on' }] },
  { featureType: 'poi.school', elementType: 'labels', stylers: [{ visibility: 'on' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#dfe9dd' }] },
  { featureType: 'poi.park', elementType: 'labels', stylers: [{ visibility: 'on' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#d8d2c8' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#323841' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#efe2c5' }] },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#c9d8e8' }] },
]

function loadGoogleMaps() {
  if (!apiKey) {
    return Promise.reject(new Error(translateUi("Missing NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.")))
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

function fallbackLocationLabel(location: Pick<LocationSelection, 'latitude' | 'longitude'>) {
  return `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`
}

export function googleMapsUrl(location: Pick<LocationSelection, 'latitude' | 'longitude'>) {
  return `https://www.google.com/maps?q=${location.latitude.toFixed(6)},${location.longitude.toFixed(6)}`
}

export function GoogleLocationPicker({
  value,
  initialCenter,
  onChange,
  onSettlingChange,
  searchPlaceholder = 'Search for an address or place',
  className = '',
  mapClassName = 'h-80',
}: GoogleLocationPickerProps) {
  useUiLanguage()

  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const geocoderRef = useRef<google.maps.Geocoder | null>(null)
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null)
  const resizeObserverRef = useRef<ResizeObserver | null>(null)
  const latestOnChange = useRef(onChange)
  const latestOnSettlingChange = useRef(onSettlingChange)
  const geocodeRequestRef = useRef(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [settling, setSettling] = useState(false)
  const [locationLabel, setLocationLabel] = useState(
    value ? (value.address || value.placeName || fallbackLocationLabel(value)) : 'Move the map to adjust',
  )

  latestOnChange.current = onChange
  latestOnSettlingChange.current = onSettlingChange

  useEffect(() => {
    let cancelled = false

    loadGoogleMaps()
      .then(async () => {
        if (cancelled || !mapElementRef.current) return

        const mapElement = mapElementRef.current
        const center = toLatLngLiteral(value ?? initialCenter ?? DEFAULT_CENTER)
        const map = new google.maps.Map(mapElement, {
          center,
          zoom: value ? 17 : 15,
          styles: READABLE_MAP_STYLES,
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

        const commitLocation = (location: LocationSelection, reverseGeocode = false, panMap = false) => {
          if (panMap) map.panTo(toLatLngLiteral(location))
          if (!reverseGeocode) {
            geocodeRequestRef.current += 1
            setSettling(false)
            latestOnSettlingChange.current?.(false)
            setLocationLabel(location.address || location.placeName || fallbackLocationLabel(location))
            latestOnChange.current(location)
            return
          }

          if (!geocoderRef.current) {
            setSettling(true)
            latestOnSettlingChange.current?.(true)
            setLocationLabel('Finding address...')
            return
          }

          const requestId = geocodeRequestRef.current + 1
          geocodeRequestRef.current = requestId
          setSettling(true)
          latestOnSettlingChange.current?.(true)
          setLocationLabel('Finding address...')
          geocoderRef.current.geocode({ location: toLatLngLiteral(location) }, (results, status) => {
            if (cancelled || requestId !== geocodeRequestRef.current) return
            const formattedAddress = results?.find((result) => result.formatted_address)?.formatted_address
            if (status === 'OK' && formattedAddress) {
              const nextLocation = {
                ...location,
                address: formattedAddress,
                placeName: formattedAddress,
                addressComponents: results?.flatMap((result) => result.address_components ?? []),
              }
              setLocationLabel(nextLocation.address)
              setSettling(false)
              latestOnSettlingChange.current?.(false)
              latestOnChange.current(nextLocation)
              return
            }
            setLocationLabel(fallbackLocationLabel(location))
            setSettling(false)
            latestOnSettlingChange.current?.(false)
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
            if (!cancelled) {
              geocoderRef.current = new google.maps.Geocoder()
              const position = map.getCenter()
              if (position) commitLocation(normalizeLatLng(position), true)
            }
          })
          .catch(() => {
            if (cancelled) return
            const position = map.getCenter()
            if (!position) {
              latestOnSettlingChange.current?.(false)
              return
            }
            const location = normalizeLatLng(position)
            setSettling(false)
            latestOnSettlingChange.current?.(false)
            setLocationLabel(fallbackLocationLabel(location))
            latestOnChange.current(location)
          })

        void importLibrary('places')
          .then(() => {
            if (cancelled || !searchInputRef.current) return
            const autocomplete = new google.maps.places.Autocomplete(searchInputRef.current, {
              fields: ['formatted_address', 'geometry', 'name', 'address_components'],
            })
            autocomplete.addListener('place_changed', () => {
              const place = autocomplete.getPlace()

              const location = place.geometry?.location
              if (!location) return

              const selected = normalizeLatLng(location)
              const address = place.formatted_address || place.name || undefined
              if (searchInputRef.current && address) searchInputRef.current.value = address
              commitLocation({
                ...selected,
                address,
                placeName: place.name || address,
                addressComponents: place.address_components,
              }, false, true)
              map.setZoom(17)
            })
            autocompleteRef.current = autocomplete
          })
          .catch(() => undefined)

        mapRef.current = map
        setLoading(false)
      })
      .catch((error) => {
        if (cancelled) return
        latestOnSettlingChange.current?.(false)
        setLoadError(error instanceof Error ? error.message : translateUi("Could not load Google Maps."))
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
    setLocationLabel(value.address || value.placeName || fallbackLocationLabel(value))
  }, [value?.latitude, value?.longitude])

  return (
    <div className={className}>
      <div className="mb-3 flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
        <Search className="h-4 w-4 shrink-0 text-gray-500" />
        <input
          ref={searchInputRef}
          type="search"
          placeholder={searchPlaceholder}
          className="h-10 min-w-0 flex-1 bg-white text-sm text-gray-900 outline-none placeholder:text-gray-400"
        />
      </div>

      <div className={`relative overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 ${mapClassName}`}>
        <div ref={mapElementRef} className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="relative -mt-16 flex flex-col items-center">
            <div className="mb-2 max-w-[260px] rounded-2xl bg-white/95 px-3 py-2 text-center text-xs font-semibold leading-snug text-gray-900 shadow-lg ring-1 ring-black/10">
              <span className="line-clamp-2">{locationLabel}</span>
              <span className="mt-1 block text-[11px] font-medium text-gray-500">
                {settling ? translateUi("Updating location") : translateUi("This address will be submitted")}
              </span>
            </div>
            <div className="relative">
              <MapPin className="h-9 w-9 fill-white drop-shadow-lg" color={PRIMARY_GOLD} strokeWidth={2.5} />
              <span className="absolute left-1/2 top-[31px] h-2 w-2 -translate-x-1/2 rounded-full bg-black/25 blur-[1px]" />
            </div>
          </div>
        </div>
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm ring-1 ring-black/5">
          {translateUi("Move the map to adjust")}</div>
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-sm text-gray-600">
            {translateUi("Loading map...")}</div>
        ) : null}
        {loadError ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white p-4 text-center text-sm text-red-600">
            {loadError}
          </div>
        ) : null}
      </div>

      <p className="mt-2 text-xs text-gray-500">
        {translateUi("Search for a place, then move the map until the pin is exactly on the delivery location.")}</p>
    </div>
  )
}
