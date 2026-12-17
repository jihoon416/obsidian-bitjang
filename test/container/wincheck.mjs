// Static check of the Windows path inside the test container: run with `host.sh test -- wincheck.mjs`.
// Parses HELLO_PS and the diagnostic script with PowerShell 7 and compiles their C#.
// Nothing here can show a Windows Hello dialog: the container has no WinRT.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { HELLO_PS } from './hello-script.ts';

if (process.platform !== 'linux' || !fs.existsSync('/.dockerenv') || process.env.AG_CONTAINER !== '1') throw new Error('test container only');

const PWSH = '/opt/pwsh/pwsh';
const env = { ...process.env, POWERSHELL_TELEMETRY_OPTOUT: '1', POWERSHELL_UPDATECHECK: 'Off', DOTNET_SYSTEM_GLOBALIZATION_INVARIANT: '1' };
const encoded = Buffer.from(HELLO_PS, 'utf16le').toString('base64');
fs.writeFileSync('/tmp/hello.ps1', HELLO_PS);
const out = [];

out.push(execFileSync(PWSH, ['-NoProfile', '-NonInteractive', '-File', '/work/in/harness/wincheck.ps1', '/tmp/hello.ps1', '/work/in/harness/windows-hello-check.ps1'], { env, encoding: 'utf8' }));

// Command line limit of CreateProcess is 32767 characters.
out.push(`${encoded.length < 32_000 ? 'PASS' : 'FAIL'} encoded command length ${encoded.length}`);

// Run it the way the plugin does. Without WinRT it must still end through its own error path.
const r = spawnSync(PWSH, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { env: { ...env, BITJANG_MODE: 'check', BITJANG_HWND: '' }, encoding: 'utf8', timeout: 60_000 });
out.push(`${r.status === 3 && r.stdout.split(/\r?\n/).includes('BITJANG:ERROR') ? 'PASS' : 'FAIL'} no-WinRT run ends with BITJANG:ERROR / exit 3 (exit ${r.status}, stdout ${JSON.stringify(r.stdout.slice(0, 300))})`);

const report = out.join('\n');
console.log(report);
fs.writeFileSync('/work/out/wincheck.log', report + '\n');
if (/^FAIL/m.test(report)) process.exitCode = 1;
