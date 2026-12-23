#!/usr/bin/env node
// agentcanvas: a live briefing board shared between a human and the agents of a project.
// Launcher: scaffolds .agentcanvas/, starts a Slidev server detached in the background,
// opens the browser, and prints a prompt for the agent that ran it.
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import http from "node:http";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import * as beads from "../widget/beads.mjs";
import * as wiki from "../widget/wiki.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---- args ----------------------------------------------------------------
const argv = process.argv.slice(2);
const sub = ["stop", "status", "templates", "comments", "reply", "watch", "boards", "new", "use", "man"].includes(argv[0]) ? argv.shift() : "start";
const opts = { template: null, ports: process.env.AGENTCANVAS_PORTS ?? null, addr: null, open: true, foreground: false, dir: process.cwd(),
  onlyOpen: false, json: false, resolve: false, follow: false, commentsOnly: false, herdr: false, board: null, title: null, brief: null, use: false, positional: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const val = () => argv[++i] ?? usage(`missing value for ${a}`);
  if (["reply", "new", "use", "man"].includes(sub) && !a.startsWith("-")) opts.positional.push(a);
  else if (a === "-b" || a === "--board") opts.board = val();
  else if (a === "--title") opts.title = val();
  else if (a === "--brief") opts.brief = val();
  else if (a === "--use") opts.use = true;
  else if (a === "--open") opts.onlyOpen = true;
  else if (a === "--json") opts.json = true;
  else if (a === "--resolve") opts.resolve = true;
  else if (a === "--follow") opts.follow = true;
  else if (a === "--herdr" && sub === "watch") { opts.herdr = true; opts.commentsOnly = true; opts.follow = true; }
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
  if (err) console.error(`agentcanvas: ${err}\n`);
  console.log(`agentcanvas: live briefing board for you and your agents

  agentcanvas [options]            start (or reuse) the board for this directory
  agentcanvas stop                 stop this directory's board
  agentcanvas status               print URL and pid
  agentcanvas man [TOPIC]         print the agent manual (topics: comments, tasks, boards, ...; "man all" prints everything)
  agentcanvas templates            list templates (project .agentcanvas/templates, then ~/.config/agentcanvas/templates, then built-in)

boards (a project can have several; one is live at a time, the human can browse all):
  agentcanvas boards               list boards, the live one marked
  agentcanvas new NAME [-t TPL]    create a board under .agentcanvas/boards/NAME/ (does not go live)
                              [--title T] [--brief "what it should cover"] [--use: go live now]
  agentcanvas use NAME             make NAME the live board (restarts the server on the same port)

for agents (comments the human leaves on the board):
  agentcanvas comments [--open] [--json]      print comments as Markdown (or JSON)
  agentcanvas reply ID "text" [--resolve]     answer a comment, optionally resolve it
  agentcanvas watch [--follow]                wait for one event, or keep watching with --follow
  agentcanvas watch --herdr                  forward human comment events to the current Herdr Copilot pane
  (comment commands act on the live board; -b NAME picks another)

options:
  -t, --template NAME   scaffold from a template if no deck exists (default: briefing)
  -p, --port N|A-B      listen on port N, or on the first free port in range A-B, e.g. 2000-3000
                        (default: any free port; env AGENTCANVAS_PORTS sets the default)
  -a, --addr HOST:PORT  bind to this address, e.g. 0.0.0.0:23123 (default: 127.0.0.1)
  -d, --dir PATH        project directory (default: current)
      --no-open         don't open a browser
      --foreground      don't daemonize (debugging)`);
  process.exit(err ? 2 : 0);
}

const dir = opts.dir;
const boardDir = path.join(dir, ".agentcanvas");
// Projects from before the rename (when this tool was called boardr) keep their boards.
const legacyDir = path.join(dir, ".boardr");
if (fs.existsSync(legacyDir) && !fs.existsSync(boardDir)) {
  fs.renameSync(legacyDir, boardDir);
  fs.rmSync(path.join(boardDir, "BOARDR.md"), { force: true });
  fs.rmSync(path.join(boardDir, "server.json"), { force: true });   // paths inside are stale
}
const boardsDir = path.join(boardDir, "boards");
const activePath = path.join(boardDir, "active");
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const boardPath = (n) => path.join(boardsDir, n);
const listBoards = () => { try { return fs.readdirSync(boardsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && NAME.test(e.name) && fs.existsSync(path.join(boardsDir, e.name, "slides.md"))).map((e) => e.name).sort(); } catch { return []; } };
const activeName = () => {
  let n = ""; try { n = fs.readFileSync(activePath, "utf8").trim(); } catch {}
  const all = listBoards();
  return all.includes(n) ? n : all.includes("main") ? "main" : all[0] ?? "main";
};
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
  console.error(`agentcanvas: no free port in ${spec}`); process.exit(1);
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
  throw new Error("could not find @slidev/cli; reinstall agentcanvas");
}

