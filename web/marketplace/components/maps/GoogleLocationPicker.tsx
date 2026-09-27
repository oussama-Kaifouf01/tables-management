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
const mapId = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'
let googleMapsPromise: Promise<typeof google> | null = null
let optionsConfigured = false

function keyFingerprint(value?: string) {
  if (!value) return 'missing'
  return `${value.slice(0, 6)}...${value.slice(-6)} (len=${value.length})`
}

function elementSnapshot(element: Element | null) {
  if (!element) return null
  const rect = element.getBoundingClientRect()
  const style = window.getComputedStyle(element)
  return {
    tag: element.tagName.toLowerCase(),
    className: typeof element.className === 'string' ? element.className : '',
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    top: Math.round(rect.top),
    left: Math.round(rect.left),
    display: style.display,
    visibility: style.visibility,
    opacity: style.opacity,
    overflow: `${style.overflowX}/${style.overflowY}`,
  }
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
  const markerRef = useRef<google.maps.marker.AdvancedMarkerElement | null>(null)
  const geocoderRef = useRef<google.maps.Geocoder | null>(null)
  const autocompleteRef = useRef<HTMLElement | null>(null)
  const resizeObserverRef = useRef<ResizeObserver | null>(null)
  const debugEventsRef = useRef<string[]>([])
  const latestOnChange = useRef(onChange)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [debugSnapshot, setDebugSnapshot] = useState('')
  const [debugCopied, setDebugCopied] = useState(false)

  latestOnChange.current = onChange

  const buildDebugSnapshot = (reason: string) => {
    const mapElement = mapElementRef.current
    const googleResourceEntries = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => /google|gstatic|maps|places|khms/i.test(name))
      .slice(-20)
      .map((name) => {
        try {
          const url = new URL(name)
          return `${url.hostname}${url.pathname.slice(0, 80)}`
        } catch {
          return name.slice(0, 120)
        }
      })
    const mapImages = Array.from(document.images)
      .filter((image) => /google|gstatic|maps|khms/i.test(image.src))
      .slice(0, 20)
      .map((image) => ({
        host: (() => {
          try {
            return new URL(image.src).hostname
          } catch {
            return 'invalid-url'
          }
        })(),
        complete: image.complete,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        width: image.clientWidth,
        height: image.clientHeight,
      }))
    const parentChain: Array<ReturnType<typeof elementSnapshot>> = []
    let parent = mapElement?.parentElement ?? null
    for (let i = 0; i < 5 && parent; i += 1) {
      parentChain.push(elementSnapshot(parent))
      parent = parent.parentElement
    }

    return {
      reason,
      timestamp: new Date().toISOString(),
      href: window.location.href,
      userAgent: navigator.userAgent,
      apiKey: keyFingerprint(apiKey),
      mapId,
      loading,
      loadError,
      googleLoaded: Boolean(window.google),
      mapsLoaded: Boolean(window.google?.maps),
      mapRefReady: Boolean(mapRef.current),
      markerRefReady: Boolean(markerRef.current),
      geocoderReady: Boolean(geocoderRef.current),
      autocompleteReady: Boolean(autocompleteRef.current),
      mapElement: elementSnapshot(mapElement),
      mapElementChildren: mapElement?.children.length ?? 0,
      gmStyleCount: document.querySelectorAll('.gm-style').length,
      gmStyle: elementSnapshot(document.querySelector('.gm-style')),
      canvasCount: document.querySelectorAll('.gm-style canvas').length,
      googleImageCount: mapImages.length,
      googleImages: mapImages,
      googleResourceCount: googleResourceEntries.length,
      googleResources: googleResourceEntries,
      parentChain,
      recentEvents: debugEventsRef.current,
    }
  }

  const refreshDebugSnapshot = (reason: string) => {
    setDebugSnapshot(JSON.stringify(buildDebugSnapshot(reason), null, 2))
  }

  const pushDebugEvent = (event: string) => {
    debugEventsRef.current = [...debugEventsRef.current, `${new Date().toISOString()} ${event}`].slice(-30)
    refreshDebugSnapshot(event)
  }

  const copyDebugSnapshot = async () => {
    const snapshot = JSON.stringify(buildDebugSnapshot('copy'), null, 2)
    setDebugSnapshot(snapshot)
    await navigator.clipboard?.writeText(snapshot)
    setDebugCopied(true)
    window.setTimeout(() => setDebugCopied(false), 1200)
  }

  useEffect(() => {
    let cancelled = false
    pushDebugEvent('effect-start')

    loadGoogleMaps()
      .then(async () => {
        if (cancelled || !mapElementRef.current || !autocompleteElementRef.current) return
        pushDebugEvent('maps-library-loaded')

        const mapElement = mapElementRef.current
        const autocompleteContainer = autocompleteElementRef.current
        const center = toLatLngLiteral(value ?? initialCenter ?? DEFAULT_CENTER)
        const map = new google.maps.Map(mapElement, {
          center,
          zoom: value ? 16 : 13,
          mapId,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        })
        const refreshMapLayout = () => {
          google.maps.event.trigger(map, 'resize')
          map.setCenter(center)
          refreshDebugSnapshot('map-layout-refresh')
        }
        requestAnimationFrame(refreshMapLayout)
        window.setTimeout(refreshMapLayout, 250)
        window.setTimeout(refreshMapLayout, 750)
        window.setTimeout(refreshMapLayout, 1400)
        window.setTimeout(() => refreshDebugSnapshot('post-map-create-2500'), 2500)
        window.setTimeout(() => refreshDebugSnapshot('post-map-create-5000'), 5000)
        resizeObserverRef.current = new ResizeObserver(refreshMapLayout)
        resizeObserverRef.current.observe(mapElement)
        pushDebugEvent('map-created')

        let marker: google.maps.marker.AdvancedMarkerElement | null = null
        try {
          await importLibrary('marker')
          if (cancelled) return
          marker = new google.maps.marker.AdvancedMarkerElement({
            map,
            position: center,
            gmpDraggable: true,
          })
          pushDebugEvent('advanced-marker-created')
        } catch {
          marker = null
          pushDebugEvent('advanced-marker-failed')
        }

        const fallbackInput = document.createElement('input')
        fallbackInput.type = 'search'
        fallbackInput.disabled = true
        fallbackInput.placeholder = searchPlaceholder
        fallbackInput.className = 'h-9 min-w-0 w-full bg-transparent text-sm text-gray-400 focus:outline-none'
        autocompleteContainer.replaceChildren(fallbackInput)

        const commitLocation = (location: LocationSelection, reverseGeocode = false) => {
          if (marker) marker.position = toLatLngLiteral(location)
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
          marker.addEventListener('gmp-dragend', () => {
            const position = marker?.position
            if (!position) return
            commitLocation(normalizeLatLng(position as google.maps.LatLng | google.maps.LatLngLiteral), true)
          })
        }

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
              })
              map.setZoom(16)
            })
            autocompleteRef.current = autocomplete
            pushDebugEvent('places-autocomplete-ready')
          })
          .catch((error) => {
            pushDebugEvent(`places-autocomplete-failed: ${error instanceof Error ? error.message : String(error)}`)
          })

        mapRef.current = map
        markerRef.current = marker
        setLoading(false)
        pushDebugEvent('picker-ready')
      })
      .catch((error) => {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : 'Could not load Google Maps.')
        setLoading(false)
        pushDebugEvent(`load-error: ${error instanceof Error ? error.message : String(error)}`)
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
    markerRef.current.position = position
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

      <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="font-semibold text-gray-900">Map debug</p>
          <button
            type="button"
            onClick={copyDebugSnapshot}
            className="rounded-lg bg-gray-900 px-3 py-1.5 font-semibold text-white"
          >
            {debugCopied ? 'Copied' : 'Copy debug'}
          </button>
        </div>
        <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-2 text-[11px] leading-relaxed text-gray-600">
          {debugSnapshot || 'Debug snapshot will appear here after the map picker mounts.'}
        </pre>
      </div>
    </div>
  )
}
