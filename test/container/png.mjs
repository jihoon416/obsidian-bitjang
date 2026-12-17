// Minimal PNG reader (8-bit RGB/RGBA, as CDP screenshots are), to check real pixels.
import zlib from 'node:zlib';

export function decodePng(buffer) {
	let width, height, bpp;
	const data = [];
	for (let at = 8; at < buffer.length; ) {
		const length = buffer.readUInt32BE(at);
		const type = buffer.toString('ascii', at + 4, at + 8);
		const body = buffer.subarray(at + 8, at + 8 + length);
		if (type === 'IHDR') {
			width = body.readUInt32BE(0);
			height = body.readUInt32BE(4);
			if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6)) throw new Error('unsupported PNG');
			bpp = body[9] === 2 ? 3 : 4;
		} else if (type === 'IDAT') data.push(body);
		at += length + 12;
	}
	const raw = zlib.inflateSync(Buffer.concat(data));
	const stride = width * bpp;
	const out = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		for (let x = 0; x < stride; x++) {
			const a = x >= bpp ? out[y * stride + x - bpp] : 0;
			const b = y > 0 ? out[(y - 1) * stride + x] : 0;
			const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp] : 0;
			const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
			const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
			const predicted = [0, a, b, (a + b) >> 1, paeth][filter];
			out[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + predicted) & 255;
		}
	}
	return { width, height, pixel: (x, y) => [...out.subarray(y * stride + x * bpp, y * stride + x * bpp + 3)] };
}
