// A stand-in detector for developing and testing the page without the model
// files. It is only built in when VITE_FAKE_DETECTOR=1; production never has it.
import type { Detected, Detector } from "./types";

export async function createDetector(): Promise<Detector> {
  const at = (t: number): Detected[] => {
    const drift = 0.1 * Math.sin(t / 900);
    return [
      { label: "person", score: 0.91, box: { x: 0.12 + drift, y: 0.1, width: 0.35, height: 0.8 } },
      { label: "cup", score: 0.64, box: { x: 0.62, y: 0.55 + drift / 2, width: 0.14, height: 0.2 } },
      { label: "laptop", score: 0.32, box: { x: 0.5, y: 0.2, width: 0.4, height: 0.3 } },
    ];
  };
  return {
    backend: "CPU",
    detectVideo: (_video, timeMs) => at(timeMs),
    detectImage: async () => at(0),
    close() {},
  };
}
