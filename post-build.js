// Next's standalone output does not include static assets or the public
// folder; copy them alongside server.js so the folder can be deployed as-is.
const fs = require("node:fs/promises");
const path = require("node:path");

const standaloneDir = path.join(__dirname, ".next", "standalone");

async function copyDir(from, to) {
  await fs.cp(path.join(__dirname, from), path.join(standaloneDir, to), {
    recursive: true,
  });
  console.log(`Copied ${from} -> .next/standalone/${to}`);
}

async function main() {
  await fs.access(path.join(standaloneDir, "server.js"));
  await copyDir(".next/static", ".next/static");
  await copyDir("public", "public");
}

main().catch((error) => {
  console.error("Post-build copy failed:", error);
  process.exit(1);
});
