#!/usr/bin/env node
// Runs the Firebase emulators and the Vite dev server together. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const children = [
    ['emulators', 'npm run emulators'],
    ['vite', 'npx vite'],
].map(([name, command]) => {
    const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const prefix = (line) => `[${name}] ${line}`;
    for (const stream of [child.stdout, child.stderr]) {
        let buffer = '';
        stream.on('data', (chunk) => {
            buffer += chunk;
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop();
            for (const line of lines) console.log(prefix(line));
        });
    }
    child.on('exit', (code) => {
        console.log(prefix(`exited with code ${code}`));
        shutdown();
    });
    return child;
});

let stopping = false;
function shutdown() {
    if (stopping) return;
    stopping = true;
    for (const child of children) if (child.exitCode === null) child.kill('SIGINT');
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
