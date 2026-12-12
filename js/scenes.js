// Сцены из лабораторных, нарисованные своими алгоритмами в буфер пикселей.
// Ни одного вызова встроенной отрисовки canvas: только setPixel и горизонтальные отрезки.
import {
  lineDDA, lineBresenham, circleMidpoint, ellipseMidpoint,
  scanlineFill, collect, spansFromOutline,
} from './algorithms.js';

/* ---------- Буфер кадра ---------- */

export class Framebuffer {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  clear([r, g, b]) {
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = r * 255; this.data[i + 1] = g * 255; this.data[i + 2] = b * 255; this.data[i + 3] = 255;
    }
  }

  // Координаты как в OpenGL: y растёт вверх.
  plot(x, y, [r, g, b, a = 1]) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = ((this.h - 1 - y) * this.w + x) * 4;
    const d = this.data;
    d[i] = d[i] * (1 - a) + r * 255 * a;
    d[i + 1] = d[i + 1] * (1 - a) + g * 255 * a;
    d[i + 2] = d[i + 2] * (1 - a) + b * 255 * a;
  }

  span(y, x0, x1, color) {
    if (y < 0 || y >= this.h) return;
    const from = Math.max(0, x0);
    const to = Math.min(this.w - 1, x1);
    const paint = typeof color === 'function' ? color(y) : color;
    for (let x = from; x <= to; x++) this.plot(x, y, paint);
  }
}

/* ---------- Список команд сцены ---------- */
// Сцена сначала собирается в список команд (пиксели и строки),
// чтобы его можно было проиграть постепенно.

class SceneBuilder {
  constructor(transform) {
    this.ops = [];
    this.t = transform;      // ([x, y]) => [px, py] в пикселях буфера
    this.s = transform.scale; // множитель для радиусов
  }

  #P(x, y) { return this.t([x, y]); }
  #R(r) { return Math.max(1, Math.round(r * this.s)); }

  // Градиент по вертикали в координатах сцены: color(y) для строки буфера.
  gradient(y0, c0, y1, c1) {
    const py0 = this.#P(0, y0)[1];
    const py1 = this.#P(0, y1)[1];
    return (py) => {
      const t = Math.min(1, Math.max(0, (py - py0) / (py1 - py0 || 1)));
      return c0.map((v, i) => v + ((c1[i] ?? 1) - v) * t);
    };
  }

  polygon(points, color, { outline = null } = {}) {
    const pts = points.map(([x, y]) => this.#P(x, y));
    for (const step of scanlineFill(pts)) {
      const rows = spansFromPixels(step.pixels);
      for (const r of rows) this.ops.push({ y: r.y, x0: r.x0, x1: r.x1, color });
    }
    if (outline) this.outline(points, outline);
  }

  outline(points, color, { algo = lineBresenham, width = 2 } = {}) {
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      this.line(x0, y0, x1, y1, color, { algo, width });
    }
  }

  line(x0, y0, x1, y1, color, { algo = lineBresenham, width = 1 } = {}) {
    const [a, b] = this.#P(x0, y0);
    const [c, d] = this.#P(x1, y1);
    const px = collect(algo(a, b, c, d));
    // Толщина: дублируем отрезок со сдвигом поперёк основного направления.
    const steep = Math.abs(d - b) > Math.abs(c - a);
    const from = -Math.floor((width - 1) / 2);
    for (let o = from; o < from + width; o++) {
      this.pixels(px.map(([x, y]) => (steep ? [x + o, y] : [x, y + o])), color);
    }
  }

  disc(xc, yc, r, color) {
    const [cx, cy] = this.#P(xc, yc);
    this.#fillOutline(collect(circleMidpoint(cx, cy, this.#R(r))), color);
  }

