import { smoothDamp } from './smoothing';

export class FpsMonitor {
  private fps = 60;
  private lowFpsDuration = 0;

  update(dt: number): { fps: number; lowFpsDuration: number } {
    if (dt <= 0) {
      return { fps: this.fps, lowFpsDuration: this.lowFpsDuration };
    }

    const instant = 1 / dt;
    this.fps = smoothDamp(this.fps, instant, 8, dt);

    if (this.fps < 45) {
      this.lowFpsDuration += dt;
    } else {
      this.lowFpsDuration = 0;
    }

    return { fps: this.fps, lowFpsDuration: this.lowFpsDuration };
  }

  resetLowFpsTimer(): void {
    this.lowFpsDuration = 0;
  }
}