// Identifies the managed widget files a server was started with. A server started with other
// ones (e.g. before comments existed) is outdated: its vite.config.ts is read only at startup.
const widgetHash = () => {
  const h = crypto.createHash("sha1");
  for (const f of ["vite.config.ts", "global-top.vue", "issues.vue", "wiki.vue", "beads.mjs", "wiki.mjs", "style.css", "setup/mermaid.ts"]) h.update(fs.readFileSync(path.join(root, "widget", f)));
  const shared = path.join(templatesDir, "_shared", "components");   // a new shared component needs a restart to be found
  try { for (const f of fs.readdirSync(shared).sort()) h.update(f + fs.readFileSync(path.join(shared, f))); } catch {}
  return h.digest("hex").slice(0, 12);
};

const templatesDir = path.join(root, "templates");
// Lookup order: project (.agentcanvas/templates), then the user's global set, then the ones shipped with agentcanvas.
const globalTemplatesDir = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "agentcanvas", "templates");
const templateSources = () => [["project", path.join(boardDir, "templates")], ["global", globalTemplatesDir], ["built-in", templatesDir]];
const dirsIn = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith("_")).map((e) => e.name); } catch { return []; } };
function resolveTemplate(name) {
  if (name === "ceo-briefing") name = "briefing";   // old name
  for (const [source, d] of templateSources()) if (dirsIn(d).includes(name)) return { name, source, path: path.join(d, name) };
  return null;
}
const listTemplates = () => [...new Set(templateSources().flatMap(([, d]) => dirsIn(d)))].sort();

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else if (!fs.existsSync(d)) fs.copyFileSync(s, d); // never overwrite
  }
}

const WIDGET = ["vite.config.ts", "global-top.vue", "issues.vue", "wiki.vue", "beads.mjs", "wiki.mjs", "style.css", "setup/mermaid.ts"];
const installManaged = (name) => {
  for (const f of WIDGET) { fs.mkdirSync(path.dirname(path.join(boardPath(name), f)), { recursive: true }); fs.copyFileSync(path.join(root, "widget", f), path.join(boardPath(name), f)); }
  // Shared components (Chip, FeatureCard, ...) are managed like the widget: refreshed on every run so fixes reach old boards.
  const shared = path.join(templatesDir, "_shared", "components");
  fs.mkdirSync(path.join(boardPath(name), "components"), { recursive: true });
  for (const f of fs.readdirSync(shared)) fs.copyFileSync(path.join(shared, f), path.join(boardPath(name), "components", f));
};

// Older layout: one deck directly in .agentcanvas/. Move it into boards/main.
function migrate() {
  const legacy = path.join(boardDir, "slides.md");
  if (!fs.existsSync(legacy) || fs.existsSync(boardPath("main"))) return;
  fs.mkdirSync(boardPath("main"), { recursive: true });
  for (const f of ["slides.md", "components", "public", "snippets", "comments.json"]) {
    const from = path.join(boardDir, f);
    if (fs.existsSync(from)) fs.renameSync(from, path.join(boardPath("main"), f));
  }
  for (const f of WIDGET) fs.rmSync(path.join(boardDir, f), { force: true });
}

// Slidev's own drawing, editor, presenter and recording tools are not part of the briefing loop and clash with
// commenting, so every board's headmatter switches them off. Idempotent; only adds missing keys.
function ensureHeadmatter(name) {
  const f = path.join(boardPath(name), "slides.md");
  let md; try { md = fs.readFileSync(f, "utf8"); } catch { return; }
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return;
  const want = [["presenter", "presenter: false"], ["editor", "editor: false"], ["record", "record: false"], ["drawings", "drawings:\n  enabled: false"]];
  const add = want.filter(([k]) => !new RegExp(`^${k}:`, "m").test(m[1])).map(([, line]) => line);
  if (!add.length) return;
  fs.writeFileSync(f, `---\n${m[1]}\n${add.join("\n")}\n---` + md.slice(m[0].length));
}

