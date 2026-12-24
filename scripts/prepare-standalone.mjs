import { cpSync, existsSync, mkdirSync } from 'node:fs';

mkdirSync('.next/standalone/.next', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
// `public/` puede no existir en un clon limpio: Git no versiona carpetas vacías.
if (existsSync('public')) cpSync('public', '.next/standalone/public', { recursive: true });
mkdirSync('.next/standalone/src/assets', { recursive: true });
cpSync('src/assets', '.next/standalone/src/assets', { recursive: true });
