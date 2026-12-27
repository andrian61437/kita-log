import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

const envPath = path.join(process.cwd(), '.env');
if (!fs.existsSync(envPath)) {
  console.error('.env file not found.');
  process.exit(1);
}

const publicLines = fs
  .readFileSync(envPath, 'utf8')
  .split(/\r?\n/)
  .filter((line) => /^\s*EXPO_PUBLIC_[A-Z0-9_]+=/.test(line));

if (publicLines.length === 0) {
  console.error('No EXPO_PUBLIC_* variables found in .env.');
  process.exit(1);
}

const tmpFile = path.join(os.tmpdir(), `kitalog-eas-${Date.now()}.env`);
fs.writeFileSync(tmpFile, `${publicLines.join('\n')}\n`, 'utf8');

const envName = process.argv[2] || 'preview';
try {
  console.log(`Pushing ${publicLines.length} EXPO_PUBLIC_* variables to EAS (${envName})...`);
  execSync(`npx --yes eas-cli env:push ${envName} --path "${tmpFile}" --force`, {
    stdio: 'inherit',
  });
} finally {
  if (fs.existsSync(tmpFile)) {
    fs.unlinkSync(tmpFile);
  }
}
