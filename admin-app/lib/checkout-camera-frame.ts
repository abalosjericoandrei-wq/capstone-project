export function checkoutFrameSharpness({ data, width, height }: ImageData) {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2];
  }

  let sum = 0;
  let squares = 0;
  const count = (width - 2) * (height - 2);
  if (width < 3 || height < 3) return 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const edge = gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i];
      sum += edge;
      squares += edge * edge;
    }
  }
  return squares / count - (sum / count) ** 2;
}

export function checkoutFaceInFrame(
  face: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  selfie: boolean,
) {
  const x = (face.x + face.width / 2) / width;
  const y = (face.y + face.height / 2) / height;
  if (!selfie) {
    return face.width >= width * 0.08 && face.x >= 0 && face.y >= 0
      && face.x + face.width <= width && face.y + face.height <= height;
  }
  return face.width >= width * 0.24 && face.width <= width * 0.78
    && face.height <= height * 0.86 && Math.abs(x - 0.5) <= 0.16 && Math.abs(y - 0.5) <= 0.16;
}
