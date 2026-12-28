import React, { useEffect, useRef, useState } from 'react';
import { makeLiquid } from '../lib/liquid';
import { BrandMark } from './BrandMark';

const LENGTH = 7.8;
const SEEN = 'cc_intro_seen';
const LINES = '● ● ●\n~ $ cryptochat start\n✓ opening secure space\n✓ loading contacts\n✓ syncing chats\n➜ ready';
const ROWS = [['NR', 'Nadia Rahman', 'See you then!'], ['PG', 'Project Group', 'Slides are ready'], ['SA', 'Sara Ahmed', 'Thanks! 🙌']];

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const bump = (x: number) => Math.sin(clamp(x) * Math.PI);

/** Synthesised sound, so no audio files are needed. `from` is the intro time already passed. */
export function playScore(ctx: BaseAudioContext, from = 0) {
  const tone = (at: number, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine') => {
    if (at < from) return;
    const start = ctx.currentTime + at - from;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(vol, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur);
  };
  tone(0.02, 55, 110, 1.2, 0.3);                                      // rise
  for (let t = 0.7; t < 2.4; t += 0.07) tone(t, 1900, 1400, 0.03, 0.04, 'square'); // typing
  tone(2.6, 620, 90, 0.8, 0.22, 'triangle');                          // melt
  tone(3.45, 880, 880, 0.35, 0.14);                                   // lock
  tone(4.15, 90, 520, 0.9, 0.2, 'triangle');                          // stretch
  [5.45, 5.75, 6.05].forEach((t, i) => tone(t, 660 + i * 165, 660 + i * 165, 0.25, 0.12)); // messages
  [261.6, 329.6, 392, 523.2].forEach((f) => tone(6.4, f, f, 1.3, 0.09)); // final chord
}

