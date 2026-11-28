// Checks that the bridge's fast path changes no result: every operation runs
// through two bridges over the same module, one with the fast path and one
// without, and the results must be identical (records by their BigInt
// parts, independently of the bridge's equal(), floats with Object.is,
// statuses and the inexact flag exactly).
//
// A total operation shares its fast path with the checked one (add and
// addTotal both use fast.add), so the fast path answers one exactly when it
// answers the other. When it declines, both bridges make the same module
// call, and the module's rounding of a result that does not fit takes
// about 140 ms on exact128-e8 and 2.5 s on exact128-e12 (pdea c9b15b3). So
// a total operation runs when the checked operation's fast path answered,
// and for a random 0.2% of the rest, at most 8 of those per run.
// Usage: node differential.mjs MODULE.wasm [PAIRS] [SEED]
import { readFileSync } from "node:fs";
import { load } from "./exact-bridge.mjs";

const [path, pairsArg = "20000", seedArg = "1"] = process.argv.slice(2);
const bytes = readFileSync(path);
const FAST = load(bytes, { fastPath: true }), SLOW = load(bytes, { fastPath: false });
const prof = SLOW.profile();
const L = BigInt(prof.payload + 2);

// mulberry32: a small seeded generator, so a failure reproduces.
let seed = Number(seedArg) >>> 0;
const rand = () => {
	seed = (seed + 0x6d2b79f5) >>> 0;
	let t = seed;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = (xs) => xs[int(0, xs.length - 1)];
const bigBits = (bits) => { let r = 1n; for (let i = 1; i < bits; i++) r = (r << 1n) | BigInt(int(0, 1)); return r; };

const maxN = (1n << L) - 1n;
const special = [
	SLOW.fromInt(0).ok, SLOW.fromInt(1).ok, SLOW.fromInt(-1).ok, SLOW.fromFraction(1, 3).ok,
	SLOW.fromParts(false, maxN, 1n, prof.expMax).ok, SLOW.fromParts(false, 1n, maxN, prof.expMin).ok,
	SLOW.fromParts(true, maxN, 1n, prof.expMax).ok, SLOW.fromParts(true, 1n, maxN, prof.expMin).ok,
];
// Numerators and denominators at the safe-integer edges.
const edges = [1n, 3n, (1n << 26n) - 1n, (1n << 26n) + 1n, (1n << 52n) + 1n, (1n << 53n) - 1n, (1n << 53n) + 1n, (1n << 54n) - 1n];
const exponent = () => {
	const r = rand();
	if (r < 0.6) return int(-8, 8);
	if (r < 0.8) return int(-60, 60);
	return r < 0.9 ? int(prof.expMin, prof.expMin + 60) : int(prof.expMax - 60, prof.expMax);
};
const anyFloat = () => {
	const r = rand();
	if (r < 0.1) return pick([0, -0, NaN, Infinity, -Infinity, 5e-324, 2.2250738585072014e-308, Number.MAX_VALUE, 0.1, 1 / 3]);
	const m = rand() * 2 - 1;
	return m * 2 ** (r < 0.7 ? int(-60, 60) : int(-1074, 1023));
};

function value() {
	for (;;) {
		const r = rand();
		let v;
		if (r < 0.2) v = SLOW.fromInt(int(-1000, 1000));
		else if (r < 0.4) v = SLOW.fromFraction(int(-1000, 1000), int(1, 1000));
		else if (r < 0.75) v = SLOW.fromParts(rand() < 0.5, bigBits(int(1, 56)), bigBits(int(1, 56)), exponent());
		else if (r < 0.85) v = SLOW.fromParts(rand() < 0.5, pick(edges), pick(edges), exponent());
		else if (r < 0.92) v = SLOW.fromFloat(anyFloat());
		else return pick(special);
		if (v.ok !== undefined) return v.ok;
	}
}

const partsEqual = (a, b) => { const p = SLOW.parts(a), q = SLOW.parts(b); return p.n === q.n && p.d === q.d && p.e === q.e && p.negative === q.negative; };
const okSame = (a, b) => (typeof a === "object" && typeof b === "object" ? partsEqual(a, b) : Object.is(a, b));
const same = (x, y) => okSame(x.ok, y.ok) && x.err === y.err && x.inexact === y.inexact
	&& Object.keys(x).length === Object.keys(y).length;
const fastBy = {}, calls = {};
let failures = 0, cases = 0, sampled = 0;
function run(op, args) {
	const before = FAST.stats().fast;
	const x = FAST[op](...args), y = SLOW[op](...args);
	cases++;
	calls[op] = (calls[op] ?? 0) + 1;
	const answered = FAST.stats().fast - before;
	fastBy[op] = (fastBy[op] ?? 0) + answered;
	if (!same(x, y)) {
		failures++;
		if (failures <= 10) {
			const show = (a) => (typeof a === "object" ? JSON.stringify(FAST.parts(a), (k, v) => (typeof v === "bigint" ? `${v}` : v)) : String(a));
			console.log(`FAIL ${op}(${args.map(show).join(", ")}): fast ${JSON.stringify(x)}, module ${JSON.stringify(y)}`);
		}
	}
	return answered > 0;
}

const pairs = Number(pairsArg);
for (let i = 0; i < pairs; i++) {
	const a = value(), b = rand() < 0.1 ? a : value();
	for (const op of ["add", "sub", "mul", "div"]) {
		if (run(op, [a, b])) run(`${op}Total`, [a, b]);
		else if (sampled < 8 && rand() < 0.002) { sampled++; run(`${op}Total`, [a, b]); }
	}
	run("compare", [a, b]);
	run("toFloat", [a]);
	run("fromFloat", [anyFloat()]);
	const k = rand() < 0.5 ? int(-1000000, 1000000) : pick([2 ** 53 - 1, -(2 ** 53 - 1), 2 ** 53, 2 ** 52, 2 ** 31, 1.5]) * (rand() < 0.5 ? 1 : -1);
	run("fromInt", [k]);
	run("fromFraction", [int(-(2 ** 30), 2 ** 30) * (rand() < 0.3 ? 2 ** 22 : 1), rand() < 0.02 ? 0 : int(1, 2 ** 30) * (rand() < 0.3 ? -(2 ** 22) : 1)]);
}

const share = Object.keys(calls).map((op) => `${op} ${((100 * fastBy[op]) / calls[op]).toFixed(1)}%`).join(", ");
console.log(`${path.split("/").slice(-3).join("/")}: ${cases} cases from ${pairs} pairs (seed ${seedArg}), ${failures} differences; answered by the fast path: ${share}`);
process.exit(failures ? 1 : 0);
