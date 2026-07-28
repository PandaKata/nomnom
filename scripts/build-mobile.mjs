import { cp, mkdir, rm } from 'node:fs/promises';

const files = ['index.html', 'style.css', 'app.js', 'supabase-client.js', 'manifest.webmanifest', 'recipe-manager.html', 'recipe-manager.js', 'assets'];
await rm('www', { recursive: true, force: true });
await mkdir('www', { recursive: true });
await Promise.all(files.map(file => cp(file, `www/${file}`, { recursive: true })));
