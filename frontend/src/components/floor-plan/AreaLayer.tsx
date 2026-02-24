import type { Area } from '@/lib/types/area'

const areaColors = [
  'rgba(232, 168, 56, 0.06)',
  'rgba(122, 158, 126, 0.06)',
  'rgba(107, 159, 212, 0.06)',
  'rgba(155, 127, 232, 0.06)',
  'rgba(192, 97, 74, 0.06)',
]

const areaBorders = [
  'rgba(232, 168, 56, 0.2)',
  'rgba(122, 158, 126, 0.2)',
  'rgba(107, 159, 212, 0.2)',
  'rgba(155, 127, 232, 0.2)',
  'rgba(192, 97, 74, 0.2)',
]

interface AreaLayerProps {
  areas: Area[]
}

export function AreaLayer({ areas }: AreaLayerProps) {
  return (
    <>
      {areas.map((area, i) => (
        <div
          key={area.id}
          className="absolute rounded-[var(--radius-lg)] border border-dashed pointer-events-none"
          style={{
            left: i * 400 + 40,
            top: 40,
            width: 360,
            height: 500,
            backgroundColor: areaColors[i % areaColors.length],
            borderColor: areaBorders[i % areaBorders.length],
          }}
        >
          <span
            className="absolute top-2 left-3 text-xs font-medium"
            style={{ color: areaBorders[i % areaBorders.length]?.replace('0.2', '0.6') }}
          >
            {area.name}
          </span>
        </div>
      ))}
    </>
  )
}
