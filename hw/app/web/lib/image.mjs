// Read the real type and pixel size of an uploaded file from its bytes (G2 type check, R4 size).
// Returns {type: "jpeg"|"png", width, height} or null when it is not a readable JPEG/PNG.

export function imageInfo(buf) {
  if (!buf || buf.length < 24) return null;

  // PNG: 8-byte signature, then IHDR with width/height big-endian
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
    const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
    return width > 0 && height > 0 ? { type: "png", width, height } : null;
  }

  // JPEG: walk the segments until a Start-Of-Frame marker
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 3 < buf.length) {
      if (buf[i] !== 0xff) return null;
      let marker = buf[i + 1];
      while (marker === 0xff && i + 2 < buf.length) { i++; marker = buf[i + 1]; } // fill bytes
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      if (marker === 0xd9 || marker === 0xda) return null; // EOI / SOS before any SOF
      const len = buf.readUInt16BE(i + 2);
      const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSOF) {
        if (i + 9 > buf.length) return null;
        const height = buf.readUInt16BE(i + 5), width = buf.readUInt16BE(i + 7);
        return width > 0 && height > 0 ? { type: "jpeg", width, height } : null;
      }
      i += 2 + len;
    }
  }
  return null;
}
