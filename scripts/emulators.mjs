#!/usr/bin/env node
// Starts the Firebase emulators, loading data saved by the previous run (if any) and saving
// it again on exit, so classes and rosters survive restarts.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const dir = './.emulator-data';
const args = ['firebase', 'emulators:start', '--only', 'auth,firestore,storage', `--export-on-exit=${dir}`];
if (existsSync(`${dir}/firebase-export-metadata.json`)) args.push(`--import=${dir}`);

const child = spawn('npx', args, { stdio: 'inherit', shell: true });
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
