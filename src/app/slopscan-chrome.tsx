'use client'

/**
 * Reusable geometric SVG primitives implementing the SlopScan visual grammar:
 * - 5x5 animated pixel-dot arrow
 * - 3x3 emerald pixel kicker icon
 * - Deterministic organic dithered emerald pixel clouds flanking the hero
 * - Sloped manila-folder tab silhouette
 */

const ARROW_CELLS: Array<{ x: number; y: number; op: number; delay?: string }> = [
  { x: 0, y: 0, op: 0.16, delay: '1.1s' },
  { x: 8, y: 0, op: 0.78, delay: '0.9s' },
  { x: 16, y: 0, op: 0.16 },
  { x: 4, y: 4, op: 0.16 },
  { x: 12, y: 4, op: 0.92, delay: '0.45s' },
  { x: 0, y: 8, op: 0.78 },
  { x: 4, y: 8, op: 0.85, delay: '0.7s' },
  { x: 8, y: 8, op: 0.88, delay: '0.5s' },
  { x: 12, y: 8, op: 0.92 },
  { x: 16, y: 8, op: 1.0, delay: '0s' },
  { x: 4, y: 12, op: 0.16 },
  { x: 12, y: 12, op: 0.88, delay: '0.35s' },
  { x: 8, y: 16, op: 0.78, delay: '0.2s' },
  { x: 16, y: 16, op: 0.16 },
]

export function PixelArrow({ color = '#FFFFFF', size = 14 }: { color?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 19 19"
      fill="none"
      aria-hidden="true"
      className="ss-pixel-arrow"
    >
      {ARROW_CELLS.map((c, i) => (
        <rect
          key={i}
          x={c.x}
          y={c.y}
          width="3"
          height="3"
          rx="0.5"
          fill={color}
          className={c.delay ? 'ss-px-shine' : undefined}
          style={{
            opacity: c.op,
            animationDelay: c.delay,
          }}
        />
      ))}
    </svg>
  )
}

export function PixelKickerIcon({ color = '#22A177' }: { color?: string }) {
  const cells = [
    [0, 0, 0.9], [4, 0, 0.2], [8, 0, 0.9],
    [0, 4, 0.2], [4, 4, 0.95], [8, 4, 0.2],
    [0, 8, 0.9], [4, 8, 0.2], [8, 8, 0.9],
  ] as const
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true" className="ss-kicker-icon">
      {cells.map(([x, y, op], i) => (
        <rect key={i} x={x} y={y} width="3" height="3" rx="0.5" fill={color} style={{ opacity: op }} />
      ))}
    </svg>
  )
}

// Deterministic pseudo-random hash for organic dithered pixel mist (SSR/CSR identical!)
function hash2d(x: number, y: number, seed: number): number {
  let n = Math.imul(x + 37, 374761393) + Math.imul(y + 91, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

type CloudPixel = { x: number; y: number; op: number }

function generateCloud(side: 'left' | 'right'): CloudPixel[] {
  const cols = 46
  const rows = 56
  const step = 7
  const pixels: CloudPixel[] = []
  const seed = side === 'left' ? 11 : 29

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Normalized distance from outer edge (0 = outer screen edge, 1 = inner fade toward headline)
      const nx = side === 'left' ? c / (cols - 1) : (cols - 1 - c) / (cols - 1)
      // Vertical envelope: denser in middle-upper band, tapering smoothly at top & bottom
      const cy = side === 'left' ? 0.44 : 0.56
      const dy = (r / (rows - 1) - cy) / 0.54
      // Organic wavy silhouette modulation
      const wave = 0.08 * Math.sin(r * 0.24 + (side === 'left' ? 0.5 : 2.1)) + 0.05 * Math.cos(r * 0.55)
      const dist = Math.hypot((nx + wave) * 1.12, dy * 0.92)
      const density = Math.max(0, 1 - dist * 1.04)
      if (density <= 0.04) continue

      const h1 = hash2d(c, r, seed)
      // Checkerboard-biased organic dither just like SlopScan's hero clouds
      const checker = (c + r) % 2 === 0 ? 0.14 : -0.06
      if (h1 < density * 0.88 + checker) {
        const h2 = hash2d(c, r, seed + 7)
        const op = Number((Math.min(0.68, Math.max(0.06, density * (0.34 + h2 * 0.56)))).toFixed(2))
        pixels.push({ x: c * step, y: r * step, op })
      }
    }
  }
  return pixels
}

const LEFT_CLOUD = generateCloud('left')
const RIGHT_CLOUD = generateCloud('right')

export function HeroPixelClouds() {
  return (
    <div className="ss-hero-clouds" aria-hidden="true">
      <svg
        className="ss-cloud ss-cloud-left"
        viewBox="0 0 322 392"
        fill="none"
        preserveAspectRatio="xMinYMin slice"
      >
        {LEFT_CLOUD.map((p, i) => (
          <rect
            key={i}
            x={p.x}
            y={p.y}
            width="5"
            height="5"
            rx="0.8"
            fill="#22A177"
            fillOpacity={p.op}
          />
        ))}
      </svg>
      <svg
        className="ss-cloud ss-cloud-right"
        viewBox="0 0 322 392"
        fill="none"
        preserveAspectRatio="xMaxYMin slice"
      >
        {RIGHT_CLOUD.map((p, i) => (
          <rect
            key={i}
            x={p.x}
            y={p.y}
            width="5"
            height="5"
            rx="0.8"
            fill="#22A177"
            fillOpacity={p.op}
          />
        ))}
      </svg>
    </div>
  )
}

export function FolderTabBg({ active }: { active: boolean }) {
  return (
    <svg width="210" height="35" viewBox="0 0 210 35" fill="none" aria-hidden="true" className="ss-tab-svg">
      <path
        d="M0 35 C11 35 13 1 28 1 L182 1 C197 1 199 35 210 35 Z"
        className={active ? 'ss-tab-fill-active' : 'ss-tab-fill'}
      />
      <path
        d="M0 34.4 C11 34.4 13 0.6 28 0.6 L182 0.6 C197 0.6 199 34.4 210 34.4"
        className={active ? 'ss-tab-stroke-active' : 'ss-tab-stroke'}
        strokeWidth="1.25"
      />
    </svg>
  )
}
