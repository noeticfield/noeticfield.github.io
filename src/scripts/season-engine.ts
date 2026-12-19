export type Season = 'winter' | 'spring' | 'summer' | 'autumn';
export type SeasonMode = 'auto' | Season;

const SEASON_STORAGE_KEY = 'noeticfield-season';
const MOTION_STORAGE_KEY = 'noeticfield-motion';

const SEASON_LABELS: Record<Season, string> = {
  winter: 'Winter Edition',
  spring: 'Spring Edition',
  summer: 'Summer Edition',
  autumn: 'Autumn Edition',
};

export function resolveSeasonByMonth(date = new Date()): Season {
  const m = date.getMonth(); // 0-11
  if (m === 11 || m === 0 || m === 1) return 'winter';
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  return 'autumn';
}

function getSavedMode(): SeasonMode {
  try {
    const val = localStorage.getItem(SEASON_STORAGE_KEY);
    if (val === 'winter' || val === 'spring' || val === 'summer' || val === 'autumn' || val === 'auto') {
      return val;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'auto';
}

function getSavedMotion(): 'on' | 'off' {
  try {
    const val = localStorage.getItem(MOTION_STORAGE_KEY);
    if (val === 'on' || val === 'off') return val;
  } catch {
    // Ignore storage access errors
  }
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return 'off';
  }
  return 'on';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  phaseSpeed: number;
  rot: number;
  rotSpeed: number;
  color: string;
  depth: number;
}

class SeasonalParticles {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private season: Season = 'winter';
  private enabled = true;
  private particles: Particle[] = [];
  private rafId: number | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private lastTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('2D canvas context unavailable');
    }
    this.ctx = context;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stop();
      } else if (this.enabled) {
        this.start();
      }
    });
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.seedParticles();
  }

  setSeason(season: Season) {
    if (this.season === season && this.particles.length > 0) return;
    this.season = season;
    this.seedParticles();
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (enabled && !document.hidden) {
      this.start();
    } else {
      this.stop();
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  private targetCount(): number {
    const scale = Math.min(1, Math.max(0.55, this.width / 1440));
    switch (this.season) {
      case 'winter':
        return Math.round(72 * scale);
      case 'spring':
        return Math.round(44 * scale);
      case 'summer':
        return Math.round(42 * scale);
      case 'autumn':
        return Math.round(36 * scale);
    }
  }

  private palette(): string[] {
    switch (this.season) {
      case 'winter':
        return ['#e0f2fe', '#bae6fd', '#ffffff'];
      case 'spring':
        return ['#fbcfe8', '#f9a8d4', '#d1fae5', '#fdf2f8'];
      case 'summer':
        return ['#fde68a', '#fbbf24', '#7dd3fc'];
      case 'autumn':
        return ['#f59e0b', '#ea580c', '#e11d48', '#d97706'];
    }
  }

  private createParticle(randomY = false): Particle {
    const colors = this.palette();
    const depth = 0.35 + Math.random() * 0.65;
    const x = Math.random() * this.width;
    const y = randomY ? Math.random() * this.height : -20 - Math.random() * 60;

    if (this.season === 'winter') {
      return {
        x,
        y,
        vx: (Math.random() - 0.5) * 14 * depth,
        vy: (18 + Math.random() * 26) * depth,
        size: 1.1 + depth * 2.4,
        alpha: 0.25 + depth * 0.55,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.7 + Math.random() * 0.9,
        rot: 0,
        rotSpeed: 0,
        color: colors[Math.floor(Math.random() * colors.length)],
        depth,
      };
    }

    if (this.season === 'spring') {
      return {
        x,
        y,
        vx: (12 + Math.random() * 18) * depth,
        vy: (16 + Math.random() * 22) * depth,
        size: 3.2 + depth * 3.8,
        alpha: 0.28 + depth * 0.45,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 1.1 + Math.random() * 1.1,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 1.4,
        color: colors[Math.floor(Math.random() * colors.length)],
        depth,
      };
    }

    if (this.season === 'summer') {
      return {
        x,
        y: Math.random() * this.height,
        vx: (Math.random() - 0.5) * 18,
        vy: (Math.random() - 0.5) * 14,
        size: 1.6 + depth * 2.2,
        alpha: 0.15 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 1.4 + Math.random() * 1.8,
        rot: 0,
        rotSpeed: 0,
        color: colors[Math.floor(Math.random() * colors.length)],
        depth,
      };
    }

    // Autumn
    return {
      x,
      y,
      vx: (Math.random() - 0.35) * 24 * depth,
      vy: (20 + Math.random() * 26) * depth,
      size: 4.5 + depth * 5.2,
      alpha: 0.32 + depth * 0.48,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 1.0 + Math.random() * 1.2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.8,
      color: colors[Math.floor(Math.random() * colors.length)],
      depth,
    };
  }

  private seedParticles() {
    const count = this.targetCount();
    this.particles = Array.from({ length: count }, () => this.createParticle(true));
  }

  start() {
    if (this.rafId !== null || !this.enabled || document.hidden) return;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.step(dt);
      this.draw();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private step(dt: number) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.phase += p.phaseSpeed * dt;
      p.rot += p.rotSpeed * dt;

      if (this.season === 'summer') {
        p.x += (p.vx + Math.sin(p.phase) * 12) * dt;
        p.y += (p.vy + Math.cos(p.phase * 0.8) * 10) * dt;
        if (p.x < -20) p.x = this.width + 20;
        if (p.x > this.width + 20) p.x = -20;
        if (p.y < -20) p.y = this.height + 20;
        if (p.y > this.height + 20) p.y = -20;
      } else {
        const sway =
          this.season === 'winter'
            ? Math.sin(p.phase) * 14 * p.depth
            : Math.sin(p.phase) * 28 * p.depth;
        p.x += (p.vx + sway) * dt;
        p.y += p.vy * dt;

        if (p.y > this.height + 24 || p.x > this.width + 36 || p.x < -36) {
          this.particles[i] = this.createParticle(false);
          if (this.season === 'spring' && Math.random() < 0.35) {
            this.particles[i].x = -16;
            this.particles[i].y = Math.random() * this.height * 0.7;
          }
        }
      }
    }
  }

  private draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    for (const p of this.particles) {
      ctx.save();

      if (this.season === 'winter') {
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.season === 'spring') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.season === 'summer') {
        const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(p.phase * 1.4));
        ctx.globalAlpha = p.alpha * pulse;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 4.5);
        grad.addColorStop(0, p.color);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Autumn stylized leaf
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.quadraticCurveTo(p.size * 0.9, -p.size * 0.15, 0, p.size);
        ctx.quadraticCurveTo(-p.size * 0.9, -p.size * 0.15, 0, -p.size);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}

