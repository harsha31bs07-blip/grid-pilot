import { defineConfig } from 'vite';
// The picture that chats show for a link needs a full address: SITE=https://… npm run build
const site = process.env.SITE?.replace(/\/*$/, '/');
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0 },
  plugins: [{ name: 'preview', transformIndexHtml: (html) => (site ? html.replace('content="./preview.jpg"', `content="${site}preview.jpg"`) : html) }],
});
