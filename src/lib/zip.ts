// A small zip writer (files stored without compression), so the export needs no package. Names are UTF-8.
// shortcut: no compression and no zip64, which is fine for a personal planner export; revisit if one ever nears 4 GB.

export interface ZipEntry {
	/** path inside the zip, '/'-separated */
	path: string;
	data: string | Uint8Array;
}

const TABLE = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();

export function crc32(bytes: Uint8Array): number {
	let c = 0xffffffff;
	for (const b of bytes) c = (TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();

export function makeZip(entries: readonly ZipEntry[], now: Date = new Date()): Uint8Array<ArrayBuffer> {
	if (entries.length > 65535) throw new Error('too many files for a zip');
	const seen = new Set<string>();
	// MS-DOS date and time, as zip stores them
	const dosTime = (now.getUTCHours() << 11) | (now.getUTCMinutes() << 5) | (now.getUTCSeconds() >> 1);
	const dosDate = ((Math.max(1980, now.getUTCFullYear()) - 1980) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate();

	const files = entries.map((e) => {
		if (seen.has(e.path)) throw new Error(`duplicate path in zip: ${e.path}`);
		seen.add(e.path);
		const data = typeof e.data === 'string' ? encoder.encode(e.data) : e.data;
		return { name: encoder.encode(e.path), data, crc: crc32(data) };
	});

	const parts: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	const push = (b: Uint8Array) => {
		parts.push(b);
		offset += b.length;
	};
	const header = (size: number) => {
		const b = new Uint8Array(size);
		return { b, v: new DataView(b.buffer) };
	};

	for (const f of files) {
		const { b, v } = header(30);
		v.setUint32(0, 0x04034b50, true);
		v.setUint16(4, 20, true); // version needed
		v.setUint16(6, 0x0800, true); // flags: names are UTF-8
		v.setUint16(8, 0, true); // method: stored
		v.setUint16(10, dosTime, true);
		v.setUint16(12, dosDate, true);
		v.setUint32(14, f.crc, true);
		v.setUint32(18, f.data.length, true);
		v.setUint32(22, f.data.length, true);
		v.setUint16(26, f.name.length, true);
		const at = offset;
		push(b);
		push(f.name);
		push(f.data);

		const c = header(46);
		c.v.setUint32(0, 0x02014b50, true);
		c.v.setUint16(4, 20, true);
		c.v.setUint16(6, 20, true);
		c.v.setUint16(8, 0x0800, true);
		c.v.setUint16(10, 0, true);
		c.v.setUint16(12, dosTime, true);
		c.v.setUint16(14, dosDate, true);
		c.v.setUint32(16, f.crc, true);
		c.v.setUint32(20, f.data.length, true);
		c.v.setUint32(24, f.data.length, true);
		c.v.setUint16(28, f.name.length, true);
		c.v.setUint32(42, at, true);
		central.push(c.b, f.name);
	}

	const cdStart = offset;
	for (const b of central) push(b);
	const end = header(22);
	end.v.setUint32(0, 0x06054b50, true);
	end.v.setUint16(8, files.length, true);
	end.v.setUint16(10, files.length, true);
	end.v.setUint32(12, offset - cdStart, true);
	end.v.setUint32(16, cdStart, true);
	push(end.b);

	const out = new Uint8Array(offset);
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}
