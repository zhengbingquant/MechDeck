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
    'Component inspector',
    'Color theme',
    'Speed',
    'Fullscreen viewer',
    'Pause transformation',
    'launch-game',
  ]) {
    if (!html.includes(label)) throw new Error('Missing UI: ' + label);
  }
  const { default: PlayMode } = await server.ssrLoadModule('/app/PlayMode.tsx');
  const gameHtml = renderToString(
    createElement(PlayMode, {
      onExit() {},
      dark: false,
      theme: 'system',
      onTheme() {},
    }),
  );
  for (const label of [
    'Combat transformation',
    'FIRE',
    'MISSILE',
    'STRIKE',
    'BOOST',
    'Pause game',
    'Game controls',
    'Game color theme',
    'MOVE / TURN',
  ]) {
    if (!gameHtml.includes(label))
      throw new Error('Missing game control: ' + label);
  }
  console.log(
    'PASS: App renders without exceptions; all primary controls and search are present.',
  );
} finally {
  await server.close();
}
