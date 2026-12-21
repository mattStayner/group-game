import { PHOTO_MAX_CHARS } from "./content";

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that photo."));
    };
    image.src = url;
  });
}

export function placeholderSelfie(name: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = 240;
  canvas.height = 240;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare a portrait.");
  context.fillStyle = "#2c1d13";
  context.fillRect(0, 0, 240, 240);
  context.fillStyle = "#ffd166";
  context.font = "bold 112px 'Segoe UI', sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText((name.trim().slice(0, 1) || "?").toUpperCase(), 120, 128);
  return canvas.toDataURL("image/jpeg", 0.72);
}

export async function compressSelfie(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Take a selfie photo to register.");
  }
  const image = await loadImage(file);
  const maxSide = 240;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare that photo.");
  context.drawImage(image, 0, 0, width, height);

  let quality = 0.72;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  while (dataUrl.length > PHOTO_MAX_CHARS && quality > 0.4) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  if (dataUrl.length > PHOTO_MAX_CHARS) {
    throw new Error("That photo is too large. Try another selfie.");
  }
  return dataUrl;
}
