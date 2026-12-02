import { crc32 } from '../zip';

/** A tiny zip reader for the tests: walks the central directory and checks every CRC. */
export function readZip(zip: Uint8Array): Map<string, string> {
	const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
	let end = zip.length - 22;
	while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
	if (end < 0) throw new Error('no end-of-central-directory record');
	const count = v.getUint16(end + 10, true);
	let p = v.getUint32(end + 16, true);
	const out = new Map<string, string>();
	for (let i = 0; i < count; i++) {
		if (v.getUint32(p, true) !== 0x02014b50) throw new Error('bad central directory entry');
		const crc = v.getUint32(p + 16, true);
		const size = v.getUint32(p + 24, true);
		const nameLen = v.getUint16(p + 28, true);
		const extraLen = v.getUint16(p + 30, true);
		const commentLen = v.getUint16(p + 32, true);
		const local = v.getUint32(p + 42, true);
		const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
		if (v.getUint32(local, true) !== 0x04034b50) throw new Error('bad local header');
		const dataStart = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
		const data = zip.subarray(dataStart, dataStart + size);
		if (crc32(data) !== crc) throw new Error(`CRC mismatch for ${name}`);
		out.set(name, new TextDecoder().decode(data));
		p += 46 + nameLen + extraLen + commentLen;
	}
	return out;
}
