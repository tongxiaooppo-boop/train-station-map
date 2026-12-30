/** 隱藏簽名「海水」（使用者 2026-12-30 要求）：打包時寫進每張 webp 的檔案資訊（EXIF 作者、版權）。畫面不變、圖不重新壓縮；原始圖檔不動。 */
const chunk = (t, d) => { const n = Buffer.alloc(4); n.writeUInt32LE(d.length); return Buffer.concat([Buffer.from(t, 'latin1'), n, d, Buffer.alloc(d.length % 2)]); };
function exif(note) {   // 作者、版權欄只能放英文字母，中文放 XPAuthor（Windows 看檔案內容的「作者」）
  const v = [[0x13b, 2, Buffer.from('Haishui\0')], [0x8298, 2, Buffer.from(note + '\0', 'latin1')], [0x9c9d, 1, Buffer.from('海水\0', 'utf16le')]];
  const head = Buffer.alloc(10 + 12 * v.length + 4), body = []; head.write('II*\0', 'latin1'); head.writeUInt32LE(8, 4); head.writeUInt16LE(v.length, 8); let at = head.length;
  v.forEach(([t, k, s], i) => { const o = 10 + 12 * i; head.writeUInt16LE(t, o); head.writeUInt16LE(k, o + 2); head.writeUInt32LE(s.length, o + 4); head.writeUInt32LE(at, o + 8); const p = Buffer.concat([s, Buffer.alloc(s.length % 2)]); body.push(p); at += p.length; });
  return Buffer.concat([head, ...body]);
}
/** b：webp 檔；note：版權欄（英文）。回傳加了簽名的檔，已經有 EXIF 的原樣回傳 */
export function signWebp(b, note) {
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') throw new Error('不是 webp');
  const ch = []; for (let i = 12; i + 8 <= b.length;) { const n = b.readUInt32LE(i + 4); ch.push([b.toString('latin1', i, i + 4), Buffer.from(b.subarray(i + 8, i + 8 + n))]); i += 8 + n + n % 2; }
  if (ch.some(([t]) => t === 'EXIF')) return b;
  const [t, d] = ch[0];
  if (t === 'VP8X') d[0] |= 8;
  else {
    let w, h, a = 0; if (t === 'VP8 ') { w = d.readUInt16LE(6) & 0x3fff; h = d.readUInt16LE(8) & 0x3fff; } else { const x = d.readUInt32LE(1); w = (x & 0x3fff) + 1; h = (x >>> 14 & 0x3fff) + 1; a = x >>> 28 & 1; }
    const x = Buffer.alloc(10); x[0] = 8 | a << 4; x.writeUIntLE(w - 1, 4, 3); x.writeUIntLE(h - 1, 7, 3); ch.unshift(['VP8X', x]);
  }
  const k = ch.findIndex(([t]) => t === 'XMP '); ch.splice(k < 0 ? ch.length : k, 0, ['EXIF', exif(note)]);
  const out = Buffer.concat(ch.map(([t, d]) => chunk(t, d))), n = Buffer.alloc(4); n.writeUInt32LE(out.length + 4);
  return Buffer.concat([Buffer.from('RIFF'), n, Buffer.from('WEBP'), out]);
}
