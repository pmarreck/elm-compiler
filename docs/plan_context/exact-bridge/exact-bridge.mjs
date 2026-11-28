// Prototype of the Elm kernel bridge over the pdea WASM ABI version 2.
//
// A value is the canonical 40-byte record as raw binary: a plain object of
// ten 32-bit words in the record's order, n0-n3 (n, low word first), d0-d3,
// e (the exponent) and s (the sign), each held as a signed 32-bit integer.
// Records are canonical, so equal numbers have equal words: Elm's generic ==
// compares them field by field, and equal() compares the ten words directly.
// Copying a value in or out of the module is ten word moves. (A string of 40
// or 20 characters, tried first, needed per-character decoding and encoding.)
// Results are { ok: value } or { err: status, inexact? }.
//
// Fast path (fast.mjs): when both operands' numerators and denominators are
// safe integers and the exact result fits, the bridge computes it in
// JavaScript and skips the module. load(bytes, { fastPath: false }) bypasses
// it; results must be identical either way, which differential.mjs checks.

import * as F from "./fast.mjs";

const TEXT = 0, A = 256, B = 296, OUT = 336;
export const STATUS = { OK: 0, DIV0: 1, DOES_NOT_FIT: 2, INVALID: 3, INEXACT: 4, INTERNAL: 5, TOO_LONG: 6 };

const TWO32 = 4294967296;

// The record of canonical parts with safe n and d. n | 0 is n mod 2^32 as
// a signed word; the high word is below 2^21.
function encode(p) {
	const n = p.n, d = p.d;
	return { n0: n | 0, n1: Math.floor(n / TWO32), n2: 0, n3: 0, d0: d | 0, d1: Math.floor(d / TWO32), d2: 0, d3: 0, e: p.e, s: p.neg ? 1 : 0 };
}

// Parts of a record whose n and d are safe integers (high words zero and
// the second word below 2^21), otherwise null.
function decode(v) {
	if ((v.n2 | v.n3 | v.d2 | v.d3) !== 0 || (v.n1 >>> 21) !== 0 || (v.d1 >>> 21) !== 0) return null;
	return { neg: v.s === 1, n: (v.n0 >>> 0) + v.n1 * TWO32, d: (v.d0 >>> 0) + v.d1 * TWO32, e: v.e };
}

// What a kernel == for Exact compares: the ten words.
export function equal(a, b) {
	return a !== undefined && b !== undefined && a.n0 === b.n0 && a.n1 === b.n1 && a.n2 === b.n2 && a.n3 === b.n3
		&& a.d0 === b.d0 && a.d1 === b.d1 && a.d2 === b.d2 && a.d3 === b.d3 && a.e === b.e && a.s === b.s;
}

// Compiles and instantiates asynchronously, as a browser's main thread may
// require for a module of this size, then loads as below.
export async function loadAsync(bytes, options = {}) {
	const { instance } = await WebAssembly.instantiate(bytes, {});
	return load(bytes, { ...options, instance });
}

// options.instance: an instance of the module made from bytes, instead of
// compiling and instantiating synchronously here.
export function load(bytes, options = {}) {
	const fast = options.fastPath ?? true;
	if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) throw new Error("the bridge needs a little-endian host");
	const x = (options.instance ?? new WebAssembly.Instance(new WebAssembly.Module(bytes), {})).exports;
	const need = { pdea_abi_version: 2, pdea_record_len: 40, pdea_text_cap: 256, pdea_scratch_len: 376 };
	for (const [k, v] of Object.entries(need)) {
		if (typeof x[k] !== "function" || x[k]() !== v) throw new Error(`pdea module: ${k} is not ${v}`);
	}
	const base = x.pdea_scratch();
	if (base % 4 !== 0) throw new Error("pdea module: scratch is not 4-byte aligned");
	// Views are cached and rebuilt only when memory grows; building them per
	// call tripled the cost of an add. Growth detaches the old buffer, which
	// empties every view on it, so an empty i32 means rebuild. Reading
	// x.memory.buffer each time instead cost about 50 ns per module add in
	// V8, where the getter is a call into C++ (seen with perf).
	let u8 = null, i32 = null, dv = null;
	const refresh = () => {
		if (i32 === null || i32.length === 0) {
			const buf = x.memory.buffer;
			u8 = new Uint8Array(buf, base, 376);
			i32 = new Int32Array(buf, base, 94);
			dv = new DataView(buf, base, 376);
		}
	};
	const view = () => (refresh(), dv);

	const put = (off, v) => {
		refresh();
		const m = i32, k = off >> 2;
		m[k] = v.n0; m[k + 1] = v.n1; m[k + 2] = v.n2; m[k + 3] = v.n3;
		m[k + 4] = v.d0; m[k + 5] = v.d1; m[k + 6] = v.d2; m[k + 7] = v.d3;
		m[k + 8] = v.e; m[k + 9] = v.s;
	};
	const get = (off) => {
		refresh();
		const m = i32, k = off >> 2;
		return { n0: m[k], n1: m[k + 1], n2: m[k + 2], n3: m[k + 3], d0: m[k + 4], d1: m[k + 5], d2: m[k + 6], d3: m[k + 7], e: m[k + 8], s: m[k + 9] };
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
		// n0 is zero only for zero, which keeps sign 0.
		negate: (v) => (v.n0 === 0 ? v
			: { n0: v.n0, n1: v.n1, n2: v.n2, n3: v.n3, d0: v.d0, d1: v.d1, d2: v.d2, d3: v.d3, e: v.e, s: v.s ^ 1 }),
		abs: (v) => (v.s === 0 ? v
			: { n0: v.n0, n1: v.n1, n2: v.n2, n3: v.n3, d0: v.d0, d1: v.d1, d2: v.d2, d3: v.d3, e: v.e, s: 0 }),
		equal,
		// The record as BigInt parts, for tests.
		parts(v) {
			const w = (x) => BigInt(x >>> 0);
			return {
				n: w(v.n0) | (w(v.n1) << 32n) | (w(v.n2) << 64n) | (w(v.n3) << 96n),
				d: w(v.d0) | (w(v.d1) << 32n) | (w(v.d2) << 64n) | (w(v.d3) << 96n),
				e: v.e, negative: v.s === 1,
			};
		},
		selftest: () => x.pdea_selftest(),
		moduleBytes: bytes.length,
		// The pieces each operation is built from, for ladder.mjs to time one by one.
		internals: { put, get, result, exports: x, L, offsets: { A, B, OUT } },
	};
}

// Exported for ladder.mjs, which times the bridge piece by piece.
export const internals = { encode, decode };
