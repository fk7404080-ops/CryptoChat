import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Play } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from './BrandMark';

const INTRO_VIDEO_SRC_LANDSCAPE =
  '/assets/aistudio/CryptoChat___premium_phone_animation_and_typography_5cc5ac2c.mp4';
// Portrait cut for phones so the phone mockup is not cropped by object-cover.
const INTRO_VIDEO_SRC_PORTRAIT = '/assets/aistudio/CryptoChat_mobile_portrait.mp4';
const PORTRAIT_QUERY = '(max-width: 767px), (orientation: portrait) and (max-width: 1024px)';

function pickIntroVideoSrc(): string {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return INTRO_VIDEO_SRC_LANDSCAPE;
  }
  return window.matchMedia(PORTRAIT_QUERY).matches
    ? INTRO_VIDEO_SRC_PORTRAIT
    : INTRO_VIDEO_SRC_LANDSCAPE;
}
const INTRO_STORAGE_KEY = 'cc_intro_completed';
const INTRO_SESSION_KEY = 'cc_intro_seen';
const MIN_LOADING_MS = 550;
const AUTH_INIT_FAILSAFE_MS = 4000;

let introCompletedInMemory = false;

function hasCompletedIntro(): boolean {
  if (introCompletedInMemory) return true;
  try {
    if (window.localStorage.getItem(INTRO_STORAGE_KEY) === '1') {
      introCompletedInMemory = true;
      return true;
    }
  } catch {
    // Ignore restricted localStorage access
  }
  try {
    if (window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1') {
      introCompletedInMemory = true;
      return true;
    }
  } catch {
    // Ignore restricted sessionStorage access
  }
  return false;
}

function markIntroCompleted(): void {
  introCompletedInMemory = true;
  try {
    window.localStorage.setItem(INTRO_STORAGE_KEY, '1');
  } catch {
    // Ignore private mode / storage quota restrictions
  }
  try {
    window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore private mode / storage restrictions
  }
}

function isIntroEntryPath(pathname: string): boolean {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return normalized === '/' || normalized === '/login' || normalized === '/register';
}

type IntroPhase = 'video' | 'loading' | 'done';