function createBoard(name, template) {
  if (!NAME.test(name)) { console.error(`agentcanvas: bad board name "${name}" (letters, digits, . _ -)`); process.exit(2); }
  if (fs.existsSync(boardPath(name))) { console.error(`agentcanvas: board "${name}" already exists`); process.exit(1); }
  const t = resolveTemplate(template);
  if (!t) { console.error(`agentcanvas: unknown template "${template}". Available: ${listTemplates().join(", ")}`); process.exit(2); }
  copyDir(t.path, boardPath(name));
  copyDir(path.join(templatesDir, "_shared"), boardPath(name));   // shared components (Chip); a template's own files win
  installManaged(name);
}

function scaffold() {
  fs.mkdirSync(boardDir, { recursive: true });
  const notes = [];
  migrate();
  if (!listBoards().length) createBoard("main", opts.template ?? "briefing");
  else if (opts.template && sub === "start") notes.push(`boards exist; ignoring --template ${opts.template} (use: agentcanvas new NAME -t ${opts.template})`);
  if (!fs.existsSync(activePath)) fs.writeFileSync(activePath, activeName() + "\n");
  // Managed files: always overwritten so upgrades reach existing boards (agent instructions included).
  fs.copyFileSync(path.join(templatesDir, "AGENTCANVAS.md"), path.join(boardDir, "AGENTCANVAS.md"));
  for (const n of listBoards()) { installManaged(n); ensureHeadmatter(n); }
  return notes;
}

