import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const indexPath = path.join(distDir, 'index.html');
const manifestSrc = path.join(root, 'public', 'manifest.json');
const iconSrc = path.join(root, 'assets', 'icon.png');

if (!fs.existsSync(indexPath)) {
  console.error('dist/index.html not found. Run `npx expo export --platform web` first.');
  process.exit(1);
}

if (fs.existsSync(manifestSrc)) {
  fs.copyFileSync(manifestSrc, path.join(distDir, 'manifest.json'));
}

if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(distDir, 'icon-512.png'));
  fs.copyFileSync(iconSrc, path.join(distDir, 'apple-touch-icon.png'));
}

let html = fs.readFileSync(indexPath, 'utf8');
const pwaTags = [
  '<link rel="manifest" href="/manifest.json" />',
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
  '<meta name="apple-mobile-web-app-title" content="KITA-LOG" />',
].join('\n');

if (!html.includes('rel="manifest"')) {
  html = html.replace('</head>', `${pwaTags}\n</head>`);
  fs.writeFileSync(indexPath, html, 'utf8');
}

console.log('PWA manifest and icons injected into dist/.');
