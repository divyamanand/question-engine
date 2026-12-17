import { execFileSync } from 'node:child_process';

export default function buildDist(): void {
  execFileSync('npm', ['run', '--silent', 'build'], { stdio: 'inherit' });
}
