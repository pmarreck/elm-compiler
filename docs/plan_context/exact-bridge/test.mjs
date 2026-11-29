// Checks the pdea ABI v2 module through the prototype Elm kernel bridge.
// Usage: node test.mjs MODULE.wasm EXPONENT_BITS
// EXACT_FAST_PATH=0 bypasses the bridge's JavaScript fast path.
// Expected values are computed here with BigInt rationals, not by pdea.
import { readFileSync } from "node:fs";
import { load, STATUS } from "./exact-bridge.mjs";

const [path, expBitsArg] = process.argv.slice(2);
const E = load(readFileSync(path), { fastPath: process.env.EXACT_FAST_PATH !== "0" });
const expBits = Number(expBitsArg);
let failures = 0, checks = 0;
const check = (name, cond, detail = "") => { checks++; if (!cond) { failures++; console.log(`FAIL ${name} ${detail}`); } };
const ok = (r, name) => { if (r.err !== undefined) { failures++; checks++; console.log(`FAIL ${name}: status ${r.err}`); return null; } return r.ok; };

// Rational value of a record: [num, den] with den > 0, reduced.
const gcd = (a, b) => { a = a < 0n ? -a : a; while (b) [a, b] = [b, a % b]; return a; };
const rat = (n, d) => { if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d) || 1n; return [n / g, d / g]; };
const value = (v) => { const p = E.parts(v); let n = p.n, d = p.d; if (p.e >= 0) n <<= BigInt(p.e); else d <<= BigInt(-p.e); return rat(p.negative ? -n : n, d); };
const eqRat = (a, b) => a[0] === b[0] && a[1] === b[1];

// Profile.
const prof = E.profile();
const payload = 128 - 1 - expBits - 14;
check("selftest", E.selftest() === 0);
check("profile", prof.exponentBits === expBits && prof.word === 128 && prof.exp === expBits && prof.len === 7 && prof.payload === payload
	&& prof.expMin === -(1 << (expBits - 1)) && prof.expMax === (1 << (expBits - 1)) - 1, JSON.stringify(prof));
const L = BigInt(payload + 2);

// Exactness and canonical equality: E.equal compares the record's words, as
// a kernel == would; elmEq is Elm's generic structural == on the same values.
const eq = E.equal;
const elmEq = (x, y) => { if (x === y) return true; for (const k in x) if (x[k] !== y[k]) return false; return true; };
const s = (t) => ok(E.fromString(t), `fromString ${t}`);
const zero = ok(E.fromInt(0), "zero"), one = ok(E.fromInt(1), "one");
const third = ok(E.fromFraction(1, 3), "1/3");
const sum = ok(E.add(s("0.1"), s("0.2")), "add");
check("0.1 + 0.2 == 0.3", eq(sum, s("0.3")) && elmEq(sum, s("0.3")));
check("0.1 + 0.2 /= 0.4 under both equalities", !eq(sum, s("0.4")) && !elmEq(sum, s("0.4")));
check("1/3 * 3 == 1", eq(ok(E.mul(third, ok(E.fromInt(3), "3")), "mul"), one));
check("2/6 == 1/3", eq(ok(E.fromFraction(2, 6), "2/6"), third));
check("-1/-3 == 1/3", eq(ok(E.fromFraction(-1, -3), "-1/-3"), third));
check("1/-3 == negate 1/3", eq(ok(E.fromFraction(1, -3), "1/-3"), E.negate(third)));
check("negate 0 == 0", eq(E.negate(zero), zero) && eq(ok(E.fromFraction(0, -5), "0/-5"), zero));
check("abs (negate 1/3) == 1/3", eq(E.abs(E.negate(third)), third));
// Small subtraction, division and comparison, including the shortcuts for
// zero operands, against values worked out here.
check("1.25 - 0.5 = 3/4", eqRat(value(ok(E.sub(s("1.25"), s("0.5")), "sub")), [3n, 4n]));
check("0.5 - 1.25 = -3/4", eqRat(value(ok(E.sub(s("0.5"), s("1.25")), "sub")), [-3n, 4n]));
check("1/3 - 0 = 1/3 and 0 - 1/3 = -1/3", eqRat(value(ok(E.sub(third, zero), "sub")), [1n, 3n]) && eqRat(value(ok(E.sub(zero, third), "sub")), [-1n, 3n]));
check("1/3 - 1/3 = 0", eq(ok(E.sub(third, third), "sub"), zero));
check("0.75 / 0.25 = 3", eqRat(value(ok(E.div(s("0.75"), s("0.25")), "div")), [3n, 1n]));
check("1/3 / -2 = -1/6", eqRat(value(ok(E.div(third, ok(E.fromInt(-2), "-2")), "div")), [-1n, 6n]));
check("compare 0.5 1.25 = -1, compare -1/3 1/3 = -1, compare 1/3 1/3 = 0",
	E.compare(s("0.5"), s("1.25")).ok === -1 && E.compare(E.negate(third), third).ok === -1 && E.compare(third, third).ok === 0);
