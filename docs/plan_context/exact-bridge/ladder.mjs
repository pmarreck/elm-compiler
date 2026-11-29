// Where an Exact operation's time goes: times each piece of the bridge
// alone and then cumulatively, so the differences between rungs attribute
// the cost. Runs in node and, through browser.mjs --bench=ladder.mjs, in
// browsers. Usage in node: node ladder.mjs MODULE.wasm
//
// Rungs called through bench() pay the harness's own cost per call (a
// closure call and storing the result), measured as "harness: empty call".
// The Float add and one bridge add are also timed inline, as the loop's own
// body, with no call per iteration, which is how compiled Elm runs a Float
// add. Rungs run in the order listed; they share the JIT's type feedback.
//
// An inline loop that overwrites a local lets the JIT skip building results
// that nothing reads. Compiled Elm keeps its results (in the model, a list),
// so the "each result kept" rung stores every one where the JIT cannot see
// it go unused, as bench() does.

import { load, internals as I } from "./exact-bridge.mjs";
import * as F from "./fast.mjs";
import { bench } from "./bench.mjs";

const now = () => performance.now();
let kept;

// Median nanoseconds per iteration of runN(n), which loops n times inline.
function inline(label, runN) {
	let s = runN(20000), n = 1024;
	for (;;) {
		const t0 = now();
		s = runN(n);
		if (now() - t0 >= 50 || n >= 1 << 28) break;
		n *= 4;
	}
	const ns = [];
	for (let r = 0; r < 5; r++) {
		const t0 = now();
		s = runN(n);
		ns.push(((now() - t0) * 1e6) / n);
	}
	ns.sort((a, b) => a - b);
	return { label, ns: ns[2], min: ns[0], max: ns[4], n, inline: true, sink: typeof s };
}

const sameWords = (u, v) => ["n0", "n1", "n2", "n3", "d0", "d1", "d2", "d3", "e", "s"].every((k) => u[k] === v[k]);

export async function run(bytes) {
	const M = load(bytes, { fastPath: false }), B = load(bytes, { fastPath: true });
	const { put, get, result, exports: x, L, offsets } = M.internals;
	const out = { checks: [], rows: [], pairs: [] };
	const xs = new Float64Array(1024).map((_, i) => 1.25 + i), ys = new Float64Array(1024).map((_, i) => 0.5 + i);

	out.rows.push(inline("Float add, inline", (n) => { let s = 0; for (let i = 0; i < n; i++) s += xs[i & 1023] + ys[i & 1023]; return s; }));
	out.rows.push(bench("Float add, through the harness", (i) => xs[i & 1023] + ys[i & 1023]));
	out.rows.push(bench("harness: empty call", () => xs));

	for (const [ta, tb] of [["1.25", "0.5"], ["0.1", "0.3"]]) {
		const a = M.fromString(ta).ok, b = M.fromString(tb).ok;
		const viaModule = M.add(a, b).ok, viaFast = B.add(a, b).ok;
		out.checks.push({ name: `${ta} + ${tb}: fast path and module agree`, ok: sameWords(viaModule, viaFast) && F.add(a, b, L) && sameWords(I.encode(), viaFast) });
		const r = (label, f) => bench(`${ta} + ${tb}: ${label}`, f);
		const rows = {
			arith: r("fast.add on the records, result in R", () => F.add(a, b, L)),
			encode: r("encode R as a record", () => I.encode()),
			c2: r("fast.add + encode", () => (F.add(a, b, L), I.encode())),
			fast: r("whole fast-path add", () => B.add(a, b)),
			fastInline: inline(`${ta} + ${tb}: whole fast-path add, inline`, (n) => { let s; for (let i = 0; i < n; i++) s = B.add(a, b); return s; }),
			fastInlineKept: inline(`${ta} + ${tb}: whole fast-path add, inline, each result kept`, (n) => { for (let i = 0; i < n; i++) kept = B.add(a, b); return kept; }),
			boundary: r("call an empty WASM export", () => x.pdea_abi_version()),
			call: r("pdea_add, operands in place", () => x.pdea_add()),
			copyIn: r("copy both operands in", () => { put(offsets.A, a); put(offsets.B, b); }),
			copyOut: r("copy the result out", () => get(offsets.OUT)),
			m1: r("copy in + pdea_add", () => { put(offsets.A, a); put(offsets.B, b); return x.pdea_add(); }),
			m2: r("copy in + pdea_add + copy out", () => { put(offsets.A, a); put(offsets.B, b); return result(x.pdea_add()); }),
			module: r("whole module-path add", () => M.add(a, b)),
		};
		out.rows.push(...Object.values(rows));
		out.pairs.push({ name: `${ta} + ${tb}`, rows });
	}
	return out;
}

export function format(out) {
	const f = (x) => `${x.toFixed(x < 10 ? 1 : 0)} ns`;
	const lines = [];
	const bad = out.checks.filter((k) => !k.ok);
	lines.push(`checks: ${out.checks.length - bad.length}/${out.checks.length} passed${bad.map((k) => `; FAIL ${k.name}`).join("")}`);
	const h = out.rows.find((o) => o.label === "harness: empty call").ns;
	for (const o of out.rows) {
		const net = o.inline ? "" : `  net of harness ${f(Math.max(o.ns - h, 0))}`;
		lines.push(`  ${o.label.padEnd(58)} ${f(o.ns).padStart(8)}  (${f(o.min)} to ${f(o.max)})${net}`);
	}
	// Attribution from differences between rungs.
	for (const { name, rows: r } of out.pairs) {
		const d = (x) => f(Math.max(x, 0)).padStart(7);
		lines.push(`${name}, fast path, whole ${f(r.fast.ns - h)} net:`);
		lines.push(`    reading words and arithmetic ${d(r.arith.ns - h)}   encode ${d(r.c2.ns - r.arith.ns)}   wrapper and dispatch ${d(r.fast.ns - r.c2.ns)}`);
		lines.push(`${name}, module path, whole ${f(r.module.ns - h)} net:`);
		lines.push(`    JS-WASM boundary ${d(r.boundary.ns - h)}   inside pdea_add ${d(r.call.ns - r.boundary.ns)}   copy in ${d(r.m1.ns - r.call.ns)}   copy out ${d(r.m2.ns - r.m1.ns)}   wrapper and dispatch ${d(r.module.ns - r.m2.ns)}`);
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
