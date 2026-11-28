// Repeats one operation for a while, for a sampling profiler to watch.
// Usage: node [V8 profiling flags] perf-loop.mjs MODULE.wasm fast|module|float SECONDS
// See the profiling recipe in docs/plan_context/exact-elm-design.md.
import { readFileSync } from "node:fs";
import { load } from "./exact-bridge.mjs";

const [path, what, secondsArg = "3"] = process.argv.slice(2);
const bytes = readFileSync(path);
const E = load(bytes, { fastPath: what === "fast" });
const a = E.fromString("1.25").ok, b = E.fromString("0.5").ok;
const xs = new Float64Array(1024).map((_, i) => 1.25 + i), ys = new Float64Array(1024).map((_, i) => 0.5 + i);
const end = performance.now() + 1000 * Number(secondsArg);
let calls = 0, sink;
while (performance.now() < end) {
	if (what === "float") {
		let s = 0;
		for (let i = 0; i < 1e6; i++) s += xs[i & 1023] + ys[i & 1023];
		sink = s;
	} else {
		for (let i = 0; i < 1e5; i++) sink = E.add(a, b);
	}
	calls += what === "float" ? 1e6 : 1e5;
}
console.log(`${what}: ${calls} operations, ${typeof sink}`);
