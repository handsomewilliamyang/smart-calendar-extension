#!/usr/bin/env node
/**
 * Sync `extension/` frontend assets into `docs/` (GitHub Pages) with cache-busting `?v=<version>`,
 * and validate syntax of all JS + GAS files.
 *
 * Usage:
 *   node scripts/sync-docs.mjs          # sync extension/ -> docs/ and check syntax
 *   node scripts/sync-docs.mjs --check  # verify docs/ is up to date and syntax is valid
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const EXT_DIR = path.join(ROOT, 'extension');
const DOCS_DIR = path.join(ROOT, 'docs');
const CHECK_ONLY = process.argv.includes('--check');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function buildDocsHtml(extHtml, version) {
  let html = extHtml;
  html = html.replace(
    /href="sidepanel\.css(?:\?v=[^"]*)?"/,
    `href="sidepanel.css?v=${version}"`
  );
  html = html.replace(
    /src="sidepanel\.js(?:\?v=[^"]*)?"/,
    `src="sidepanel.js?v=${version}"`
  );
  html = html.replace(
    /src="mail\.js(?:\?v=[^"]*)?"/,
    `src="mail.js?v=${version}"`
  );
  return html;
}

function syncOrCheckFile(targetPath, expectedBuffer, label, diffs) {
  const exists = fs.existsSync(targetPath);
  const currentBuffer = exists ? fs.readFileSync(targetPath) : null;
  const same = currentBuffer !== null && Buffer.compare(currentBuffer, expectedBuffer) === 0;

  if (!same) {
    if (CHECK_ONLY) {
      diffs.push(label);
    } else {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, expectedBuffer);
      console.log(`  updated: ${label}`);
    }
  } else {
    console.log(`  ok:      ${label}`);
  }
}

function checkJsSyntax(relPath) {
  const absPath = path.join(ROOT, relPath);
  execFileSync(process.execPath, ['--check', absPath], { stdio: 'pipe' });
  console.log(`  syntax ✓ ${relPath}`);
}

function checkGasSyntax(relPath) {
  const absPath = path.join(ROOT, relPath);
  const code = fs.readFileSync(absPath, 'utf8');
  // Validate top-level Apps Script syntax with Function constructor
  new Function(code);
  console.log(`  syntax ✓ ${relPath}`);
}

function main() {
  const manifest = readJson(path.join(EXT_DIR, 'manifest.json'));
  const version = manifest.version;
  if (!version) {
    throw new Error('Missing "version" in extension/manifest.json');
  }

  console.log(`Smart Calendar sync (${CHECK_ONLY ? 'check' : 'write'}) — v${version}`);

  const extHtml = fs.readFileSync(path.join(EXT_DIR, 'sidepanel.html'), 'utf8');
  if (!extHtml.includes(`v${version}`)) {
    console.warn(`  warning: extension/sidepanel.html does not mention "v${version}"`);
  }

  const diffs = [];

  // 1. HTML (with cache-busting query string)
  const docsHtml = buildDocsHtml(extHtml, version);
  syncOrCheckFile(
    path.join(DOCS_DIR, 'index.html'),
    Buffer.from(docsHtml, 'utf8'),
    'docs/index.html',
    diffs
  );

  // 2. CSS & JS
  for (const name of ['sidepanel.css', 'sidepanel.js', 'mail.js']) {
    syncOrCheckFile(
      path.join(DOCS_DIR, name),
      fs.readFileSync(path.join(EXT_DIR, name)),
      `docs/${name}`,
      diffs
    );
  }

  // 3. Icons
  const extIconsDir = path.join(EXT_DIR, 'icons');
  for (const file of fs.readdirSync(extIconsDir)) {
    syncOrCheckFile(
      path.join(DOCS_DIR, 'icons', file),
      fs.readFileSync(path.join(extIconsDir, file)),
      `docs/icons/${file}`,
      diffs
    );
  }

  // 4. .nojekyll
  syncOrCheckFile(
    path.join(DOCS_DIR, '.nojekyll'),
    Buffer.from('', 'utf8'),
    'docs/.nojekyll',
    diffs
  );

  if (CHECK_ONLY && diffs.length > 0) {
    console.error(`\nOut of sync files:\n  - ${diffs.join('\n  - ')}\nRun: node scripts/sync-docs.mjs`);
    process.exit(1);
  }

  // 5. Syntax checks
  console.log('\nChecking syntax...');
  checkJsSyntax('extension/sidepanel.js');
  checkJsSyntax('extension/mail.js');
  checkJsSyntax('extension/background.js');
  checkJsSyntax('extension/popup.js');
  checkJsSyntax('docs/sidepanel.js');
  checkJsSyntax('docs/mail.js');
  checkJsSyntax('shell-extension/shell.js');
  checkJsSyntax('shell-extension/background.js');
  if (fs.existsSync(path.join(ROOT, 'mail-proxy/server.js'))) {
    checkJsSyntax('mail-proxy/server.js');
  }
  checkGasSyntax('gas/Code.gs');

  console.log('\nAll synced and verified!');
}

main();
