/** One detected object. The box is in fractions of the frame (0 to 1), from the top-left corner. */
export interface Detected {
  label: string;
  score: number;
  box: Box;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Frame = HTMLVideoElement | HTMLImageElement;

export interface Detector {
  /** Where the model runs: the graphics card or the processor. */
  readonly backend: "GPU" | "CPU";
  /** Finds objects in the current video frame. Blocks for the few milliseconds the model takes. */
  detectVideo(video: HTMLVideoElement, timeMs: number): Detected[];
  /** Finds objects in a still image. */
  detectImage(image: HTMLImageElement): Promise<Detected[]>;
  close(): void;
}

export interface ModelChoice {
  id: string;
  name: string;
  file: string;
  detail: string;
}

export const MODELS: ModelChoice[] = [
  {
    id: "fast",
    name: "Fast",
    file: "efficientdet_lite0.tflite",
    detail: "EfficientDet-Lite0, 320 px input. Best for phones and smooth video.",
  },
  {
    id: "accurate",
    name: "Accurate",
    file: "efficientdet_lite2.tflite",
    detail: "EfficientDet-Lite2, 448 px input. Finds smaller objects, at a lower frame rate.",
  },
];
