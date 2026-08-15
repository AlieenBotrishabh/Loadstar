import * as THREE from 'three'

export const GLOBE_RADIUS = 2

/**
 * Latitude and longitude to a point on the sphere.
 *
 * The longitude offset puts the prime meridian where you expect it once the
 * graticule is drawn, so a port's dot lands where a reader would point on a map.
 */
export function latLonToVector3(lat: number, lon: number, radius = GLOBE_RADIUS) {
  const phi = (90 - lat) * (Math.PI / 180)
  const theta = (lon + 180) * (Math.PI / 180)
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  )
}

/**
 * A true great-circle arc between two points, lifted off the surface.
 *
 * Interpolating the two positions linearly would cut a chord straight through
 * the planet; slerping the unit vectors keeps the path on the sphere, which is
 * also the path a ship or aircraft actually takes. The radius is then scaled by
 * a sine bump so the arc rises over the surface and falls back to it — higher
 * for longer routes, so a transpacific sailing reads as a bigger journey than a
 * feeder hop without any of them colliding with the globe.
 */
export function greatCircleArc(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  { segments = 48, liftScale = 1 }: { segments?: number; liftScale?: number } = {},
) {
  const start = latLonToVector3(from.lat, from.lon, 1)
  const end = latLonToVector3(to.lat, to.lon, 1)

  const angle = start.angleTo(end)
  // Long hauls arch higher; a 200km feeder stays almost flat against the globe.
  const lift = Math.min(0.42, 0.045 + (angle / Math.PI) * 0.34) * liftScale

  const sinAngle = Math.sin(angle)
  const points: THREE.Vector3[] = []

  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments
    const point = new THREE.Vector3()

    if (angle < 1e-6) {
      point.copy(start)
    } else {
      // Spherical interpolation rather than a normalised lerp, which would
      // bunch points toward the endpoints on long arcs and make the dash
      // animation visibly change speed mid-ocean.
      const a = Math.sin((1 - t) * angle) / sinAngle
      const b = Math.sin(t * angle) / sinAngle
      point.set(start.x * a + end.x * b, start.y * a + end.y * b, start.z * a + end.z * b)
    }

    points.push(point.multiplyScalar(GLOBE_RADIUS * (1 + lift * Math.sin(Math.PI * t))))
  }

  return points
}

/** The graticule: latitude rings and meridians, as line-segment point arrays. */
export function graticule({
  latSteps = 6,
  lonSteps = 12,
  resolution = 72,
}: { latSteps?: number; lonSteps?: number; resolution?: number } = {}) {
  const lines: THREE.Vector3[][] = []
  const radius = GLOBE_RADIUS * 1.001

  for (let index = 1; index < latSteps; index += 1) {
    const lat = -90 + (180 / latSteps) * index
    const ring: THREE.Vector3[] = []
    for (let step = 0; step <= resolution; step += 1) {
      ring.push(latLonToVector3(lat, -180 + (360 / resolution) * step, radius))
    }
    lines.push(ring)
  }

  for (let index = 0; index < lonSteps; index += 1) {
    const lon = -180 + (360 / lonSteps) * index
    const meridian: THREE.Vector3[] = []
    for (let step = 0; step <= resolution; step += 1) {
      meridian.push(latLonToVector3(-90 + (180 / resolution) * step, lon, radius))
    }
    lines.push(meridian)
  }

  return lines
}

/**
 * The camera position that brings a point on the globe to face the viewer,
 * used when a hub is selected from a list rather than clicked on the sphere.
 */
export function cameraPositionFor(lat: number, lon: number, distance = 5.4) {
  return latLonToVector3(lat, lon, distance)
}