// Pairs of canonical values that differ in exactly one of the ten words.
const one1 = (neg, n, d, e) => ok(E.fromParts(neg, n, d, e), `${n}/${d}`);
const base = one1(false, 1n, 1n, 0);
const words = { n0: one1(false, 3n, 1n, 0), e: one1(false, 1n, 1n, 1), s: one1(true, 1n, 1n, 0), d0: one1(false, 1n, 3n, 0) };
for (const [i, w] of ["1", "2", "3"].entries()) {
	words[`n${w}`] = one1(false, 1n + (1n << BigInt(32 * (i + 1))), 1n, 0);
	words[`d${w}`] = one1(false, 1n, 1n + (1n << BigInt(32 * (i + 1))), 0);
}
for (const [w, v] of Object.entries(words)) {
	const differs = Object.keys(v).filter((k) => v[k] !== base[k]);
	check(`differs only in ${w}`, differs.length === 1 && differs[0] === w, differs.join(","));
	check(`unequal when only ${w} differs`, !eq(v, base) && !eq(base, v) && !elmEq(v, base));
	check(`equal to a rebuilt copy (${w})`, eq(v, { ...v }) && elmEq(v, { ...v }));
}
check("value 1/3", eqRat(value(third), [1n, 3n]));
check("value 0.1", eqRat(value(s("0.1")), [1n, 10n]));
check("value -12.5e3", eqRat(value(s("-12.5e3")), [-12500n, 1n]));

// MAX, MIN and the total policy.
const maxN = (1n << L) - 1n;
const MAX = ok(E.fromParts(false, maxN, 1n, prof.expMax), "MAX");
const MIN = ok(E.fromParts(false, 1n, maxN, prof.expMin), "MIN");
check("MAX value", eqRat(value(MAX), [maxN << BigInt(prof.expMax), 1n]));
check("above MAX does not fit", E.fromParts(false, maxN + 2n, 1n, prof.expMax).err === STATUS.DOES_NOT_FIT);
check("MAX + MAX checked", E.add(MAX, MAX).err === STATUS.DOES_NOT_FIT);
let r = E.addTotal(MAX, MAX);
check("MAX + MAX total saturates", eq(r.ok, MAX) && r.inexact === true);
r = E.mulTotal(MAX, ok(E.fromInt(-2), "-2"));
check("MAX * -2 total is -MAX", eq(r.ok, E.negate(MAX)) && r.inexact === true);
check("MIN * MIN checked", E.mul(MIN, MIN).err === STATUS.DOES_NOT_FIT);
r = E.mulTotal(MIN, MIN);
check("MIN * MIN total is MIN", eq(r.ok, MIN) && r.inexact === true);
r = E.mulTotal(E.negate(MIN), MIN);
check("-MIN * MIN total is -MIN", eq(r.ok, E.negate(MIN)) && r.inexact === true);
r = E.addTotal(one, one);
check("exact total has no inexact flag", eq(r.ok, ok(E.fromInt(2), "2")) && r.inexact === undefined);

// In-range rounding: 1e-23 * 1e-24 needs denominator 5^47 (110 bits).
const tiny = [1n, 10n ** 47n];
check("1e-47 checked does not fit", E.mul(s("1e-23"), s("1e-24")).err === STATUS.DOES_NOT_FIT);
r = E.mulTotal(s("1e-23"), s("1e-24"));
if (check("1e-47 total is inexact", r.ok !== undefined && r.inexact === true), r.ok !== undefined) {
	const [n, d] = value(r.ok);
	// |n/d - 1/10^47| * 10^47 * 2^60 < 1, i.e. relative error below 2^-60.
	const err = n * tiny[1] - d; const absErr = err < 0n ? -err : err;
	check("1e-47 total is close", absErr * (1n << 60n) < d, `got ${n}/${d}`);
	const p = E.parts(r.ok);
	check("rounded result is canonical", eq(ok(E.fromParts(p.negative, p.n, p.d, p.e), "reparse"), r.ok));
}

// Division, comparison.
check("1/0 checked", E.div(one, zero).err === STATUS.DIV0);
check("1/0 total", E.divTotal(one, zero).err === STATUS.DIV0);
check("0/0", E.div(zero, zero).err === STATUS.DIV0);
check("compare 1/3 > 0.3333", ok(E.compare(third, s("0.3333")), "cmp") === 1);
check("compare equal", ok(E.compare(third, third), "cmp") === 0);
check("compare -1 < 1", ok(E.compare(E.negate(one), one), "cmp") === -1);

