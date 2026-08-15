import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { GLOBE_RADIUS, graticule, greatCircleArc, latLonToVector3 } from './geo'
import { MODE_COLOR } from '../../lib/format'
import type { GlobeArc, GlobeMarker } from './types'

/**
 * The scene inside the canvas.
 *
 * Everything expensive is memoised on the data, and every per-frame update
 * writes straight to a three.js object rather than through React state — a
 * setState in useFrame would re-render the tree sixty times a second and drop
 * the frame rate through the floor.
 */
export function GlobeScene({
  markers,
  arcs,
  highlight,
  selected,
  onSelect,
  autoRotate,
  focus,
  reducedMotion,
}: {
  markers: GlobeMarker[]
  arcs: GlobeArc[]
  highlight: GlobeArc[]
  selected: string | null
  onSelect?: (code: string) => void
  autoRotate: boolean
  focus: { lat: number; lon: number } | null
  reducedMotion: boolean
}) {
  const controls = useRef<OrbitControlsImpl>(null)
  const world = useRef<THREE.Group>(null)

  // Bring a hub to face the viewer when it is picked from a list rather than
  // clicked on the sphere.
  useEffect(() => {
    if (!focus || !controls.current) return
    const target = latLonToVector3(focus.lat, focus.lon, 5.6)
    const camera = controls.current.object
    const start = camera.position.clone()
    const startedAt = performance.now()
    const duration = reducedMotion ? 0 : 750

    let frame = 0
    const step = () => {
      const elapsed = performance.now() - startedAt
      const t = duration === 0 ? 1 : Math.min(1, elapsed / duration)
      const eased = 1 - (1 - t) ** 3
      camera.position.lerpVectors(start, target, eased)
      controls.current?.update()
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [focus, reducedMotion])

  useFrame((_, delta) => {
    if (world.current && autoRotate && !reducedMotion) {
      world.current.rotation.y += delta * 0.045
    }
  })

  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 3, 5]} intensity={1.1} color="#9fd8ff" />
      <directionalLight position={[-5, -2, -4]} intensity={0.35} color="#6d8cff" />

      <Starfield />

      <group ref={world}>
        <Sphere />
        <Graticule />
        <Arcs arcs={arcs} dim={highlight.length > 0} reducedMotion={reducedMotion} />
        <Arcs arcs={highlight} highlighted reducedMotion={reducedMotion} />
        <Markers markers={markers} selected={selected} onSelect={onSelect} reducedMotion={reducedMotion} />
      </group>

      <OrbitControls
        ref={controls}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.45}
        minDistance={3.1}
        maxDistance={9}
      />
    </>
  )
}

/* --- the planet --------------------------------------------------------- */

function Sphere() {
  return (
    <>
      {/* Body: dark, slightly translucent, so arcs on the far side read faintly. */}
      <mesh>
        <sphereGeometry args={[GLOBE_RADIUS, 64, 64]} />
        <meshStandardMaterial
          color="#0a1024"
          roughness={0.85}
          metalness={0.15}
          transparent
          opacity={0.94}
        />
      </mesh>

      {/* Atmosphere: a back-faced shell with a fresnel falloff. Cheaper and
          crisper than a bloom pass, and it survives on integrated graphics. */}
      <mesh scale={1.14}>
        <sphereGeometry args={[GLOBE_RADIUS, 48, 48]} />
        <shaderMaterial
          side={THREE.BackSide}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          uniforms={useMemo(
            () => ({ uColor: { value: new THREE.Color('#38e5d4') } }),
            [],
          )}
          vertexShader={`
            varying vec3 vNormal;
            void main() {
              vNormal = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform vec3 uColor;
            varying vec3 vNormal;
            void main() {
              float rim = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0);
              gl_FragColor = vec4(uColor, clamp(rim, 0.0, 1.0) * 0.55);
            }
          `}
        />
      </mesh>
    </>
  )
}

function Graticule() {
  const lines = useMemo(() => graticule(), [])
  return (
    <group>
      {lines.map((points, index) => (
        <Line
          key={index}
          points={points}
          color="#2a3350"
          lineWidth={0.6}
          transparent
          opacity={0.5}
        />
      ))}
    </group>
  )
}

function Starfield() {
  const geometry = useMemo(() => {
    const count = 900
    const positions = new Float32Array(count * 3)
    // A fixed seed would be overkill; stars have no meaning, only presence.
    for (let index = 0; index < count; index += 1) {
      const radius = 26 + Math.random() * 30
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta)
      positions[index * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta)
      positions[index * 3 + 2] = radius * Math.cos(phi)
    }
    const buffer = new THREE.BufferGeometry()
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return buffer
  }, [])

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <points geometry={geometry}>
      <pointsMaterial size={0.09} color="#8ea3d8" sizeAttenuation transparent opacity={0.55} />
    </points>
  )
}

