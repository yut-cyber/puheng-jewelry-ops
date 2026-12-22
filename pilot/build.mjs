import { build } from "esbuild";
import { copyFile, mkdir, writeFile } from "node:fs/promises";

const projectUrl = process.env.PUHENG_SUPABASE_URL ?? "";
const publishableKey = process.env.PUHENG_SUPABASE_PUBLISHABLE_KEY ?? "";
if (projectUrl || publishableKey) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(projectUrl) ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    throw new Error("Use the hosted Supabase URL and the project's publishable key.");
  }
}
await Promise.all([mkdir("dist/styles", { recursive: true }), mkdir("dist/assets", { recursive: true })]);
await Promise.all([
  copyFile("web/index.html", "dist/index.html"),
  copyFile("web/pilot.css", "dist/styles/pilot.css"),
  copyFile("../site/v2-demo/demo.css", "dist/styles/demo.css"),
  copyFile("../site/assets/gold-ring.webp", "dist/assets/gold-ring.webp"),
  build({
    entryPoints: ["web/main.js"], bundle: true, minify: true, target: "es2022", outfile: "dist/pilot.js",
    define: { PROJECT_URL: JSON.stringify(projectUrl), PUBLISHABLE_KEY: JSON.stringify(publishableKey) }
  }),
  writeFile("dist/_headers", `/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; connect-src 'self' ${projectUrl}; img-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`)
]);
