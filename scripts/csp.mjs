// Runs after the build: gives every page a policy that allows only its own
// scripts and the configured server. GitHub Pages can't send it as a header.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), false);
const server = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host : undefined;

const pages = readdirSync("out", { recursive: true }).filter((f) => f.endsWith(".html"));
for (const page of pages) {
  const file = join("out", page);
  const html = readFileSync(file, "utf8");
  const hashes = new Set(
    [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
      ([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`
    )
  );
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${[...hashes].join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self'${server ? ` https://${server} wss://${server}` : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
  const head = /<head[^>]*>/;
  if (!head.test(html)) throw new Error(`no <head> in ${page}`);
  writeFileSync(file, html.replace(head, (tag) => `${tag}<meta http-equiv="Content-Security-Policy" content="${policy}"/>`));
}
console.log(`Content-Security-Policy: ${pages.length} pages, server ${server ?? "none"}`);
