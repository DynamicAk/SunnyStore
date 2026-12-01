import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
const directory = new URL('../public/static/icons/', import.meta.url);
mkdirSync(directory, { recursive: true });
const crc = (bytes) => {
  let n = 0xffffffff;
  for (const byte of bytes) {
    n ^= byte;
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  }
  return (n ^ 0xffffffff) >>> 0;
};
function chunk(name, data) {
  const content = Buffer.concat([Buffer.from(name), data]),
    header = Buffer.alloc(4),
    tail = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  tail.writeUInt32BE(crc(content));
  return Buffer.concat([header, content, tail]);
}
for (const size of [192, 512]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = size * 3 + 1,
    rows = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = x / size - 0.5,
        dy = y / size - 0.5,
        r = Math.hypot(dx, dy),
        a = Math.atan2(dy, dx);
      const sun = r < 0.17 || (r > 0.205 && r < 0.285 && Math.abs(Math.sin(a * 4)) < 0.19);
      const color = sun ? [255, 218, 92] : [23, 87, 210];
      rows.set(color, y * stride + x * 3 + 1);
    }
  writeFileSync(
    new URL('sunny-' + size + '.png', directory),
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}
