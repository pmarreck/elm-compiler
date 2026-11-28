// Exact arithmetic in JavaScript numbers: the bridge's fast path.
//
// A value is { neg, n, d, e }, meaning (-1)^neg * n / d * 2^e, in pdea's
// canonical form: n and d odd and coprime, zero as n = 0, d = 1, e = 0 and
// neg = false. Every function returns the canonical result, or null when an
// operand or an intermediate is not a safe integer or the result does not
// fit the profile. On null the bridge asks the WASM module instead, so the
// module alone decides every error, rounding and saturation. The fast path
// only answers when the exact result is representable, and then the
// canonical record is unique, so both paths give the same record.
//
// Exactness: a safe integer (below 2^53 in magnitude) is exact in a double,
// and +, -, * of safe integers is exact whenever the true result is safe.
// When it is not, the double result has magnitude 2^53 or more (2^53 is
// representable and rounding is monotonic), so Number.isSafeInteger rejects
// it. % and division by a divisor of the dividend are exact too.

const safe = Number.isSafeInteger;
const TWO32 = 4294967296;
export const ZERO = Object.freeze({ neg: false, n: 0, d: 1, e: 0 });

// POW2[k + 1074] = 2^k for k in -1074..1023, built by exact doubling and halving.
const POW2 = new Float64Array(2098);
POW2[1074] = 1;
for (let k = 1; k <= 1023; k++) POW2[1074 + k] = POW2[1073 + k] * 2;
for (let k = 1; k <= 1074; k++) POW2[1074 - k] = POW2[1075 - k] / 2;
const pow2 = (k) => POW2[k + 1074];

// Trailing zero bits of a positive safe integer. x >>> 0 is x mod 2^32.
function ctz(x) {
	const lo = x >>> 0;
	if (lo !== 0) return 31 - Math.clz32(lo & -lo);
	const hi = Math.floor(x / TWO32);
	return 63 - Math.clz32(hi & -hi);
}

// Bit length of a non-negative safe integer.
function bitLen(x) {
	return x < TWO32 ? 32 - Math.clz32(x) : 64 - Math.clz32(Math.floor(x / TWO32));
}

function gcd(a, b) {
	while (b !== 0) {
		const t = a % b;
		a = b;
		b = t;
	}
	return a;
}

// pdea's fit rule: the bits between each odd number's leading and trailing
// one, summed, within the payload, and the exponent within range.
const middle = (len) => (len <= 1 ? 0 : len - 2);
function fits(n, d, e, L) {
	return middle(bitLen(n)) + middle(bitLen(d)) <= L.payload && e >= L.expMin && e <= L.expMax;
}

// Canonical form of (-1)^neg * n / d * 2^e for safe n >= 0 and d > 0.
export function normalize(neg, n, d, e, L) {
	if (n === 0) return ZERO;
	let z = ctz(n);
	if (z !== 0) { n /= pow2(z); e += z; }
	z = ctz(d);
	if (z !== 0) { d /= pow2(z); e -= z; }
	if (d !== 1 && n !== 1) {
		const g = gcd(n, d);
		if (g !== 1) { n /= g; d /= g; }
	}
	return fits(n, d, e, L) ? { neg, n, d, e } : null;
}

// a + (-1)^flip * b.
function addSigned(a, b, flip, L) {
	const bneg = b.neg !== flip;
	if (b.n === 0) return a;
	if (a.n === 0) return { neg: bneg, n: b.n, d: b.d, e: b.e };
	let x = a.n, y = b.n, e;
	if (a.e >= b.e) {
		const s = a.e - b.e;
		if (s > 53) return null;
		x *= pow2(s);
		e = b.e;
	} else {
		const s = b.e - a.e;
		if (s > 53) return null;
		y *= pow2(s);
		e = a.e;
	}
	if (!safe(x) || !safe(y)) return null;
	if (a.neg) x = -x;
	if (bneg) y = -y;
	let num, den;
	if (a.d === b.d) {
		num = x + y;
		den = a.d;
	} else {
		const p = x * b.d, q = y * a.d;
		den = a.d * b.d;
		if (!safe(p) || !safe(q) || !safe(den)) return null;
		num = p + q;
	}
	if (!safe(num)) return null;
	return num < 0 ? normalize(true, -num, den, e, L) : normalize(false, num, den, e, L);
}