// binary64.
const f01 = ok(E.fromFloat(0.1), "fromFloat 0.1");
check("fromFloat 0.1 is the double's exact value", eqRat(value(f01), [3602879701896397n, 36028797018963968n]));
check("toFloat round trip", ok(E.toFloat(f01), "toFloat") === 0.1);
check("toFloat 1/3", ok(E.toFloat(third), "toFloat") === 1 / 3);
check("NaN invalid", E.fromFloat(NaN).err === STATUS.INVALID && E.fromFloat(Infinity).err === STATUS.INVALID);
check("-0 is zero", eq(ok(E.fromFloat(-0), "-0"), zero));
const sub = E.fromFloat(5e-324), norm = E.fromFloat(2.2250738585072014e-308);
if (expBits === 8) check("subnormal and smallest normal do not fit e8", sub.err === STATUS.DOES_NOT_FIT && norm.err === STATUS.DOES_NOT_FIT);
else check("subnormal and smallest normal fit e12", eqRat(value(sub.ok), [1n, 1n << 1074n]) && eqRat(value(norm.ok), [1n, 1n << 1022n]));

// Text.
check("toString 1/3", ok(E.toString(third), "toString") === "1/3", E.toString(third).ok);
check("toString 0.25", ok(E.toString(s("0.25")), "toString") === "0.25", E.toString(s("0.25")).ok);
check("toString -1.5", ok(E.toString(s("-1.5")), "toString") === "-1.5", E.toString(s("-1.5")).ok);
for (const bad of [".5", "5.", "1e", " 1", "0x10", "1/3"]) check(`reject ${JSON.stringify(bad)}`, E.fromString(bad).err === STATUS.INVALID);
check("text over 256 bytes", E.fromString("1".repeat(257)).err === STATUS.TOO_LONG);
const maxText = E.toString(MAX);
check("toString MAX round-trips when it fits", maxText.err !== undefined || expBits !== 8 || eq(E.fromString(maxText.ok).ok, MAX), JSON.stringify(maxText));

// Memory growth detaches the module's buffer, so every copying path must
// notice and use fresh views. Grow it directly before each path's first use.
{
	const mem = E.internals.exports.memory, grow = () => { const before = mem.buffer.byteLength; mem.grow(1); return mem.buffer.byteLength > before; };
	const w = E.fromParts(false, (1n << 60n) + 1n, 3n, 0).ok; // too wide for the fast path
	check("grow before add", grow());
	const sum = E.add(w, w);
	check("module add after growth", sum.ok !== undefined && eqRat(value(sum.ok), [(1n << 61n) + 2n, 3n]), JSON.stringify(sum.err));
	check("grow before toString", grow());
	check("toString after growth", E.toString(third).ok === "1/3", JSON.stringify(E.toString(third)));
	check("grow before fromParts", grow());
	const v = E.fromParts(true, 3n, 5n, 1);
	check("fromParts after growth", v.ok !== undefined && eqRat(value(v.ok), [-6n, 5n]), JSON.stringify(v.err));
	check("grow before fromString", grow());
	check("fromString after growth", eqRat(value(ok(E.fromString("0.75"), "fromString after growth")), [3n, 4n]));
}
// The module may also grow memory during a call, after the operands went in,
// so copying the result out must notice too: here pdea_add grows it after
// computing, which keeps the result but detaches the buffer it was read from.
{
	const bytes = readFileSync(path), real = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
	const exports = Object.assign({}, real, { pdea_add() { const status = real.pdea_add(); real.memory.grow(1); return status; } });
	const G = load(bytes, { fastPath: false, instance: { exports } });
	const r = G.add(G.fromString("0.25").ok, G.fromString("0.5").ok);
	check("result copied out after growth inside the call", r.ok !== undefined && eqRat(value(r.ok), [3n, 4n]), JSON.stringify(r));
}

// Cost of one small add through the bridge (records copied in and out).
const a = s("1.25"), b = s("0.5");
for (let i = 0; i < 20000; i++) E.add(a, b);
const n = 200000, t0 = process.hrtime.bigint();
for (let i = 0; i < n; i++) E.add(a, b);
const perCall = Number(process.hrtime.bigint() - t0) / n;

const st = E.stats();
console.log(`${path.split("/").slice(-3).join("/")}: exponent ${expBits}, ${E.moduleBytes} bytes, fast path ${E.fastPath ? "on" : "off"}, ${checks - failures}/${checks} checks passed, small add through the bridge ${perCall.toFixed(0)} ns (${st.fast} fast answers, ${st.module} module calls)`);
process.exit(failures ? 1 : 0);
