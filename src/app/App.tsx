import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine, AudioSourceType } from '../audio/AudioEngine';
import { CursorController, CursorInfluenceMode, CursorState } from '../input/CursorController';
import { Overlay } from '../ui/Overlay';
import { ControlsPanel } from '../ui/ControlsPanel';
import { FpsMonitor } from '../utils/fps';
import { RenderScale, VisualEngine } from '../visuals/VisualEngine';

const DEFAULT_CURSOR_STATE: CursorState = {
  x: 0.5,
  y: 0.5,
  vx: 0,
  vy: 0,
  speed: 0,
  down: false,
  dragDistance: 0,
  lockInfluence: false,
  invertInfluence: false,
  influence: 1,
};

const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  if (target instanceof HTMLTextAreaElement) {
    return true;
  }

  if (target instanceof HTMLInputElement) {
    const type = (target.type || 'text').toLowerCase();
    return (
      type === 'text' ||
      type === 'search' ||
      type === 'url' ||
      type === 'email' ||
      type === 'password' ||
      type === 'tel' ||
      type === 'number'
    );
  }

  return false;
};

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const visualEngineRef = useRef<VisualEngine | null>(null);
  const audioEngineRef = useRef<AudioEngine | null>(null);
  const cursorRef = useRef<CursorController | null>(null);

  const frameRef = useRef<number | null>(null);
  const previousTimeRef = useRef(performance.now());
  const uiUpdateAccumulatorRef = useRef(0);
  const fpsMonitorRef = useRef(new FpsMonitor());
  const noticeTimeoutRef = useRef<number | null>(null);

  const selectedAudioFileDataRef = useRef<ArrayBuffer | undefined>(undefined);

  const sourceTypeRef = useRef<AudioSourceType>('microphone');
  const selectedDeviceIdRef = useRef('');
  const audioSensitivityRef = useRef(1.35);
  const beatSensitivityRef = useRef(1.4);
  const masterIntensityRef = useRef(1.25);
  const freezeRef = useRef(false);
  const projectionModeRef = useRef(false);
  const renderScaleRef = useRef<RenderScale>(1);

  const [sceneNames, setSceneNames] = useState<string[]>([
    'Fluid Warp',
    'Particle Field',
    'Tunnel / Kaleidoscope',
  ]);
  const [sceneIndex, setSceneIndex] = useState(0);

  const [masterIntensity, setMasterIntensity] = useState(1.25);
  const [audioSensitivity, setAudioSensitivity] = useState(1.35);
  const [beatSensitivity, setBeatSensitivity] = useState(1.4);
  const [cursorInfluenceMode, setCursorInfluenceMode] = useState<CursorInfluenceMode>('strong');
  const [renderScale, setRenderScale] = useState<RenderScale>(1);

  const [uiVisible, setUiVisible] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [projectionMode, setProjectionMode] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [freeze, setFreeze] = useState(false);

  const [fps, setFps] = useState(60);
  const [rms, setRms] = useState(0);
  const [spectrumPreview, setSpectrumPreview] = useState<Float32Array>(new Float32Array(256));
  const [notice, setNotice] = useState<string | null>(null);

  const [sourceType, setSourceType] = useState<AudioSourceType>('microphone');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const [audioStateLabel, setAudioStateLabel] = useState('idle');
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioRunning, setAudioRunning] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));

  const sceneName = useMemo(() => sceneNames[sceneIndex] ?? 'Unknown', [sceneIndex, sceneNames]);

  const pushNotice = useCallback((message: string): void => {
    setNotice(message);
    if (noticeTimeoutRef.current !== null) {
      window.clearTimeout(noticeTimeoutRef.current);
      noticeTimeoutRef.current = null;
    }
    noticeTimeoutRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimeoutRef.current = null;
    }, 2600);
  }, []);

  const refreshDevices = useCallback(async (): Promise<void> => {
    const engine = audioEngineRef.current;
    if (!engine) {
      return;
    }

    try {
      const nextDevices = await engine.listInputDevices();
      setDevices(nextDevices);

      const currentSelected = selectedDeviceIdRef.current;
      const stillExists = nextDevices.some((device) => device.deviceId === currentSelected);
      if (!stillExists) {
        const fallback = nextDevices[0]?.deviceId ?? '';
        selectedDeviceIdRef.current = fallback;
        setSelectedDeviceId(fallback);
      }
    } catch {
      // Keep the last list if enumeration fails.
    }
  }, []);

  useEffect(() => {
    sourceTypeRef.current = sourceType;
  }, [sourceType]);

  useEffect(() => {
    selectedDeviceIdRef.current = selectedDeviceId;
  }, [selectedDeviceId]);

  useEffect(() => {
    audioSensitivityRef.current = audioSensitivity;
  }, [audioSensitivity]);

  useEffect(() => {
    beatSensitivityRef.current = beatSensitivity;
  }, [beatSensitivity]);

  useEffect(() => {
    masterIntensityRef.current = masterIntensity;
  }, [masterIntensity]);

  useEffect(() => {
    freezeRef.current = freeze;
  }, [freeze]);

  useEffect(() => {
    projectionModeRef.current = projectionMode;
  }, [projectionMode]);

  useEffect(() => {
    renderScaleRef.current = renderScale;
  }, [renderScale]);

  const applyScene = useCallback((index: number): void => {
    setSceneIndex(index);
    visualEngineRef.current?.setScene(index);
  }, []);

  const toggleBlackout = useCallback((): void => {
    setBlackout((prev) => {
      const next = !prev;
      visualEngineRef.current?.setBlackout(next);
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback(async (): Promise<void> => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      pushNotice('Fullscreen request failed in this browser context.');
    }
  }, [pushNotice]);

  useEffect(() => {
    const onFullscreenChange = (): void => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const onStartAudio = useCallback(async (): Promise<void> => {
    const engine = audioEngineRef.current;
    if (!engine) {
      return;
    }

    setAudioError(null);

    const type = sourceTypeRef.current;
    const deviceId = selectedDeviceIdRef.current;

    if (type === 'file' && !selectedAudioFileDataRef.current) {
      setAudioError('Choose an audio file before starting file mode.');
      return;
    }

    await engine.start({
      sourceType: type,
      deviceId: type === 'device' ? deviceId : undefined,
      fileData: type === 'file' ? selectedAudioFileDataRef.current : undefined,
    });

    await refreshDevices();
  }, [refreshDevices]);

  const onStopAudio = useCallback(async (): Promise<void> => {
    const engine = audioEngineRef.current;
    if (!engine) {
      return;
    }

    await engine.stop();
  }, []);

  const toggleProjectionMode = useCallback(async (): Promise<void> => {
    const next = !projectionModeRef.current;
    projectionModeRef.current = next;
    setProjectionMode(next);

    if (next) {
      setUiVisible(false);
      setPanelOpen(false);
      try {
        await cursorRef.current?.setPointerLockEnabled(true);
      } catch {
        pushNotice('Click the canvas once to lock the cursor for projection mode.');
      }
    } else {
      await cursorRef.current?.setPointerLockEnabled(false);
      setUiVisible(true);
    }
  }, [pushNotice]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (isTypingTarget(document.activeElement)) {
        return;
      }

      if (
        event.repeat &&
        (event.code === 'Space' ||
          event.code === 'KeyB' ||
          event.code === 'KeyF' ||
          event.code === 'KeyH')
      ) {
        return;
      }

      let handled = true;

      switch (event.code) {
        case 'Digit1':
        case 'Numpad1':
          applyScene(0);
          break;
        case 'Digit2':
        case 'Numpad2':
          applyScene(1);
          break;
        case 'Digit3':
        case 'Numpad3':
          applyScene(2);
          break;
        case 'KeyF':
          void toggleFullscreen();
          break;
        case 'KeyB':
          toggleBlackout();
          break;
        case 'Space':
          setFreeze((prev) => !prev);
          break;
        case 'KeyH':
          setUiVisible((prev) => !prev);
          break;
        case 'KeyR':
          visualEngineRef.current?.resetActiveScene();
          break;
        default:
          handled = false;
      }

      if (handled) {
        event.preventDefault();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [applyScene, toggleBlackout, toggleFullscreen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const visual = new VisualEngine(canvas);
    visualEngineRef.current = visual;
    setSceneNames(visual.getSceneNames());

    const cursor = new CursorController(canvas);
    cursorRef.current = cursor;

    const audio = new AudioEngine();
    audioEngineRef.current = audio;

    audio.onError = (message): void => {
      setAudioError(message);
    };
    audio.onStateChange = (state): void => {
      setAudioStateLabel(state);
      setAudioRunning(state === 'running');
    };
    audio.onDevicesChanged = (): void => {
      void refreshDevices();
    };

    void audio.init().then(() => refreshDevices());

    const onResize = (): void => {
      visual.resize(window.innerWidth, window.innerHeight);
    };

    onResize();
    window.addEventListener('resize', onResize);

    const onCanvasClick = async (): Promise<void> => {
      if (projectionModeRef.current) {
        try {
          await cursor.setPointerLockEnabled(true);
        } catch {
          // Ignore lock failures from unsupported browsers.
        }
      }
    };
    canvas.addEventListener('click', onCanvasClick);

    let mounted = true;

    const frameLoop = (now: number): void => {
      if (!mounted) {
        return;
      }

      const dt = Math.max(0.001, Math.min(0.1, (now - previousTimeRef.current) / 1000));
      previousTimeRef.current = now;

      const cursorState = cursor.update(dt) ?? DEFAULT_CURSOR_STATE;
      const features = audio.getFeatures({
        sensitivity: audioSensitivityRef.current,
        beatSensitivity: beatSensitivityRef.current,
      });

      if (!freezeRef.current) {
        visual.updateAndRender({
          dt,
          audio: features,
          cursor: cursorState,
          masterIntensity: masterIntensityRef.current,
        });
      }

      const fpsStats = fpsMonitorRef.current.update(dt);

      if (fpsStats.lowFpsDuration > 3) {
        const currentScale = renderScaleRef.current;
        const nextScale =
          currentScale === 1 ? 0.75 : currentScale === 0.75 ? 0.5 : currentScale;

        if (nextScale !== currentScale) {
          renderScaleRef.current = nextScale;
          setRenderScale(nextScale);
          visual.setRenderScale(nextScale);
          pushNotice(`Performance fallback: render scale set to ${nextScale.toFixed(2)}.`);
        }

        fpsMonitorRef.current.resetLowFpsTimer();
      }

      uiUpdateAccumulatorRef.current += dt;
      if (uiUpdateAccumulatorRef.current >= 0.09) {
        uiUpdateAccumulatorRef.current = 0;
        setFps(fpsStats.fps);
        setRms(features.rmsSmoothed);
        setSpectrumPreview(features.spectrum.slice(0, 256));
      }

      frameRef.current = window.requestAnimationFrame(frameLoop);
    };

    frameRef.current = window.requestAnimationFrame(frameLoop);

    return () => {
      mounted = false;

      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }

      if (noticeTimeoutRef.current !== null) {
        window.clearTimeout(noticeTimeoutRef.current);
      }

      canvas.removeEventListener('click', onCanvasClick);
      window.removeEventListener('resize', onResize);

      cursor.dispose();
      void audio.dispose();
      visual.dispose();

      cursorRef.current = null;
      audioEngineRef.current = null;
      visualEngineRef.current = null;
    };
  }, [pushNotice, refreshDevices]);

  useEffect(() => {
    cursorRef.current?.setInfluenceMode(cursorInfluenceMode);
  }, [cursorInfluenceMode]);

  useEffect(() => {
    visualEngineRef.current?.setRenderScale(renderScale);
  }, [renderScale]);

  useEffect(() => {
    visualEngineRef.current?.setBlackout(blackout);
  }, [blackout]);

  useEffect(() => {
    if (freeze) {
      pushNotice('Freeze enabled. Press Space to resume animation.');
    }
  }, [freeze, pushNotice]);

  const audioStatePretty = useMemo(() => {
    if (audioStateLabel === 'running') return 'Running';
    if (audioStateLabel === 'error') return 'Error';
    if (audioStateLabel === 'stopped') return 'Stopped';
    return 'Idle';
  }, [audioStateLabel]);

  const onFilePick = useCallback(async (file: File | null): Promise<void> => {
    if (!file) {
      selectedAudioFileDataRef.current = undefined;
      return;
    }

    const arrayBuffer = await file.arrayBuffer();
    selectedAudioFileDataRef.current = arrayBuffer;
    pushNotice(`Loaded file: ${file.name}`);
  }, [pushNotice]);

  return (
    <div className="app-root">
      <canvas ref={canvasRef} className="visual-canvas" />

      <Overlay
        visible={uiVisible}
        sceneName={sceneName}
        fps={fps}
        rms={rms}
        spectrum={spectrumPreview}
        notice={notice}
        freeze={freeze}
        blackout={blackout}
      />

      <ControlsPanel
        visible={uiVisible}
        open={panelOpen}
        sceneNames={sceneNames}
        sceneIndex={sceneIndex}
        onSceneChange={applyScene}
        masterIntensity={masterIntensity}
        onMasterIntensityChange={setMasterIntensity}
        audioSensitivity={audioSensitivity}
        onAudioSensitivityChange={setAudioSensitivity}
        beatSensitivity={beatSensitivity}
        onBeatSensitivityChange={setBeatSensitivity}
        cursorInfluenceMode={cursorInfluenceMode}
        onCursorInfluenceModeChange={setCursorInfluenceMode}
        renderScale={renderScale}
        onRenderScaleChange={setRenderScale}
        projectionMode={projectionMode}
        onProjectionModeToggle={() => {
          void toggleProjectionMode();
        }}
        isFullscreen={isFullscreen}
        onFullscreenToggle={() => {
          void toggleFullscreen();
        }}
        blackout={blackout}
        onBlackoutToggle={toggleBlackout}
        freeze={freeze}
        onFreezeToggle={() => setFreeze((prev) => !prev)}
        sourceType={sourceType}
        onSourceTypeChange={setSourceType}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        onSelectDevice={setSelectedDeviceId}
        onAudioFilePick={(file) => {
          void onFilePick(file);
        }}
        audioStateLabel={audioStatePretty}
        audioError={audioError}
        audioRunning={audioRunning}
        onStartAudio={() => {
          void onStartAudio();
        }}
        onStopAudio={() => {
          void onStopAudio();
        }}
        onResetScene={() => visualEngineRef.current?.resetActiveScene()}
        onTogglePanel={() => setPanelOpen((prev) => !prev)}
      />

      {!uiVisible ? (
        <button
          type="button"
          className="show-ui-button"
          onClick={() => {
            setUiVisible(true);
            setPanelOpen(true);
          }}
        >
          Show UI (H)
        </button>
      ) : null}
    </div>
  );
}
