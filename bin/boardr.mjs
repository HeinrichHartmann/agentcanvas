#!/usr/bin/env node
// boardr: a live briefing board shared between a human and the agents of a project.
// Launcher: scaffolds .boardr/, starts a Slidev server detached in the background,
// opens the browser, and prints a prompt for the agent that ran it.
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---- args ----------------------------------------------------------------
const argv = process.argv.slice(2);
const sub = ["stop", "status", "templates", "comments", "reply", "watch"].includes(argv[0]) ? argv.shift() : "start";
const opts = { template: null, ports: process.env.BOARDR_PORTS ?? null, addr: null, open: true, foreground: false, dir: process.cwd(),
  onlyOpen: false, json: false, resolve: false, follow: false, positional: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const val = () => argv[++i] ?? usage(`missing value for ${a}`);
  if (sub === "reply" && !a.startsWith("-")) opts.positional.push(a);
  else if (a === "--open") opts.onlyOpen = true;
  else if (a === "--json") opts.json = true;
  else if (a === "--resolve") opts.resolve = true;
  else if (a === "--follow") opts.follow = true;
  else if (a === "-t" || a === "--template") opts.template = val();
  else if (a === "-p" || a === "--port") opts.ports = val();
  else if (a === "-a" || a === "--addr") opts.addr = val();
  else if (a === "-d" || a === "--dir") opts.dir = path.resolve(val());
  else if (a === "--no-open") opts.open = false;
  else if (a === "--foreground") opts.foreground = true;
  else if (a === "-h" || a === "--help") usage();
  else usage(`unknown argument: ${a}`);
}
function usage(err) {
  if (err) console.error(`boardr: ${err}\n`);
  console.log(`boardr: live briefing board for you and your agents

  boardr [options]            start (or reuse) the board for this directory
  boardr stop                 stop this directory's board
  boardr status               print URL and pid
  boardr templates            list templates

for agents (comments the human leaves on the board):
  boardr comments [--open] [--json]      print comments as Markdown (or JSON)
  boardr reply ID "text" [--resolve]     answer a comment, optionally resolve it
  boardr watch [--follow]                print each new human comment/reply as it arrives

options:
  -t, --template NAME   scaffold from a template if no deck exists (default: ceo-briefing)
  -p, --port N|A-B      listen on port N, or on the first free port in range A-B, e.g. 2000-3000
                        (default: any free port; env BOARDR_PORTS sets the default)
  -a, --addr HOST:PORT  bind to this address, e.g. 0.0.0.0:23123 (default: 127.0.0.1)
  -d, --dir PATH        project directory (default: current)
      --no-open         don't open a browser
      --foreground      don't daemonize (debugging)`);
  process.exit(err ? 2 : 0);
}

const dir = opts.dir;
const boardDir = path.join(dir, ".boardr");
const deckPath = path.join(boardDir, "slides.md");
const infoPath = path.join(boardDir, "server.json");
const logPath = path.join(boardDir, "server.log");

// ---- helpers -------------------------------------------------------------
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const readInfo = () => { try { return JSON.parse(fs.readFileSync(infoPath, "utf8")); } catch { return null; } };
const probe = (url) => new Promise((res) => {
  const r = http.get(url, { timeout: 1500 }, (m) => { m.resume(); res(m.statusCode < 500); });
  r.on("error", () => res(false)); r.on("timeout", () => { r.destroy(); res(false); });
});
const tryPort = (host, port) => new Promise((res) => {
  const s = net.createServer(); s.once("error", () => res(null));
  s.listen(port, host, () => { const p = s.address().port; s.close(() => res(p)); });
});
// spec: undefined/0 = any free port; "N" = exactly N; "A-B" = first free port in A..B.
async function pickPort(host, spec) {
  if (!spec) return tryPort(host, 0);
  const m = String(spec).match(/^(\d+)(?:-(\d+))?$/);
  if (!m) usage(`bad port spec "${spec}" (use N or A-B)`);
  const lo = Number(m[1]), hi = Number(m[2] ?? m[1]);
  if (lo > hi || hi > 65535) usage(`bad port range "${spec}"`);
  for (let p = lo; p <= hi; p++) { const got = await tryPort(host, p); if (got) return got; }
  console.error(`boardr: no free port in ${spec}`); process.exit(1);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findSlidev() {
  // Works in a normal checkout (root/node_modules) and under npx (deps hoisted next to us).
  let d = root;
  for (let i = 0; i < 6; i++) {
    for (const base of [path.join(d, "node_modules"), path.basename(d) === "node_modules" ? d : null]) {
      if (!base) continue;
      const p = path.join(base, "@slidev", "cli", "bin", "slidev.mjs");
      if (fs.existsSync(p)) return p;
    }
    d = path.dirname(d);
  }
  throw new Error("could not find @slidev/cli; reinstall boardr");
}

// Identifies the managed widget files a server was started with. A server started with other
// ones (e.g. before comments existed) is outdated: its vite.config.ts is read only at startup.
const widgetHash = () => {
  const h = crypto.createHash("sha1");
  for (const f of ["vite.config.ts", "global-top.vue"]) h.update(fs.readFileSync(path.join(root, "widget", f)));
  return h.digest("hex").slice(0, 12);
};

const templatesDir = path.join(root, "templates");
const listTemplates = () => fs.readdirSync(templatesDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else if (!fs.existsSync(d)) fs.copyFileSync(s, d); // never overwrite
  }
}

