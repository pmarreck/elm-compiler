// Simulates rounding policies for Exact on game-like loops, in BigInt.
//   full: today's policy, round only when the 128-bit layout overflows, to
//         the closest value the layout holds (taken from the real module);
//   boxW: round only when the layout overflows, but to the closest value
//         whose numerator and denominator are both below 2^53;
//   box:  keep every value's numerator and denominator below 2^53, rounding
//         any result that exceeds that.
// Usage: node rounding-sim.mjs EXACT128_E8_MODULE.wasm [STEPS]
// Reports, per policy: how many operations the bridge's fast path could
// answer (inputs and exact result all below 2^53), how many need the module
// for an exact wide result, how many round; and the error against the
// exact rational result, in bits (log2 of the relative error).
import { readFileSync } from "node:fs";
import { load } from "./exact-bridge.mjs";

const N = (1n << 53n) - 1n, PAYLOAD = 105, EMIN = -128, EMAX = 127;
const bl = (x) => (x === 0n ? 0 : x.toString(2).length);
const abs = (x) => (x < 0n ? -x : x);
const gcd = (a, b) => { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a; };
const ctz = (x) => { let z = 0; while ((x & 1n) === 0n) { x >>= 1n; z++; } return z; };
const ZERO = { neg: false, n: 0n, d: 1n, e: 0 };
function norm(neg, n, d, e) {
	if (n === 0n) return ZERO;
	let z = ctz(n); n >>= BigInt(z); e += z;
	z = ctz(d); d >>= BigInt(z); e -= z;
	const g = gcd(n, d);
	return { neg, n: n / g, d: d / g, e };
}
const frac = (v) => (v.e >= 0 ? [v.n << BigInt(v.e), v.d] : [v.n, v.d << BigInt(-v.e)]);
const mul = (a, b) => norm(a.neg !== b.neg, a.n * b.n, a.d * b.d, a.e + b.e);
function add(a, b) {
	if (a.n === 0n) return b;
	if (b.n === 0n) return a;
	const e = Math.min(a.e, b.e);
	const x = (a.neg ? -1n : 1n) * (a.n << BigInt(a.e - e)) * b.d, y = (b.neg ? -1n : 1n) * (b.n << BigInt(b.e - e)) * a.d;
	const s = x + y;
	return norm(s < 0n, abs(s), a.d * b.d, e);
}
const middle = (len) => (len <= 1 ? 0 : len - 2);
const fits = (v) => v.n === 0n || (middle(bl(v.n)) + middle(bl(v.d)) <= PAYLOAD && v.e >= EMIN && v.e <= EMAX);
const inBox = (v) => v.n <= N && v.d <= N && v.e >= EMIN && v.e <= EMAX;

// Closest p/q to P/Q with p, q <= N: the last convergent or the largest
// semiconvergent within the box.
function bestBox(P, Q) {
	let h0 = 0n, h1 = 1n, k0 = 1n, k1 = 0n, p = P, q = Q;
	for (;;) {
		const a = p / q, h2 = a * h1 + h0, k2 = a * k1 + k0;
		if (h2 > N || k2 > N) {
			const t = [h1 > 0n ? (N - h0) / h1 : N, k1 > 0n ? (N - k0) / k1 : N].reduce((x, y) => (x < y ? x : y));
			const cands = [[h1, k1]];
			if (t >= 1n) cands.push([t * h1 + h0, t * k1 + k0]);
			let best = null, bestErr = null;
			for (const [cp, cq] of cands) {
				if (cq === 0n) continue;
				const errN = abs(cp * Q - P * cq), errD = cq * Q;
				if (best === null || errN * bestErr[1] < bestErr[0] * errD) { best = [cp, cq]; bestErr = [errN, errD]; }
			}
			return best;
		}
		[h0, h1, k0, k1] = [h1, h2, k1, k2];
		const r = p - a * q;
		if (r === 0n) return [h2, k2];
		[p, q] = [q, r];
	}
}
// Round a value into the box, trying the exponents around its magnitude.
function roundBox(v) {
	const [P, Q] = frac(v);
	const s0 = bl(Q) - bl(P);
	let best = null, bestErr = null;
	for (const s of [s0 - 1, s0, s0 + 1]) {
		const [sp, sq] = s >= 0 ? [P << BigInt(s), Q] : [P, Q << BigInt(-s)];
		const [p, q] = bestBox(sp, sq);
		const c = norm(v.neg, p, q, -s);
		const [cp, cq] = frac(c);
		const errN = abs(cp * Q - P * cq), errD = cq * Q;
		if (best === null || errN * bestErr[1] < bestErr[0] * errD) { best = c; bestErr = [errN, errD]; }
	}
	return best;
}
// log2 of |a - b| / |b|, or -Infinity when equal.
function relErrBits(a, b) {
	const [ap, aq] = frac(a), [bp, bq] = frac(b);
	const sa = a.neg ? -1n : 1n, sb = b.neg ? -1n : 1n;
	const num = abs(sa * ap * bq - sb * bp * aq), den = abs(bp * aq);
	if (num === 0n) return -Infinity;
	return bl(num) - bl(den);
}