export function initSeasonEngine() {
  const root = document.documentElement;
  const canvas = document.getElementById('season-canvas') as HTMLCanvasElement | null;
  const particles = canvas ? new SeasonalParticles(canvas) : null;

  let currentMode: SeasonMode = getSavedMode();
  let currentMotion: 'on' | 'off' = getSavedMotion();

  function applyState(mode: SeasonMode, motion: 'on' | 'off') {
    currentMode = mode;
    currentMotion = motion;
    const resolvedSeason: Season = mode === 'auto' ? resolveSeasonByMonth() : mode;

    root.dataset.season = resolvedSeason;
    root.dataset.seasonMode = mode;
    root.dataset.motion = motion;

    document.querySelectorAll<HTMLButtonElement>('[data-season-btn]').forEach((btn) => {
      const target = btn.dataset.seasonBtn as SeasonMode | undefined;
      btn.setAttribute('aria-pressed', String(target === mode));
    });

    const motionBtn = document.querySelector<HTMLButtonElement>('[data-motion-toggle]');
    if (motionBtn) {
      motionBtn.setAttribute('aria-pressed', String(motion === 'on'));
      motionBtn.title = motion === 'on' ? 'Pause seasonal particles' : 'Enable seasonal particles';
    }

    document.querySelectorAll<HTMLElement>('[data-season-display]').forEach((el) => {
      const suffix = mode === 'auto' ? 'Auto' : 'Manual';
      el.textContent = `${SEASON_LABELS[resolvedSeason]} · ${suffix}`;
    });

    if (particles) {
      particles.setSeason(resolvedSeason);
      particles.setEnabled(motion === 'on');
    }

    window.dispatchEvent(
      new CustomEvent('seasonchange', {
        detail: { season: resolvedSeason, mode, motion },
      })
    );
  }

  document.querySelectorAll<HTMLButtonElement>('[data-season-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.seasonBtn as SeasonMode | undefined;
      if (!next) return;
      try {
        localStorage.setItem(SEASON_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      applyState(next, currentMotion);
    });
  });

  const motionToggle = document.querySelector<HTMLButtonElement>('[data-motion-toggle]');
  if (motionToggle) {
    motionToggle.addEventListener('click', () => {
      const nextMotion = currentMotion === 'on' ? 'off' : 'on';
      try {
        localStorage.setItem(MOTION_STORAGE_KEY, nextMotion);
      } catch {
        // Ignore storage errors
      }
      applyState(currentMode, nextMotion);
    });
  }

  applyState(currentMode, currentMotion);
}
