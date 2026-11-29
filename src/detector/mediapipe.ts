import { FilesetResolver, ObjectDetector, type Detection } from "@mediapipe/tasks-vision";
import type { Detected, Detector, ModelChoice } from "./types";

// The detector reports everything above this score; the page's sensitivity
// slider then filters the list, so moving it needs no reload of the model.
const MIN_SCORE = 0.15;
const MAX_RESULTS = 25;

function resolve(path: string): string {
  // Relative to the page, so the app also works under a path such as /detect/.
  return new URL(path, document.baseURI).href;
}

function convert(detections: Detection[], width: number, height: number): Detected[] {
  const found: Detected[] = [];
  for (const detection of detections) {
    const category = detection.categories[0];
    const box = detection.boundingBox;
    if (!category || !box || !width || !height) continue;
    // MediaPipe reports boxes in pixels of the frame; the page works in fractions.
    const x = Math.max(0, box.originX / width);
    const y = Math.max(0, box.originY / height);
    found.push({
      label: category.categoryName || category.displayName || "object",
      score: category.score,
      box: {
        x,
        y,
        width: Math.min(1 - x, box.width / width),
        height: Math.min(1 - y, box.height / height),
      },
    });
  }
  return found;
}

export async function createDetector(model: ModelChoice): Promise<Detector> {
  const runtime = await FilesetResolver.forVisionTasks(resolve("wasm"));
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: resolve(`models/${model.file}`), delegate },
    runningMode: "VIDEO" as const,
    scoreThreshold: MIN_SCORE,
    maxResults: MAX_RESULTS,
  });

  let backend: "GPU" | "CPU" = "GPU";
  let task: ObjectDetector;
  try {
    task = await ObjectDetector.createFromOptions(runtime, options("GPU"));
  } catch {
    // No usable graphics acceleration: run on the processor instead.
    backend = "CPU";
    task = await ObjectDetector.createFromOptions(runtime, options("CPU"));
  }

  let lastTime = 0;
  let closed = false;
  // MediaPipe requires timestamps that always increase.
  const nextTime = (timeMs: number) => (lastTime = Math.max(lastTime + 1, Math.round(timeMs)));

  // The first run compiles the model for this device and takes far longer
  // than the rest. Spending it on a blank frame keeps the first real one fast.
  try {
    const blank = document.createElement("canvas");
    blank.width = blank.height = 64;
    blank.getContext("2d")?.fillRect(0, 0, 64, 64);
    task.detectForVideo(blank, nextTime(performance.now()));
  } catch {
    // Warming up is only an optimisation.
  }

  return {
    backend,
    detectVideo(video, timeMs) {
      if (closed) return [];
      const result = task.detectForVideo(video, nextTime(timeMs));
      return convert(result.detections, video.videoWidth, video.videoHeight);
    },
    async detectImage(image) {
      if (closed) return [];
      // A still photo goes through the same path as a video frame, which
      // avoids rebuilding the detector for a different running mode.
      const result = task.detectForVideo(image, nextTime(performance.now()));
      return convert(result.detections, image.naturalWidth, image.naturalHeight);
    },
    close() {
      closed = true;
      task.close();
    },
  };
}