export const add = (a, b, L) => addSigned(a, b, false, L);
export const sub = (a, b, L) => addSigned(a, b, true, L);

// Cross-canceling first keeps the products small and the result reduced:
// the operands are already coprime, so the result needs no further gcd.
export function mul(a, b, L) {
	if (a.n === 0 || b.n === 0) return ZERO;
	const g1 = a.n === 1 || b.d === 1 ? 1 : gcd(a.n, b.d);
	const g2 = b.n === 1 || a.d === 1 ? 1 : gcd(b.n, a.d);
	const n = (a.n / g1) * (b.n / g2), d = (a.d / g2) * (b.d / g1), e = a.e + b.e;
	if (!safe(n) || !safe(d) || !fits(n, d, e, L)) return null;
	return { neg: a.neg !== b.neg, n, d, e };
}

// Division by zero is left to the module, which reports it.
export function div(a, b, L) {
	if (b.n === 0) return null;
	if (a.n === 0) return ZERO;
	const g1 = a.n === 1 || b.n === 1 ? 1 : gcd(a.n, b.n);
	const g2 = a.d === 1 || b.d === 1 ? 1 : gcd(a.d, b.d);
	const n = (a.n / g1) * (b.d / g2), d = (a.d / g2) * (b.n / g1), e = a.e - b.e;
	if (!safe(n) || !safe(d) || !fits(n, d, e, L)) return null;
	return { neg: a.neg !== b.neg, n, d, e };
}

// -1, 0 or 1, or null.
export function compare(a, b) {
	const sa = a.n === 0 ? 0 : a.neg ? -1 : 1, sb = b.n === 0 ? 0 : b.neg ? -1 : 1;
	if (sa !== sb) return sa < sb ? -1 : 1;
	if (sa === 0 || (a.n === b.n && a.d === b.d && a.e === b.e)) return 0;
	// |v| lies strictly between 2^(l-1) and 2^(l+1), l = len(n) - len(d) + e.
	const la = bitLen(a.n) - bitLen(a.d) + a.e, lb = bitLen(b.n) - bitLen(b.d) + b.e;
	let m;
	if (la <= lb - 2) m = -1;
	else if (lb <= la - 2) m = 1;
	else {
		let x = a.n, y = b.n;
		if (a.e >= b.e) x *= pow2(a.e - b.e);
		else y *= pow2(b.e - a.e);
		const p = x * b.d, q = y * a.d;
		if (!safe(p) || !safe(q)) return null;
		m = p < q ? -1 : p > q ? 1 : 0;
	}
	return sa < 0 ? -m : m;
}

export function fromInt(i, L) {
	return i < 0 ? normalize(true, -i, 1, 0, L) : normalize(false, i, 1, 0, L);
}

// n and d safe integers, d not zero.
export function fromFraction(n, d, L) {
	return normalize((n < 0) !== (d < 0) && n !== 0, Math.abs(n), Math.abs(d), 0, L);
}

// Normal doubles only: zero is ZERO; subnormals, infinities and NaN go to
// the module. Needs a little-endian host, which the bridge checks.
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
export function fromFloat(f, L) {
	if (f === 0) return ZERO;
	f64[0] = f;
	const lo = u32[0], hi = u32[1], field = (hi >>> 20) & 0x7ff;
	if (field === 0 || field === 0x7ff) return null;
	return normalize(hi >>> 31 === 1, (hi & 0xfffff) * TWO32 + lo + 4503599627370496, 1, field - 1075, L);
}

// n / d is correctly rounded; scaling by 2^e is exact while the result stays
// normal, which |e| <= 960 guarantees since n / d lies in [2^-53, 2^53].
// No tie can arise: with d > 1 odd the value is not dyadic, and with d = 1
// the quotient is exact.
export function toFloat(a) {
	if (a.n === 0) return 0;
	if (a.e > 960 || a.e < -960) return null;
	const r = (a.n / a.d) * pow2(a.e);
	return a.neg ? -r : r;
}
