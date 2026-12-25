// Bundles everything into one file that opens with a double click and works on a phone. Run: node build.mjs
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const js = await build({ entryPoints: ['src/main.ts'], bundle: true, minify: !process.argv.includes('--dev'), write: false, format: 'iife', target: 'es2022', loader: { '.webp': 'dataurl', '.png': 'dataurl', '.tgs': 'dataurl' } });
const page = readFileSync('index.html', 'utf8')
  .replace('/*CSS*/', () => readFileSync('src/style.css', 'utf8'))
  .replace('/*JS*/', () => js.outputFiles[0].text.replaceAll('</script', '<\\/script'));
mkdirSync('dist', { recursive: true });
writeFileSync('dist/swap.html', page);
console.log('dist/swap.html', Math.round(page.length / 1024), 'KB');
