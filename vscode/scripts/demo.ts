// 触れるデモ（D0106）を out/demo/ に作る：npm run demo（拡張のビルド → 確認用のページ → これ、の順に流れる）。
// 入口は index.html、拡張の本物の画面は screens/ に、載せるものだけを out/preview/ から写す。
// Vercel には、リポジトリの直下の vercel.json がこのフォルダだけを配る。手元では out/demo/ を好きな静的サーバーで開く。
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS, readDemo, renderDemoPage } from './demoPage.ts';
import { SHOWCASE_DIR } from './previewPages.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'out', 'demo');
const PREVIEW = path.join(ROOT, 'out', 'preview');
const ASSETS = path.join(ROOT, '..', 'docs', 'assets');

const logo = (name: string): string => readFileSync(path.join(ASSETS, name), 'utf8');
const html = renderDemoPage(await readDemo(SHOWCASE_DIR), { light: logo('pipe-in-logo.svg'), dark: logo('pipe-in-logo-dark.svg') });

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, 'screens'), { recursive: true });
writeFileSync(path.join(OUT, 'index.html'), html, 'utf8');
const files = ['pipeEditor.js', ...SCREENS.flatMap((s) => [`${s.light}.html`, `${s.dark}.html`])];
for (const file of files) cpSync(path.join(PREVIEW, file), path.join(OUT, 'screens', file));
console.log(`out/demo/ に index.html と screens/（${files.length} ファイル）を作りました`);
