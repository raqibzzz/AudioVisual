import { useEffect, useRef } from 'react';

interface OverlayProps {
  visible: boolean;
  sceneName: string;
  fps: number;
  rms: number;
  spectrum: Float32Array;
  notice: string | null;
  freeze: boolean;
  blackout: boolean;
}

export function Overlay({
  visible,
  sceneName,
  fps,
  rms,
  spectrum,
  notice,
  freeze,
  blackout,
}: OverlayProps) {
  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const width = canvas.width;
    const height = canvas.height;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#071016';
    ctx.fillRect(0, 0, width, height);

    const bars = 40;
    const step = Math.floor(spectrum.length / bars);
    const barWidth = width / bars;

    for (let i = 0; i < bars; i += 1) {
      const value = spectrum[Math.min(spectrum.length - 1, i * step)] ?? 0;
      const barHeight = value * height;
      const x = i * barWidth;
      const y = height - barHeight;

      const hue = 185 - i * 1.6;
      ctx.fillStyle = `hsl(${hue}, 88%, 58%)`;
      ctx.fillRect(x + 1, y, barWidth - 2, barHeight);
    }
  }, [spectrum]);

  if (!visible) {
    return null;
  }

  return (
    <div className="overlay overlay-top-left">
      <div className="overlay-status-line">
        <span className="scene-name">{sceneName}</span>
        <span className="fps-readout">{fps.toFixed(0)} FPS</span>
        {freeze ? <span className="status-chip">FREEZE</span> : null}
        {blackout ? <span className="status-chip">BLACKOUT</span> : null}
      </div>

      <div className="audio-meter">
        <div className="audio-meter-fill" style={{ width: `${Math.min(100, rms * 100)}%` }} />
      </div>

      <canvas ref={spectrumCanvasRef} width={180} height={42} className="spectrum-canvas" />

      {notice ? <div className="overlay-notice">{notice}</div> : null}
    </div>
  );
}
