// Prototype of the Elm kernel bridge over the pdea WASM ABI version 2.
//
// A value is the canonical 40-byte record held as a 20-character string, one
// UTF-16 code unit per little-endian 16-bit word, so JavaScript === and
// Elm's == compare numbers. Units 0-7 hold n, 8-15 d, 16-17 the exponent and
// 18-19 the sign. Results are { ok: value } or { err: status, inexact? }.
//
// Fast path (fast.mjs): when both operands' numerators and denominators are
// safe integers and the exact result fits, the bridge computes it in
// JavaScript and skips the module. load(bytes, { fastPath: false }) bypasses
// it; results must be identical either way, which differential.mjs checks.

import * as F from "./fast.mjs";

const TEXT = 0, A = 256, B = 296, OUT = 336, UNITS = 20;
export const STATUS = { OK: 0, DIV0: 1, DOES_NOT_FIT: 2, INVALID: 3, INEXACT: 4, INTERNAL: 5, TOO_LONG: 6 };

const TWO16 = 65536, TWO32 = 4294967296, TWO48 = 281474976710656;

// The record of canonical parts with safe n and d.
function encode(p) {
	const n = p.n, d = p.d, nl = n >>> 0, nh = Math.floor(n / TWO32), dl = d >>> 0, dh = Math.floor(d / TWO32);
	return String.fromCharCode(
		nl & 0xffff, nl >>> 16, nh & 0xffff, nh >>> 16, 0, 0, 0, 0,
		dl & 0xffff, dl >>> 16, dh & 0xffff, dh >>> 16, 0, 0, 0, 0,
		p.e & 0xffff, (p.e >>> 16) & 0xffff, p.neg ? 1 : 0, 0);
}

// Parts of a record whose n and d are safe integers, otherwise null.
function decode(v) {
	const n3 = v.charCodeAt(3), d3 = v.charCodeAt(11);
	if ((n3 | d3) > 0x1f) return null;
	if ((v.charCodeAt(4) | v.charCodeAt(5) | v.charCodeAt(6) | v.charCodeAt(7)
		| v.charCodeAt(12) | v.charCodeAt(13) | v.charCodeAt(14) | v.charCodeAt(15)) !== 0) return null;
	return {
		neg: v.charCodeAt(18) === 1,
		n: v.charCodeAt(0) + v.charCodeAt(1) * TWO16 + v.charCodeAt(2) * TWO32 + n3 * TWO48,
		d: v.charCodeAt(8) + v.charCodeAt(9) * TWO16 + v.charCodeAt(10) * TWO32 + d3 * TWO48,
		e: v.charCodeAt(16) | (v.charCodeAt(17) << 16),
	};
}

