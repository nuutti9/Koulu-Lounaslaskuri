// Keep base64 + JSON comfortably below the API and hosting request limits.
export const MAX_PREPARED_IMAGE_LENGTH = 2_000_000;
const MAX_SOURCE_BYTES = 50 * 1024 * 1024;
const MAX_EDGE = 1600;
const IMAGE_ERROR = "Kuvaa ei voitu avata. Valitse JPG-, PNG-, WebP-, GIF- tai HEIC-kuva.";

async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(IMAGE_ERROR));
      image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error(IMAGE_ERROR);
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareAnalysisImage(source: Blob): Promise<string> {
  if (!source.size) throw new Error(IMAGE_ERROR);
  if (source.size > MAX_SOURCE_BYTES) {
    throw new Error("Kuva on yli 50 Mt. Valitse pienempi kuva.");
  }

  let image: HTMLImageElement;
  try {
    image = await loadImage(source);
  } catch {
    // Safari can decode some HEIC photos natively. Load the converter only
    // when the browser cannot decode the original photo itself.
    try {
      const { isHeic, heicTo } = await import("heic-to/csp");
      const file = source instanceof File ? source : new File([source], "photo.heic", { type: source.type });
      if (!(await isHeic(file))) throw new Error(IMAGE_ERROR);
      const jpeg = await heicTo({ blob: source, type: "image/jpeg", quality: 0.9 });
      image = await loadImage(jpeg);
    } catch {
      throw new Error(IMAGE_ERROR);
    }
  }

  const canvas = document.createElement("canvas");
  const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error(IMAGE_ERROR);

  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      // Give transparent images a white background when converting to JPEG.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85 - attempt * 0.1);
      if (dataUrl.startsWith("data:image/jpeg;base64,") && dataUrl.length <= MAX_PREPARED_IMAGE_LENGTH) {
        return dataUrl;
      }
      canvas.width = Math.max(1, Math.round(canvas.width * 0.8));
      canvas.height = Math.max(1, Math.round(canvas.height * 0.8));
    }
    throw new Error("Kuvan pienentäminen epäonnistui. Valitse toinen kuva.");
  } finally {
    // Release the pixel buffer on memory-constrained phones.
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function prepareSavedAnalysisImage(dataUrl: string): Promise<string> {
  // Also handle original photos saved in sessionStorage by earlier versions.
  if (!/^data:[^,]*;base64,/.test(dataUrl)) throw new Error(IMAGE_ERROR);
  if (dataUrl.startsWith("data:image/jpeg;base64,") && dataUrl.length <= MAX_PREPARED_IMAGE_LENGTH) {
    return dataUrl;
  }
  const response = await fetch(dataUrl);
  return prepareAnalysisImage(await response.blob());
}