  ellipse(xc, yc, a, b, color, { clipX = null } = {}) {
    const [cx, cy] = this.#P(xc, yc);
    let clip = null;
    if (clipX) clip = [this.#P(clipX[0], 0)[0], this.#P(clipX[1], 0)[0]];
    this.#fillOutline(collect(ellipseMidpoint(cx, cy, this.#R(a), this.#R(b))), color, clip);
  }

  ellipseOutline(xc, yc, a, b, color) {
    const [cx, cy] = this.#P(xc, yc);
    this.pixels(collect(ellipseMidpoint(cx, cy, this.#R(a), this.#R(b))), color);
  }

  pixels(list, color) {
    // Один и тот же пиксель с прозрачностью не должен закрашиваться дважды.
    const seen = new Set();
    for (const [x, y] of list) {
      const k = `${x},${y}`;
      if (seen.has(k)) continue;
      seen.add(k);
      this.ops.push({ y, x0: x, x1: x, color });
    }
  }

  #fillOutline(outline, color, clip = null) {
    for (const r of spansFromOutline(outline)) {
      let { x0, x1 } = r;
      if (clip) { x0 = Math.max(x0, clip[0]); x1 = Math.min(x1, clip[1]); }
      if (x1 >= x0) this.ops.push({ y: r.y, x0, x1, color });
    }
  }
}

function spansFromPixels(pixels) {
  // Пиксели одной строки scanline идут подряд; склеиваем соседние в отрезки.
  const out = [];
  for (const [x, y] of pixels) {
    const last = out.at(-1);
    if (last && last.y === y && last.x1 === x - 1) last.x1 = x;
    else out.push({ y, x0: x, x1: x });
  }
  return out;
}

const transform = (minX, minY, maxX, size) => {
  const scale = size / (maxX - minX);
  const fn = ([x, y]) => [Math.round((x - minX) * scale), Math.round((y - minY) * scale)];
  fn.scale = scale;
  return fn;
};

/* ---------- Сцена 1: пчела у гор (лаба 7) ---------- */

function bee(size) {
  const s = new SceneBuilder(transform(0, 0, 1000, size));

  // Земля и небо с вертикальным градиентом.
  s.polygon([[0, 0], [1000, 0], [1000, 470], [0, 470]], s.gradient(0, [0, 0.3, 0], 470, [0, 1, 0]));
  s.polygon([[0, 470], [1000, 470], [1000, 1000], [0, 1000]], s.gradient(470, [0.6, 1, 1], 1000, [0, 0.5, 1]));

  // Три слоя гор.
  const black = [0, 0, 0];
  const m1 = [[0, 450], [350, 450], [250, 800], [100, 700], [0, 900]];
  const m2 = [[0, 450], [350, 450], [292, 650], [0, 710]];
  const m3 = [[0, 450], [350, 450], [307, 600], [0, 600]];
  s.polygon(m1, s.gradient(450, [0.2, 0.2, 0.2], 750, [0.8, 0.8, 0.8]), { outline: black });
  s.polygon(m2, s.gradient(450, [0.2, 0.2, 0.2], 660, [0.65, 0.65, 0.65]), { outline: black });
  s.polygon(m3, s.gradient(450, [0.2, 0.2, 0.2], 600, [0.6, 0.6, 0.6]), { outline: black });

  // Облако из кругов.
  const white = [1, 1, 1];
  for (const [x, y] of [[680, 900], [680, 850], [740, 850], [630, 870], [790, 870], [720, 870], [750, 900]]) {
    s.disc(x, y, 40, white);
  }

  // Солнце в углу, полупрозрачное.
  s.disc(1000, 1000, 150, [1, 1, 0, 0.7]);

  // Заднее крыло.
  s.ellipse(475, 600, 50, 100, [0, 1, 1, 0.5]);
  s.ellipseOutline(475, 600, 50, 100, [0, 0, 0, 0.5]);

  // Жало.
  s.polygon([[690, 470], [700, 490], [740, 450]], black);

  // Тело и жёлтые полоски (эллипс, обрезанный по x).
  s.ellipse(500, 500, 200, 100, black);
  const yellow = [1, 0.85, 0];
  for (const range of [[400, 440], [480, 520], [560, 600], [640, 670]]) {
    s.ellipse(500, 500, 200, 100, yellow, { clipX: range });
  }

  // Переднее крыло.
  s.ellipse(530, 580, 50, 100, [0, 1, 1, 0.5]);
  s.ellipseOutline(530, 580, 50, 100, [0, 0, 0, 0.5]);

  // Усики: один Брезенхэмом, другой ЦДА.
  s.line(350, 550, 320, 600, black, { algo: lineBresenham, width: 3 });
  s.disc(320, 600, 7, black);
  s.line(360, 550, 350, 610, black, { algo: lineDDA, width: 3 });
  s.disc(350, 610, 7, black);

  // Глаз.
  s.disc(350, 520, 25, white);
  s.disc(345, 515, 13, black);
  s.disc(347, 517, 3, white);

  return { ops: s.ops, background: [1, 1, 1] };
}

/* ---------- Сцена 2: подводная лодка (итоговая лаба) ---------- */

function submarine(size) {
  const s = new SceneBuilder(transform(-1000, -1000, 1000, size));

  // Вода: градиент сверху вниз.
  s.polygon([[-1000, -1000], [1000, -1000], [1000, 1000], [-1000, 1000]],
    s.gradient(-1000, [0.1, 0.35, 0.6], 1000, [0.45, 0.8, 1]));

  // Пузырьки.
  for (const [x, y, r] of [[-760, 420, 22], [-700, 560, 14], [-820, 650, 10], [640, 360, 18], [700, 520, 12], [580, 700, 9]]) {
    s.disc(x, y, r, [1, 1, 1, 0.35]);
  }

  // Тень, корпус, рубка.
  s.ellipse(0, -300, 600, 80, [0.05, 0.2, 0.35, 0.45]);
  s.ellipse(0, -100, 600, 200, [0.5, 0.5, 0.5]);
  s.ellipse(0, 100, 100, 200, [0.5, 0.5, 0.5]);

  // Крест: вертикаль ЦДА, горизонталь Брезенхэмом.
  const olive = [0.6, 0.7, 0.2];
  s.line(0, -100, 0, 100, olive, { algo: lineDDA, width: 3 });
  s.line(-100, 0, 100, 0, olive, { algo: lineBresenham, width: 3 });

  // Иллюминаторы.
  for (const [x, y, r] of [[-200, -50, 50], [200, -50, 70]]) {
    s.disc(x, y, r + 8, [0.25, 0.25, 0.3]);
    s.disc(x, y, r, [0.2, 0.6, 1]);
    s.disc(x - r * 0.3, y + r * 0.3, Math.max(4, r * 0.18), [1, 1, 1, 0.8]);
  }

  // Нос, корма (вогнутая!) и плавник — построчная заливка.
  s.polygon([[-600, -200], [-600, 0], [-800, -100]], [0.2, 0.2, 0.25]);
  const black = [0, 0, 0];
  s.polygon([[600, -200], [600, 0], [800, 0], [750, -100], [800, -200]], [0.25, 0.25, 0.3], { outline: black });
  s.polygon([[-50, 300], [0, 400], [50, 300]], [0.3, 0.3, 0.4], { outline: black });

  return { ops: s.ops, background: [0, 0, 0] };
}

export const SCENES = {
  bee: { title: 'Пчела у гор', build: bee },
  submarine: { title: 'Подводная лодка', build: submarine },
};

/* ---------- Проигрывание ---------- */

export function renderScene(canvas, sceneId, { animate = true, duration = 3500, onDone } = {}) {
  const size = canvas.width;
  const { ops, background } = SCENES[sceneId].build(size);
  const fb = new Framebuffer(size, size);
  fb.clear(background);
  const ctx = canvas.getContext('2d');
  const image = new ImageData(fb.data, size, size);

  const totalCost = ops.reduce((sum, op) => sum + (op.x1 - op.x0 + 1), 0);
  const stats = { primitives: ops.length, pixels: totalCost };

  if (!animate) {
    for (const op of ops) fb.span(op.y, op.x0, op.x1, op.color);
    ctx.putImageData(image, 0, 0);
    onDone?.(stats);
    return () => {};
  }

  let i = 0;
  let painted = 0;
  let start = null;
  let raf = 0;
  const frame = (ts) => {
    start ??= ts;
    const target = Math.min(totalCost, ((ts - start) / duration) * totalCost);
    while (i < ops.length && painted < target) {
      const op = ops[i++];
      fb.span(op.y, op.x0, op.x1, op.color);
      painted += op.x1 - op.x0 + 1;
    }
    ctx.putImageData(image, 0, 0);
    if (i < ops.length) raf = requestAnimationFrame(frame);
    else onDone?.(stats);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