export const Intro: React.FC = () => {
  const { authInitializing, user, route, navigate } = useApp();

  const [phase, setPhase] = useState<IntroPhase>(() => {
    if (typeof window === 'undefined') return 'done';
    if (hasCompletedIntro()) return 'done';
    return isIntroEntryPath(window.location.pathname) ? 'video' : 'done';
  });
  const [videoReady, setVideoReady] = useState(false);
  const [videoSrc] = useState<string>(() => pickIntroVideoSrc());
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [exiting, setExiting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const loadingStartRef = useRef<number>(0);
  const transitionedRef = useRef(false);
  const completingRef = useRef(false);
  const routeRef = useRef(route);
  routeRef.current = route;

  const stopAndReleaseVideo = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.pause();
      el.currentTime = 0;
      el.removeAttribute('src');
      el.load();
    } catch {
      // Ignore cleanup errors on already-detached nodes
    }
  }, []);

  const handleSkipIntro = useCallback(() => {
    if (transitionedRef.current) return;
    transitionedRef.current = true;
    stopAndReleaseVideo();
    markIntroCompleted();
    loadingStartRef.current = Date.now();
    setPhase('loading');
  }, [stopAndReleaseVideo]);

  // Lock background scroll while intro or loading screen is visible
  useEffect(() => {
    if (phase === 'done') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [phase]);

  // Ensure muted autoplay starts smoothly and releases cleanly on unmount
  useEffect(() => {
    if (phase !== 'video') return;
    const el = videoRef.current;
    if (!el) return;

    // Reinforce muted + inline attributes synchronously for iOS Safari / Chrome policies
    el.defaultMuted = true;
    el.muted = true;
    el.playsInline = true;

    let cancelled = false;
    const attemptPlay = async () => {
      try {
        await el.play();
        if (!cancelled) {
          setAutoplayBlocked(false);
        }
      } catch {
        if (!cancelled) {
          setAutoplayBlocked(true);
        }
      }
    };

    void attemptPlay();

    return () => {
      cancelled = true;
      stopAndReleaseVideo();
    };
  }, [phase, stopAndReleaseVideo]);

  // Keyboard accessibility: allow Escape to skip intro cleanly
  useEffect(() => {
    if (phase !== 'video') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleSkipIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleSkipIntro]);

  // Loading phase: wait until app auth initialization completes (with smooth brief transition)
  useEffect(() => {
    if (phase !== 'loading' || completingRef.current) return;

    let cancelled = false;
    let delayTimer: ReturnType<typeof setTimeout> | null = null;

    const completeLoading = () => {
      if (cancelled || completingRef.current) return;
      completingRef.current = true;
      const currentRoute = routeRef.current;
      if (!user) {
        if (currentRoute !== '/login') {
          navigate('/login', { replace: true });
        }
      } else if (currentRoute === '/' || currentRoute === '/login' || currentRoute === '/register') {
        navigate('/dashboard', { replace: true });
      }
      setExiting(true);
      setTimeout(() => {
        setPhase('done');
      }, 240);
    };

    const elapsed = Date.now() - loadingStartRef.current;
    const remainingMin = Math.max(0, MIN_LOADING_MS - elapsed);

    delayTimer = setTimeout(completeLoading, authInitializing ? AUTH_INIT_FAILSAFE_MS : remainingMin);

    return () => {
      cancelled = true;
      if (delayTimer) clearTimeout(delayTimer);
    };
  }, [phase, authInitializing, user, navigate]);

  const handleManualPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    void el
      .play()
      .then(() => setAutoplayBlocked(false))
      .catch(() => {});
  };

  if (phase === 'done') {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={phase === 'video' ? 'CryptoChat welcome intro' : 'Loading CryptoChat'}
      className={`fixed inset-0 z-[100] h-dvh w-screen overflow-hidden bg-[#050a18] transition-opacity duration-300 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {phase === 'video' && (
        <div className="relative h-full w-full overflow-hidden">
          {/* Subtle branded backdrop while initial video frame decodes */}
          {!videoReady && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#050a18]">
              <BrandMark className="h-12 w-12 animate-pulse opacity-80" />
            </div>
          )}

          <video
            ref={videoRef}
            src={videoSrc}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            disablePictureInPicture
            controls={false}
            controlsList="nodownload noplaybackrate"
            aria-label="CryptoChat introductory showcase"
            onCanPlay={() => setVideoReady(true)}
            onPlaying={() => {
              setVideoReady(true);
              setAutoplayBlocked(false);
            }}
            onError={handleSkipIntro}
            className="pointer-events-none block h-full w-full select-none object-cover object-center"
          />

          {/* Subtle top gradient so Skip Intro remains crisp across bright or dark frames */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#050a18]/55 via-[#050a18]/20 to-transparent"
          />

          {/* Fallback tap-to-play pill if a mobile browser strictly blocks muted autoplay */}
          {autoplayBlocked && (
            <button
              type="button"
              onClick={handleManualPlay}
              className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#0d1424]/80 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md shadow-xl transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Play className="h-4 w-4 fill-current text-blue-400" />
              <span>Play Intro</span>
            </button>
          )}

          {/* Skip Intro button in top-right corner */}
          <button
            type="button"
            onClick={handleSkipIntro}
            className="group absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] sm:top-[max(1.5rem,env(safe-area-inset-top))] sm:right-[max(1.5rem,env(safe-area-inset-right))] z-30 inline-flex h-11 items-center gap-2 rounded-full border border-white/25 bg-[#0d1424]/75 px-4 sm:px-5 text-xs sm:text-sm font-semibold tracking-tight text-white backdrop-blur-md shadow-[0_10px_30px_rgba(2,6,23,0.55)] transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400/75 hover:bg-blue-600/85 hover:shadow-[0_14px_34px_rgba(37,99,235,0.45)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <span>Skip Intro</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </button>
        </div>
      )}

      {phase === 'loading' && (
        <div className="relative flex h-full w-full flex-col items-center justify-center px-6 py-[env(safe-area-inset-top)] text-center bg-[radial-gradient(ellipse_at_top,_#122347_0%,_#070b16_62%,_#050811_100%)] animate-[cc-fade-in_240ms_ease-out]">
          <div className="relative flex h-16 w-16 items-center justify-center sm:h-20 sm:w-20 lg:h-24 lg:w-24">
            {/* Ambient radial glow */}
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-blue-500/20 blur-xl"
            />
            {/* Orbital spinner ring */}
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full border-2 border-blue-500/20 border-t-blue-400 border-r-blue-500/60 animate-spin"
            />
            <BrandMark className="relative h-8 w-8 sm:h-10 sm:w-10 lg:h-12 lg:w-12 drop-shadow-[0_4px_16px_rgba(37,99,235,0.45)]" />
          </div>

          <p className="mt-5 font-display text-xl font-bold tracking-tight text-white sm:mt-6 sm:text-2xl lg:text-3xl">
            CryptoChat
          </p>
          <p className="mt-1.5 max-w-xs text-xs text-blue-200/80 sm:text-sm lg:text-base">
            Initializing your private workspace…
          </p>

          {/* Indeterminate progress indicator */}
          <div
            aria-hidden="true"
            className="mt-6 h-1 w-36 overflow-hidden rounded-full bg-white/10 sm:w-44 lg:w-56"
          >
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-blue-500 via-sky-400 to-blue-500 animate-[cc-loading-slide_1.15s_ease-in-out_infinite]" />
          </div>
        </div>
      )}
    </div>
  );
};
