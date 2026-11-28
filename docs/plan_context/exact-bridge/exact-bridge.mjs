// Prototype of the Elm kernel bridge over the pdea WASM ABI version 2.
// A value is the canonical 40-byte record held as a 40-character string
// (one char per byte), so JavaScript === and Elm's == compare numbers.
// Results are { ok: value } or { err: status, inexact? }.

const TEXT = 0, A = 256, B = 296, OUT = 336, REC = 40;
export const STATUS = { OK: 0, DIV0: 1, DOES_NOT_FIT: 2, INVALID: 3, INEXACT: 4, INTERNAL: 5, TOO_LONG: 6 };

export function load(bytes) {
	const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
	const need = { pdea_abi_version: 2, pdea_record_len: 40, pdea_text_cap: 256, pdea_scratch_len: 376 };
	for (const [k, v] of Object.entries(need)) {
		if (typeof x[k] !== "function" || x[k]() !== v) throw new Error(`pdea module: ${k} is not ${v}`);
	}
	const base = x.pdea_scratch();
	// Views are cached and rebuilt only when memory grows (growth detaches
	// the old buffer); building them per call tripled the cost of an add.
	let buf = null, u8 = null, dv = null;
	const refresh = () => { if (x.memory.buffer !== buf) { buf = x.memory.buffer; u8 = new Uint8Array(buf, base, 376); dv = new DataView(buf, base, 376); } };
	const mem = () => (refresh(), u8);
	const view = () => (refresh(), dv);

	const put = (off, v) => { const m = mem(); for (let i = 0; i < REC; i++) m[off + i] = v.charCodeAt(i); };
	const get = (off) => { const m = mem(); let r = ""; for (let i = 0; i < REC; i++) r += String.fromCharCode(m[off + i]); return r; };
	const result = (status) =>
		status === STATUS.OK ? { ok: get(OUT) }
		: status === STATUS.INEXACT ? { ok: get(OUT), inexact: true }
		: { err: status };
	const bin = (f) => (a, b) => { put(A, a); put(B, b); return result(f()); };

	const u128 = (dv, off, n) => { dv.setBigUint64(off, n & 0xffffffffffffffffn, true); dv.setBigUint64(off + 8, n >> 64n, true); };
	const readU128 = (dv, off) => dv.getBigUint64(off, true) | (dv.getBigUint64(off + 8, true) << 64n);

	// fromParts: an unnormalized (sign, n, d, e) through pdea_from_ratio.
	function fromParts(negative, n, d, e) {
		const dv = view();
		u128(dv, A, n); u128(dv, A + 16, d); dv.setInt32(A + 32, e, true); dv.setUint32(A + 36, negative ? 1 : 0, true);
		return result(x.pdea_from_ratio());
	}
	const safe = (i) => Number.isSafeInteger(i);

	return {
		profile() {
			const exponentBits = x.pdea_profile();
			const dv = view();
			const f = (o) => dv.getUint32(OUT + o, true);
			return { exponentBits, word: f(0), exp: f(4), len: f(8), payload: f(12), expMin: dv.getInt32(OUT + 16, true), expMax: dv.getInt32(OUT + 20, true) };
		},
		fromString(s) {
			const bytes = new TextEncoder().encode(s);
			if (bytes.length > 256) return { err: STATUS.TOO_LONG };
			mem().set(bytes, TEXT);
			return result(x.pdea_from_decimal(bytes.length));
		},
		fromInt(i) {
			if (!safe(i)) return { err: STATUS.INVALID };
			return fromParts(i < 0, BigInt(Math.abs(i)), 1n, 0);
		},
		fromFraction(n, d) {
			if (!safe(n) || !safe(d)) return { err: STATUS.INVALID };
			if (d === 0) return { err: STATUS.DIV0 };
			return fromParts((n < 0) !== (d < 0) && n !== 0, BigInt(Math.abs(n)), BigInt(Math.abs(d)), 0);
		},
		fromParts,
		fromFloat(f) { view().setFloat64(A, f, true); return result(x.pdea_from_binary64()); },
		toFloat(v) {
			put(A, v);
			const s = x.pdea_to_binary64();
			return s === STATUS.OK ? { ok: view().getFloat64(OUT, true) } : { err: s };
		},
		toString(v) {
			put(A, v);
			const len = x.pdea_to_string();
			if (len < 0) return { err: -len };
			return { ok: new TextDecoder().decode(mem().slice(TEXT, TEXT + len)) };
		},
		add: bin(x.pdea_add), sub: bin(x.pdea_sub), mul: bin(x.pdea_mul), div: bin(x.pdea_div),
		addTotal: bin(x.pdea_add_total), subTotal: bin(x.pdea_sub_total), mulTotal: bin(x.pdea_mul_total), divTotal: bin(x.pdea_div_total),
		compare(a, b) { put(A, a); put(B, b); const s = x.pdea_compare(); if (s !== 0) return { err: s }; return { ok: view().getInt32(OUT, true) }; },
		// negate and abs stay in the kernel: flip or clear the sign byte, zero keeps sign 0.
		negate(v) { const n = readU128(new DataView(Uint8Array.from(v, (c) => c.charCodeAt(0)).buffer), 0); return n === 0n ? v : v.slice(0, 36) + String.fromCharCode(v.charCodeAt(36) ^ 1) + v.slice(37); },
		abs(v) { return v.slice(0, 36) + "\0" + v.slice(37); },
		parts(v) {
			const dv = new DataView(Uint8Array.from(v, (c) => c.charCodeAt(0)).buffer);
			return { n: readU128(dv, 0), d: readU128(dv, 16), e: dv.getInt32(32, true), negative: dv.getUint32(36, true) === 1 };
		},
		selftest: () => x.pdea_selftest(),
		moduleBytes: bytes.length,
	};
}
