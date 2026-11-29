import type { Detected } from "./detector/types";

// Light colours that stay readable as a label background with dark text.
const PALETTE = ["#FFD23F", "#FF8A6B", "#5EEAD4", "#7DD3FC", "#F9A8D4", "#BEF264", "#FDBA74", "#C4B5FD"];
const INK = "#0B1437";

/** The same kind of object always gets the same colour. */
export function colorFor(label: string): string {
  let hash = 0;
  for (const character of label) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function percent(score: number): string {
  return `${Math.round(score * 100)}%`;
}

/** Draws boxes and labels over the picture. `mirrored` flips them to match a selfie view. */
export function drawObjects(canvas: HTMLCanvasElement, objects: Detected[], mirrored: boolean): void {
  const scale = window.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * scale);
  const height = Math.round(canvas.clientHeight * scale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, width, height);

  const line = Math.max(2, Math.round(3 * scale));
  const fontSize = Math.round(Math.max(13, Math.min(17, canvas.clientWidth / 42)) * scale);
  context.font = `600 ${fontSize}px "Schibsted Grotesk Variable", system-ui, sans-serif`;
  context.textBaseline = "middle";

  // Least confident first, so the surest labels end up on top.
  for (const object of [...objects].sort((a, b) => a.score - b.score)) {
    const color = colorFor(object.label);
    const boxWidth = object.box.width * width;
    const boxHeight = object.box.height * height;
    const x = (mirrored ? 1 - object.box.x - object.box.width : object.box.x) * width;
    const y = object.box.y * height;

    // A dark edge under the coloured one keeps the box visible on bright scenes.
    context.lineWidth = line + 2 * scale;
    context.strokeStyle = "rgb(11 20 55 / 0.55)";
    context.strokeRect(x, y, boxWidth, boxHeight);
    context.lineWidth = line;
    context.strokeStyle = color;
    context.strokeRect(x, y, boxWidth, boxHeight);

    const text = `${object.label} ${percent(object.score)}`;
    const padding = 6 * scale;
    const tagWidth = context.measureText(text).width + padding * 2;
    const tagHeight = fontSize + padding;
    // The label sits on top of the box, or inside it when there is no room above.
    const tagY = y - tagHeight >= 0 ? y - tagHeight : y;
    const tagX = Math.max(0, Math.min(x - line / 2, width - tagWidth));
    context.fillStyle = color;
    context.fillRect(tagX, tagY, tagWidth, tagHeight);
    context.fillStyle = INK;
    context.fillText(text, tagX + padding, tagY + tagHeight / 2 + scale);
  }
}
