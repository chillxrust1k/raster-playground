// Запуск: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lineDDA, lineBresenham, circleMidpoint, ellipseMidpoint,
  scanlineFill, splitConcave, signedArea, isConvex, collect,
} from '../js/algorithms.js';

const key = ([x, y]) => `${x},${y}`;
const asSet = (pts) => new Set(pts.map(key));

test('Брезенхэм: концы отрезка и по одному пикселю на шаг большей оси', () => {
  const cases = [[0, 0, 10, 3], [0, 0, 3, 10], [5, 5, -7, 2], [2, 9, 2, -4], [-3, -3, 6, 6], [4, 1, -2, 8]];
  for (const [x0, y0, x1, y1] of cases) {
    const px = collect(lineBresenham(x0, y0, x1, y1));
    assert.deepEqual(px[0], [x0, y0]);
    assert.deepEqual(px.at(-1), [x1, y1]);
    assert.equal(px.length, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + 1);
    // Соседние пиксели касаются друг друга (8-связность).
    for (let i = 1; i < px.length; i++) {
      assert.ok(Math.abs(px[i][0] - px[i - 1][0]) <= 1 && Math.abs(px[i][1] - px[i - 1][1]) <= 1);
    }
  }
});

test('Брезенхэм и ЦДА отклоняются от идеальной прямой не больше чем на полпикселя', () => {
  const [x0, y0, x1, y1] = [1, 2, 23, 11];
  for (const algo of [lineBresenham, lineDDA]) {
    for (const [x, y] of collect(algo(x0, y0, x1, y1))) {
      const ideal = y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
      assert.ok(Math.abs(y - ideal) <= 0.5 + 1e-9, `${algo.name}: (${x}, ${y})`);
    }
  }
});

test('Окружность: все пиксели у радиуса, есть все 8 октантов', () => {
  const r = 12;
  const px = collect(circleMidpoint(0, 0, r));
  for (const [x, y] of px) assert.ok(Math.abs(Math.hypot(x, y) - r) < 1, `(${x}, ${y})`);
  const s = asSet(px);
  for (const p of [[r, 0], [-r, 0], [0, r], [0, -r]]) assert.ok(s.has(key(p)));
});

test('Эллипс: пиксели близко к контуру, крайние точки на полуосях', () => {
  const [a, b] = [15, 6];
  const px = collect(ellipseMidpoint(0, 0, a, b));
  for (const [x, y] of px) {
    const f = Math.sqrt((x * x) / (a * a) + (y * y) / (b * b));
    assert.ok(Math.abs(f - 1) < 0.12, `(${x}, ${y}) f=${f}`);
  }
  const s = asSet(px);
  for (const p of [[a, 0], [-a, 0], [0, b], [0, -b]]) assert.ok(s.has(key(p)), key(p));
});

test('Scanline: площадь прямоугольника и вогнутой фигуры', () => {
  const rect = collect(scanlineFill([[0, 0], [10, 0], [10, 5], [0, 5]]));
  // Полуоткрытые интервалы по y: строка y = 5 не входит.
  assert.equal(rect.length, 11 * 5);
  const arrow = [[0, 0], [20, 0], [20, 20], [10, 8], [0, 20]];
  const filled = collect(scanlineFill(arrow));
  const area = Math.abs(signedArea(arrow));
  assert.ok(Math.abs(filled.length - area) / area < 0.15, `${filled.length} vs ${area}`);
  // Точка в «вырезе» стрелки не закрашена.
  assert.ok(!asSet(filled).has('10,15'));
});

function lastStep(gen) {
  let last;
  for (const s of gen) last = s;
  return last;
}

test('Разбиение: все части выпуклые, площадь сохраняется', () => {
  const shapes = [
    [[0, 0], [20, 20], [20, 40], [30, 30], [20, 0]],          // из лабы 6
    [[0, 10], [20, 20], [20, 40], [30, 20], [20, 0]],          // из лабы 7_3
    [[0, 0], [10, 0], [10, 10], [5, 3], [0, 10]],
    [[0, 0], [12, 0], [12, 12], [8, 12], [8, 4], [4, 4], [4, 12], [0, 12]], // буква U
    [[0, 0], [10, 0], [10, 10], [0, 10]],                      // уже выпуклый
  ];
  for (const poly of shapes) {
    const { polygons } = lastStep(splitConcave(poly));
    const parts = polygons.done;
    assert.ok(parts.length >= 1);
    for (const part of parts) assert.ok(isConvex(part), JSON.stringify(part));
    const total = parts.reduce((s, p) => s + Math.abs(signedArea(p)), 0);
    assert.ok(Math.abs(total - Math.abs(signedArea(poly))) < 1e-6, JSON.stringify(poly));
  }
});

test('Разбиение: выпуклый многоугольник остаётся одной частью', () => {
  const { polygons, concave } = lastStep(splitConcave([[0, 0], [10, 0], [10, 10], [0, 10]]));
  assert.equal(polygons.done.length, 1);
  assert.equal(concave.length, 0);
});
