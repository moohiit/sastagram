import { Component, Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import PropTypes from 'prop-types';

/**
 * Loads the 3D scene only where the browser can draw it, as its own download
 * after the page, and holds it still while it is off screen or when the
 * system asks for reduced motion. Otherwise (no WebGL, an error, still
 * loading) it shows the flat picture below.
 */

const FeedScene = lazy(() => import('./FeedScene'));

let webglSupport = null;
function detectWebGL() {
  if (webglSupport !== null) return webglSupport;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    webglSupport = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}
const noSubscription = () => () => {};

const REDUCED = '(prefers-reduced-motion: reduce)';
const subscribeReduced = (onChange) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const prefersReducedMotion = () => window.matchMedia(REDUCED).matches;

/** The same idea, flat: three cards and a heart. */
function Still() {
  return (
    <div className='absolute inset-0 grid place-items-center' aria-hidden>
      <svg viewBox='0 0 300 300' className='h-[82%] w-[82%]' fill='none'>
        <defs>
          <linearGradient id='sg-photo' x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0%' stopColor='#ffb36b' />
            <stop offset='55%' stopColor='#ff6f91' />
            <stop offset='100%' stopColor='#845ec2' />
          </linearGradient>
        </defs>
        <rect x='22' y='78' width='96' height='126' rx='8' fill='#fff' transform='rotate(-14 70 141)' opacity='0.9' />
        <rect x='182' y='78' width='96' height='126' rx='8' fill='#fff' transform='rotate(14 230 141)' opacity='0.9' />
        <rect x='96' y='64' width='108' height='142' rx='9' fill='#fff' />
        <rect x='104' y='84' width='92' height='92' rx='3' fill='url(#sg-photo)' />
        <circle cx='112' cy='73' r='5' stroke='#cc2366' strokeWidth='3' />
        <path d='M150 252 c-4 -4 -26 -18 -26 -32 a13 13 0 0 1 26 -6 a13 13 0 0 1 26 6 c0 14 -22 28 -26 32z' fill='#dc2743' />
      </svg>
    </div>
  );
}

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Still /> : this.props.children;
  }
}

Boundary.propTypes = {
  children: PropTypes.node,
};

export default function Hero3D({ className = '' }) {
  const box = useRef(null);
  const [inView, setInView] = useState(true);
  const webgl = useSyncExternalStore(noSubscription, detectWebGL, () => null);
  const reduced = useSyncExternalStore(subscribeReduced, prefersReducedMotion, () => false);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
      rootMargin: '80px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className={`relative ${className}`} aria-hidden>
      <div className='pointer-events-none absolute inset-[16%] rounded-full bg-pink-400/20 blur-3xl dark:bg-fuchsia-500/20' />
      {webgl ? (
        <Boundary>
          <Suspense fallback={<Still />}>
            <FeedScene animate={inView && !reduced} />
          </Suspense>
        </Boundary>
      ) : (
        <Still />
      )}
    </div>
  );
}

Hero3D.propTypes = {
  className: PropTypes.string,
};
