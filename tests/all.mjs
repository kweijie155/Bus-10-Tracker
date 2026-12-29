// npm test: runs every suite side by side (each has its own server and browser) and prints what failed. ALL PASSED at the end means it all did.
import { spawn } from "child_process";
import { fileURLToPath } from "url";
const dir = fileURLToPath(new URL(".", import.meta.url)), suites = ["unit", "direction", "saved", "screen", "worker", "motion", "test"], quiet = !process.argv.includes("--all");
const out = await Promise.all(suites.map(name => new Promise(ok => {
  let text = ""; const p = spawn(process.execPath, [name + ".mjs"], { cwd: dir });
  p.stdout.on("data", d => { text += d; }); p.stderr.on("data", d => { text += d; });
  p.on("close", code => ok({ name, code, text, n: (text.match(/^PASS /gm) || []).length }));
})));
for (const o of out) console.log((o.code ? "FAILED " : "passed ") + o.name + ": " + o.n + " checks" + (o.code || !quiet ? "\n" + o.text.split("\n").filter(l => l && (!quiet || !l.startsWith("PASS "))).join("\n") : ""));
const bad = out.filter(o => o.code).length, all = out.reduce((n, o) => n + o.n, 0);
console.log(bad ? bad + " of " + out.length + " suites FAILED" : all + " checks, ALL PASSED");
process.exit(bad ? 1 : 0);
