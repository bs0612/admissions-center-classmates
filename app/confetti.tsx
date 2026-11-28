"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export const confettiSettings = {
  card: { count: 72, duration: 4300, bursts: [0, .36, .83, 1.39, 2.03, 2.7] },
  section: { count: 144, duration: 4900, bursts: [0, .34, .81, 1.37, 2, 2.65, 3.24] },
  viewport: { count: 640, duration: 3000, bursts: [0, .15, .34, .55, .78, 1.01, 1.26, 1.53] },
};
export type ConfettiScope = keyof typeof confettiSettings;

const colors = [
  ["#298a76", "#8cd4bc"], ["#7b9f35", "#bade7c"], ["#e2a830", "#ffe098"],
  ["#d76455", "#f8a597"], ["#4a88c8", "#9fc6f1"], ["#9261b7", "#c4a1e0"],
] as const;
const launchPoints = [.13, .37, .63, .87];
const overshoot = 14;

export function makeConfetti(scope: ConfettiScope, random = Math.random) {
  const { count, bursts } = confettiSettings[scope];
  const edges = scope === "viewport" ? 4 : 1;
  const acrossCard = scope === "card";
  const streamsPerBurst = Math.ceil(count / bursts.length);
  return Array.from({ length: count }, (_, index) => {
    const burst = index % bursts.length;
    const stream = Math.floor(index / bursts.length);
    const edge = stream % edges;
    const center = launchPoints[(Math.floor(stream / edges) + burst) % launchPoints.length];
    const along = acrossCard ? (stream + .15 + random() * .7) / streamsPerBurst
      : center + (random() - random()) * .085;
    const drift = (random() - .5) * (acrossCard ? Math.min(.09, along, 1 - along) : .39);
    const lateral = acrossCard ? drift : (.5 - along) * .62 + drift;
    const horizontal = edge === 1 || edge === 3;
    return {
      start: bursts[burst] + random() * .14,
      x: horizontal ? Number(edge === 1) : along,
      y: horizontal ? along : Number(edge === 2),
      offsetX: edge === 1 ? overshoot : edge === 3 ? -overshoot : 0,
      offsetY: edge === 0 ? -overshoot : edge === 2 ? overshoot : 0,
      vx: horizontal ? (edge === 1 ? -1 : 1) * (.52 + random() * .5) : lateral,
      vy: edge === 2 ? -1.28 - random() * .6 : horizontal ? -.19 - random() * .45 : .16 + random() * .34,
      gravity: .86 + random() * .39,
      drag: .67 + random() * .72,
      width: 4.5 + random() * 4.5,
      height: 6.5 + random() * 6,
      angle: random() * Math.PI * 2,
      spin: (random() - .5) * 14,
      flip: 6 + random() * 13,
      color: colors[Math.floor(random() * colors.length)],
    };
  });
}

export function confettiPosition(paper: ReturnType<typeof makeConfetti>[number], age: number, width: number, height: number) {
  // Closed form for gravity and drag proportional to velocity. Positive y points down.
  const travel = (1 - Math.exp(-paper.drag * age)) / paper.drag;
  return {
    x: (paper.x + paper.vx * travel) * width + paper.offsetX,
    y: (paper.y + paper.vy * travel + paper.gravity / paper.drag * (age - travel)) * height + paper.offsetY,
  };
}

export function Confetti({ scope }: { scope: ConfettiScope }) {
  const overlay = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const fullScreen = scope === "viewport";

  useEffect(() => {
    const canvas = surface.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    if (fullScreen) overlay.current?.showPopover?.();

    const papers = makeConfetti(scope);
    const end = confettiSettings[scope].duration / 1000;
    let width = 0;
    let height = 0;
    let scale = 1;
    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const started = performance.now();
    let frame: number;
    const draw = (now: number) => {
      context.resetTransform();
      context.clearRect(0, 0, canvas.width, canvas.height);
      const elapsed = (now - started) / 1000;
      if (elapsed >= end) return;

      const opacity = Math.min(1, (end - elapsed) / .38);
      for (const paper of papers) {
        const age = elapsed - paper.start;
        if (age < 0) continue;
        const { x, y } = confettiPosition(paper, age, width, height);
        if (x < -overshoot || x > width + overshoot || y < -overshoot || y > height + overshoot) continue;

        const face = Math.cos(paper.angle + paper.flip * age);
        const angle = paper.angle + paper.spin * (1 - Math.exp(-.34 * age)) / .34;
        const cos = Math.cos(angle) * scale;
        const sin = Math.sin(angle) * scale;
        const tilt = .15 + .85 * Math.abs(face);
        context.setTransform(cos * tilt, sin * tilt, -sin, cos, x * scale, y * scale);
        context.globalAlpha = opacity;
        context.fillStyle = paper.color[face < 0 ? 1 : 0];
        context.fillRect(-paper.width / 2, -paper.height / 2, paper.width, paper.height);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [scope, fullScreen]);

  const layer = <div ref={overlay} className={`confetti-layer confetti-${scope}`} aria-hidden="true"
    popover={fullScreen ? "manual" : undefined}><canvas ref={surface} /></div>;
  return fullScreen ? createPortal(layer, document.body) : layer;
}
