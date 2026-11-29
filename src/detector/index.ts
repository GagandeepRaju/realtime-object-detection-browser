import type { Detector, ModelChoice } from "./types";

export async function loadDetector(model: ModelChoice): Promise<Detector> {
  if (import.meta.env.VITE_FAKE_DETECTOR === "1") {
    return (await import("./fake")).createDetector();
  }
  return (await import("./mediapipe")).createDetector(model);
}