export function load(bytes, options = {}) {
	const fast = options.fastPath ?? true;
	if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) throw new Error("the bridge needs a little-endian host");
	const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
	const need = { pdea_abi_version: 2, pdea_record_len: 40, pdea_text_cap: 256, pdea_scratch_len: 376 };
	for (const [k, v] of Object.entries(need)) {
		if (typeof x[k] !== "function" || x[k]() !== v) throw new Error(`pdea module: ${k} is not ${v}`);
	}
	const base = x.pdea_scratch();
	if (base % 2 !== 0) throw new Error("pdea module: scratch is not 2-byte aligned");
	// Views are cached and rebuilt only when memory grows (growth detaches
	// the old buffer); building them per call tripled the cost of an add.
	let buf = null, u8 = null, u16 = null, dv = null;
	const refresh = () => {
		if (x.memory.buffer !== buf) {
			buf = x.memory.buffer;
			u8 = new Uint8Array(buf, base, 376);
			u16 = new Uint16Array(buf, base, 188);
			dv = new DataView(buf, base, 376);
		}
	};
	const view = () => (refresh(), dv);

	const put = (off, v) => {
		refresh();
		const k = off >> 1;
		for (let i = 0; i < UNITS; i++) u16[k + i] = v.charCodeAt(i);
	};
	const get = (off) => {
		refresh();
		const m = u16, k = off >> 1;
		return String.fromCharCode(m[k], m[k + 1], m[k + 2], m[k + 3], m[k + 4], m[k + 5], m[k + 6], m[k + 7], m[k + 8], m[k + 9],
			m[k + 10], m[k + 11], m[k + 12], m[k + 13], m[k + 14], m[k + 15], m[k + 16], m[k + 17], m[k + 18], m[k + 19]);
	};
	const result = (status) =>
		status === STATUS.OK ? { ok: get(OUT) }
		: status === STATUS.INEXACT ? { ok: get(OUT), inexact: true }
		: { err: status };

	const exponentBits = x.pdea_profile();
	const prof = (() => {
		const v = view(), f = (o) => v.getUint32(OUT + o, true);
		return { exponentBits, word: f(0), exp: f(4), len: f(8), payload: f(12), expMin: v.getInt32(OUT + 16, true), expMax: v.getInt32(OUT + 20, true) };
	})();
	const L = { payload: prof.payload, expMin: prof.expMin, expMax: prof.expMax };

	// Counts of answers from the fast path and calls into the module.
	const stats = { fast: 0, module: 0 };
	const slow = (f) => { stats.module++; return f(); };

	const binary = (wasm, op) => {
		const viaModule = (a, b) => { stats.module++; put(A, a); put(B, b); return result(wasm()); };
		if (!fast) return viaModule;
		return (a, b) => {
			const pa = decode(a), pb = pa && decode(b), r = pb && op(pa, pb, L);
			if (r) { stats.fast++; return { ok: encode(r) }; }
			return viaModule(a, b);
		};
	};

	const u128 = (v, off, n) => { v.setBigUint64(off, n & 0xffffffffffffffffn, true); v.setBigUint64(off + 8, n >> 64n, true); };

	// fromParts: an unnormalized (sign, n, d, e), n and d BigInt, through pdea_from_ratio.
	function fromParts(negative, n, d, e) {
		return slow(() => {
			const v = view();
			u128(v, A, n); u128(v, A + 16, d); v.setInt32(A + 32, e, true); v.setUint32(A + 36, negative ? 1 : 0, true);
			return result(x.pdea_from_ratio());
		});
	}
	const safe = Number.isSafeInteger;
	const fastOk = (r) => (r ? (stats.fast++, { ok: encode(r) }) : null);

	return {
		profile: () => ({ ...prof }),
		stats: () => ({ ...stats }),
		fastPath: fast,
		fromString(s) {
			const bytes = new TextEncoder().encode(s);
			if (bytes.length > 256) return { err: STATUS.TOO_LONG };
			return slow(() => { refresh(); u8.set(bytes, TEXT); return result(x.pdea_from_decimal(bytes.length)); });
		},
		fromInt(i) {
			if (!safe(i)) return { err: STATUS.INVALID };
			return (fast && fastOk(F.fromInt(i, L))) || fromParts(i < 0, BigInt(Math.abs(i)), 1n, 0);
		},
		fromFraction(n, d) {
			if (!safe(n) || !safe(d)) return { err: STATUS.INVALID };
			if (d === 0) return { err: STATUS.DIV0 };
			return (fast && fastOk(F.fromFraction(n, d, L)))
				|| fromParts((n < 0) !== (d < 0) && n !== 0, BigInt(Math.abs(n)), BigInt(Math.abs(d)), 0);
		},
		fromParts,
		fromFloat(f) {
			return (fast && fastOk(F.fromFloat(f, L)))
				|| slow(() => { view().setFloat64(A, f, true); return result(x.pdea_from_binary64()); });
		},
		toFloat(v) {
			if (fast) {
				const p = decode(v), r = p && F.toFloat(p);
				if (r !== null && r !== undefined) { stats.fast++; return { ok: r }; }
			}
			return slow(() => {
				put(A, v);
				const s = x.pdea_to_binary64();
				return s === STATUS.OK ? { ok: view().getFloat64(OUT, true) } : { err: s };
			});
		},
		toString(v) {
			return slow(() => {
				put(A, v);
				const len = x.pdea_to_string();
				if (len < 0) return { err: -len };
				refresh();
				return { ok: new TextDecoder().decode(u8.slice(TEXT, TEXT + len)) };
			});
		},
		add: binary(x.pdea_add, F.add), sub: binary(x.pdea_sub, F.sub), mul: binary(x.pdea_mul, F.mul), div: binary(x.pdea_div, F.div),
		addTotal: binary(x.pdea_add_total, F.add), subTotal: binary(x.pdea_sub_total, F.sub),
		mulTotal: binary(x.pdea_mul_total, F.mul), divTotal: binary(x.pdea_div_total, F.div),
		compare(a, b) {
			if (fast) {
				const pa = decode(a), pb = pa && decode(b), r = pb && F.compare(pa, pb);
				if (r !== null && r !== undefined) { stats.fast++; return { ok: r }; }
			}
			return slow(() => {
				put(A, a); put(B, b);
				const s = x.pdea_compare();
				return s !== 0 ? { err: s } : { ok: view().getInt32(OUT, true) };
			});
		},
		// negate and abs stay in the kernel. A canonical nonzero n is odd, so
		// unit 0 is zero only for zero, which keeps sign 0.
		negate: (v) => (v.charCodeAt(0) === 0 ? v : v.slice(0, 18) + String.fromCharCode(v.charCodeAt(18) ^ 1) + v.slice(19)),
		abs: (v) => (v.charCodeAt(18) === 0 ? v : v.slice(0, 18) + "\0" + v.slice(19)),
		// The record as BigInt parts, for tests.
		parts(v) {
			const w = (i) => BigInt(v.charCodeAt(i));
			const big = (o) => { let r = 0n; for (let i = 7; i >= 0; i--) r = (r << 16n) | w(o + i); return r; };
			return { n: big(0), d: big(8), e: v.charCodeAt(16) | (v.charCodeAt(17) << 16), negative: v.charCodeAt(18) === 1 };
		},
		selftest: () => x.pdea_selftest(),
		moduleBytes: bytes.length,
	};
}
