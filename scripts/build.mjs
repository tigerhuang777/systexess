import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const ENTRY = path.join(ROOT, 'src', 'ui', 'app.ts');
const CSS_FILE = path.join(ROOT, 'src', 'styles.css');
const HTML_TEMPLATE = path.join(ROOT, 'index.html');

const modeArg = process.argv.find((a) => a.startsWith('--mode='));
const mode = modeArg ? modeArg.split('=')[1] : 'web';

if (mode !== 'web' && mode !== 'single') {
  console.error(`Invalid build mode "${mode}". Use --mode=web or --mode=single.`);
  process.exit(1);
}

/**
 * Resolves and transforms a local TypeScript ESM module graph into a
 * self-contained browser IIFE bundle using Node 22 built-in stripTypeScriptTypes.
 */
function bundleTypeScript(entryFile) {
  const visited = new Map();
  const order = [];

  function toModuleId(absPath) {
    return path.relative(ROOT, absPath).replace(/\\/g, '/');
  }

  function processModule(absPath) {
    const modId = toModuleId(absPath);
    if (visited.has(modId)) return;
    visited.set(modId, true);

    const rawTs = fs.readFileSync(absPath, 'utf8');
    let js = stripTypeScriptTypes(rawTs, { mode: 'strip' });

    const deps = [];

    // 1. Replace `import { a, b as c } from './rel.ts';`
    js = js.replace(
      /import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;?/g,
      (_match, specifiers, relPath) => {
        if (!relPath.startsWith('.')) {
          throw new Error(`External import "${relPath}" in ${modId} is not allowed in zero-dependency browser bundle.`);
        }
        const resolvedAbs = path.resolve(path.dirname(absPath), relPath);
        const resolvedId = toModuleId(resolvedAbs);
        deps.push(resolvedAbs);

        const cleaned = specifiers
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => {
            const asMatch = s.match(/^(\w+)\s+as\s+(\w+)$/);
            return asMatch ? `${asMatch[1]}: ${asMatch[2]}` : s;
          });

        if (cleaned.length === 0) {
          return `/* type-only import removed: ${resolvedId} */`;
        }
        return `const { ${cleaned.join(', ')} } = __require(${JSON.stringify(resolvedId)});`;
      }
    );

    // Also strip any leftover empty `import   from '...';` from type-only imports
    js = js.replace(/import\s+from\s*['"][^'"]+['"]\s*;?/g, '');

    // 2. Transform `export const/let/var/function/async function/class` and collect export names
    const exportedNames = new Set();

    js = js.replace(
      /^export\s+(async\s+)?function\s+(\w+)/gm,
      (_m, asyncKw, name) => {
        exportedNames.add(name);
        return `${asyncKw || ''}function ${name}`;
      }
    );

    js = js.replace(
      /^export\s+(const|let|var|class)\s+(\w+)/gm,
      (_m, kw, name) => {
        exportedNames.add(name);
        return `${kw} ${name}`;
      }
    );

    const exportAssignments = Array.from(exportedNames)
      .map((name) => `__exports.${name} = ${name};`)
      .join('\n');

    for (const depAbs of deps) {
      processModule(depAbs);
    }

    order.push({
      id: modId,
      code: `${js}\n${exportAssignments}`,
    });
  }

  processModule(entryFile);

  const entryId = toModuleId(entryFile);
  const moduleEntries = order
    .map(
      (m) =>
        `  ${JSON.stringify(m.id)}: function(__require, __exports) {\n${m.code}\n  }`
    )
    .join(',\n');

  const bundle = `/* Built by Node ${process.version} zero-dependency TS bundler */\n(function() {\n  'use strict';\n  const __factories = {\n${moduleEntries}\n  };\n  const __cache = Object.create(null);\n  function __require(id) {\n    if (__cache[id]) return __cache[id];\n    const fn = __factories[id];\n    if (!fn) throw new Error('Module not found: ' + id);\n    const exportsObj = {};\n    __cache[id] = exportsObj;\n    fn(__require, exportsObj);\n    return exportsObj;\n  }\n  __require(${JSON.stringify(entryId)});\n})();\n`;

  // Syntax-check generated bundle immediately
  new vm.Script(bundle, { filename: 'app.bundle.js' });

  return { bundle, moduleCount: order.length };
}

function build() {
  const start = performance.now();
  const { bundle, moduleCount } = bundleTypeScript(ENTRY);
  const css = fs.readFileSync(CSS_FILE, 'utf8');
  const htmlTemplate = fs.readFileSync(HTML_TEMPLATE, 'utf8');

  if (mode === 'web') {
    const outDir = path.join(ROOT, 'dist');
    const assetsDir = path.join(outDir, 'assets');
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(assetsDir, { recursive: true });

    fs.writeFileSync(path.join(assetsDir, 'styles.css'), css, 'utf8');
    fs.writeFileSync(path.join(assetsDir, 'app.js'), bundle, 'utf8');

    const html = htmlTemplate
      .replace('<!-- __STYLES__ -->', '<link rel="stylesheet" href="./assets/styles.css" />')
      .replace('<!-- __SCRIPTS__ -->', '<script defer src="./assets/app.js"></script>');

    fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');

    // Copy Cloudflare Pages Functions _worker.js & _routes.json into dist/ for direct deployment
    const cfDir = path.join(ROOT, 'cloudflare');
    const cfFiles = ['_worker.js', '_routes.json'];
    const copiedCf = [];
    for (const fileName of cfFiles) {
      const srcPath = path.join(cfDir, fileName);
      if (fs.existsSync(srcPath)) {
        fs.copyFileSync(srcPath, path.join(outDir, fileName));
        copiedCf.push(fileName);
      }
    }

    const elapsed = (performance.now() - start).toFixed(1);
    console.log(
      `[build:web] Built ${moduleCount} TypeScript modules -> dist/ (app.js ${(bundle.length / 1024).toFixed(1)} KB, styles.css ${(css.length / 1024).toFixed(1)} KB${copiedCf.length ? `, cloudflare: ${copiedCf.join(', ')}` : ''}) in ${elapsed} ms`
    );
  } else {
    const outDir = path.join(ROOT, 'dist-single');
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });

    const safeJs = bundle.replace(/<\/script/gi, '<\\/script');
    const safeCss = css.replace(/<\/style/gi, '<\\/style');

    const html = htmlTemplate
      .replace('<!-- __STYLES__ -->', `<style>\n${safeCss}\n</style>`)
      .replace('<!-- __SCRIPTS__ -->', `<script>\n${safeJs}\n</script>`);

    // Assert 100% self-contained singlefile (no external CSS/JS/font links)
    if (/<script[^>]+src=/i.test(html) || /<link[^>]+rel=["']stylesheet["']/i.test(html)) {
      throw new Error('Singlefile build verification failed: found external script or stylesheet tag!');
    }

    const outPath = path.join(outDir, 'index.html');
    fs.writeFileSync(outPath, html, 'utf8');

    const elapsed = (performance.now() - start).toFixed(1);
    console.log(
      `[build:single] Built ${moduleCount} TypeScript modules -> dist-single/index.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB, 100% self-contained) in ${elapsed} ms`
    );
  }
}

build();
