import { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { cn } from '../../lib/cn'
import { GlobeScene } from './GlobeScene'
import { FlatMap } from './FlatMap'
import type { GlobeArc, GlobeMarker } from './types'

/**
 * The 3D globe.
 *
 * Two guards wrap the canvas. Anyone who has asked their system to reduce
 * motion gets a still 2D projection with the same data on it rather than a
 * spinning planet — the information is the point, the rotation is not. And if
 * WebGL is unavailable (older machine, hardware acceleration off, a locked-down
 * browser) the same flat map stands in, so the page degrades to something
 * usable instead of a black rectangle.
 */
export function Globe({
  markers,
  arcs,
  highlight = [],
  selected = null,
  onSelect,
  autoRotate = true,
  focus = null,
  className,
  interactive = true,
}: {
  markers: GlobeMarker[]
  arcs: GlobeArc[]
  highlight?: GlobeArc[]
  selected?: string | null
  onSelect?: (code: string) => void
  autoRotate?: boolean
  focus?: { lat: number; lon: number } | null
  className?: string
  interactive?: boolean
}) {
  const reducedMotion = usePrefersReducedMotion()
  const webglAvailable = useWebGLSupport()

  if (!webglAvailable || reducedMotion) {
    return (
      <FlatMap
        markers={markers}
        arcs={arcs}
        highlight={highlight}
        selected={selected}
        onSelect={interactive ? onSelect : undefined}
        className={className}
        reason={webglAvailable ? 'reduced-motion' : 'no-webgl'}
      />
    )
  }

  return (
    <div className={cn('relative', className)}>
      <Canvas
        camera={{ position: [0, 1.4, 6.2], fov: 42 }}
        dpr={[1, 1.8]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ pointerEvents: interactive ? 'auto' : 'none' }}
      >
        <Suspense fallback={null}>
          <GlobeScene
            markers={markers}
            arcs={arcs}
            highlight={highlight}
            selected={selected}
            onSelect={interactive ? onSelect : undefined}
            autoRotate={autoRotate}
            focus={focus}
            reducedMotion={false}
          />
        </Suspense>
      </Canvas>
    </div>
  )
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  return reduced
}

function useWebGLSupport() {
  const [supported, setSupported] = useState(true)

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas')
      const context =
        canvas.getContext('webgl2') ??
        canvas.getContext('webgl') ??
        canvas.getContext('experimental-webgl')
      setSupported(Boolean(context))
    } catch {
      setSupported(false)
    }
  }, [])

  return supported
}
