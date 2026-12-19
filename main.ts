// Boost X daily entry: validates POSTS.json (the X post links entered for
// make.fun's "Boost make.fun's newest posts on X" bounty) and writes a
// deterministic report. Paths resolve from this script's own directory,
// never from process.cwd(), so the grader can run it from anywhere.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir =
  process.env.MAKEFUN_OUTPUT_DIR || process.env.OUTPUT_DIR || "/output";

const RESERVED = new Set([
  "home", "explore", "notifications", "messages", "search", "settings",
  "i", "intent", "share", "login", "signup", "compose", "hashtag",
]);

function canonicalPost(raw: string): { handle: string; id: string; url: string } {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`not a URL: ${raw}`);
  }
  if (u.protocol !== "https:") throw new Error(`not https: ${raw}`);
  if (u.username || u.password || u.port) throw new Error(`credentials/port: ${raw}`);
  const host = u.hostname.toLowerCase();
  if (!["x.com", "www.x.com", "mobile.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"].includes(host)) {
    throw new Error(`not an X host: ${raw}`);
  }
  const parts = u.pathname.split("/").filter(Boolean);
  let handle = "";
  let id = "";
  if (parts.length === 3 && parts[1] === "status") {
    handle = parts[0];
    id = parts[2];
  } else if (parts.length === 4 && parts[0] === "i" && parts[1] === "web" && parts[2] === "status") {
    id = parts[3];
  } else {
    throw new Error(`not a status link: ${raw}`);
  }
  if (!/^\d{5,25}$/.test(id)) throw new Error(`malformed post id: ${raw}`);
  if (handle) {
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) throw new Error(`malformed handle: ${raw}`);
    if (RESERVED.has(handle.toLowerCase())) throw new Error(`reserved route: ${raw}`);
    if (handle.toLowerCase() === "makefunai") throw new Error(`pool account's own post: ${raw}`);
  }
  const h = handle.toLowerCase();
  return { handle: h, id, url: h ? `https://x.com/${h}/status/${id}` : `https://x.com/i/web/status/${id}` };
}

function main(): void {
  const manifest = JSON.parse(readFileSync(join(here, "POSTS.json"), "utf8"));
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    throw new Error("POSTS.json must be an object");
  }
  for (const k of Object.keys(manifest)) {
    if (k !== "posts") throw new Error(`unexpected field: ${k}`);
  }
  if (!Array.isArray(manifest.posts)) throw new Error("posts must be a list");
  if (manifest.posts.length > 4) throw new Error("at most 4 posts");

  const seen = new Map<string, { handle: string; id: string; url: string }>();
  for (const raw of manifest.posts) {
    if (typeof raw !== "string" || raw !== raw.trim() || /\s/.test(raw)) {
      throw new Error("each post must be a clean link string");
    }
    const p = canonicalPost(raw);
    const prev = seen.get(p.id);
    // A repeat collapses; keep the spelling that carries the handle.
    if (!prev || (!prev.handle && p.handle)) seen.set(p.id, p);
  }
  const posts = [...seen.values()];
  const handles = new Set(posts.map((p) => p.handle).filter(Boolean));
  if (handles.size > 1) throw new Error("all posts must be one X account");

  const report = {
    bounty: "boost-x-daily-20261219-2000",
    account: handles.size ? [...handles][0] : null,
    count: posts.length,
    posts: posts.map((p) => p.url),
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  writeFileSync(join(outDir, "posts.txt"), posts.map((p) => p.url).join("\n") + (posts.length ? "\n" : ""));
  writeFileSync(
    join(outDir, "summary.txt"),
    `boost-x-daily-20261219-2000: ${posts.length} post(s)` +
      (report.account ? ` by @${report.account}` : " staged, none entered yet") +
      "\n",
  );
  // Read back what we wrote; a silent short write must not pass as success.
  const back = JSON.parse(readFileSync(join(outDir, "report.json"), "utf8"));
  if (back.count !== report.count) throw new Error("report read-back mismatch");
  console.log(`ok: ${posts.length} post(s) validated`);
}

main();
