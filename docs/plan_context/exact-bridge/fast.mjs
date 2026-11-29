// Exact arithmetic in JavaScript numbers: the bridge's fast path.
//
// Operands are the bridge's records (ten 32-bit words, n0-n3, d0-d3, e, s;
// see exact-bridge.mjs), meaning (-1)^s * n / d * 2^e in pdea's canonical
// form: n and d odd and coprime, zero as n = 0, d = 1, e = 0, s = 0. Each
// function reads the words it needs directly and writes its canonical
// result into R, returning true; it returns false (or null where the
// answer is a number) when an operand's n or d is not a safe integer, an
// intermediate is not one, or the result does not fit the profile. Nothing
// is allocated: perf showed the earlier parts objects, a normalize that was
// not inlined, and the garbage they made costing a quarter of a fast add.
//
// On false the bridge asks the WASM module instead, so the module alone
// decides every error, rounding and saturation. The fast path only answers
// when the exact result is representable, and then the canonical record is
// unique, so both paths give the same record.
//
// Exactness: a safe integer (below 2^53 in magnitude) is exact in a double,
// and +, -, * of safe integers is exact whenever the true result is safe.
// When it is not, the double result has magnitude 2^53 or more (2^53 is
// representable and rounding is monotonic), so Number.isSafeInteger rejects
// it. % and division by a divisor of the dividend are exact too.

const safe = Number.isSafeInteger;
const TWO32 = 4294967296;

// The last answer: canonical parts, valid after a call that returned true.
export const R = { neg: false, n: 0, d: 1, e: 0 };
const set = (neg, n, d, e) => { R.neg = neg; R.n = n; R.d = d; R.e = e; return true; };
const setZero = () => set(false, 0, 1, 0);

// A record's n and d are safe integers when the high words are zero and the
// second word is below 2^21; then these read them.
const narrow = (v) => (v.n2 | v.n3 | v.d2 | v.d3) === 0 && (v.n1 >>> 21) === 0 && (v.d1 >>> 21) === 0;
const numOf = (v) => (v.n0 >>> 0) + v.n1 * TWO32;
const denOf = (v) => (v.d0 >>> 0) + v.d1 * TWO32;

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

// Canonical form of (-1)^neg * n / d * 2^e for safe n >= 0 and d > 0, into R.
export function normalize(neg, n, d, e, L) {
	if (n === 0) return setZero();
	let z = ctz(n);
	if (z !== 0) { n /= pow2(z); e += z; }
	z = ctz(d);
	if (z !== 0) { d /= pow2(z); e -= z; }
	if (d !== 1 && n !== 1) {
		const g = gcd(n, d);
		if (g !== 1) { n /= g; d /= g; }
	}
	return fits(n, d, e, L) && set(neg, n, d, e);
}

// a + (-1)^flip * b.
function addSigned(a, b, flip, L) {
	if (!narrow(a) || !narrow(b)) return false;
	const aneg = a.s === 1, bneg = (b.s === 1) !== flip;
	let x = numOf(a), y = numOf(b);
	const ad = denOf(a), bd = denOf(b);
	if (y === 0) return set(aneg, x, ad, a.e);
	if (x === 0) return set(bneg, y, bd, b.e);
	let e;
	if (a.e >= b.e) {
		const s = a.e - b.e;
		if (s > 53) return false;
		x *= pow2(s);
		e = b.e;
	} else {
		const s = b.e - a.e;
		if (s > 53) return false;
		y *= pow2(s);
		e = a.e;
	}
	if (!safe(x) || !safe(y)) return false;
	if (aneg) x = -x;
	if (bneg) y = -y;
	let num, den;
	if (ad === bd) {
		num = x + y;
		den = ad;
	} else {
		const p = x * bd, q = y * ad;
		den = ad * bd;
		if (!safe(p) || !safe(q) || !safe(den)) return false;
		num = p + q;
	}
	if (!safe(num)) return false;
	return num < 0 ? normalize(true, -num, den, e, L) : normalize(false, num, den, e, L);
}