function openBrowser(url) {
  if (!opts.open || process.env.AGENTCANVAS_NO_OPEN || process.env.SSH_CONNECTION) return;   // over SSH a local open would hit the wrong screen
  spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

function printPrompt(url, reused) {
  console.log(`Your human just ${reused ? "(re)opened" : "opened"} an Agent Canvas for this project.
  Board:  ${url}
  Deck:   .agentcanvas/boards/${activeName()}/slides.md  (live board "${activeName()}"; other boards: agentcanvas boards)
Read .agentcanvas/AGENTCANVAS.md now. It explains the deck format, the standard
briefing structure, and how comments from the human reach you. Start by reading the
current deck, then update it deliberately.${fs.existsSync(path.join(boardPath(activeName()), "INSTRUCTIONS.md")) ? `\nAlso read .agentcanvas/boards/${activeName()}/INSTRUCTIONS.md: the rules for this kind of board.` : ""}
For a bigger new piece of work, build a fresh board:
\`agentcanvas new NAME\`, edit its slides.md, then \`agentcanvas use NAME\` when it is ready; the old board stays browsable.

Components: besides Markdown the deck can use ready-made components (Timeline, Roadmap, DecisionBoard,
StatusTable, StatTile, Callout, ...). Prefer them where they fit; \`agentcanvas man components\` has props and a demo deck.

Tasks: if the project uses Beads (\`bd\`), the board has a Tasks sidebar the human edits too, and
tickets named on slides link to it. If the project has a ./wiki folder, the Wiki button renders it and
slides cite pages with [text](wiki:page). For anything beyond this prompt (tasks, wiki, linking, comments,
boards, components) run \`agentcanvas man\`, or \`agentcanvas man tasks\`.

Comments: the human annotates the board in the browser. Nothing notifies you unless you
arrange it. If your harness can run a background process that wakes you on each output
line (Claude Code: the Monitor tool), start this now, long-lived, and do not start it twice:
  agentcanvas watch --follow
If Copilot CLI is running inside Herdr, use one persistent background
\`agentcanvas watch --herdr\` to deliver comment previews directly to this pane.
For the full thread, use \`agentcanvas comments --open -b BOARD\` with the board
named in the event.
Each NEW COMMENT / NEW REPLY means: run \`agentcanvas comments --open\`, change the
deck, then \`agentcanvas reply ID "what you changed" --resolve\`. With neither wake
mechanism, check open comments at the start of each turn. Do not schedule recurring prompts.`);
  if (process.env.SSH_CONNECTION) {
    const { port } = new URL(url);
    console.error(`\n(agentcanvas) Remote session: from your own machine run\n  ssh -L ${port}:127.0.0.1:${port} <this-host>\nand open http://127.0.0.1:${port}  (or start with -a <tailscale-ip>:PORT)`);
  }
}

// ---- commands ------------------------------------------------------------
async function status() {
  const info = readInfo();
  if (!info) return null;
  // A busy server (compiling its first page) can miss a single probe. Retry before calling it dead, and never
  // forget a live process without stopping it: that would leave an orphan server behind.
  for (let i = 0; i < 6 && alive(info.pid); i++) {
    if (await probe(info.url)) return info;
    await sleep(500);
  }
  if (alive(info.pid)) { try { process.kill(-info.pid, "SIGTERM"); } catch { try { process.kill(info.pid, "SIGTERM"); } catch {} } }
  fs.rmSync(infoPath, { force: true });   // stale
  return null;
}

if (sub === "man") {
  // The manual is the packaged AGENTCANVAS.md, split into topics by its "## " headings.
  const text = fs.readFileSync(path.join(templatesDir, "AGENTCANVAS.md"), "utf8");
  const parts = text.split(/^(?=## )/m);
  const head = parts.shift();
  const slug = (s) => s.replace(/^##\s*/, "").split(/[\s(]/)[0].toLowerCase();
  const topics = new Map(parts.map((p) => [slug(p.split("\n")[0]), p]));
  const want = (opts.positional[0] ?? "").toLowerCase();
  if (!want) {
    console.log("agentcanvas manual. Run `agentcanvas man TOPIC` (or `man all`):\n");
    for (const [k, v] of topics) console.log(`  ${k.padEnd(12)} ${v.split("\n")[0].replace(/^##\s*/, "")}`);
    process.exit(0);
  }
  if (want === "all") console.log(text);
  else if (topics.has(want)) {
    console.log(topics.get(want).trimEnd());
    if (want === "components") console.log(`
Where things are (this installation):
  demo deck   ${path.join(templatesDir, "component-demo", "slides.md")}   (one slide per component: copy the markup from it)
  components  ${path.join(templatesDir, "_shared", "components")}   (the Vue sources, with prop docs in the header comment of each)
  as a board  agentcanvas new demo -t component-demo   (then \`agentcanvas use demo\` to look at it live)`);
  }
  else { console.error(`agentcanvas: no manual topic "${want}". Run: agentcanvas man`); process.exit(1); }
  process.exit(0);
}

if (sub === "templates") { for (const n of listTemplates()) console.log(`${n.padEnd(22)} ${resolveTemplate(n).source}`); process.exit(0); }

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
const targetBoard = () => {
  const n = opts.board ?? activeName();
  if (!listBoards().includes(n)) { console.error(`agentcanvas: no board "${n}". Run: agentcanvas boards`); process.exit(1); }
  return n;
};
const commentsPath = () => path.join(boardPath(targetBoard()), "comments.json");
function readComments() {
  try {
    const raw = JSON.parse(fs.readFileSync(commentsPath(), "utf8"));
    return (Array.isArray(raw?.comments) ? raw.comments : []).filter((c) => c && typeof c.id === "string");
  } catch { return []; }
}
function writeComments(comments) {
  const cp = commentsPath(), tmp = `${cp}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, comments }, null, 2) + "\n");
  fs.renameSync(tmp, cp);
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
  if (!id || !text) usage('reply needs an id and text: agentcanvas reply ID "text" [--resolve]');
  const list = readComments();
  const c = list.find((x) => x.id === id);
  if (!c) { console.error(`agentcanvas: no comment ${id}. Run: agentcanvas comments --open`); process.exit(1); }
  (c.replies ||= []).push({ author: process.env.AGENTCANVAS_AUTHOR || "agent", at: new Date().toISOString(), text });
  if (opts.resolve) c.status = "resolved";
  writeComments(list);
  console.log(`replied to ${id}${opts.resolve ? " and resolved it" : ""}`);
  process.exit(0);
}

if (sub === "watch") {
  const pane = process.env.HC_TERMINAL_ID;
  const run = promisify(execFile);
  const herdr = (args, timeout) => run("herdr-core", args, { timeout });
  const isCopilot = async () => {
    const { stdout } = await herdr(["get", pane, "--json"], 5000);
    return JSON.parse(stdout).status?.app === "copilot";
  };
  if (opts.herdr) {
    if (!pane || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(pane)) usage("--herdr needs a valid HC_TERMINAL_ID");
    try {
      if (!await isCopilot()) usage(`Herdr pane ${pane} is not running Copilot`);
    } catch (error) { usage(`cannot inspect Herdr pane ${pane}: ${error.code ?? error.message}`); }
  }
  let delivery = Promise.resolve();
  const forward = (kind, board, comment, text) => {
    const { id, slide } = comment;
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) return;
    const chars = Array.from(String(text ?? "").replace(/[\s\p{Cc}]+/gu, " ").trim());
    const preview = (chars.length > 240 ? chars.slice(0, 239).join("") + "…" : chars.join(""))
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const where = Number.isSafeInteger(slide) && slide > 0 ? ` slide="${slide}"` : "";
    const label = kind === "comment" ? "New comment" : "New reply";
    const prompt = `<agentcanvas-event type="${kind}" board="${board}" comment-id="${id}"${where}>${label}: ${preview}</agentcanvas-event>`;
    delivery = delivery.then(async () => {
      if (!await isCopilot()) throw new Error("pane is no longer running Copilot");
      const { stdout } = await herdr(["send", "--json", pane, prompt], 90000);
      if (JSON.parse(stdout).started !== true) throw new Error("Herdr did not confirm delivery");
    }).catch((error) => console.error(`(agentcanvas) Herdr delivery to ${pane} failed for ${board}/${id}: ${error.code ?? error.message}`));
  };
  // Print each NEW human comment or reply on the live board (follows `agentcanvas use`). With --follow, keep going.
  const seenBy = new Map();
  let started = false;
  const keyOf = (c) => (c.replies ?? []).filter((r) => r.author === "human").length + ":" + c.status;
  const check = () => {
    const board = targetBoard();
    const list = readComments();
    if (!seenBy.has(board)) {
      // First sight of a board. At startup everything counts as already seen. When the live board was switched
      // while we run, comments still waiting for an answer are news (the human often comments right after switching).
      const waiting = (c) => c.status === "open" && c.author === "human" && (c.replies ?? []).at(-1)?.author !== "agent";
      seenBy.set(board, new Map(list.filter((c) => !started || !waiting(c)).map((c) => [c.id, keyOf(c)])));
      if (!started) { started = true; return; }
    }
    const seen = seenBy.get(board);
    for (const c of list) {
      const key = keyOf(c), prev = seen.get(c.id);
      if (prev === key) continue;
      seen.set(c.id, key);
      const lastReply = (c.replies ?? []).at(-1);
      let humanTurn = c.author === "human" && lastReply?.author !== "agent";
      if (opts.commentsOnly) {
        const humanReplies = Number.parseInt(key, 10);
        humanTurn = prev === undefined
          ? (lastReply?.author ?? c.author) === "human"
          : lastReply?.author === "human" && humanReplies > Number.parseInt(prev, 10);
        if (c.status !== "open" || !humanTurn) continue;
      }
      if (prev !== undefined && (c.status !== "open" || !humanTurn)) continue;
      if (opts.herdr) {
        const reply = lastReply?.author === "human";
        forward(reply ? "reply" : "comment", board, c, reply ? lastReply.text : c.note);
      }
      else console.log(renderComment(c, `${prev === undefined ? "NEW COMMENT" : "NEW REPLY"} · board ${board}`));
      if (!opts.follow) return true;
    }
  };
  if (opts.commentsOnly) {
    const active = path.relative(boardDir, activePath);
    const watcher = fs.watch(boardDir, { recursive: true }, (_event, file) => {
      if (file && (file === active ? opts.board : file !== path.relative(boardDir, commentsPath()))) return;
      if (check()) watcher.close();
    });
    check();
    console.error(`(agentcanvas) watching for human comments and replies${opts.herdr ? ` for Herdr pane ${pane}` : ""}…`);
    await new Promise((resolve, reject) => {
      watcher.once("close", resolve);
      watcher.once("error", reject);
    });
    await new Promise((resolve) => process.stdout.write("", resolve));
    process.exit(0);
  }
  check();
  let last = "";
  setInterval(() => {
    let sig = ""; try { const st = fs.statSync(commentsPath()); sig = st.mtimeMs + ":" + st.size; } catch {}
    if (sig !== last) { last = sig; if (check()) process.exit(0); }
  }, 600);
  // Issues (Beads): the human edits them in the board UI, in beads-ui or with `bd`. Detect a change cheaply, then diff.
  const me = process.env.AGENTCANVAS_AUTHOR || "agent";
  let snap = null, lastSig = beads.signature(opts.dir), busy = false, dirty = false;
  const fmt = (i) => `${i.id} · P${i.priority} ${i.issue_type} · ${i.status}${(i.labels ?? []).length ? ` · [${i.labels.join(", ")}]` : ""}${i.assignee ? ` · @${i.assignee}` : ""}`;
  const checkIssues = async () => {
    if (busy) { dirty = true; return; }
    busy = true; dirty = false;
    try {
      const next = await beads.list(opts.dir);
      if (snap) {
        for (const ev of beads.diff(snap, next)) {
          const i = ev.issue;
          const out = [`## ISSUE ${ev.kind === "new" ? "NEW" : ev.kind === "gone" ? "DELETED" : "CHANGED"} · ${fmt(i)}`, i.title];
          if (ev.kind === "changed") out.push(`changed: ${ev.what.join("; ")}`);
          let skip = false;
          if (ev.kind === "changed" && ev.newComments) {
            const full = await beads.show(opts.dir, i.id).catch(() => null);
            const fresh = (full?.comments ?? []).slice(-ev.newComments);
            for (const c of fresh) out.push(`comment by ${c.author}: ${c.text}`);
            skip = fresh.length > 0 && fresh.every((c) => c.author === me) && ev.what.length === 1;   // our own comment echoing back
          } else if (ev.kind === "new" || ev.kind === "changed") {
            const d = (i.description || "").trim();
            if (d) out.push(d.length > 400 ? d.slice(0, 400) + "…" : d);
          }
          if (skip) continue;
          out.push(`(details: bd show ${i.id}; answer with: bd comments add ${i.id} "…")`);
          console.log(out.join("\n") + "\n");
          if (!opts.follow) process.exit(0);
        }
      }
      snap = next;
    } catch { /* no bd or no database yet: stay quiet, comments still work */ }
    busy = false;
    if (dirty) checkIssues();
  };
  await checkIssues();
  // Wiki pages: the human edits them in the board (or an editor); say which page changed.
  const wdir = wiki.wikiDir(opts.dir);
  let wsnap = wiki.snapshot(wdir), wsig = wiki.signature(wdir);
  const checkWiki = () => {
    const next = wiki.snapshot(wdir);
    for (const [rel, mt] of next) {
      const prev = wsnap.get(rel);
      if (prev === mt) continue;
      console.log(`## WIKI ${prev === undefined ? "NEW" : "CHANGED"} · ${rel}\n${wiki.titleOf(wdir, rel)}\n(read it: ${path.relative(opts.dir, path.join(wdir, rel))})\n`);
      if (!opts.follow) process.exit(0);
    }
    for (const rel of wsnap.keys()) if (!next.has(rel)) { console.log(`## WIKI DELETED · ${rel}\n`); if (!opts.follow) process.exit(0); }
    wsnap = next;
  };
  setInterval(() => {
    const sig = beads.signature(opts.dir);
    if (sig !== lastSig) { lastSig = sig; checkIssues(); }
    const ws = wiki.signature(wdir);
    if (ws !== wsig) { wsig = ws; checkWiki(); }
  }, 1000);
  console.error("(agentcanvas) watching for comments, issues and wiki pages…");
  await new Promise(() => {});
}

