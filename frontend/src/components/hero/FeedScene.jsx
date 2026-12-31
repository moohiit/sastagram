/* eslint-disable react/no-unknown-property -- three.js props (React Three Fiber) */
import { useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * SastaGram's 3D welcome: three photo cards fanned out like a feed, with
 * hearts drifting up past them, a story ring and a chat bubble. Decoration
 * only, drawn with React Three Fiber and three.js. The "photos" are painted
 * on a canvas here, so nothing is downloaded. Loaded only in the browser,
 * after the page (see Hero3D.jsx).
 */

// The sunset gradient of the logo (index.css, .ig-gradient)
const ORANGE = '#f09433';
const RED = '#dc2743';
const PINK = '#cc2366';
const MAGENTA = '#bc1888';
const PURPLE = '#6228d7';
const START_AT = 1.5;

/** A small painted "photo": a sky, a sun and hills, in one of three moods. */
function paintPhoto(kind) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  const skies = {
    sunset: ['#ffb36b', '#ff6f91', '#845ec2'],
    ocean: ['#a0e9ff', '#4fb3ff', '#2a5bd7'],
    forest: ['#ffe29f', '#a8e063', '#2f9e6b'],
  };
  const [top, mid, bottom] = skies[kind];
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, top);
  sky.addColorStop(0.55, mid);
  sky.addColorStop(1, bottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // the sun
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(kind === 'ocean' ? 70 : 180, 90, 34, 0, Math.PI * 2);
  ctx.fill();
  // two hills (or waves)
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.quadraticCurveTo(70, 150, 150, 200);
  ctx.quadraticCurveTo(210, 235, w, 170);
  ctx.lineTo(w, h);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.moveTo(0, 220);
  ctx.quadraticCurveTo(120, 180, w, 240);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A post card: white rounded card, a header with an avatar dot, the photo, a like row. */
function PhotoCard({ kind, accent }) {
  const card = useMemo(() => new RoundedBoxGeometry(1.5, 1.95, 0.06, 4, 0.08), []);
  const photo = useMemo(() => paintPhoto(kind), [kind]);
  useEffect(
    () => () => {
      card.dispose();
      photo.dispose();
    },
    [card, photo],
  );
  return (
    <group>
      <mesh geometry={card}>
        <meshStandardMaterial color="#ffffff" roughness={0.5} />
      </mesh>
      {/* header: avatar ring and a name bar */}
      <mesh position={[-0.55, 0.78, 0.035]}>
        <ringGeometry args={[0.07, 0.1, 32]} />
        <meshBasicMaterial color={accent} />
      </mesh>
      <mesh position={[-0.2, 0.78, 0.035]}>
        <planeGeometry args={[0.45, 0.06]} />
        <meshBasicMaterial color="#d4d4d8" />
      </mesh>
      {/* the photo */}
      <mesh position={[0, 0.02, 0.035]}>
        <planeGeometry args={[1.36, 1.3]} />
        <meshBasicMaterial map={photo} toneMapped={false} />
      </mesh>
      {/* like row */}
      <mesh position={[-0.55, -0.8, 0.035]}>
        <circleGeometry args={[0.06, 24]} />
        <meshBasicMaterial color={RED} />
      </mesh>
      <mesh position={[-0.15, -0.8, 0.035]}>
        <planeGeometry args={[0.5, 0.05]} />
        <meshBasicMaterial color="#e4e4e7" />
      </mesh>
    </group>
  );
}

PhotoCard.propTypes = {
  kind: PropTypes.oneOf(['ocean', 'sunset', 'forest']).isRequired,
  accent: PropTypes.string.isRequired,
};

/** A heart, extruded from a curve. */
function useHeartGeometry() {
  const geometry = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.3);
    s.bezierCurveTo(-0.05, -0.25, -0.38, -0.02, -0.38, 0.14);
    s.bezierCurveTo(-0.38, 0.33, -0.18, 0.4, 0, 0.24);
    s.bezierCurveTo(0.18, 0.4, 0.38, 0.33, 0.38, 0.14);
    s.bezierCurveTo(0.38, -0.02, 0.05, -0.25, 0, -0.3);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 3,
    });
    g.center();
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

const CARDS = [
  { kind: 'ocean', accent: PURPLE, x: -1.25, z: -0.6, rot: 0.32 },
  { kind: 'sunset', accent: PINK, x: 0, z: 0, rot: 0 },
  { kind: 'forest', accent: ORANGE, x: 1.25, z: -0.6, rot: -0.32 },
];

const HEARTS = [
  { x: -1.9, speed: 0.32, phase: 0.0, size: 0.55, color: RED },
  { x: 1.8, speed: 0.27, phase: 0.45, size: 0.42, color: PINK },
  { x: -0.7, speed: 0.35, phase: 0.7, size: 0.34, color: MAGENTA },
  { x: 0.9, speed: 0.3, phase: 0.2, size: 0.3, color: RED },
];

