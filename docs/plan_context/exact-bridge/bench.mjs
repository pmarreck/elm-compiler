// Microbenchmarks of the prototype bridge. The same code runs in node and in
// browsers (browser.mjs), so their figures compare directly.
// Usage in node: node bench.mjs MODULE.wasm
//
// Every timed operation's result is checked first, so a figure never times
// an error. A figure is the median of five samples of n calls each, n chosen
// so that one sample takes at least 50 ms, after a warm-up of up to 20,000
// calls or 200 ms.

import { load, loadAsync, equal } from "./exact-bridge.mjs";

const now = () => performance.now();
let sink;

export function bench(label, f) {
	const warmEnd = now() + 200;
	for (let i = 0; i < 20000 && now() < warmEnd; i++) sink = f(i);
	let n = 1;
	for (;;) {
		const t0 = now();
		for (let i = 0; i < n; i++) sink = f(i);
		if (now() - t0 >= 50 || n >= 1 << 26) break;
		n *= 4;
	}
	const ns = [];
	for (let r = 0; r < 5; r++) {
		const t0 = now();
		for (let i = 0; i < n; i++) sink = f(i);
		ns.push(((now() - t0) * 1e6) / n);
	}
	ns.sort((a, b) => a - b);
	return { label, ns: ns[2], min: ns[0], max: ns[4], n };
}

// The value of a record as a reduced rational [num, den], from its parts.
function valueOf(E, v) {
	const p = E.parts(v);
	let n = p.n, d = p.d;
	if (p.e >= 0) n <<= BigInt(p.e);
	else d <<= BigInt(-p.e);
	return [p.negative ? -n : n, d];
}
const sameValue = (E, v, num, den) => { const [n, d] = valueOf(E, v); return n * den === num * d; };

// The module with a custom section appended: the same code, but bytes no
// engine has seen, so a compile cannot be answered from a cache of
// identical modules. Section id 0, its size, the name's length, the name;
// both lengths stay below 128, so each is one LEB128 byte.
function unique(bytes, tag) {
	const name = new TextEncoder().encode(`bench-${tag}-${Math.random()}`.slice(0, 100));
	const head = [0, name.length + 1, name.length];
	const out = new Uint8Array(bytes.length + head.length + name.length);
	out.set(bytes);
	out.set(head, bytes.length);
	out.set(name, bytes.length + head.length);
	return out;
}

