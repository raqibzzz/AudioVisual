import { AudioSourceType } from '../audio/AudioEngine';
import { CursorInfluenceMode } from '../input/CursorController';
import { RenderScale } from '../visuals/VisualEngine';

interface ControlsPanelProps {
  visible: boolean;
  open: boolean;
  sceneNames: string[];
  sceneIndex: number;
  onSceneChange: (index: number) => void;

  masterIntensity: number;
  onMasterIntensityChange: (value: number) => void;
  audioSensitivity: number;
  onAudioSensitivityChange: (value: number) => void;
  beatSensitivity: number;
  onBeatSensitivityChange: (value: number) => void;

  cursorInfluenceMode: CursorInfluenceMode;
  onCursorInfluenceModeChange: (value: CursorInfluenceMode) => void;

  renderScale: RenderScale;
  onRenderScaleChange: (value: RenderScale) => void;

  projectionMode: boolean;
  onProjectionModeToggle: () => void;

  isFullscreen: boolean;
  onFullscreenToggle: () => void;

  blackout: boolean;
  onBlackoutToggle: () => void;
  freeze: boolean;
  onFreezeToggle: () => void;

  sourceType: AudioSourceType;
  onSourceTypeChange: (type: AudioSourceType) => void;
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onAudioFilePick: (file: File | null) => void;

  audioStateLabel: string;
  audioError: string | null;
  audioRunning: boolean;
  onStartAudio: () => void;
  onStopAudio: () => void;

  onResetScene: () => void;
  onTogglePanel: () => void;
}

export function ControlsPanel({
  visible,
  open,
  sceneNames,
  sceneIndex,
  onSceneChange,
  masterIntensity,
  onMasterIntensityChange,
  audioSensitivity,
  onAudioSensitivityChange,
  beatSensitivity,
  onBeatSensitivityChange,
  cursorInfluenceMode,
  onCursorInfluenceModeChange,
  renderScale,
  onRenderScaleChange,
  projectionMode,
  onProjectionModeToggle,
  isFullscreen,
  onFullscreenToggle,
  blackout,
  onBlackoutToggle,
  freeze,
  onFreezeToggle,
  sourceType,
  onSourceTypeChange,
  devices,
  selectedDeviceId,
  onSelectDevice,
  onAudioFilePick,
  audioStateLabel,
  audioError,
  audioRunning,
  onStartAudio,
  onStopAudio,
  onResetScene,
  onTogglePanel,
}: ControlsPanelProps) {
  if (!visible) {
    return null;
  }

  return (
    <aside className={`controls-panel ${open ? 'open' : 'collapsed'}`}>
      <button type="button" className="panel-toggle" onClick={onTogglePanel}>
        {open ? 'Hide Controls (H)' : 'Show Controls (H)'}
      </button>

      {open ? (
        <div className="panel-body">
          <section className="panel-section">
            <h3>Audio</h3>

            <label>
              Input Source
              <select
                value={sourceType}
                onChange={(event) => onSourceTypeChange(event.target.value as AudioSourceType)}
              >
                <option value="microphone">Microphone</option>
                <option value="device">Device Input</option>
                <option value="test">Sine + Noise Test</option>
                <option value="file">Load Audio File</option>
              </select>
            </label>

            {sourceType === 'device' ? (
              <label>
                Device
                <select
                  value={selectedDeviceId}
                  onChange={(event) => onSelectDevice(event.target.value)}
                >
                  <option value="">Default Input</option>
                  {devices.map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || `Input ${device.deviceId.slice(0, 6)}`}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {sourceType === 'file' ? (
              <label>
                Audio File
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(event) => onAudioFilePick(event.target.files?.[0] ?? null)}
                />
              </label>
            ) : null}

            <div className="button-row">
              <button type="button" className="start-audio" onClick={onStartAudio}>
                Start Audio
              </button>
              <button type="button" className="stop-audio" onClick={onStopAudio}>
                Stop Audio
              </button>
            </div>

            <div className="audio-status">State: {audioStateLabel}</div>
            {audioRunning ? <div className="audio-status good">Audio running</div> : null}
            {audioError ? <div className="audio-status error">{audioError}</div> : null}
          </section>

          <section className="panel-section">
            <h3>Scenes</h3>

            <label>
              Scene
              <select
                value={sceneIndex}
                onChange={(event) => onSceneChange(Number(event.target.value))}
              >
                {sceneNames.map((name, idx) => (
                  <option key={name} value={idx}>
                    {idx + 1}. {name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Master Intensity {masterIntensity.toFixed(2)}
              <input
                type="range"
                min={0.2}
                max={3}
                step={0.01}
                value={masterIntensity}
                onChange={(event) => onMasterIntensityChange(Number(event.target.value))}
              />
            </label>

            <label>
              Audio Sensitivity {audioSensitivity.toFixed(2)}
              <input
                type="range"
                min={0.4}
                max={4}
                step={0.01}
                value={audioSensitivity}
                onChange={(event) => onAudioSensitivityChange(Number(event.target.value))}
              />
            </label>

            <label>
              Beat Sensitivity {beatSensitivity.toFixed(2)}
              <input
                type="range"
                min={0.8}
                max={2.8}
                step={0.01}
                value={beatSensitivity}
                onChange={(event) => onBeatSensitivityChange(Number(event.target.value))}
              />
            </label>

            <label>
              Cursor Influence
              <select
                value={cursorInfluenceMode}
                onChange={(event) =>
                  onCursorInfluenceModeChange(event.target.value as CursorInfluenceMode)
                }
              >
                <option value="off">Off</option>
                <option value="subtle">Subtle</option>
                <option value="strong">Strong</option>
              </select>
            </label>

            <label>
              Render Scale
              <select
                value={renderScale}
                onChange={(event) => onRenderScaleChange(Number(event.target.value) as RenderScale)}
              >
                <option value={0.5}>0.5</option>
                <option value={0.75}>0.75</option>
                <option value={1}>1.0</option>
              </select>
            </label>

            <div className="button-row">
              <button type="button" onClick={() => onSceneChange(0)}>
                1
              </button>
              <button type="button" onClick={() => onSceneChange(1)}>
                2
              </button>
              <button type="button" onClick={() => onSceneChange(2)}>
                3
              </button>
              <button type="button" onClick={onResetScene}>
                Reset (R)
              </button>
            </div>
          </section>

          <section className="panel-section">
            <h3>Live</h3>

            <div className="button-row">
              <button type="button" onClick={onFullscreenToggle}>
                {isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
              </button>
              <button type="button" onClick={onProjectionModeToggle}>
                {projectionMode ? 'Exit Projection' : 'Projection Mode'}
              </button>
            </div>

            <div className="button-row">
              <button type="button" className={blackout ? 'active' : ''} onClick={onBlackoutToggle}>
                {blackout ? 'Blackout On (B)' : 'Blackout (B)'}
              </button>
              <button type="button" className={freeze ? 'active' : ''} onClick={onFreezeToggle}>
                {freeze ? 'Unfreeze (Space)' : 'Freeze (Space)'}
              </button>
            </div>

            <p className="shortcut-note">
              Shortcuts: 1/2/3 scenes, F fullscreen, B blackout, Space freeze, H UI, R reset.
            </p>
          </section>
        </div>
      ) : null}
    </aside>
  );
}