const skipByDefault = () => {
  try {
    return sessionStorage.getItem(SEEN) === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

export const Intro: React.FC = () => {
  const [done, setDone] = useState(skipByDefault);
  const [sound, setSound] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const clock = useRef(0);

  const finish = () => {
    try { sessionStorage.setItem(SEEN, '1'); } catch { /* private mode */ }
    setDone(true);
  };

  const toggleSound = () => {
    if (audio.current?.state === 'running') {
      void audio.current.close();
      audio.current = null;
      setSound(false);
      return;
    }
    void audio.current?.close();
    const ctx = new AudioContext();
    audio.current = ctx;
    void ctx.resume().then(() => { playScore(ctx, clock.current); setSound(true); }).catch(() => {});
  };

  useEffect(() => {
    if (done) return;
    const c = canvas.current!;
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    let unit = 1;
    const fit = () => {
      c.width = innerWidth * ratio;
      c.height = innerHeight * ratio;
      unit = Math.min(innerWidth / 620, innerHeight / 1080);
      stage.current!.style.transform = `scale(${unit})`;
    };
    fit();
    addEventListener('resize', fit);
    const draw = makeLiquid(c);
    if (!draw) { finish(); return; }

    // Browsers block autoplay with sound until the visitor interacts, unless already allowed.
    const ctx = new AudioContext();
    audio.current = ctx;
    void ctx.resume().then(() => { if (ctx.state === 'running') { playScore(ctx, clock.current); setSound(true); } }).catch(() => {});

    const el = (name: string) => stage.current!.querySelector<HTMLElement>(`[data-i="${name}"]`)!;
    const render = (t: number) => {
      const a = ease(t / 0.8), b = ease((t - 2.6) / 0.85), m = ease((t - 4.15) / 1);
      const pop = bump((t - 5.05) / 0.45) * 12;
      draw({
        t: t * 1.15,
        w: mix(mix(270, 115, b), 200, m) * a + pop,
        h: mix(mix(270, 115, b), 415, m) * a + pop,
        r: mix(mix(64, 115, b), 72, m),
        wobble: 3 * (1 - clamp((t - 5.1) / 0.4)) + 34 * bump((t - 2.45) / 1.15) + 30 * bump((t - 4) / 1.2),
        dim: 0.72 * clamp((t - 0.55) / 0.3) * (1 - clamp((t - 2.45) / 0.25)),
        unit: unit * ratio,
      });
      el('term').textContent = LINES.slice(0, Math.max(0, Math.floor((t - 0.65) * 62)));
      el('term').style.opacity = String(1 - clamp((t - 2.4) / 0.25));
      const lock = ease((t - 3.35) / 0.35) * (1 - clamp((t - 4.15) / 0.25));
      el('lock').style.opacity = String(lock);
      el('lock').style.transform = `scale(${0.5 + 0.5 * lock})`;
      const screen = ease((t - 5.05) / 0.45);
      el('screen').style.opacity = String(screen);
      el('screen').querySelectorAll<HTMLElement>('[data-row]').forEach((row, i) => {
        const q = ease((t - 5.45 - i * 0.3) / 0.35);
        row.style.opacity = String(q);
        row.style.transform = `translateY(${40 * (1 - q)}px)`;
      });
      ['ring1', 'ring2'].forEach((name, i) => {
        const k = clamp((t - (i ? 5.05 : 3.35)) / 0.9);
        el(name).style.opacity = String((1 - k) * (k > 0 ? 0.55 : 0));
        el(name).style.transform = `scale(${1 + k * 4})`;
      });
      root.current!.style.opacity = String(1 - clamp((t - (LENGTH - 0.45)) / 0.45));
    };

    // `__introT` freezes the intro at a given second (used to record the video).
    const fixed = (window as unknown as { __introT?: number }).__introT;
    let start: number | undefined;
    let frame = 0;
    const loop = (now: number) => {
      start ??= now;
      const override = (window as unknown as { __introT?: number }).__introT;
      clock.current = override ?? (now - start) / 1000;
      render(clock.current);
      if (override === undefined && clock.current >= LENGTH) finish();
      else frame = requestAnimationFrame(loop);
    };
    render(fixed ?? 0);
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', fit);
      void audio.current?.close();
      audio.current = null;
    };
  }, [done]);

  if (done) return null;

  const pill = 'absolute bottom-5 rounded-full border border-slate-200 bg-white/90 px-4 py-2 text-xs font-medium text-slate-600 shadow-sm hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600';

  return (
    <div ref={root} className="fixed inset-0 z-[100] overflow-hidden bg-[#fdfdfe]">
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
      <div ref={stage} aria-hidden="true" className="absolute left-1/2 top-1/2 h-0 w-0 origin-top-left">
        <div data-i="ring1" className="absolute -left-[115px] -top-[115px] h-[230px] w-[230px] rounded-full border-2 border-blue-500 opacity-0" />
        <div data-i="ring2" className="absolute -left-[115px] -top-[115px] h-[230px] w-[230px] rounded-full border-2 border-blue-500 opacity-0" />
        <div data-i="term" className="absolute -left-[235px] -top-[235px] w-[470px] whitespace-pre font-mono text-[25px] leading-[2] text-white" />
        <div data-i="lock" className="absolute -left-[55px] -top-[55px] opacity-0"><BrandMark className="h-[110px] w-[110px]" /></div>
        <div data-i="screen" className="absolute -left-[186px] -top-[401px] h-[802px] w-[372px] overflow-hidden rounded-[58px] bg-[#eef2f7] text-slate-900 opacity-0">
          <div className="absolute left-[126px] top-[13px] h-8 w-[120px] rounded-full bg-black" />
          <div className="flex items-center gap-3 bg-white px-6 pb-5 pt-16 font-display text-[28px] font-extrabold">
            <BrandMark className="h-11 w-11" />CryptoChat
          </div>
          {ROWS.map(([initials, name, text]) => (
            <div key={name} data-row className="mx-4 mt-3.5 flex items-center gap-3.5 rounded-[20px] bg-white p-4">
              <span className="grid h-[52px] w-[52px] place-items-center rounded-2xl bg-blue-600 font-bold text-white">{initials}</span>
              <div><p className="text-xl font-bold">{name}</p><p className="text-base text-slate-500">{text}</p></div>
            </div>
          ))}
        </div>
      </div>
      <button type="button" onClick={toggleSound} aria-pressed={sound} className={`${pill} left-5`}>
        {sound ? '🔊 Sound on' : '🔇 Tap for sound'}
      </button>
      <button type="button" onClick={finish} className={`${pill} right-5`}>Skip intro</button>
    </div>
  );
};
