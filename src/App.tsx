import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { loadDetector } from "./detector";
import { MODELS, type Detected, type Detector } from "./detector/types";
import { colorFor, drawObjects } from "./draw";
import { Speed } from "./stats";
import { tally, Tracker } from "./tracker";

type Source =
  | { kind: "none" }
  | { kind: "camera"; stream: MediaStream; mirrored: boolean }
  | { kind: "video"; url: string }
  | { kind: "image"; url: string };

type ModelState =
  | { status: "loading" }
  | { status: "ready"; detector: Detector }
  | { status: "failed" };

interface Readout {
  counts: { label: string; count: number }[];
  framesPerSecond: number | null;
  modelMs: number | null;
}

const EMPTY: Readout = { counts: [], framesPerSecond: null, modelMs: null };

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "The camera is blocked for this site. Allow it from the address bar and start again, or open a photo or video instead.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No camera was found on this device. Open a photo or video instead.";
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return "The camera is being used by another app. Close it there and start again.";
  }
  return "This browser can't use the camera here. Open a photo or video instead.";
}

function stop(source: Source) {
  if (source.kind === "camera") source.stream.getTracks().forEach((track) => track.stop());
  if (source.kind === "video" || source.kind === "image") URL.revokeObjectURL(source.url);
}

export default function App() {
  const [modelId, setModelId] = useState(MODELS[0].id);
  const [model, setModel] = useState<ModelState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<Source>({ kind: "none" });
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [cameraCount, setCameraCount] = useState(0);
  const [starting, setStarting] = useState(false);
  const [paused, setPaused] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needed, setNeeded] = useState(0.5);
  const [aspect, setAspect] = useState(16 / 9);
  const [imageLoads, setImageLoads] = useState(0);
  const [readout, setReadout] = useState<Readout>(EMPTY);

  const video = useRef<HTMLVideoElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const latest = useRef<Detected[]>([]);
  const neededNow = useRef(needed);
  const tracker = useRef(new Tracker());
  const speed = useRef(new Speed());

  const detector = model.status === "ready" ? model.detector : null;
  const mirrored = source.kind === "camera" && source.mirrored;
  const live = source.kind === "camera" || source.kind === "video";

  /** Draws the current objects that clear the confidence bar, and returns them. */
  const paint = useCallback(() => {
    const shown = latest.current.filter((object) => object.score >= neededNow.current);
    if (canvas.current) drawObjects(canvas.current, shown, mirrored);
    return shown;
  }, [mirrored]);

  // Load the model, and again whenever a different one is chosen.
  useEffect(() => {
    let cancelled = false;
    let loaded: Detector | null = null;
    setModel({ status: "loading" });
    const choice = MODELS.find((candidate) => candidate.id === modelId) ?? MODELS[0];
    loadDetector(choice).then(
      (ready) => {
        loaded = ready;
        if (cancelled) ready.close();
        else setModel({ status: "ready", detector: ready });
      },
      () => {
        if (!cancelled) setModel({ status: "failed" });
      },
    );
    return () => {
      cancelled = true;
      loaded?.close();
    };
  }, [modelId, attempt]);

  // Connect the chosen source to the video element, and release it afterwards.
  useEffect(() => {
    const element = video.current;
    if (element && source.kind === "camera") element.srcObject = source.stream;
    if (element && source.kind === "video") element.src = source.url;
    if (element && live) element.play().catch(() => undefined);
    setPaused(false);
    return () => {
      if (element) {
        element.pause();
        element.srcObject = null;
        element.removeAttribute("src");
      }
      stop(source);
    };
  }, [source, live]);

  // The live loop: one detection per new video frame.
  useEffect(() => {
    const element = video.current;
    latest.current = [];
    tracker.current.reset();
    speed.current.reset();
    setReadout(EMPTY);
    paint();
    if (!detector || !element || !live) return;

    let request = 0;
    let lastFrame = -1;
    let lastReadout = 0;
    const step = () => {
      request = requestAnimationFrame(step);
      const ready = element.readyState >= 2 && !element.paused && !element.ended && element.videoWidth > 0;
      if (ready && element.currentTime !== lastFrame) {
        lastFrame = element.currentTime;
        const before = performance.now();
        try {
          const found = detector.detectVideo(element, before);
          const after = performance.now();
          speed.current.add(after, after - before);
          latest.current = tracker.current.update(found, after);
        } catch {
          // A frame the model couldn't take (for example mid-resize) is skipped.
        }
      }
      const shown = paint();
      const now = performance.now();
      if (now - lastReadout > 250) {
        // The side panel changes four times a second, not sixty.
        lastReadout = now;
        setReadout({
          counts: tally(shown),
          framesPerSecond: speed.current.framesPerSecond,
          modelMs: speed.current.medianModelMs,
        });
      }
    };
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, [detector, live, source, paint]);

  // A still photo is checked once, when both it and the model are ready.
  useEffect(() => {
    const element = image.current;
    if (!detector || source.kind !== "image" || !element || !imageLoads || !element.naturalWidth) return;
    let cancelled = false;
    const before = performance.now();
    detector.detectImage(element).then(
      (found) => {
        if (cancelled) return;
        latest.current = found;
        setReadout({ counts: tally(paint()), framesPerSecond: null, modelMs: performance.now() - before });
      },
      () => {
        if (!cancelled) setProblem("The model couldn't read that photo. Try another one.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [detector, source, imageLoads, paint]);

  // Moving the confidence slider redraws at once, also for a photo or a paused video.
  useEffect(() => {
    neededNow.current = needed;
    const shown = paint();
    if (!live || paused) setReadout((current) => ({ ...current, counts: tally(shown) }));
  }, [needed, paint, live, paused]);

  useEffect(() => {
    const redraw = () => paint();
    window.addEventListener("resize", redraw);
    return () => window.removeEventListener("resize", redraw);
  }, [paint]);

  async function startCamera(wanted = facing) {
    setProblem(null);
    setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: wanted, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const settings = stream.getVideoTracks()[0]?.getSettings() ?? {};
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setCameraCount(devices.filter((device) => device.kind === "videoinput").length);
      setFacing(wanted);
      // A camera that faces the user is shown mirrored, like a selfie preview.
      setSource({ kind: "camera", stream, mirrored: settings.facingMode !== "environment" });
    } catch (error) {
      setSource({ kind: "none" });
      setProblem(cameraProblem(error));
    } finally {
      setStarting(false);
    }
  }

  function switchCamera() {
    // Phones can't open both cameras at once, so the current one is released first.
    if (source.kind === "camera") source.stream.getTracks().forEach((track) => track.stop());
    void startCamera(facing === "user" ? "environment" : "user");
  }

  function openFile(file: File) {
    setProblem(null);
    if (file.type.startsWith("image/")) {
      setImageLoads(0);
      setSource({ kind: "image", url: URL.createObjectURL(file) });
    } else if (file.type.startsWith("video/")) {
      setSource({ kind: "video", url: URL.createObjectURL(file) });
    } else {
      setProblem("That file isn't a photo or a video.");
    }
  }

  function togglePause() {
    const element = video.current;
    if (!element) return;
    if (element.paused) element.play().catch(() => undefined);
    else element.pause();
  }

  const chosen = MODELS.find((candidate) => candidate.id === modelId) ?? MODELS[0];
  const stageStyle = { "--aspect": String(aspect) } as CSSProperties;

  return (
    <div className="page">
      <header className="masthead">
        <nav className="masthead-links" aria-label="Project links">
          <a href="../">Gagandeep Raju's portfolio</a>
          <a href="https://github.com/GagandeepRaju/realtime-object-detection-browser">Source on GitHub</a>
        </nav>
        <h1>Point your camera at something.</h1>
        <p className="intro">
          A neural network names what it sees, live, and draws a box around each object. It runs inside this
          browser tab: no frame of your video is sent anywhere.
        </p>
      </header>

      <main>
        <div className="workspace">
          <section className="stage" aria-label="Camera view">
            <div className={`viewport${source.kind === "none" ? " is-empty" : ""}`} style={stageStyle}>
              <video
                ref={video}
                className={mirrored ? "is-mirrored" : undefined}
                hidden={!live}
                muted
                playsInline
                loop={source.kind === "video"}
                onLoadedMetadata={(event) => {
                  const { videoWidth, videoHeight } = event.currentTarget;
                  if (videoWidth && videoHeight) setAspect(videoWidth / videoHeight);
                }}
                onPause={() => setPaused(true)}
                onPlay={() => setPaused(false)}
              />
              {source.kind === "image" && (
                <img
                  ref={image}
                  src={source.url}
                  alt="The photo you opened"
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalWidth && naturalHeight) setAspect(naturalWidth / naturalHeight);
                    setImageLoads((count) => count + 1);
                  }}
                  onError={() => setProblem("That photo couldn't be opened. Try another one.")}
                />
              )}
              <canvas ref={canvas} aria-hidden="true" />

              {source.kind === "none" && (
                <div className="start">
                  <button type="button" className="button is-primary" disabled={starting} onClick={() => void startCamera()}>
                    {starting ? "Starting the camera…" : "Start the camera"}
                  </button>
                  <button type="button" className="button" onClick={() => picker.current?.click()}>
                    Open a photo or video
                  </button>
                  <p>Files you open stay on this device too.</p>
                </div>
              )}
            </div>

            <input
              ref={picker}
              type="file"
              accept="image/*,video/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) openFile(file);
                event.target.value = "";
              }}
            />

            {source.kind !== "none" && (
              <div className="controls">
                {live && (
                  <button type="button" className="button" onClick={togglePause}>
                    {paused ? "Resume" : "Pause"}
                  </button>
                )}
                {source.kind === "camera" && cameraCount > 1 && (
                  <button type="button" className="button" disabled={starting} onClick={switchCamera}>
                    Switch camera
                  </button>
                )}
                {source.kind !== "camera" && (
                  <button type="button" className="button" disabled={starting} onClick={() => void startCamera()}>
                    Start the camera
                  </button>
                )}
                <button type="button" className="button" onClick={() => picker.current?.click()}>
                  Open a photo or video
                </button>
                <button type="button" className="button is-quiet" onClick={() => setSource({ kind: "none" })}>
                  Stop
                </button>
              </div>
            )}

            <div className="status" role="status">
              {problem && <p className="is-problem">{problem}</p>}
              {model.status === "loading" && <p>Loading the detection model…</p>}
              {model.status === "failed" && (
                <p className="is-problem">
                  The detection model didn't load.{" "}
                  <button type="button" className="link" onClick={() => setAttempt((count) => count + 1)}>
                    Try again
                  </button>
                </p>
              )}
            </div>
          </section>

          <aside className="panel">
            <section>
              <h2>In view</h2>
              {readout.counts.length > 0 ? (
                <ul className="tally">
                  {readout.counts.map(({ label, count }) => (
                    <li key={label}>
                      <span className="swatch" style={{ background: colorFor(label) }} />
                      <span className="tally-label">{label}</span>
                      <span className="tally-count">{count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">
                  {source.kind === "none"
                    ? "Objects the model recognises are listed here."
                    : "Nothing recognised right now."}
                </p>
              )}
            </section>

            <section>
              <label className="slider">
                <span>
                  Confidence needed <output>{Math.round(needed * 100)}%</output>
                </span>
                <input
                  type="range"
                  min={20}
                  max={90}
                  step={5}
                  value={Math.round(needed * 100)}
                  onChange={(event) => setNeeded(Number(event.target.value) / 100)}
                />
              </label>
              <p className="hint">Lower it to see less certain guesses. Raise it to hide them.</p>
            </section>

            <section>
              <fieldset className="models">
                <legend>Model</legend>
                {MODELS.map((candidate) => (
                  <label key={candidate.id}>
                    <input
                      type="radio"
                      name="model"
                      checked={candidate.id === modelId}
                      onChange={() => setModelId(candidate.id)}
                    />
                    <span>{candidate.name}</span>
                  </label>
                ))}
              </fieldset>
              <p className="hint">{chosen.detail}</p>
            </section>

            <section>
              <h2>Speed</h2>
              <dl className="speed">
                <div>
                  <dt>Frames per second</dt>
                  <dd>{readout.framesPerSecond == null ? "–" : readout.framesPerSecond.toFixed(0)}</dd>
                </div>
                <div>
                  <dt>Model time per frame</dt>
                  <dd>{readout.modelMs == null ? "–" : `${readout.modelMs.toFixed(0)} ms`}</dd>
                </div>
                <div>
                  <dt>Runs on</dt>
                  <dd>{detector ? (detector.backend === "GPU" ? "Graphics card" : "Processor") : "–"}</dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>

        <section className="notes">
          <div>
            <h2>Nothing leaves your device</h2>
            <p>
              The model is downloaded once, then runs here in the page through MediaPipe and WebAssembly, on
              the graphics card when there is one. There is no server doing the work, so it keeps running
              even if you go offline.
            </p>
          </div>
          <div>
            <h2>What it knows</h2>
            <p>
              EfficientDet-Lite, trained on the COCO dataset: 80 kinds of everyday object, among them people,
              pets, vehicles, furniture, food, phones and laptops. Anything else gets no box, or a wrong
              guess with low confidence.
            </p>
          </div>
          <div>
            <h2>Why the boxes hold still</h2>
            <p>
              Raw detections jitter and drop out for a frame at a time. A small tracker matches each box to
              the same object in the previous frame, eases it to its new position, and holds it through
              short gaps.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
