import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeImageBuffer, sanitizeJpeg, sanitizePng, sanitizeWebp } from "./image-sanitizer.js";

function pngChunk(type: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length, 0);
  header.write(type, 4, 4, "ascii");
  const crc = Buffer.alloc(4);
  return Buffer.concat([header, data, crc]);
}

function buildMinimalPng(extraChunks: Buffer[] = [], trailing: Buffer = Buffer.alloc(0)): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(64, 0);
  ihdrData.writeUInt32BE(64, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 2;
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdrData),
    ...extraChunks,
    pngChunk("IDAT", Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01])),
    pngChunk("IEND", Buffer.alloc(0)),
    trailing
  ]);
}

function buildMinimalJpeg(withExif = false, trailing: Buffer = Buffer.alloc(0)): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46]);
  const app1 = Buffer.from([0xff, 0xe1, 0x00, 0x0b, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50, 0x53]);
  const com = Buffer.from([0xff, 0xfe, 0x00, 0x07, 0x3c, 0x73, 0x63, 0x3e, 0x00]);
  // SOF0 64x64
  const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x40, 0x00, 0x40, 0x01, 0x01, 0x11, 0x00]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x06, 0x01, 0x01, 0x00, 0x00, 0x12, 0x34, 0xff, 0xd9]);
  return Buffer.concat([
    soi,
    app0,
    ...(withExif ? [app1, com] : []),
    sof0,
    sos,
    trailing
  ]);
}

function riffChunk(fourCc: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(fourCc, 0, 4, "ascii");
  head.writeUInt32LE(data.length, 4);
  const pad = data.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  return Buffer.concat([head, data, pad]);
}

function buildMinimalWebp(withMetadata = false, trailing: Buffer = Buffer.alloc(0)): Buffer {
  const vp8xData = Buffer.alloc(10);
  vp8xData[0] = withMetadata ? 0x0c : 0x00; // EXIF + XMP bits
  vp8xData[4] = 99;
  vp8xData[7] = 99;
  const vp8 = riffChunk("VP8 ", Buffer.from([0x01, 0x02, 0x03, 0x04]));
  const meta = withMetadata
    ? [riffChunk("EXIF", Buffer.from("GPS-SECRET")), riffChunk("XMP ", Buffer.from("<script/>"))]
    : [];
  const body = Buffer.concat([riffChunk("VP8X", vp8xData), vp8, ...meta]);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, 4, "ascii");
  header.writeUInt32LE(4 + body.length, 4);
  header.write("WEBP", 8, 4, "ascii");
  return Buffer.concat([header, body, trailing]);
}

test("[IMG-01] sanitizePng removes eXIf/tEXt metadata and trailing polyglot payloads", () => {
  const dirty = buildMinimalPng(
    [pngChunk("eXIf", Buffer.from("GPS-LAT-LON")), pngChunk("tEXt", Buffer.from("Comment\0<script>"))],
    Buffer.from("PK\x03\x04MALWARE_ZIP")
  );
  const clean = sanitizePng(dirty);
  assert.ok(clean);
  assert.equal(clean.includes(Buffer.from("GPS-LAT-LON")), false);
  assert.equal(clean.includes(Buffer.from("<script>")), false);
  assert.equal(clean.includes(Buffer.from("MALWARE_ZIP")), false);
});

test("[IMG-02] sanitizePng rejects oversized decompression-bomb dimensions", () => {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(25000, 0);
  ihdrData.writeUInt32BE(25000, 4);
  const bomb = Buffer.concat([sig, pngChunk("IHDR", ihdrData), pngChunk("IDAT", Buffer.from([1])), pngChunk("IEND", Buffer.alloc(0))]);
  assert.equal(sanitizePng(bomb), null);
});

test("[IMG-03] sanitizeJpeg strips EXIF APP1, COM comments, and trailing payload after EOI", () => {
  const dirty = buildMinimalJpeg(true, Buffer.from("MZ-TROJAN-APPENDED"));
  const clean = sanitizeJpeg(dirty);
  assert.ok(clean);
  assert.equal(clean.includes(Buffer.from("Exif")), false);
  assert.equal(clean.includes(Buffer.from("<sc>")), false);
  assert.equal(clean.includes(Buffer.from("MZ-TROJAN-APPENDED")), false);
  assert.equal(clean[clean.length - 2], 0xff);
  assert.equal(clean[clean.length - 1], 0xd9);
});

test("[IMG-04] sanitizeWebp removes EXIF/XMP chunks, clears VP8X flags, and strips trailing payload", () => {
  const dirty = buildMinimalWebp(true, Buffer.from("TRAILING_EXEC"));
  const clean = sanitizeWebp(dirty);
  assert.ok(clean);
  assert.equal(clean.includes(Buffer.from("GPS-SECRET")), false);
  assert.equal(clean.includes(Buffer.from("<script/>")), false);
  assert.equal(clean.includes(Buffer.from("TRAILING_EXEC")), false);
  // VP8X flags byte at offset 20 should have EXIF/XMP bits cleared
  assert.equal(clean[20]! & 0x0c, 0);
});

test("[IMG-05] sanitizeImageBuffer rejects unsupported MIME types or corrupted buffers", () => {
  assert.equal(sanitizeImageBuffer(Buffer.from("<svg></svg>"), "image/svg+xml"), null);
  assert.equal(sanitizeImageBuffer(Buffer.from("not an image"), "image/png"), null);
});
