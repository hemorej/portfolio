const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "..");
const DIST = path.join(__dirname, "../static");

/**
 * Reads VOLUME_NAME out of a .env file in the repo root.
 * @returns {string}
 */
function readVolumeName() {
  const envPath = path.join(SRC, ".env");
  const env = fs.readFileSync(envPath, "utf8");
  const match = env.match(/^VOLUME_NAME=(.*)$/m);
  if (!match) {
    throw new Error(`VOLUME_NAME not set in ${envPath}`);
  }
  return match[1].trim();
}

/** Persistent volume mount on the production server where large assets live. */
const VOLUME = path.join("/mnt", readVolumeName());

/**
 * Adds a Content-Security-Policy meta tag that allows exactly the inline
 * scripts and styles in the minified page, by hash. JSON-LD is data rather than
 * script, so it needs none. frame-ancestors can't be set from a meta tag;
 * nginx's X-Frame-Options covers framing.
 *
 * @param {string} html minified page
 * @returns {string}
 */
function addContentSecurityPolicy(html) {
  const hashes = (pattern) =>
    Array.from(html.matchAll(pattern), ([, code]) =>
      `'sha256-${crypto.createHash("sha256").update(code).digest("base64")}'`).join(" ");

  const policy = [
    "default-src 'none'",
    `script-src ${hashes(/<script>([\s\S]*?)<\/script>/g)}`,
    `style-src ${hashes(/<style>([\s\S]*?)<\/style>/g)}`,
    "img-src 'self'",
    "font-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");

  const charset = '<meta charset="utf-8">';
  if (!html.includes(charset)) {
    throw new Error("No charset meta tag to place the Content-Security-Policy after");
  }
  return html.replace(charset, `${charset}<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

/**
 * Builds the static output directory for deployment.
 *
 * Steps:
 *  1. Wipes and recreates `static/`.
 *  2. Minifies `index.html` (CSS and JS inline), adds its Content-Security-Policy
 *     and writes it to `static/`.
 *  3. Creates symlinks into the production volume for `resume.pdf`, `ico/`, and `fonts/`
 *     so those assets are served without being stored in the repo or the build artifact.
 *
 * @returns {Promise<void>}
 */
async function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST);

  // html-minifier is ESM-only, so it can't be require()d.
  const { minify } = await import("html-minifier");
  const html = fs.readFileSync(path.join(SRC, "index.html"), "utf8");
  const minified = await minify(html, {
    collapseWhitespace: true,
    removeComments: true,
    // Targets keep the output readable by older Safari (e.g. no `width<=600px`).
    minifyCSS: { targets: { safari: 15 << 16 } },
    minifyJS: true,
  });
  fs.writeFileSync(path.join(DIST, "index.html"), addContentSecurityPolicy(minified));

  // Symlink large assets from the persistent volume rather than copying them.
  fs.symlinkSync(path.join(VOLUME, "resume.pdf"), path.join(DIST, "resume.pdf"));
  fs.symlinkSync(path.join(VOLUME, "ico"), path.join(DIST, "ico"));
  fs.symlinkSync(path.join(VOLUME, "fonts"), path.join(DIST, "fonts"));

  // Copy small static files (crawler directives, GEO/AI metadata) as-is.
  copyFile("robots.txt");
  copyFile("humans.txt");
  copyFile("sitemap.xml");
  copyFile("sitemap-llm.xml");
  copyDir("ai");
  copyDir(".well-known");

  console.log("static/ ready");
}

/** Copies a single file from the repo root into DIST, preserving its relative path. */
function copyFile(relPath) {
  fs.mkdirSync(path.join(DIST, path.dirname(relPath)), { recursive: true });
  fs.copyFileSync(path.join(SRC, relPath), path.join(DIST, relPath));
}

/** Recursively copies a directory from the repo root into DIST. */
function copyDir(relPath) {
  fs.cpSync(path.join(SRC, relPath), path.join(DIST, relPath), { recursive: true });
}

main();
