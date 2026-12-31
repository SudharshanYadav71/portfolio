import { Component, useState, Suspense, useEffect, useCallback, lazy } from 'react';
import { Canvas, useLoader } from '@react-three/fiber';
import { useTexture, PerformanceMonitor } from '@react-three/drei';

import { GALLERY_PROJECTS } from './config/galleryProjects';
import GalleryLine from './components/ui/GalleryLine';
import Preloader from './components/dom/Preloader';
import PaperTransition from './components/dom/PaperTransition';
import { AudioProvider, useAudio } from './context/AudioManager';
import { initAudio } from './utils/audioManager';
import { PerformanceProvider, usePerformance } from './context/PerformanceContext';
import { SceneProvider, useScene } from './context/SceneContext';
import NavigationUI from './components/ui/NavigationUI';
import GlobalOverlay from './components/ui/GlobalOverlay';
import ScreenReaderOverlay from './components/ui/ScreenReaderOverlay';
import { useDocumentMeta } from './hooks/useDocumentMeta';
import useViewport, { CAMERA_BY_CATEGORY } from './hooks/useViewport';
import posthog from 'posthog-js';

// Initialize PostHog only when a key is configured.
const posthogKey = import.meta.env.VITE_POSTHOG_KEY;
if (posthogKey) {
  posthog.init(posthogKey, {
    api_host: import.meta.env.VITE_POSTHOG_HOST,
    person_profiles: 'identified_only',
  });
}

// Lazy load the heavy 3D experience
const Experience = lazy(() => import('./components/canvas/Experience'));

import './styles/main.scss';

import {
  ENTRANCE_TEXTURES, CORRIDOR_TEXTURES, GALLERY_TEXTURES, CONTACT_TEXTURES,
  ABOUT_TEXTURES, CLOUD_TEXTURES, IMAGE_ASSETS, filterTexturesByDevice
} from './config/texturePreloadList';
import { TextureLoader } from 'three';

// Standard Browser-level Image Preloader (for <img> tags)
const preloadBrowserImage = (path) => {
  if (typeof window === 'undefined' || !path) return;
  const img = new Image();
  img.src = path;
};

const scheduleProgressivePreload = (paths, batchSize = 6, intervalMs = 25) => {
  if (!Array.isArray(paths) || paths.length === 0) return;

  const queue = [...new Set(paths)];

  const runBatch = () => {
    const batch = queue.splice(0, batchSize);
    batch.forEach((path) => preloadBrowserImage(path));

    if (queue.length > 0) {
      const next = window.requestIdleCallback
        ? () => window.requestIdleCallback(runBatch)
        : () => setTimeout(runBatch, intervalMs);

      next();
    }
  };

  if (window.requestIdleCallback) {
    window.requestIdleCallback(runBatch);
  } else {
    setTimeout(runBatch, intervalMs);
  }
};

const isMobileDevice = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
const isWeakCPU = typeof navigator.hardwareConcurrency !== 'undefined' && navigator.hardwareConcurrency <= 4;
const isLowRAM = typeof navigator.deviceMemory !== 'undefined' && navigator.deviceMemory <= 4;
const isLowEnd = isMobileDevice || isWeakCPU || isLowRAM || (typeof window !== 'undefined' && window.innerWidth < 450);

// Refined check for "hover capability" (non-touch devices should have hover: hover)
// Laptops with touch screens (which also have a mouse/trackpad) will return true here.
const supportsHover = typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;

// Trigger Three.js preloads at module level (as standard for Drei)
const preloadThreeTextures = (paths, mode = 'useTexture') => {
  if (!Array.isArray(paths) || paths.length === 0) return;

  const queue = [...new Set(paths)];
  const processChunk = () => {
    const chunk = queue.splice(0, 4);
    chunk.forEach((path) => {
      if (mode === 'loader') useLoader.preload(TextureLoader, path);
      else useTexture.preload(path);
    });

    if (queue.length > 0) {
      const next = window.requestIdleCallback ? () => window.requestIdleCallback(processChunk) : () => setTimeout(processChunk, 50);
      next();
    }
  };

  if (typeof window !== 'undefined') {
    if (window.requestIdleCallback) {
      window.requestIdleCallback(processChunk);
    } else {
      setTimeout(processChunk, 50);
    }
  }
};

// Start entrance requests together before Suspense discovers them one at a time.
for (const path of filterTexturesByDevice(ENTRANCE_TEXTURES, supportsHover)) {
  useTexture.preload(path);
}

// Helper component to handle global audio enable on interaction
const GlobalAudioEnabler = () => {
  const { enableAudio } = useAudio();
  useEffect(() => {
    const handleInteraction = () => enableAudio();
    window.addEventListener('click', handleInteraction, { once: true });
    window.addEventListener('touchstart', handleInteraction, { once: true });
    window.addEventListener('keydown', handleInteraction, { once: true });
    return () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('touchstart', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
    };
  }, [enableAudio]);
  return null;
};

