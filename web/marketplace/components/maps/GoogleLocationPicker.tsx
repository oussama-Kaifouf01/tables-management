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
const WORKING_GOOGLE_MAPS_API_KEY = 'AIzaSyBUQwvjGaSUSnK3y72eNGkjqhO_peHaSc8'
const LEGACY_BLOCKED_GOOGLE_MAPS_API_KEY = 'AIzaSyBhsSn36W506MClZMRtQwPgCKmg8bXcndM'
const configuredApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
const apiKey =
  !configuredApiKey || configuredApiKey === LEGACY_BLOCKED_GOOGLE_MAPS_API_KEY
    ? WORKING_GOOGLE_MAPS_API_KEY
    : configuredApiKey
const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID
const placesAutocompleteEnabled = process.env.NEXT_PUBLIC_GOOGLE_PLACES_AUTOCOMPLETE_ENABLED === 'true'
const reverseGeocodingEnabled = process.env.NEXT_PUBLIC_GOOGLE_REVERSE_GEOCODING_ENABLED === 'true'
const advancedMarkerEnabled = process.env.NEXT_PUBLIC_GOOGLE_ADVANCED_MARKER_ENABLED === 'true' && !!mapId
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
      importLibrary('maps').then(() => google),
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
  const autocompleteElementRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const markerRef = useRef<google.maps.Marker | google.maps.marker.AdvancedMarkerElement | null>(null)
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
        const mapOptions: google.maps.MapOptions = {
          center,
          zoom: value ? 16 : 13,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        }
        if (mapId) mapOptions.mapId = mapId
        const map = new google.maps.Map(mapElement, mapOptions)
        const refreshMapSize = () => {
          google.maps.event.trigger(map, 'resize')
          map.setCenter(center)
        }
        requestAnimationFrame(refreshMapSize)
        window.setTimeout(refreshMapSize, 300)
        window.setTimeout(refreshMapSize, 900)
        resizeObserverRef.current = new ResizeObserver(refreshMapSize)
        resizeObserverRef.current.observe(mapElement)
        let marker: google.maps.Marker | google.maps.marker.AdvancedMarkerElement | null = null
        if (advancedMarkerEnabled) {
          await importLibrary('marker')
          if (cancelled) return
          marker = new google.maps.marker.AdvancedMarkerElement({
            map,
            position: center,
            gmpDraggable: true,
          })
        } else {
          marker = new google.maps.Marker({
            map,
            position: center,
            draggable: true,
          })
        }

        const fallbackInput = document.createElement('input')
        fallbackInput.type = 'search'
        fallbackInput.disabled = true
        fallbackInput.placeholder = placesAutocompleteEnabled
          ? searchPlaceholder
          : 'Click the map to choose delivery location'
        fallbackInput.className = 'h-9 min-w-0 w-full bg-transparent text-sm text-gray-400 focus:outline-none'
        autocompleteContainer.replaceChildren(fallbackInput)

        const commitLocation = (location: LocationSelection, reverseGeocode = false) => {
          if (marker) {
            if (marker instanceof google.maps.Marker) {
              marker.setPosition(toLatLngLiteral(location))
            } else {
              marker.position = toLatLngLiteral(location)
            }
          }
          map.panTo(toLatLngLiteral(location))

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

        map.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (!event.latLng) return
          commitLocation(normalizeLatLng(event.latLng), true)
        })

        if (marker) {
          if (marker instanceof google.maps.Marker) {
            marker.addListener('dragend', () => {
              const position = marker?.getPosition()
              if (!position) return
              commitLocation(normalizeLatLng(position), true)
            })
          } else {
            marker.addEventListener('gmp-dragend', () => {
              const position = marker?.position
              if (!position) return
              commitLocation(normalizeLatLng(position as google.maps.LatLng | google.maps.LatLngLiteral), true)
            })
          }
        }

        if (reverseGeocodingEnabled) {
          void importLibrary('geocoding')
            .then(() => {
              if (!cancelled) geocoderRef.current = new google.maps.Geocoder()
            })
            .catch(() => undefined)
        }

        if (placesAutocompleteEnabled) {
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
                })
                map.setZoom(16)
              })
              autocompleteRef.current = autocomplete
            })
            .catch(() => undefined)
        }

        mapRef.current = map
        markerRef.current = marker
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
      markerRef.current = null
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!value || !mapRef.current || !markerRef.current) return
    const position = toLatLngLiteral(value)
    if (markerRef.current instanceof google.maps.Marker) {
      markerRef.current.setPosition(position)
    } else {
      markerRef.current.position = position
    }
    mapRef.current.panTo(position)
  }, [value?.latitude, value?.longitude])

  return (
    <div className={className}>
      <div className="mb-3 flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm">
        <MapPin className="h-4 w-4 shrink-0 text-gray-500" />
        <div ref={autocompleteElementRef} className="min-w-0 flex-1" />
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
