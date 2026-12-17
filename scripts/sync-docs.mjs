#!/usr/bin/env node
/**
 * Sync `extension/` frontend assets into `docs/` (GitHub Pages) with:
 * - cache-busting `?v=<version>` on CSS, JS, lazy-loaded Mail JS, and Service Worker
 * - zero-dependency production minification (HTML / CSS / JS) for lighter, faster loads
 * - full syntax validation of all JS + SW + GAS files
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

/**
 * Safe HTML minifier: strips HTML comments and collapses leading indentation / blank lines
 * without touching inline text semantics or <pre>/<textarea> blocks.
 */
function minifyHtml(html) {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '');
  const lines = withoutComments.split('\n');
  const out = [];
  let inRawTag = false;

  for (const rawLine of lines) {
    if (inRawTag) {
      out.push(rawLine);
      if (/<\/(?:pre|textarea|script|style)\b/i.test(rawLine)) {
        inRawTag = false;
      }
      continue;
    }

    if (/<(?:pre|textarea)\b[^>]*>/i.test(rawLine) && !/<\/(?:pre|textarea)\b/i.test(rawLine)) {
      inRawTag = true;
      out.push(rawLine.trimStart());
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    out.push(trimmed);
  }

  return out.join('\n') + '\n';
}

/**
 * Safe CSS minifier: preserves strings & url(...) verbatim, strips comments & redundant whitespace,
 * and preserves spacing inside calc()/color-mix()/media queries.
 */
function minifyCss(css) {
  let out = '';
  let i = 0;
  const len = css.length;
  const tokens = [];

  // Tokenize into strings/urls vs normal CSS code so data:image/svg+xml URLs are never mangled
  let buf = '';
  while (i < len) {
    const ch = css[i];
    const next = css[i + 1];

    // Block comment
    if (ch === '/' && next === '*') {
      if (buf) {
        tokens.push({ type: 'code', value: buf });
        buf = '';
      }
      i += 2;
      while (i < len && !(css[i] === '*' && css[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      if (buf) {
        tokens.push({ type: 'code', value: buf });
        buf = '';
      }
      const quote = ch;
      let str = ch;
      i++;
      while (i < len) {
        const c = css[i];
        str += c;
        i++;
        if (c === '\\' && i < len) {
          str += css[i];
          i++;
        } else if (c === quote) {
          break;
        }
      }
      tokens.push({ type: 'raw', value: str });
      continue;
    }

    // Unquoted url(...)
    if ((ch === 'u' || ch === 'U') && css.slice(i, i + 4).toLowerCase() === 'url(') {
      const look = css.slice(i + 4).trimStart();
      if (look[0] !== '"' && look[0] !== "'") {
        if (buf) {
          tokens.push({ type: 'code', value: buf });
          buf = '';
        }
        let u = '';
        while (i < len) {
          const c = css[i];
          u += c;
          i++;
          if (c === ')') break;
        }
        tokens.push({ type: 'raw', value: u });
        continue;
      }
    }

    buf += ch;
    i++;
  }
  if (buf) tokens.push({ type: 'code', value: buf });

  for (const tok of tokens) {
    if (tok.type === 'raw') {
      out += tok.value;
    } else {
      let s = tok.value;
      s = s.replace(/\s+/g, ' ');
      s = s.replace(/\s*([{};,])\s*/g, '$1');
      s = s.replace(/;\s*}/g, '}');
      // Tighten `prop: val` safely (keep `::before`, `:hover`, `:not(...)` intact)
      s = s.replace(/:\s+/g, ':');
      // Tighten combinators only when flanked by spaces
      s = s.replace(/\s+>\s+/g, '>');
      out += s;
    }
  }

  return out.replace(/;}/g, '}').trim() + '\n';
}

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'case', 'throw', 'typeof', 'void', 'delete',
  'in', 'of', 'else', 'do', 'yield', 'await', 'new', 'instanceof'
]);

/**
 * Safe JS minifier (comment + indentation + blank-line stripper):
 * Properly tokenizes single/double strings, nested template literals (`${...}`),
 * and regex literals (including character classes `[...]`), while preserving
 * line breaks so Automatic Semicolon Insertion (ASI) can never break.
 */
