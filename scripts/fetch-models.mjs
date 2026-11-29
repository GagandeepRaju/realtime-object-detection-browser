// Downloads the detection models from Google's model storage into public/models.
// They are a few megabytes each and are not kept in git.
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";

const BASE = "https://storage.googleapis.com/mediapipe-models/object_detector";
const MODELS = [
  ["efficientdet_lite0.tflite", `${BASE}/efficientdet_lite0/float16/1/efficientdet_lite0.tflite`],
  ["efficientdet_lite2.tflite", `${BASE}/efficientdet_lite2/float16/1/efficientdet_lite2.tflite`],
];

mkdirSync("public/models", { recursive: true });
for (const [name, url] of MODELS) {
  const path = `public/models/${name}`;
  if (existsSync(path) && statSync(path).size > 1_000_000) {
    console.log(`${name}: already here`);
    continue;
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${name}: download failed with HTTP ${response.status} (${url})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  // Every TensorFlow Lite file carries the marker "TFL3" at byte 4.
  if (bytes.length < 1_000_000 || bytes.subarray(4, 8).toString("latin1") !== "TFL3") {
    throw new Error(`${name}: the download is not a TensorFlow Lite model`);
  }
  writeFileSync(path, bytes);
  console.log(`${name}: ${(bytes.length / 1e6).toFixed(1)} MB`);
}
