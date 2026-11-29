// Runs bench.mjs in a headless browser and prints its results.
// Usage: node browser.mjs [--bench=bench.mjs|ladder.mjs] MODULE.wasm chromium|firefox|webkit [BROWSER_EXECUTABLE]
//
// Serves this directory's bridge files and the module on 127.0.0.1 only, with
// the cross-origin isolation headers that give performance.now() its finest
// resolution, and runs the benchmark on the page's main thread, where a
// browser may refuse to compile a large module synchronously. The browser
// gets a fresh profile in the system temp directory, removed afterwards.
// Cap its memory from outside, for example with systemd-run -p MemoryMax=.
//
// webkit means WebKitGTK's MiniBrowser (libexec/webkitgtk-6.0/MiniBrowser),
// which runs JavaScriptCore, Safari's engine. It has no headless mode, so
// give it a display that nobody sees: xvfb-run -a node browser.mjs ...

import { createServer } from "node:http";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
const argv = process.argv.slice(2), benchArg = argv.find((a) => a.startsWith("--bench="));
const benchFile = benchArg ? benchArg.slice(8) : "bench.mjs";
const [wasmPath, kind, exe = kind] = argv.filter((a) => a !== benchArg);
if (!wasmPath || !["chromium", "firefox", "webkit"].includes(kind) || !["bench.mjs", "ladder.mjs"].includes(benchFile)) {
	console.error("usage: node browser.mjs [--bench=bench.mjs|ladder.mjs] MODULE.wasm chromium|firefox|webkit [BROWSER_EXECUTABLE]");
	process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const wasm = readFileSync(wasmPath);
const page = `<!doctype html><meta charset="utf-8"><title>bench</title><script type="module">
const post = (body) => fetch("/result", { method: "POST", body: JSON.stringify(body) });
try {
	const { run } = await import("/${benchFile}");
	const bytes = new Uint8Array(await (await fetch("/pdea.wasm")).arrayBuffer());
	post({ userAgent: navigator.userAgent, isolated: self.crossOriginIsolated, out: await run(bytes) });
} catch (e) { post({ error: String(e && e.stack || e) }); }
</script>`;
const { format } = await import(`./${benchFile}`);
const files = { "/bench.mjs": "bench.mjs", "/ladder.mjs": "ladder.mjs", "/exact-bridge.mjs": "exact-bridge.mjs", "/fast.mjs": "fast.mjs" };
const isolation = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin" };

let child = null, profile = null, timer = null;
function finish(code) {
	clearTimeout(timer);
	if (child && child.exitCode === null) {
		console.error(`stopping ${kind}: pid ${child.pid}, ${child.spawnargs.join(" ")}`);
		child.kill("SIGTERM");
	}
	server.close();
	// Give the browser a moment to release the profile before removing it.
	setTimeout(() => { if (profile) rmSync(profile, { recursive: true, force: true }); process.exit(code); }, 1000);
}

const server = createServer((req, res) => {
	if (req.method === "POST" && req.url === "/result") {
		let body = "";
		req.on("data", (d) => (body += d));
		req.on("end", () => {
			res.writeHead(204).end();
			const r = JSON.parse(body);
			if (r.error) { console.log(`${kind}: page error: ${r.error}`); return finish(1); }
			console.log(`${r.userAgent}\ncross-origin isolated: ${r.isolated}`);
			console.log(format(r.out));
			finish(r.out.checks.every((k) => k.ok) ? 0 : 1);
		});
		return;
	}
	const url = req.url.split("?")[0];
	if (url === "/") return res.writeHead(200, { "Content-Type": "text/html", ...isolation }).end(page);
	if (url === "/pdea.wasm") return res.writeHead(200, { "Content-Type": "application/wasm", ...isolation }).end(wasm);
	if (files[url]) return res.writeHead(200, { "Content-Type": "text/javascript", ...isolation }).end(readFileSync(join(here, files[url])));
	res.writeHead(404).end();
});

server.listen(0, "127.0.0.1", () => {
	const url = `http://127.0.0.1:${server.address().port}/`;
	profile = mkdtempSync(join(tmpdir(), `bench-${kind}-`));
	let args;
	if (kind === "chromium") {
		args = ["--headless=new", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions",
			"--disable-background-networking", "--disable-component-update", "--disable-sync", "--metrics-recording-only", url];
	} else if (kind === "webkit") {
		// Software rendering: the display is virtual and has no GPU.
		args = [`--profile-dir=${profile}`, "--hardware-acceleration-policy=never", url];
	} else {
		// No telemetry, updates or remote services in the throwaway profile.
		writeFileSync(join(profile, "user.js"), [
			'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
			'user_pref("toolkit.telemetry.enabled", false);',
			'user_pref("app.update.enabled", false);',
			'user_pref("browser.shell.checkDefaultBrowser", false);',
			'user_pref("browser.safebrowsing.malware.enabled", false);',
			'user_pref("browser.safebrowsing.phishing.enabled", false);',
			'user_pref("network.captive-portal-service.enabled", false);',
		].join("\n"));
		args = ["--headless", "--no-remote", "--profile", profile, url];
	}
	child = spawn(exe, args, { stdio: ["ignore", "ignore", "pipe"] });
	let stderr = "";
	child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));
	child.on("exit", (code) => { if (server.listening) { console.log(`${kind} exited (${code}) before reporting\n${stderr}`); finish(1); } });
	timer = setTimeout(() => { console.log(`${kind}: no result after 180 s\n${stderr}`); finish(1); }, 180000);
});