function minifyJs(code) {
  const len = code.length;
  let i = 0;
  const lines = [];
  let line = '';
  let atLineStart = true;
  let lastKind = 'op'; // 'op' => '/' starts regex, 'expr' => '/' is division
  const templateBraceStack = []; // tracks brace nesting inside `${ ... }`

  function flushLine() {
    const trimmed = line.replace(/[ \t]+$/, '');
    if (trimmed.length > 0) lines.push(trimmed);
    line = '';
    atLineStart = true;
  }

  function isIdentStart(c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$';
  }
  function isIdentPart(c) {
    return isIdentStart(c) || (c >= '0' && c <= '9');
  }

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    // Newline handling: drop trailing spaces & empty lines cleanly
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') i++;
      i++;
      flushLine();
      continue;
    }

    // Leading indentation on a line
    if (atLineStart && (ch === ' ' || ch === '\t')) {
      i++;
      continue;
    }

    // Line comment //
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n' && code[i] !== '\r') i++;
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      i += 2;
      let hadNewline = false;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') hadNewline = true;
        i++;
      }
      i += 2;
      if (hadNewline) {
        flushLine();
      } else if (!atLineStart && line.length > 0 && !/[ \t([{:;,=!?&|+\-*%/~^<>]/.test(line[line.length - 1])) {
        line += ' ';
      }
      continue;
    }

    // Regex literal
    if (ch === '/' && lastKind === 'op') {
      atLineStart = false;
      line += ch;
      i++;
      let inClass = false;
      while (i < len) {
        const c = code[i];
        line += c;
        i++;
        if (c === '\\' && i < len) {
          line += code[i];
          i++;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
      }
      // Regex flags
      while (i < len && isIdentStart(code[i])) {
        line += code[i];
        i++;
      }
      lastKind = 'expr';
      continue;
    }

    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      atLineStart = false;
      const quote = ch;
      line += ch;
      i++;
      while (i < len) {
        const c = code[i];
        line += c;
        i++;
        if (c === '\\' && i < len) {
          line += code[i];
          i++;
        } else if (c === quote) {
          break;
        }
      }
      lastKind = 'expr';
      continue;
    }

    // Template literal (preserve exact inner whitespace/newlines)
    if (ch === '`') {
      atLineStart = false;
      line += ch;
      i++;
      while (i < len) {
        const c = code[i];
        if (c === '\\' && i + 1 < len) {
          line += c + code[i + 1];
          i += 2;
          continue;
        }
        if (c === '$' && code[i + 1] === '{') {
          line += '${';
          i += 2;
          templateBraceStack.push(0);
          lastKind = 'op';
          break;
        }
        line += c;
        i++;
        if (c === '`') {
          lastKind = 'expr';
          break;
        }
      }
      continue;
    }

    // Closing `}` of a template expression `${...}` resumes the template literal!
    if (ch === '}' && templateBraceStack.length > 0) {
      const depth = templateBraceStack[templateBraceStack.length - 1];
      if (depth === 0) {
        templateBraceStack.pop();
        atLineStart = false;
        line += '}';
        i++;
        while (i < len) {
          const c = code[i];
          if (c === '\\' && i + 1 < len) {
            line += c + code[i + 1];
            i += 2;
            continue;
          }
          if (c === '$' && code[i + 1] === '{') {
            line += '${';
            i += 2;
            templateBraceStack.push(0);
            lastKind = 'op';
            break;
          }
          line += c;
          i++;
          if (c === '`') {
            lastKind = 'expr';
            break;
          }
        }
        continue;
      } else {
        templateBraceStack[templateBraceStack.length - 1] = depth - 1;
      }
    } else if (ch === '{' && templateBraceStack.length > 0) {
      templateBraceStack[templateBraceStack.length - 1]++;
    }

    // Identifier or keyword
    if (isIdentStart(ch)) {
      atLineStart = false;
      let word = ch;
      i++;
      while (i < len && isIdentPart(code[i])) {
        word += code[i];
        i++;
      }
      line += word;
      lastKind = REGEX_PREV_KEYWORDS.has(word) ? 'op' : 'expr';
      continue;
    }

    // Number literal
    if (ch >= '0' && ch <= '9') {
      atLineStart = false;
      let num = ch;
      i++;
      while (i < len && /[0-9a-fA-FxXoObBn._eE]/.test(code[i])) {
        num += code[i];
        i++;
      }
      line += num;
      lastKind = 'expr';
      continue;
    }

    // Collapse inline runs of horizontal spaces/tabs to a single space
    if (ch === ' ' || ch === '\t') {
      while (i < len && (code[i] === ' ' || code[i] === '\t')) i++;
      if (!atLineStart && line.length > 0 && line[line.length - 1] !== ' ') {
        line += ' ';
      }
      continue;
    }

    // Punctuation / operators
    atLineStart = false;
    line += ch;
    i++;
    if (ch === ')' || ch === ']') {
      lastKind = 'expr';
    } else if ((ch === '+' && code[i] === '+') || (ch === '-' && code[i] === '-')) {
      line += code[i];
      i++;
    } else {
      lastKind = 'op';
    }
  }

  flushLine();
  return lines.join('\n') + '\n';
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
    /data-mail-src="mail\.js(?:\?v=[^"]*)?"/,
    `data-mail-src="mail.js?v=${version}"`
  );
  html = html.replace(
    /src="mail\.js(?:\?v=[^"]*)?"/,
    `src="mail.js?v=${version}"`
  );
  return minifyHtml(html);
}

