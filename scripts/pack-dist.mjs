/**
 * Packs dist/ into dist.zip — a tiny dependency-free ZIP (STORED) writer.
 * Run: npm run pack:web
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve('dist')
const OUT = path.resolve('dist.zip')

const files = []
;(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p)
    else files.push({ abs: p, rel: path.relative(ROOT, p).replaceAll('\\', '/') })
  }
})(ROOT)

/* CRC32 */
const table = new Int32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  table[n] = c
}
const crc32 = (buf) => {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const chunks = []
const central = []
let offset = 0

for (const f of files) {
  const data = readFileSync(f.abs)
  const nameBuf = Buffer.from(f.rel, 'utf8')
  const crc = crc32(data)

  /* ---- local file header (30 bytes + name + data) ---- */
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)       // version needed
  local.writeUInt16LE(0x0800, 6)   // UTF-8 filename flag
  local.writeUInt16LE(0, 8)        // method: STORED
  local.writeUInt16LE(0, 10)       // mod time
  local.writeUInt16LE(0, 12)       // mod date
  local.writeUInt32LE(crc, 14)
  local.writeUInt32LE(data.length, 18)
  local.writeUInt32LE(data.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  local.writeUInt16LE(0, 28)       // extra length
  chunks.push(local, nameBuf, data)

  /* ---- central directory record (46 bytes + name) ---- */
  const cen = Buffer.alloc(46)
  cen.writeUInt32LE(0x02014b50, 0)
  cen.writeUInt16LE(20, 4)         // version made by
  cen.writeUInt16LE(20, 6)         // version needed
  cen.writeUInt16LE(0x0800, 8)     // UTF-8 flag
  cen.writeUInt16LE(0, 10)         // method
  cen.writeUInt16LE(0, 12)         // mod time
  cen.writeUInt16LE(0, 14)         // mod date
  cen.writeUInt32LE(crc, 16)
  cen.writeUInt32LE(data.length, 20)
  cen.writeUInt32LE(data.length, 24)
  cen.writeUInt16LE(nameBuf.length, 28)
  cen.writeUInt16LE(0, 30)         // extra length
  cen.writeUInt16LE(0, 32)         // comment length
  cen.writeUInt16LE(0, 34)         // disk number
  cen.writeUInt16LE(0, 36)         // internal attrs
  cen.writeUInt32LE(0, 38)         // external attrs
  cen.writeUInt32LE(offset, 42)    // local header offset
  central.push(cen, nameBuf)

  offset += 30 + nameBuf.length + data.length
}

const centralBuf = Buffer.concat(central)

/* ---- end of central directory ---- */
const end = Buffer.alloc(22)
end.writeUInt32LE(0x06054b50, 0)
end.writeUInt16LE(0, 4)            // disk number
end.writeUInt16LE(0, 6)            // central dir disk
end.writeUInt16LE(files.length, 8)
end.writeUInt16LE(files.length, 10)
end.writeUInt32LE(centralBuf.length, 12)
end.writeUInt32LE(offset, 16)
end.writeUInt16LE(0, 20)

writeFileSync(OUT, Buffer.concat([...chunks, centralBuf, end]))
console.log(`✓ dist.zip — ${files.length} files, ${(statSync(OUT).size / 1024 / 1024).toFixed(1)} MB`)
