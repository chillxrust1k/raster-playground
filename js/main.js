import { Playground } from './playground.js';
import { renderScene, SCENES } from './scenes.js';

const playground = new Playground(document.querySelector('#playground'));

/* ----- Вкладки ----- */
const tabs = document.querySelectorAll('[role="tab"]');
const panels = document.querySelectorAll('[role="tabpanel"]');
let scenesShown = false;

function showTab(id, { push = true } = {}) {
  tabs.forEach((t) => t.setAttribute('aria-selected', t.dataset.tab === id));
  panels.forEach((p) => { p.hidden = p.id !== id; });
  if (id === 'scenes') {
    playground.pause();
    if (!scenesShown) { scenesShown = true; drawAllScenes(); }
  }
  if (push) history.replaceState(null, '', `${location.search}#${id}`);
}
tabs.forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));

/* ----- Сцены ----- */
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stops = {};

function drawScene(card, animate) {
  const id = card.dataset.scene;
  stops[id]?.();
  const canvas = card.querySelector('canvas');
  const stats = card.querySelector('.scene-stats');
  stats.textContent = 'Рисую…';
  stops[id] = renderScene(canvas, id, {
    animate: animate && !reduceMotion,
    onDone: ({ primitives, pixels }) => {
      stats.textContent = `${primitives.toLocaleString('ru')} команд, ${pixels.toLocaleString('ru')} пикселей`;
    },
  });
}

function drawAllScenes() {
  document.querySelectorAll('[data-scene]').forEach((card) => drawScene(card, true));
}

document.querySelectorAll('[data-scene]').forEach((card) => {
  card.querySelector('h3').textContent = SCENES[card.dataset.scene].title;
  card.querySelector('.replay').addEventListener('click', () => drawScene(card, true));
});

if (location.hash === '#scenes') showTab('scenes', { push: false });
