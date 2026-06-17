const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SRC_DIR = path.join(ROOT, 'src');
const ICONS_DIR = path.join(ROOT, 'icons');
const MANIFESTS_DIR = path.join(ROOT, 'manifests');
const DIST_DIR = path.join(ROOT, 'dist');

function copyDir(src, dest) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function build(target) {
  const targetDir = path.join(DIST_DIR, target);

  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }

  fs.mkdirSync(targetDir, { recursive: true });

  copyDir(SRC_DIR, targetDir);
  copyDir(ICONS_DIR, path.join(targetDir, 'icons'));

  const manifestName = target === 'firefox' ? 'manifest-v2.json' : 'manifest-v3.json';
  const manifestSrc = path.join(MANIFESTS_DIR, manifestName);
  const manifestDest = path.join(targetDir, 'manifest.json');
  fs.copyFileSync(manifestSrc, manifestDest);

  console.log(`Built ${target} -> ${targetDir}`);
}

const targets = process.argv.slice(2);
if (targets.length === 0) {
  build('chrome');
  build('edge');
  build('firefox');
} else {
  for (const target of targets) {
    if (!['chrome', 'edge', 'firefox'].includes(target)) {
      console.error(`Unknown target: ${target}`);
      process.exit(1);
    }
    build(target);
  }
}