function buildDocsSw(extSw, version) {
  const stamped = extSw.replace(
    /const\s+CACHE_VERSION\s*=\s*'[^']+';/,
    `const CACHE_VERSION = 'smartcal-v${version}';`
  );
  return minifyJs(stamped);
}

function syncOrCheckFile(targetPath, expectedBuffer, label, diffs, rawSize) {
  const exists = fs.existsSync(targetPath);
  const currentBuffer = exists ? fs.readFileSync(targetPath) : null;
  const same = currentBuffer !== null && Buffer.compare(currentBuffer, expectedBuffer) === 0;
  const sizeNote = rawSize
    ? ` (${(rawSize / 1024).toFixed(1)} KB → ${(expectedBuffer.length / 1024).toFixed(1)} KB)`
    : '';

  if (!same) {
    if (CHECK_ONLY) {
      diffs.push(label);
    } else {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, expectedBuffer);
      console.log(`  updated: ${label}${sizeNote}`);
    }
  } else {
    console.log(`  ok:      ${label}${sizeNote}`);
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
  let totalRaw = 0;
  let totalMin = 0;

  // 1. HTML (cache-busted + minified)
  const docsHtml = buildDocsHtml(extHtml, version);
  const docsHtmlBuf = Buffer.from(docsHtml, 'utf8');
  totalRaw += Buffer.byteLength(extHtml, 'utf8');
  totalMin += docsHtmlBuf.length;
  syncOrCheckFile(
    path.join(DOCS_DIR, 'index.html'),
    docsHtmlBuf,
    'docs/index.html',
    diffs,
    Buffer.byteLength(extHtml, 'utf8')
  );

  // 2. CSS (minified)
  const extCss = fs.readFileSync(path.join(EXT_DIR, 'sidepanel.css'), 'utf8');
  const docsCssBuf = Buffer.from(minifyCss(extCss), 'utf8');
  totalRaw += Buffer.byteLength(extCss, 'utf8');
  totalMin += docsCssBuf.length;
  syncOrCheckFile(
    path.join(DOCS_DIR, 'sidepanel.css'),
    docsCssBuf,
    'docs/sidepanel.css',
    diffs,
    Buffer.byteLength(extCss, 'utf8')
  );

  // 3. JS (minified)
  for (const name of ['sidepanel.js', 'mail.js']) {
    const raw = fs.readFileSync(path.join(EXT_DIR, name), 'utf8');
    const minBuf = Buffer.from(minifyJs(raw), 'utf8');
    totalRaw += Buffer.byteLength(raw, 'utf8');
    totalMin += minBuf.length;
    syncOrCheckFile(
      path.join(DOCS_DIR, name),
      minBuf,
      `docs/${name}`,
      diffs,
      Buffer.byteLength(raw, 'utf8')
    );
  }

  // 4. Service Worker (version-stamped + minified)
  const extSw = fs.readFileSync(path.join(EXT_DIR, 'sw.js'), 'utf8');
  const docsSwBuf = Buffer.from(buildDocsSw(extSw, version), 'utf8');
  syncOrCheckFile(
    path.join(DOCS_DIR, 'sw.js'),
    docsSwBuf,
    'docs/sw.js',
    diffs,
    Buffer.byteLength(extSw, 'utf8')
  );

  // 5. Icons
  const extIconsDir = path.join(EXT_DIR, 'icons');
  for (const file of fs.readdirSync(extIconsDir)) {
    syncOrCheckFile(
      path.join(DOCS_DIR, 'icons', file),
      fs.readFileSync(path.join(extIconsDir, file)),
      `docs/icons/${file}`,
      diffs
    );
  }

  // 6. .nojekyll
  syncOrCheckFile(
    path.join(DOCS_DIR, '.nojekyll'),
    Buffer.from('', 'utf8'),
    'docs/.nojekyll',
    diffs
  );

  const savedPct = (((totalRaw - totalMin) / totalRaw) * 100).toFixed(1);
  console.log(`\n  Bundle total: ${(totalRaw / 1024).toFixed(1)} KB → ${(totalMin / 1024).toFixed(1)} KB (-${savedPct}%)`);

  if (CHECK_ONLY && diffs.length > 0) {
    console.error(`\nOut of sync files:\n  - ${diffs.join('\n  - ')}\nRun: node scripts/sync-docs.mjs`);
    process.exit(1);
  }

  // 7. Syntax checks
  console.log('\nChecking syntax...');
  checkJsSyntax('extension/sidepanel.js');
  checkJsSyntax('extension/mail.js');
  checkJsSyntax('extension/sw.js');
  checkJsSyntax('extension/background.js');
  checkJsSyntax('extension/popup.js');
  checkJsSyntax('docs/sidepanel.js');
  checkJsSyntax('docs/mail.js');
  checkJsSyntax('docs/sw.js');
  checkJsSyntax('shell-extension/shell.js');
  checkJsSyntax('shell-extension/background.js');
  checkGasSyntax('gas/Code.gs');

  console.log('\nAll synced and verified!');
}

main();