export async function run(bytes) {
	const out = { compile: {}, checks: [], ops: [] };
	const c = out.compile;
	const fresh1 = unique(bytes, "sync"), fresh2 = unique(bytes, "async");
	let t = now();
	try {
		new WebAssembly.Module(fresh1);
		c.syncCompileMs = now() - t;
	} catch (e) {
		c.syncCompileError = `${e.name}: ${e.message}`;
	}
	t = now();
	const module = await WebAssembly.compile(fresh2);
	c.asyncCompileMs = now() - t;
	t = now();
	try {
		new WebAssembly.Instance(module, {});
		c.syncInstanceMs = now() - t;
	} catch (e) {
		c.syncInstanceError = `${e.name}: ${e.message}`;
	}
	t = now();
	const M = await loadAsync(bytes, { fastPath: false });
	c.loadAsyncMs = now() - t;
	const F = await loadAsync(bytes, { fastPath: true });
	try {
		load(bytes);
		c.syncLoad = "ok";
	} catch (e) {
		c.syncLoad = `${e.name}: ${e.message}`;
	}
	c.moduleBytes = bytes.length;
	c.exponentBits = M.profile().exponentBits;

	const check = (name, cond) => { out.checks.push({ name, ok: !!cond }); return cond; };
	const s = (E, text) => E.fromString(text).ok;
	const a = s(M, "1.25"), b = s(M, "0.5"), p1 = s(M, "0.1"), p3 = s(M, "0.3"), p1b = M.fromFraction(1, 10).ok;
	const wide = M.fromParts(false, (1n << 60n) + 1n, 3n, 0).ok;
	// pdea's reported rounding case "sub A B", with the record it expects for each profile.
	const A = M.fromParts(false, 977483609n, 3861540458357609n, -70).ok, B = M.fromParts(true, 693n, 1n, 0).ok;
	const want = c.exponentBits === 8 ? [54905116622385185952325957582865n, 1n, -96] : [109n, 199385159343256861130073087137n, 100];

	check("1.25 + 0.5 = 7/4 on both paths", sameValue(M, M.add(a, b).ok, 7n, 4n) && sameValue(F, F.add(a, b).ok, 7n, 4n));
	check("0.1 + 0.3 = 2/5 on both paths", sameValue(M, M.add(p1, p3).ok, 2n, 5n) && sameValue(F, F.add(p1, p3).ok, 2n, 5n));
	check("1.25 * 0.5 = 5/8 on the fast path", sameValue(F, F.mul(a, b).ok, 5n, 8n));
	check("compare 1.25 0.5 = 1 on the fast path", F.compare(a, b).ok === 1);
	check("equal(0.1, 1/10)", equal(p1, p1b) && !equal(p1, p3));
	check("wide + 0.5 = (2^61 + 5) / 6", sameValue(F, F.add(wide, b).ok, (1n << 61n) + 5n, 6n));
	const r = M.subTotal(A, B), rp = r.ok && M.parts(r.ok);
	check("sub A B rounds to pdea's record", r.inexact === true && rp.n === want[0] && rp.d === want[1] && rp.e === want[2] && !rp.negative);

	// Float baseline: values from arrays, so the JIT cannot fold the sum.
	const xs = new Float64Array(1024).map((_, i) => 1.25 + i), ys = new Float64Array(1024).map((_, i) => 0.5 + i);
	const ops = [
		["Float add (baseline)", (i) => xs[i & 1023] + ys[i & 1023]],
		["1.25 + 0.5, fast path", () => F.add(a, b)],
		["1.25 + 0.5, through the module", () => M.add(a, b)],
		["1.25 * 0.5, fast path", () => F.mul(a, b)],
		["compare 1.25 0.5, fast path", () => F.compare(a, b)],
		["0.1 + 0.3, fast path", () => F.add(p1, p3)],
		["0.1 + 0.3, through the module", () => M.add(p1, p3)],
		["equal(0.1, 1/10)", () => equal(p1, p1b)],
		["wide + 0.5 (61-bit numerator), module", () => F.add(wide, b)],
		["sub A B, total, rounds", () => M.subTotal(A, B)],
	];
	for (const [label, f] of ops) out.ops.push(bench(label, f));
	out.sink = typeof sink;
	return out;
}

export function format(out) {
	const c = out.compile, lines = [];
	const ms = (x) => (x === undefined ? "" : `${x.toFixed(2)} ms`);
	lines.push(`module ${c.moduleBytes} bytes, exponent ${c.exponentBits}`);
	lines.push(`  synchronous compile:   ${c.syncCompileError ?? ms(c.syncCompileMs)}`);
	lines.push(`  asynchronous compile:  ${ms(c.asyncCompileMs)}`);
	lines.push(`  synchronous instance:  ${c.syncInstanceError ?? ms(c.syncInstanceMs)}`);
	lines.push(`  loadAsync:             ${ms(c.loadAsyncMs)}; synchronous load(): ${c.syncLoad}`);
	const bad = out.checks.filter((k) => !k.ok);
	lines.push(`checks: ${out.checks.length - bad.length}/${out.checks.length} passed${bad.map((k) => `; FAIL ${k.name}`).join("")}`);
	for (const o of out.ops) {
		const f = (x) => (x >= 1e6 ? `${(x / 1e6).toFixed(2)} ms` : `${x.toFixed(x < 10 ? 1 : 0)} ns`);
		lines.push(`  ${o.label.padEnd(40)} ${f(o.ns).padStart(10)}  (${f(o.min)} to ${f(o.max)}, n ${o.n})`);
	}
	return lines.join("\n");
}

// Node entry point.
if (typeof process !== "undefined" && process.argv?.[1] && import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href) {
	const { readFileSync } = await import("node:fs");
	const out = await run(readFileSync(process.argv[2]));
	console.log(`node ${process.version}`);
	console.log(format(out));
	process.exit(out.checks.every((k) => k.ok) ? 0 : 1);
}
