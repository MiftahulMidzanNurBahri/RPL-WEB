const MaxImageDimension = 10_000;

const PngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SafePngChunks = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
  "bKGD",
  "pHYs",
  "acTL",
  "fcTL",
  "fdAT"
]);

function isValidDimensions(width: number, height: number): boolean {
  return width > 0 && height > 0 && width <= MaxImageDimension && height <= MaxImageDimension;
}

export function sanitizePng(buffer: Buffer): Buffer | null {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PngSignature)) return null;

  const kept: Buffer[] = [PngSignature];
  let offset = 8;
  let sawIhdr = false;
  let sawIdat = false;
  let sawIend = false;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    if (length > 0x7fffffff) return null;
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const totalChunkLength = 12 + length;
    if (offset + totalChunkLength > buffer.length) return null;

    if (!sawIhdr) {
      if (type !== "IHDR" || length !== 13) return null;
      const width = buffer.readUInt32BE(offset + 8);
      const height = buffer.readUInt32BE(offset + 12);
      if (!isValidDimensions(width, height)) return null;
      sawIhdr = true;
    }

    if (type === "IDAT") sawIdat = true;

    if (type === "IEND") {
      if (length !== 0 || !sawIdat) return null;
      kept.push(buffer.subarray(offset, offset + totalChunkLength));
      sawIend = true;
      break;
    }

    if (SafePngChunks.has(type)) {
      kept.push(buffer.subarray(offset, offset + totalChunkLength));
    }

    offset += totalChunkLength;
  }

  return sawIhdr && sawIdat && sawIend ? Buffer.concat(kept) : null;
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

export function sanitizeJpeg(buffer: Buffer): Buffer | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;

  const kept: Buffer[] = [Buffer.from([0xff, 0xd8])];
  let pos = 2;
  let sawSof = false;
  let sawEoi = false;

  while (pos < buffer.length) {
    while (pos < buffer.length && buffer[pos] !== 0xff) pos += 1;
    while (pos < buffer.length && buffer[pos] === 0xff) pos += 1;
    if (pos >= buffer.length) return null;

    const marker = buffer[pos]!;
    pos += 1;

    if (marker === 0x00) continue;
    if (marker === 0xd8) continue;
    if (marker === 0xd9) {
      kept.push(Buffer.from([0xff, 0xd9]));
      sawEoi = true;
      break;
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      kept.push(Buffer.from([0xff, marker]));
      continue;
    }

    if (pos + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(pos);
    if (segmentLength < 2 || pos + segmentLength > buffer.length) return null;

    if (isJpegSofMarker(marker)) {
      if (segmentLength < 7) return null;
      const height = buffer.readUInt16BE(pos + 3);
      const width = buffer.readUInt16BE(pos + 5);
      if (!isValidDimensions(width, height)) return null;
      sawSof = true;
    }

    if (marker === 0xda) {
      if (!sawSof) return null;
      kept.push(Buffer.from([0xff, marker]));
      kept.push(buffer.subarray(pos, pos + segmentLength));
      const scanStart = pos + segmentLength;
      let scanPos = scanStart;

      while (scanPos + 1 < buffer.length) {
        if (buffer[scanPos] === 0xff) {
          const nextByte = buffer[scanPos + 1]!;
          if (nextByte === 0x00 || (nextByte >= 0xd0 && nextByte <= 0xd7) || nextByte === 0xff) {
            scanPos += nextByte === 0xff ? 1 : 2;
            continue;
          }
          if (nextByte === 0xd9) {
            kept.push(buffer.subarray(scanStart, scanPos + 2));
            sawEoi = true;
            break;
          }
          break;
        }
        scanPos += 1;
      }
      break;
    }

    // Strip APP1..APP15 (EXIF/GPS/XMP/IPTC) and COM (arbitrary comments).
    const stripSegment = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!stripSegment) {
      kept.push(Buffer.from([0xff, marker]));
      kept.push(buffer.subarray(pos, pos + segmentLength));
    }

    pos += segmentLength;
  }

  return sawSof && sawEoi ? Buffer.concat(kept) : null;
}

export function sanitizeWebp(buffer: Buffer): Buffer | null {
  if (
    buffer.length < 20 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }

  const declaredRiffSize = buffer.readUInt32LE(4);
  const riffEnd = 8 + declaredRiffSize;
  if (declaredRiffSize < 12 || riffEnd > buffer.length) return null;

  const keptChunks: Buffer[] = [];
  let pos = 12;
  let hasImagePayload = false;

  while (pos + 8 <= riffEnd) {
    const fourCc = buffer.toString("ascii", pos, pos + 4);
    const chunkSize = buffer.readUInt32LE(pos + 4);
    const paddedSize = chunkSize + (chunkSize & 1);
    const chunkEnd = pos + 8 + chunkSize;
    if (chunkEnd > riffEnd) return null;

    if (fourCc === "EXIF" || fourCc === "XMP ") {
      pos += 8 + paddedSize;
      continue;
    }

    if (fourCc === "VP8 " || fourCc === "VP8L" || fourCc === "ANMF") {
      hasImagePayload = true;
    }

    let chunkSlice = Buffer.from(buffer.subarray(pos, Math.min(riffEnd, pos + 8 + paddedSize)));
    if (chunkSlice.length < 8 + paddedSize) {
      chunkSlice = Buffer.concat([chunkSlice, Buffer.alloc(8 + paddedSize - chunkSlice.length)]);
    }

    if (fourCc === "VP8X") {
      if (chunkSize < 10) return null;
      // Clear XMP (bit 2 = 0x04) and EXIF (bit 3 = 0x08) flags since those chunks are stripped.
      chunkSlice[8] = chunkSlice[8]! & ~0x0c;
      const width = 1 + (chunkSlice[12]! | (chunkSlice[13]! << 8) | (chunkSlice[14]! << 16));
      const height = 1 + (chunkSlice[15]! | (chunkSlice[16]! << 8) | (chunkSlice[17]! << 16));
      if (!isValidDimensions(width, height)) return null;
    }

    keptChunks.push(chunkSlice);
    pos += 8 + paddedSize;
  }

  if (!hasImagePayload || keptChunks.length === 0) return null;

  const body = Buffer.concat(keptChunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, 4, "ascii");
  header.writeUInt32LE(4 + body.length, 4);
  header.write("WEBP", 8, 4, "ascii");
  return Buffer.concat([header, body]);
}

export function sanitizeImageBuffer(buffer: Buffer, mimeType: string): Buffer | null {
  if (mimeType === "image/png") return sanitizePng(buffer);
  if (mimeType === "image/jpeg") return sanitizeJpeg(buffer);
  if (mimeType === "image/webp") return sanitizeWebp(buffer);
  return null;
}
