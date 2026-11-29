// Copies MediaPipe's WebAssembly runtime out of node_modules so the app serves
// it itself instead of loading it from a CDN.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/wasm", { recursive: true });
cpSync("node_modules/@mediapipe/tasks-vision/wasm", "public/wasm", { recursive: true });
console.log("Copied the MediaPipe runtime to public/wasm");