// Bridge component to use hooks inside SceneProvider
// Handles dynamic meta tags + deep link auto-teleport
function DocumentMetaBridge() {
  useDocumentMeta();

  const { initialRoom, deeplinkHandled, markDeepLinkHandled, hasEntered, teleportTo } = useScene();

  // Deep linking: if user lands on e.g. /gallery, auto-teleport after scene loads
  useEffect(() => {
    if (initialRoom && hasEntered && !deeplinkHandled) {
      markDeepLinkHandled();
      // Small delay to let the corridor render first
      setTimeout(() => teleportTo(initialRoom), 300);
    }
  }, [initialRoom, hasEntered, deeplinkHandled, markDeepLinkHandled, teleportTo]);

  return null;
}

// Camera framing for the current device (fov, aspect) is applied inside
// useInfiniteCamera so it survives resize and phone rotation.
function AppContent() {
  const [offerBasic, setOfferBasic] = useState(false);
  const [basic, setBasic] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);

  // Live viewport state (reacts to resize / orientation change)
  const { category } = useViewport();
  const cameraPreset = CAMERA_BY_CATEGORY[category];

  // Use Performance Context
  const { settings, downgradeTier } = usePerformance();

  // Force initialize audio in the background on mount
  useEffect(() => {
    initAudio();
  }, []);

  useEffect(() => {
    if (isLoaded || basic) return;
    const timer = setTimeout(() => setOfferBasic(true), 10000);
    return () => clearTimeout(timer);
  }, [isLoaded, basic]);

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
    preloadThreeTextures(filterTexturesByDevice(CORRIDOR_TEXTURES, supportsHover));
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    scheduleProgressivePreload(filterTexturesByDevice(IMAGE_ASSETS, supportsHover));
    if (!isLowEnd) {
      preloadThreeTextures(filterTexturesByDevice([...GALLERY_TEXTURES, ...CONTACT_TEXTURES], supportsHover));
      preloadThreeTextures(filterTexturesByDevice([...CLOUD_TEXTURES, ...ABOUT_TEXTURES], supportsHover), 'loader');
    }
  }, [isLoaded]);

  if (basic) return <BasicPortfolio />;

  return (
    <AudioProvider>
      <SceneProvider>
        <DocumentMetaBridge />
        <GlobalAudioEnabler />
        <div className="app">
          {/* Full screen 3D Canvas */}
          <div className="canvas-wrapper">
            <Canvas
              camera={{
                position: [0, 0.2, cameraPreset.z],
                fov: cameraPreset.fov,
                near: 0.1,
                far: 150
              }}
              gl={{
                antialias: settings.antialias,
                alpha: false,
                powerPreference: settings.powerPreference,
                localClippingEnabled: true,
                failIfMajorPerformanceCaveat: false,
                preserveDrawingBuffer: false
              }}
              dpr={settings.dpr}
              shadows={settings.shadows}
            >
              <color attach="background" args={['#fafafa']} />
              <fog attach="fog" args={['#fafafa', 15, 50]} />

              {/* Scale performance down if fps drops */}
              <PerformanceMonitor
                onDecline={() => downgradeTier()}
                flipflops={3}
                onFallback={() => downgradeTier()}
              />

              {/* Advanced FPS & Performance Monitor */}
              {/* <Perf position="top-left" minimal={false} /> */}

              <Suspense fallback={null}>
                <Experience
                  isLoaded={isLoaded}
                  onSceneReady={handleSceneReady}
                />
              </Suspense>
            </Canvas>
          </div>

          {/* Navigation UI - Hamburger, Map, Back, Audio */}
          {isLoaded && (
            <>
              <GalleryLine />
              <NavigationUI />
              <GlobalOverlay />
              <PaperTransition />
              <ScreenReaderOverlay />
            </>
          )}

          {offerBasic && !isLoaded && (
            <button className="basic-switch" onClick={() => setBasic(true)}>View without 3D</button>
          )}
          {/* 2D Preloader */}
          <Preloader
            ready={sceneReady}
            onComplete={() => setIsLoaded(true)}
          />
        </div>
      </SceneProvider>
    </AudioProvider>
  );
}

import { AchievementsProvider } from './context/AchievementsContext';

function BasicPortfolio() {
  return (
    <main className="basic-portfolio">
      <article>
        <h1>Gorla Sudharshan</h1>
        <p>Aspiring Data Analyst and Data Engineer</p>
        <p>I study Computer Science and Engineering at CBIT, Proddatur, with a focus on AI and machine learning. I build projects with Python, SQL and Power BI.</p>
        <nav aria-label="Contact">
          <a href="mailto:sudharshanyadav753@gmail.com">Email</a>
          <a href="tel:7386409216">Call</a>
          <a href="https://github.com/SudharshanYadav71">GitHub</a>
          <a href="https://www.linkedin.com/in/sudharshan-gorla-6556ba32b">LinkedIn</a>
        </nav>
        <h2>Projects</h2>
        {GALLERY_PROJECTS.map(project => (
          <section key={project.id}>
            <h3><a href={project.url}>{project.title}</a></h3>
            <p>{project.description}</p>
            {project.techStack.length > 0 && <strong>{project.techStack.join(' · ')}</strong>}
          </section>
        ))}
        <button onClick={() => window.location.reload()}>Retry 3D portfolio</button>
      </article>
    </main>
  );
}

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <BasicPortfolio /> : this.props.children; }
}

export default function App() {
  return (
    <PerformanceProvider>
      <AchievementsProvider>
        <SceneBoundary><AppContent /></SceneBoundary>
      </AchievementsProvider>
    </PerformanceProvider>
  );
}