/* --- arcs --------------------------------------------------------------- */

function Arcs({
  arcs,
  highlighted = false,
  dim = false,
  reducedMotion,
}: {
  arcs: GlobeArc[]
  highlighted?: boolean
  dim?: boolean
  reducedMotion: boolean
}) {
  const curves = useMemo(
    () =>
      arcs.map((arc) => ({
        ...arc,
        points: greatCircleArc(arc.from, arc.to, {
          segments: highlighted ? 64 : 36,
          liftScale: highlighted ? 1.12 : 1,
        }),
      })),
    [arcs, highlighted],
  )

  return (
    <group>
      {curves.map((arc) => (
        <Line
          key={arc.id}
          points={arc.points}
          color={arc.color ?? MODE_COLOR[arc.mode]}
          lineWidth={highlighted ? 2.4 : 0.9}
          transparent
          opacity={highlighted ? 0.95 : dim ? 0.12 : 0.34}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      ))}
      {/* Travellers only on highlighted routes. Animating a mover along all 400
          network arcs would look like static and cost a lot of frames. */}
      {highlighted &&
        !reducedMotion &&
        curves.map((arc, index) => (
          <Traveller
            key={`${arc.id}-traveller`}
            points={arc.points}
            color={arc.color ?? MODE_COLOR[arc.mode]}
            offset={index * 0.22}
          />
        ))}
    </group>
  )
}

/** A pulse of light running the length of an arc, in the direction of travel. */
function Traveller({
  points,
  color,
  offset,
}: {
  points: THREE.Vector3[]
  color: string
  offset: number
}) {
  const mesh = useRef<THREE.Mesh>(null)
  const progress = useRef(offset % 1)

  useFrame((_, delta) => {
    if (!mesh.current) return
    progress.current = (progress.current + delta * 0.22) % 1
    const index = Math.min(points.length - 1, Math.floor(progress.current * (points.length - 1)))
    mesh.current.position.copy(points[index])
  })

  return (
    <mesh ref={mesh}>
      <sphereGeometry args={[0.028, 10, 10]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  )
}

/* --- hub markers -------------------------------------------------------- */

function Markers({
  markers,
  selected,
  onSelect,
  reducedMotion,
}: {
  markers: GlobeMarker[]
  selected: string | null
  onSelect?: (code: string) => void
  reducedMotion: boolean
}) {
  return (
    <group>
      {markers.map((marker) => (
        <Marker
          key={marker.code}
          marker={marker}
          selected={marker.code === selected}
          onSelect={onSelect}
          reducedMotion={reducedMotion}
        />
      ))}
    </group>
  )
}

function Marker({
  marker,
  selected,
  onSelect,
  reducedMotion,
}: {
  marker: GlobeMarker
  selected: boolean
  onSelect?: (code: string) => void
  reducedMotion: boolean
}) {
  const position = useMemo(
    () => latLonToVector3(marker.lat, marker.lon, GLOBE_RADIUS * 1.008),
    [marker.lat, marker.lon],
  )
  const halo = useRef<THREE.Mesh>(null)

  // Disrupted hubs pulse. It is the one piece of motion on the globe that
  // carries information rather than decoration, so nothing else competes with it.
  useFrame(({ clock }) => {
    if (!halo.current || reducedMotion) return
    const t = clock.getElapsedTime()
    const pulse = 1 + Math.sin(t * 2.2 + marker.lon) * 0.32
    halo.current.scale.setScalar(pulse)
    ;(halo.current.material as THREE.MeshBasicMaterial).opacity = 0.42 - (pulse - 1) * 0.5
  })

  const size = selected ? 0.05 : marker.alert ? 0.038 : 0.026

  return (
    <group position={position}>
      <mesh
        onClick={(event) => {
          event.stopPropagation()
          onSelect?.(marker.code)
        }}
        onPointerOver={(event) => {
          event.stopPropagation()
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto'
        }}
      >
        <sphereGeometry args={[size, 12, 12]} />
        <meshBasicMaterial color={marker.color} toneMapped={false} />
      </mesh>

      {(marker.alert || selected) && (
        <mesh ref={halo}>
          <sphereGeometry args={[size * 2.4, 14, 14]} />
          <meshBasicMaterial
            color={marker.color}
            transparent
            opacity={0.4}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
    </group>
  )
}
