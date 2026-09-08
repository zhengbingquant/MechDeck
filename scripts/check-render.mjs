import { createServer } from 'vite';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
});
try {
  const { default: App } = await server.ssrLoadModule('/app/App.tsx');
  const html = renderToString(createElement(App));
  for (const label of [
    'VF-1J',
    'Fighter',
    'GERWALK',
    'Battroid',
    'Anatomy view',
    'Search components',
    'COMPONENT INSPECTOR',
  ]) {
    if (!html.includes(label)) throw new Error('Missing UI: ' + label);
  }
  console.log(
    'PASS: App renders without exceptions; all primary controls and search are present.',
  );
} finally {
  await server.close();
}
