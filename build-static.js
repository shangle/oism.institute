/**
 * Omega Institute for Study and Mentorship: Static Site Build (`build-static.js`)
 * Copies `public/` into `dist/` and prepares GitHub Pages metadata files.
 */

const fs = require("fs");
const path = require("path");

const PUBLIC_DIR = path.join(__dirname, "public");
const DIST_DIR = path.join(__dirname, "dist");

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function build() {
  if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });

  copyRecursive(PUBLIC_DIR, DIST_DIR);

  const indexHtml = path.join(DIST_DIR, "index.html");
  if (fs.existsSync(indexHtml)) {
    fs.copyFileSync(indexHtml, path.join(DIST_DIR, "404.html"));
  }

  fs.writeFileSync(path.join(DIST_DIR, ".nojekyll"), "", "utf8");
  fs.writeFileSync(
    path.join(DIST_DIR, "robots.txt"),
    "User-agent: *\nAllow: /\n",
    "utf8"
  );

  console.log("Static site built cleanly into ./dist");
}

if (require.main === module) {
  build();
}

module.exports = { build };
