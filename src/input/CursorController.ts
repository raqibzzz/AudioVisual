import { clamp } from '../utils/math';
import { smoothDamp } from '../utils/smoothing';

export type CursorInfluenceMode = 'off' | 'subtle' | 'strong';

export interface CursorState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  down: boolean;
  dragDistance: number;
  lockInfluence: boolean;
  invertInfluence: boolean;
  influence: number;
}

export class CursorController {
  private x = 0.5;
  private y = 0.5;
  private vx = 0;
  private vy = 0;
  private down = false;
  private dragDistance = 0;

  private lockInfluence = false;
  private invertInfluence = false;
  private influenceMode: CursorInfluenceMode = 'strong';

  private lastMoveAt = performance.now();

  constructor(private readonly element: HTMLElement) {
    this.attach();
  }

  dispose(): void {
    this.detach();
  }

  setInfluenceMode(mode: CursorInfluenceMode): void {
    this.influenceMode = mode;
  }

  toggleInvertInfluence(): void {
    this.invertInfluence = !this.invertInfluence;
  }

  async setPointerLockEnabled(enabled: boolean): Promise<void> {
    if (enabled) {
      if (document.pointerLockElement !== this.element) {
        await this.element.requestPointerLock();
      }
      return;
    }

    if (document.pointerLockElement === this.element) {
      document.exitPointerLock();
    }
  }

  update(dt: number): CursorState {
    this.vx = smoothDamp(this.vx, 0, 5, dt);
    this.vy = smoothDamp(this.vy, 0, 5, dt);

    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      speed: Math.hypot(this.vx, this.vy),
      down: this.down,
      dragDistance: this.dragDistance,
      lockInfluence: this.lockInfluence,
      invertInfluence: this.invertInfluence,
      influence: this.currentInfluenceStrength(),
    };
  }

  private attach(): void {
    this.element.addEventListener('mousedown', this.onMouseDown);
    this.element.addEventListener('dblclick', this.onDoubleClick);

    window.addEventListener('mousemove', this.onMouseMove, { passive: true });
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private detach(): void {
    this.element.removeEventListener('mousedown', this.onMouseDown);
    this.element.removeEventListener('dblclick', this.onDoubleClick);

    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private onMouseDown = (): void => {
    this.down = true;
    this.dragDistance = 0;
  };

  private onMouseUp = (): void => {
    this.down = false;
  };

  private onWindowBlur = (): void => {
    this.down = false;
  };

  private onDoubleClick = (): void => {
    this.lockInfluence = !this.lockInfluence;
  };

  private onMouseMove = (event: MouseEvent): void => {
    const rect = this.element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    let nextX = this.x;
    let nextY = this.y;

    if (document.pointerLockElement === this.element) {
      nextX = clamp(this.x + event.movementX / rect.width, 0, 1);
      nextY = clamp(this.y + event.movementY / rect.height, 0, 1);
    } else {
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      ) {
        return;
      }
      nextX = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      nextY = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    }

    if (this.lockInfluence) {
      return;
    }

    const now = performance.now();
    const dt = Math.max(0.001, (now - this.lastMoveAt) / 1000);
    const dx = nextX - this.x;
    const dy = nextY - this.y;

    const targetVx = dx / dt;
    const targetVy = dy / dt;

    this.vx = smoothDamp(this.vx, targetVx, 18, dt);
    this.vy = smoothDamp(this.vy, targetVy, 18, dt);

    if (this.down) {
      this.dragDistance += Math.hypot(dx, dy);
    }

    this.x = nextX;
    this.y = nextY;
    this.lastMoveAt = now;
  };

  private currentInfluenceStrength(): number {
    let base = 0;
    if (this.influenceMode === 'subtle') base = 0.62;
    if (this.influenceMode === 'strong') base = 1.35;

    if (this.down) {
      base *= 1.75;
    }

    if (this.invertInfluence) {
      base *= -1;
    }

    return base;
  }
}