// Policies other than "full" round in this file.
const policies = {
	boxW: (exact) => (fits(exact) ? exact : roundBox(exact)),
	box: (exact) => (inBox(exact) ? exact : roundBox(exact)),
};

// The real module's total operations, for "full".
const E = load(readFileSync(process.argv[2]), { fastPath: false });
const toRec = (v) => E.fromParts(v.neg, v.n, v.d, v.e).ok;
const fromRec = (r) => { const p = E.parts(r); return { neg: p.negative, n: p.n, d: p.d, e: p.e }; };
function fullOp(op, a, b) {
	const r = E[op === "mul" ? "mulTotal" : "addTotal"](toRec(a), toRec(b));
	return fromRec(r.ok);
}

function run(policy, steps, workload) {
	const tally = { fast: 0, wide: 0, round: 0 }, local = [];
	const op = (kind, a, b) => {
		const exact = kind === "mul" ? mul(a, b) : add(a, b);
		const res = policy === "full" ? (fits(exact) ? exact : fullOp(kind, a, b)) : policies[policy](exact);
		if (res !== exact) { tally.round++; local.push(relErrBits(res, exact)); }
		else if (inBox(a) && inBox(b) && inBox(exact)) tally.fast++;
		else tally.wide++;
		return res;
	};
	const out = workload(op, steps);
	return { tally, local, out };
}
const v = (n, d) => norm(n < 0n, abs(n), d, 0);
const workloads = {
	// v = v * 0.98
	damping: (op, steps) => { let x = v(1n, 1n); const k = v(49n, 50n); for (let i = 0; i < steps; i++) x = op("mul", x, k); return [x]; },
	// vel = vel * 0.98; pos = pos + vel * (1/60)
	integrate: (op, steps) => {
		let vel = v(10n, 1n), pos = v(0n, 1n); const k = v(49n, 50n), dt = v(1n, 60n);
		for (let i = 0; i < steps; i++) { vel = op("mul", vel, k); pos = op("add", pos, op("mul", vel, dt)); }
		return [vel, pos];
	},
};
const exactRef = {
	damping: (steps) => [norm(false, 49n ** BigInt(steps), 50n ** BigInt(steps), 0)],
	integrate: (steps) => { let vel = v(10n, 1n), pos = v(0n, 1n); const k = v(49n, 50n), dt = v(1n, 60n); for (let i = 0; i < steps; i++) { vel = mul(vel, k); pos = add(pos, mul(vel, dt)); } return [vel, pos]; },
};
const floatRef = {
	damping: (steps) => { let x = 1; for (let i = 0; i < steps; i++) x *= 0.98; return [x]; },
	integrate: (steps) => { let vel = 10, pos = 0; for (let i = 0; i < steps; i++) { vel *= 0.98; pos += vel * (1 / 60); } return [vel, pos]; },
};
const steps = Number(process.argv[3] ?? 40);
for (const [name, w] of Object.entries(workloads)) {
	const ref = exactRef[name](steps), fl = floatRef[name](steps);
	const flErr = fl.map((f, i) => { const r = ref[i], [p, q] = frac(r); const x = Number(p * 10n ** 30n / q) / 1e30 * (r.neg ? -1 : 1); return Math.log2(Math.abs(f - x) / Math.abs(x)).toFixed(1); });
	console.log(`${name}, ${steps} steps; Float64 final error: ${flErr.join(", ")} bits`);
	for (const policy of ["full", "boxW", "box"]) {
		const { tally, local, out } = run(policy, steps, w);
		const worst = local.length ? Math.max(...local) : -Infinity, mean = local.length ? local.reduce((s, x) => s + x, 0) / local.length : -Infinity;
		const fin = out.map((x, i) => relErrBits(x, ref[i]));
		console.log(`  ${policy.padEnd(5)} fast ${String(tally.fast).padStart(4)}  exact wide ${String(tally.wide).padStart(4)}  rounded ${String(tally.round).padStart(4)}  per rounding: mean ${mean.toFixed(1)}, worst ${worst} bits  final error: ${fin.join(", ")} bits`);
	}
}