function pose(t, parts) {
  parts.cards.forEach((card, i) => {
    if (!card) return;
    const c = CARDS[i];
    card.position.set(c.x, Math.sin(t * 0.9 + i * 1.3) * 0.08, c.z);
    card.rotation.set(Math.sin(t * 0.5 + i) * 0.04, c.rot + Math.sin(t * 0.4 + i) * 0.05, -c.rot * 0.15);
  });
  parts.hearts.forEach((heart, i) => {
    if (!heart) return;
    const h = HEARTS[i];
    // rise from below the cards to above them, then start again
    const k = (t * h.speed + h.phase) % 1;
    heart.position.set(h.x + Math.sin(k * Math.PI * 2) * 0.15, -1.6 + k * 3.4, 0.7);
    const grow = Math.min(1, k * 5) * Math.min(1, (1 - k) * 5);
    heart.scale.setScalar(h.size * (0.6 + 0.4 * grow));
    heart.rotation.y = Math.sin(t + i) * 0.5;
  });
  if (parts.ring) {
    parts.ring.rotation.z = t * 0.6;
    parts.ring.position.y = 1.35 + Math.sin(t * 1.1) * 0.06;
  }
  if (parts.bubble) {
    parts.bubble.position.y = -1.05 + Math.sin(t * 1.3 + 1) * 0.07;
    parts.bubble.rotation.z = Math.sin(t * 0.8) * 0.08;
  }
}

function Scene({ animate }) {
  const root = useRef(null);
  const cards = useRef([]);
  const hearts = useRef([]);
  const ring = useRef(null);
  const bubble = useRef(null);
  const heart = useHeartGeometry();
  const bubbleBody = useMemo(() => new RoundedBoxGeometry(0.9, 0.55, 0.16, 4, 0.2), []);
  useEffect(() => () => bubbleBody.dispose(), [bubbleBody]);
  const invalidate = useThree((s) => s.invalidate);
  const parts = () => ({
    cards: cards.current,
    hearts: hearts.current,
    ring: ring.current,
    bubble: bubble.current,
  });

  useEffect(() => {
    pose(START_AT, parts());
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((state, delta) => {
    if (animate) pose(state.clock.elapsedTime + START_AT, parts());
    const group = root.current;
    if (group) {
      const ease = 1 - Math.exp(-delta * 3);
      const ty = animate ? state.pointer.x * 0.3 : 0;
      const tx = animate ? -state.pointer.y * 0.15 : 0;
      group.rotation.y += (ty - group.rotation.y) * ease;
      group.rotation.x += (tx - group.rotation.x) * ease;
    }
  });

  return (
    <group ref={root}>
      <hemisphereLight args={['#fff4f8', '#3b0d3a', 0.9]} />
      <directionalLight position={[2, 4, 5]} intensity={1.4} />
      <pointLight position={[-3, -1, 3]} intensity={18} color={MAGENTA} />

      {CARDS.map((c, i) => (
        <group key={c.kind} ref={(el) => (cards.current[i] = el)}>
          <PhotoCard kind={c.kind} accent={c.accent} />
        </group>
      ))}

      {HEARTS.map((h, i) => (
        <mesh key={i} ref={(el) => (hearts.current[i] = el)} geometry={heart}>
          <meshPhysicalMaterial color={h.color} roughness={0.25} clearcoat={1} clearcoatRoughness={0.1} />
        </mesh>
      ))}

      {/* A story ring above the middle card */}
      <mesh ref={ring} position={[0, 1.35, 0.3]}>
        <torusGeometry args={[0.28, 0.06, 16, 64]} />
        <meshStandardMaterial color={PINK} roughness={0.3} metalness={0.1} />
      </mesh>

      {/* A chat bubble with three dots, bottom right */}
      <group ref={bubble} position={[1.45, -1.05, 0.6]}>
        <mesh geometry={bubbleBody}>
          <meshPhysicalMaterial color={PURPLE} roughness={0.3} clearcoat={0.8} />
        </mesh>
        <mesh position={[-0.32, -0.3, 0]} rotation={[0, 0, Math.PI * 0.75]}>
          <coneGeometry args={[0.1, 0.22, 3]} />
          <meshPhysicalMaterial color={PURPLE} roughness={0.3} clearcoat={0.8} />
        </mesh>
        {[-0.2, 0, 0.2].map((x) => (
          <mesh key={x} position={[x, 0, 0.09]}>
            <sphereGeometry args={[0.055, 16, 16]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

Scene.propTypes = {
  animate: PropTypes.bool,
};

/** Move the camera back on square or tall boxes so everything stays in frame. */
function Rig() {
  const camera = useThree((s) => s.camera);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    camera.position.set(0, 0.1, aspect < 0.9 ? 10 : aspect < 1.3 ? 8.4 : 7.2);
    camera.lookAt(0, 0, 0);
  }, [camera, aspect]);
  return null;
}

export default function FeedScene({ animate }) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: 38, near: 0.1, far: 60, position: [0, 0.1, 8] }}
      gl={{ antialias: true, alpha: true }}
      frameloop={animate ? 'always' : 'demand'}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Rig />
      <Scene animate={animate} />
    </Canvas>
  );
}

FeedScene.propTypes = {
  animate: PropTypes.bool,
};