export const add = (a, b, L) => addSigned(a, b, false, L);
export const sub = (a, b, L) => addSigned(a, b, true, L);

// Cross-canceling first keeps the products small and the result reduced:
// the operands are already coprime, so the result needs no further gcd.
export function mul(a, b, L) {
	if (!narrow(a) || !narrow(b)) return false;
	const an = numOf(a), bn = numOf(b);
	if (an === 0 || bn === 0) return setZero();
	const ad = denOf(a), bd = denOf(b);
	const g1 = an === 1 || bd === 1 ? 1 : gcd(an, bd);
	const g2 = bn === 1 || ad === 1 ? 1 : gcd(bn, ad);
	const n = (an / g1) * (bn / g2), d = (ad / g2) * (bd / g1), e = a.e + b.e;
	if (!safe(n) || !safe(d) || !fits(n, d, e, L)) return false;
	return set(a.s !== b.s, n, d, e);
}

// Division by zero is left to the module, which reports it.
export function div(a, b, L) {
	if (!narrow(a) || !narrow(b)) return false;
	const an = numOf(a), bn = numOf(b);
	if (bn === 0) return false;
	if (an === 0) return setZero();
	const ad = denOf(a), bd = denOf(b);
	const g1 = an === 1 || bn === 1 ? 1 : gcd(an, bn);
	const g2 = ad === 1 || bd === 1 ? 1 : gcd(ad, bd);
	const n = (an / g1) * (bd / g2), d = (ad / g2) * (bn / g1), e = a.e - b.e;
	if (!safe(n) || !safe(d) || !fits(n, d, e, L)) return false;
	return set(a.s !== b.s, n, d, e);
}

// -1, 0 or 1, or null.
export function compare(a, b) {
	if (!narrow(a) || !narrow(b)) return null;
	const an = numOf(a), bn = numOf(b);
	const sa = an === 0 ? 0 : a.s === 1 ? -1 : 1, sb = bn === 0 ? 0 : b.s === 1 ? -1 : 1;
	if (sa !== sb) return sa < sb ? -1 : 1;
	const ad = denOf(a), bd = denOf(b);
	if (sa === 0 || (an === bn && ad === bd && a.e === b.e)) return 0;
	// |v| lies strictly between 2^(l-1) and 2^(l+1), l = len(n) - len(d) + e.
	const la = bitLen(an) - bitLen(ad) + a.e, lb = bitLen(bn) - bitLen(bd) + b.e;
	let m;
	if (la <= lb - 2) m = -1;
	else if (lb <= la - 2) m = 1;
	else {
		let x = an, y = bn;
		if (a.e >= b.e) x *= pow2(a.e - b.e);
		else y *= pow2(b.e - a.e);
		const p = x * bd, q = y * ad;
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

// Normal doubles only: zero is zero; subnormals, infinities and NaN go to
// the module. Needs a little-endian host, which the bridge checks.
const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
export function fromFloat(f, L) {
	if (f === 0) return setZero();
	f64[0] = f;
	const lo = u32[0], hi = u32[1], field = (hi >>> 20) & 0x7ff;
	if (field === 0 || field === 0x7ff) return false;
	return normalize(hi >>> 31 === 1, (hi & 0xfffff) * TWO32 + lo + 4503599627370496, 1, field - 1075, L);
}

// n / d is correctly rounded; scaling by 2^e is exact while the result stays
// normal, which |e| <= 960 guarantees since n / d lies in [2^-53, 2^53].
// No tie can arise: with d > 1 odd the value is not dyadic, and with d = 1
// the quotient is exact. A number, or null.
export function toFloat(a) {
	if (!narrow(a)) return null;
	const n = numOf(a);
	if (n === 0) return 0;
	if (a.e > 960 || a.e < -960) return null;
	const r = (n / denOf(a)) * pow2(a.e);
	return a.s === 1 ? -r : r;
}