function scaffold() {
  fs.mkdirSync(boardDir, { recursive: true });
  const notes = [];
  if (!fs.existsSync(deckPath)) {
    const name = opts.template ?? "ceo-briefing";
    if (!listTemplates().includes(name)) { console.error(`boardr: unknown template "${name}". Available: ${listTemplates().join(", ")}`); process.exit(2); }
    copyDir(path.join(templatesDir, name), boardDir);
  } else if (opts.template) notes.push(`deck already exists; ignoring --template ${opts.template}`);
  // Managed files: always overwritten so upgrades reach existing boards (agent instructions included).
  fs.copyFileSync(path.join(templatesDir, "BOARDR.md"), path.join(boardDir, "BOARDR.md"));
  for (const f of ["vite.config.ts", "global-top.vue"]) fs.copyFileSync(path.join(root, "widget", f), path.join(boardDir, f));
  return notes;
}

function openBrowser(url) {
  if (!opts.open || process.env.SSH_CONNECTION) return;   // over SSH a local open would hit the wrong screen
  spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

function printPrompt(url, reused) {
  console.log(`Your human just ${reused ? "(re)opened" : "opened"} a boardr for this project.
  Board:  ${url}
  Deck:   .boardr/slides.md
Read .boardr/BOARDR.md now. It explains the deck format, the standard
briefing structure, and how comments from the human reach you. Start by reading the
current deck, then update it deliberately.

Comments: the human annotates the board in the browser. Nothing notifies you unless you
arrange it. If your harness can run a background process that wakes you on each output
line (Claude Code: the Monitor tool), start this now, long-lived, and do not start it twice:
  boardr watch --follow
Each NEW COMMENT / NEW REPLY it prints means: run \`boardr comments --open\`, change the
deck, then \`boardr reply ID "what you changed" --resolve\`. Without such a feature, run
\`boardr comments --open\` at the start of every turn.`);
  if (process.env.SSH_CONNECTION) {
    const { port } = new URL(url);
    console.error(`\n(boardr) Remote session: from your own machine run\n  ssh -L ${port}:127.0.0.1:${port} <this-host>\nand open http://127.0.0.1:${port}  (or start with -a <tailscale-ip>:PORT)`);
  }
}

// ---- commands ------------------------------------------------------------
async function status() {
  const info = readInfo();
  if (info && alive(info.pid) && await probe(info.url)) return info;
  if (info) fs.rmSync(infoPath, { force: true });   // stale
  return null;
}

if (sub === "templates") { console.log(listTemplates().join("\n")); process.exit(0); }

if (sub === "status") {
  const info = await status();
  console.log(info ? `running  ${info.url}  pid ${info.pid}` : "not running");
  process.exit(info ? 0 : 1);
}

if (sub === "stop") {
  const info = readInfo();
  if (!info) { console.log("not running"); process.exit(0); }
  try { process.kill(-info.pid, "SIGTERM"); } catch { try { process.kill(info.pid, "SIGTERM"); } catch {} }
  fs.rmSync(infoPath, { force: true });
  console.log("stopped");
  process.exit(0);
}

// ---- comments (agent side) -----------------------------------------------
const commentsPath = path.join(boardDir, "comments.json");
function readComments() {
  try {
    const raw = JSON.parse(fs.readFileSync(commentsPath, "utf8"));
    return (Array.isArray(raw?.comments) ? raw.comments : []).filter((c) => c && typeof c.id === "string");
  } catch { return []; }
}
function writeComments(comments) {
  const tmp = `${commentsPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, comments }, null, 2) + "\n");
  fs.renameSync(tmp, commentsPath);
}
function renderComment(c, tag = "") {
  const a = c.anchor ?? {};
  const where = `slide ${c.slide}${c.slideTitle ? ` "${c.slideTitle}"` : ""}`;
  const out = [`## ${c.id} · ${c.status} · ${where}${tag ? ` · ${tag}` : ""}`];
  if (a.kind === "text") out.push(`> …${a.before ?? ""}**${a.quote}**${a.after ?? ""}…`);
  else if (a.kind === "block") out.push(`> [${a.tag || "element"}] ${a.quote}`);
  else out.push(`> (a position on the slide, ${Math.round((a.pos?.x ?? 0) * 100)}% across, ${Math.round((a.pos?.y ?? 0) * 100)}% down)`);
  out.push("", `${c.author === "human" ? "Human" : c.author}: ${c.note}`);
  for (const r of c.replies ?? []) out.push("", `${r.author === "human" ? "Human" : r.author}: ${r.text}`);
  return out.join("\n") + "\n";
}

if (sub === "comments") {
  let list = readComments();
  if (opts.onlyOpen) list = list.filter((c) => c.status === "open");
  if (opts.json) console.log(JSON.stringify(list, null, 2));
  else console.log(list.length ? list.map((c) => renderComment(c)).join("\n") : opts.onlyOpen ? "No open comments." : "No comments.");
  process.exit(0);
}

if (sub === "reply") {
  const [id, ...rest] = opts.positional;
  const text = rest.join(" ").trim();
  if (!id || !text) usage('reply needs an id and text: boardr reply ID "text" [--resolve]');
  const list = readComments();
  const c = list.find((x) => x.id === id);
  if (!c) { console.error(`boardr: no comment ${id}. Run: boardr comments --open`); process.exit(1); }
  (c.replies ||= []).push({ author: process.env.BOARDR_AUTHOR || "agent", at: new Date().toISOString(), text });
  if (opts.resolve) c.status = "resolved";
  writeComments(list);
  console.log(`replied to ${id}${opts.resolve ? " and resolved it" : ""}`);
  process.exit(0);
}

if (sub === "watch") {
  // Print each NEW human comment or reply. With --follow, keep going (one block per event).
  const seen = new Map(readComments().map((c) => [c.id, (c.replies ?? []).filter((r) => r.author === "human").length + ":" + c.status]));
  const check = () => {
    for (const c of readComments()) {
      const key = (c.replies ?? []).filter((r) => r.author === "human").length + ":" + c.status;
      const prev = seen.get(c.id);
      if (prev === key) continue;
      seen.set(c.id, key);
      const humanTurn = c.author === "human" && (c.replies ?? []).at(-1)?.author !== "agent";
      if (prev === undefined) console.log(renderComment(c, "NEW COMMENT"));
      else if (c.status === "open" && humanTurn) console.log(renderComment(c, "NEW REPLY"));
      else continue;
      if (!opts.follow) process.exit(0);
    }
  };
  fs.mkdirSync(boardDir, { recursive: true });
  let t; fs.watch(boardDir, (_e, f) => { if (f && f.startsWith("comments.json") && !f.endsWith(".tmp")) { clearTimeout(t); t = setTimeout(check, 100); } });
  console.error("(boardr) watching for comments…");
  await new Promise(() => {});
}

// start
const notes = scaffold();
let running = await status();
let keepPort = null;
if (running && running.widgetHash !== widgetHash()) {
  console.error("(boardr) the running board is outdated; restarting it");
  try { process.kill(-running.pid, "SIGTERM"); } catch { try { process.kill(running.pid, "SIGTERM"); } catch {} }
  fs.rmSync(infoPath, { force: true });
  keepPort = running.port;
  for (let i = 0; i < 20 && alive(running.pid); i++) await sleep(150);
  running = null;
}
if (running) { openBrowser(running.url); printPrompt(running.url, true); notes.forEach((n) => console.error(`(boardr) ${n}`)); process.exit(0); }

let host = "127.0.0.1", spec = opts.ports;
if (keepPort && !spec && !opts.addr) spec = String(keepPort);
if (opts.addr) {
  const m = opts.addr.match(/^(.*):(\d+(?:-\d+)?)$/);
  if (!m) usage(`--addr must be HOST:PORT, got "${opts.addr}"`);
  host = m[1] || "127.0.0.1"; spec = m[2];
}
const port = await pickPort(host, spec);

const slidev = findSlidev();
const slidevArgs = [slidev, "slides.md", "--port", String(port), "--bind", host, "--open", "false"];
const urlHost = host === "0.0.0.0" ? "127.0.0.1" : host;
const url = `http://${urlHost}:${port}`;

if (opts.foreground) {
  const c = spawn(process.execPath, slidevArgs, { cwd: boardDir, stdio: "inherit", env: { ...process.env, BOARDR_DIR: boardDir } });
  c.on("exit", (code) => process.exit(code ?? 0));
} else {
  const log = fs.openSync(logPath, "a");
  const child = spawn(process.execPath, slidevArgs, { cwd: boardDir, detached: true, stdio: ["ignore", log, log], env: { ...process.env, BOARDR_DIR: boardDir } });
  child.unref();
  let exited = false; child.on("exit", () => { exited = true; });
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline && !exited && !(await probe(url))) await sleep(300);
  if (exited || !(await probe(url))) {
    const tail = fs.readFileSync(logPath, "utf8").split("\n").slice(-15).join("\n");
    console.error(`boardr: server failed to start. See ${logPath}\n${tail}`); process.exit(1);
  }
  fs.writeFileSync(infoPath, JSON.stringify({ url, host, port, pid: child.pid, widgetHash: widgetHash(), deck: deckPath, started: new Date().toISOString() }, null, 2));
  openBrowser(url); printPrompt(url, false); notes.forEach((n) => console.error(`(boardr) ${n}`));
  process.exit(0);
}