// start / boards / new / use
if (fs.existsSync(boardDir)) migrate();
const notes = scaffold();
if (sub === "boards") {
  const act = activeName();
  for (const n of listBoards()) console.log(`${n === act ? "*" : " "} ${n}`);
  process.exit(0);
}
if (sub === "new") {
  const name = opts.positional[0] ?? usage("new needs a name: agentcanvas new NAME [-t TEMPLATE]");
  createBoard(name, opts.template ?? "briefing");
  const deck = path.join(boardPath(name), "slides.md");
  if (opts.title) {   // set the deck title and its first heading
    const t = opts.title.replace(/[\r\n]+/g, " ").slice(0, 100);
    let md = fs.readFileSync(deck, "utf8");
    md = /^title:.*$/m.test(md) ? md.replace(/^title:.*$/m, () => `title: ${t}`) : md;
    md = md.replace(/^# .*$/m, () => `# ${t}`);
    fs.writeFileSync(deck, md);
  }
  if (opts.brief) {   // the request arrives like a comment, so the agent's watcher picks it up
    const note = `New board requested${opts.title ? `: ${opts.title}` : ""}\n\n${opts.brief}`.slice(0, 4000);
    const c = { id: "c_" + crypto.randomBytes(3).toString("hex"), status: "open", author: "human", createdAt: new Date().toISOString(), slide: 1, slideTitle: opts.title ?? "",
      anchor: { kind: "point", quote: "", before: "", after: "", tag: "", pos: { x: 0.5, y: 0.3 } }, note, replies: [] };
    fs.writeFileSync(path.join(boardPath(name), "comments.json"), JSON.stringify({ version: 1, comments: [c] }, null, 2) + "\n");
  }
  if (!opts.use) {
    console.log(`created board "${name}": edit ${path.relative(process.cwd(), deck)}\nwhen it is ready: agentcanvas use ${name}   (the live board stays "${activeName()}" until then)`);
    process.exit(0);
  }
  fs.writeFileSync(activePath, name + "\n");
}
if (sub === "use") {
  const name = opts.positional[0] ?? usage("use needs a name: agentcanvas use NAME");
  if (!listBoards().includes(name)) { console.error(`agentcanvas: no board "${name}". Run: agentcanvas boards`); process.exit(1); }
  fs.writeFileSync(activePath, name + "\n");
}
const board = activeName();
let running = await status();
let keepPort = null;
if (running && (running.widgetHash !== widgetHash() || running.board !== board)) {
  if (running.board === board) console.error("(agentcanvas) the running board is outdated; restarting it");
  try { process.kill(-running.pid, "SIGTERM"); } catch { try { process.kill(running.pid, "SIGTERM"); } catch {} }
  fs.rmSync(infoPath, { force: true });
  keepPort = running.port;
  for (let i = 0; i < 20 && alive(running.pid); i++) await sleep(150);
  running = null;
}
const announce = (u, reused) => sub === "use" || sub === "new" ? console.log(`live board is now "${board}": ${u}`) : printPrompt(u, reused);
if (running) { openBrowser(running.url); announce(running.url, true); notes.forEach((n) => console.error(`(agentcanvas) ${n}`)); process.exit(0); }

let host = "127.0.0.1", spec = opts.ports;
if (keepPort && !spec && !opts.addr) spec = String(keepPort);
if (opts.addr) {
  const m = opts.addr.match(/^(.*):(\d+(?:-\d+)?)$/);
  if (!m) usage(`--addr must be HOST:PORT, got "${opts.addr}"`);
  host = m[1] || "127.0.0.1"; spec = m[2];
}
const port = await pickPort(host, spec);

const slidev = findSlidev();
const live = boardPath(board);
const env = { ...process.env, AGENTCANVAS_DIR: live, AGENTCANVAS_BIN: fileURLToPath(import.meta.url), AGENTCANVAS_PROJECT: dir };
// Slidev honours --bind only together with --remote; without it, it listens on "localhost" (loopback, which may
// be ::1 only). So the default loopback case passes no --bind, and we reach it as "localhost" too.
const slidevArgs = [slidev, "slides.md", "--port", String(port), "--open", "false", ...(host === "127.0.0.1" ? [] : ["--remote", "--bind", host])];
const urlHost = host === "0.0.0.0" ? "127.0.0.1" : host === "127.0.0.1" ? "localhost" : host;
const url = `http://${urlHost}:${port}`;

if (opts.foreground) {
  const c = spawn(process.execPath, slidevArgs, { cwd: live, stdio: "inherit", env });
  c.on("exit", (code) => process.exit(code ?? 0));
} else {
  const log = fs.openSync(logPath, "a");
  const child = spawn(process.execPath, slidevArgs, { cwd: live, detached: true, stdio: ["ignore", log, log], env });
  child.unref();
  let exited = false; child.on("exit", () => { exited = true; });
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline && !exited && !(await probe(url))) await sleep(300);
  if (exited || !(await probe(url))) {
    const tail = fs.readFileSync(logPath, "utf8").split("\n").slice(-15).join("\n");
    console.error(`agentcanvas: server failed to start. See ${logPath}\n${tail}`); process.exit(1);
  }
  fs.writeFileSync(infoPath, JSON.stringify({ url, host, port, pid: child.pid, widgetHash: widgetHash(), board, deck: path.join(live, "slides.md"), started: new Date().toISOString() }, null, 2));
  openBrowser(url); announce(url, false); notes.forEach((n) => console.error(`(agentcanvas) ${n}`));
  process.exit(0);
}
