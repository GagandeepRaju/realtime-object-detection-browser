# Real-time object detection in the browser

Point a camera at something and a neural network names what it sees, live, with a box around each object. The model runs inside the browser tab, so no video frame ever leaves the device.

**Live demo:** https://gagan.mmigm.com/detect/

It works with a webcam or phone camera, and with a photo or video opened from the device.

## How it works

```
camera frame ──▶ EfficientDet-Lite (TensorFlow Lite model,     ──▶ tracker ──▶ boxes and labels
                 run by MediaPipe on WebGL or WebAssembly)                     drawn on a canvas
```

- **The model.** EfficientDet-Lite, trained on the COCO dataset, recognises 80 kinds of everyday object. Two sizes are offered: Lite0 (320 px input) for speed and Lite2 (448 px input) for smaller objects.
- **The runtime.** [MediaPipe Tasks](https://ai.google.dev/edge/mediapipe/solutions/vision/object_detector) runs the TensorFlow Lite model on the graphics card, and falls back to the processor when there is no usable GPU. The WebAssembly runtime and the model files are served by this app itself, not from a CDN, so the page makes no third-party requests.
- **The loop.** One detection per new video frame. The detector reports everything above a low score, and the page filters by the "confidence needed" slider, so moving the slider takes effect on the next frame without touching the model.
- **The tracker** (`src/tracker.ts`). Raw detections jitter by a few pixels every frame and drop out for a frame at a time. The tracker matches each detection to the same object in the previous frame by label and overlap (intersection over union), eases the box towards its new position, shows a new object only once it has been seen twice, and holds an object through a short gap. The easing and the hold are measured in milliseconds, not frames, so it behaves the same at 30 frames a second and at 5. It is about a hundred lines with no dependencies, and it is unit-tested.

## Why MediaPipe and not TensorFlow.js

Both run TensorFlow models in the browser. TensorFlow.js has not had a release since early 2025 and its COCO-SSD model package dates from 2023, while MediaPipe is actively maintained and ships newer detection models. The model format is TensorFlow Lite either way.

## Run it

```bash
npm install
npm run models     # downloads the two models (a few MB each) into public/models
npm run dev        # http://localhost:5173
```

Or with Docker, which does all of that in the build:

```bash
docker compose up --build    # http://localhost:8000
```

Browsers only allow camera access on `localhost` or over HTTPS.

## Tests

```bash
npm test
```

The tests cover the tracker and the speed statistics. To work on the page without the model files, build with `VITE_FAKE_DETECTOR=1`: a stand-in detector returns a few moving boxes. Production builds never include it.

CI runs the tests, builds the app, builds the Docker image (which downloads the models), and checks that the container serves the page, the WebAssembly runtime and both models.

## What's in the repository

| Path | What it is |
| --- | --- |
| `src/detector/` | The detector interface, the MediaPipe implementation, and the stand-in for tests |
| `src/tracker.ts` | Frame-to-frame matching and smoothing |
| `src/draw.ts` | Boxes and labels on the canvas |
| `src/stats.ts` | Rolling frames per second and model time |
| `src/App.tsx` | Camera and file handling, the detection loop, the controls |
| `scripts/` | Copies the MediaPipe runtime and downloads the models |
| `Dockerfile`, `Caddyfile` | Builds the app and serves it as static files |

## Limits

- The model knows 80 kinds of object. Anything else gets no box or a low-confidence wrong guess.
- Speed depends on the device. The page shows the measured frames per second and model time.
- The tracker matches by overlap only. Two objects of the same kind that cross paths can swap identities, which doesn't matter for drawing boxes but would for counting things over time.

## Credits

- [MediaPipe](https://github.com/google-ai-edge/mediapipe) by Google, Apache License 2.0.
- EfficientDet-Lite models from the MediaPipe model collection, trained on the [COCO dataset](https://cocodataset.org/).
- Typeface: Schibsted Grotesk, SIL Open Font License.

## License

This project's own code is released under the [MIT License](LICENSE). The libraries, models and typeface above keep their own licences.
