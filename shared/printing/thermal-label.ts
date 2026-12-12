import { DOTS_PER_MM, type Label } from "./qr-label";

// Keep hard edges through Chromium resampling by drawing at 2x dot resolution.
// Convert the preview to opaque black and white before opening
// the print dialog. Only the cloned document is modified.
export async function prepareThermalImage(doc: Document, label: Label) {
  const svg = doc.querySelector("body > div > svg");
  if (
    !svg ||
    svg.querySelectorAll("[data-qr]").length !== label.positions.length
  )
    throw new Error("Missing QR");
  const canvas = doc.createElement("canvas");
  const scale = 2 * DOTS_PER_MM;
  canvas.width = Math.round(label.width * scale);
  canvas.height = Math.round(label.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const vector = svg.cloneNode(true) as SVGSVGElement;
  vector.style.width = canvas.width + "px";
  vector.style.height = canvas.height + "px";
  const image = doc.createElement("img");
  image.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(vector));
  await image.decode();
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const bitmap = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = bitmap.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const value = pixels[i] < 128 ? 0 : 255;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  for (const { x, y } of label.positions) {
    const startX = Math.round(x * scale),
      startY = Math.round(y * scale);
    const size = Math.round(label.side * scale);
    let ink = 0;
    for (let row = 0; row < size; row++)
      for (let col = 0; col < size; col++) {
        if (pixels[4 * ((startY + row) * canvas.width + startX + col)] === 0)
          ink++;
      }
    if (ink < size * size * 0.05) throw new Error("Empty QR");
  }
  ctx.putImageData(bitmap, 0, 0);
  image.style.display = "block";
  image.style.imageRendering = "pixelated";
  image.style.width = label.width + "mm";
  image.style.height = label.height + "mm";
  image.src = canvas.toDataURL("image/png");
  await image.decode();
  svg.replaceWith(image);
}
