// A small ZIP reader that never loads the whole archive.
// It reads the file list from the end of the ZIP, then only the few JSON files asked for,
// so a multi-gigabyte export full of photos and videos stays on disk.

export const MAX_TEXT = 512 * 1024 * 1024, MAX_LIST = 256 * 1024 * 1024; // far beyond any real export

const view = async (blob, from, to) => new DataView(await blob.slice(from, to).arrayBuffer());

export async function listZip(blob) {
  const tailStart = Math.max(0, blob.size - 65557);
  const tail = await view(blob, tailStart, blob.size);
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) !== 0x06054b50) continue;
    // The real record's comment runs exactly to the end of the file. A lookalike inside a comment does not.
    const end = i + 22 + tail.getUint16(i + 20, true);
    if (end === tail.byteLength) { e = i; break; }
    if (e < 0 && end < tail.byteLength) e = i; // fallback for a file with stray bytes after the ZIP
  }
  if (e < 0) throw new Error('not-a-zip');

  let count = tail.getUint16(e + 10, true);
  let size = tail.getUint32(e + 12, true);
  let offset = tail.getUint32(e + 16, true);

  // ZIP64: large exports keep their real numbers in a second record.
  if ((count === 0xffff || size === 0xffffffff || offset === 0xffffffff) && e >= 20 &&
      tail.getUint32(e - 20, true) === 0x07064b50) {
    const at = Number(tail.getBigUint64(e - 12, true));
    const z = await view(blob, at, at + 56);
    count = Number(z.getBigUint64(32, true));
    size = Number(z.getBigUint64(40, true));
    offset = Number(z.getBigUint64(48, true));
  }

  if (size === 0xffffffff || offset === 0xffffffff) throw new Error('zip64-record-missing');
  if (size > MAX_LIST || offset + size > tailStart + e) throw new Error('bad-directory');

  const dir = await view(blob, offset, offset + size);
  const text = new TextDecoder();
  const out = [];
  for (let p = 0, n = 0; n < count; n++) {
    // Stopping early would look like a complete export with activity missing.
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw new Error('incomplete-directory');
    const nameLen = dir.getUint16(p + 28, true);
    const extraLen = dir.getUint16(p + 30, true);
    const noteLen = dir.getUint16(p + 32, true);
    const f = {
      name: text.decode(new Uint8Array(dir.buffer, dir.byteOffset + p + 46, nameLen)),
      method: dir.getUint16(p + 10, true),
      packed: dir.getUint32(p + 20, true),
      size: dir.getUint32(p + 24, true),
      at: dir.getUint32(p + 42, true),
    };
    let x = p + 46 + nameLen;
    const xEnd = x + extraLen;
    while (x + 4 <= xEnd) {
      const id = dir.getUint16(x, true), len = dir.getUint16(x + 2, true);
      if (id === 1) {
        let q = x + 4;
        for (const key of ['size', 'packed', 'at']) {
          if (f[key] === 0xffffffff) { f[key] = Number(dir.getBigUint64(q, true)); q += 8; }
        }
      }
      x += 4 + len;
    }
    if (!f.name.endsWith('/')) out.push(f);
    p = xEnd + noteLen;
  }
  return out;
}

export async function readEntry(blob, f, max = MAX_TEXT) {
  if (f.size > max || f.packed > max) throw new Error('entry-too-big');
  const head = await view(blob, f.at, f.at + 30);
  const start = f.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const data = blob.slice(start, start + f.packed);
  if (f.method === 0) return data.text();
  if (f.method !== 8) throw new Error('unsupported-compression');
  // Count what really comes out, because a hostile ZIP can lie about its size.
  let seen = 0;
  const meter = new TransformStream({ transform(part, out) {
    seen += part.byteLength; if (seen > max) throw new Error('entry-too-big'); out.enqueue(part);
  } });
  return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(meter)).text();
}
