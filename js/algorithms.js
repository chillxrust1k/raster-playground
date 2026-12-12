// Алгоритмы растеризации.
// Каждый алгоритм — генератор: на каждом шаге отдаёт объект
//   { pixels: [[x, y], ...], vars: { ... }, note: '...' }
// Песочница показывает шаги по одному, сцены просто собирают все пиксели.

const roundHalfAway = (v) => (v < 0 ? Math.ceil(v - 0.5) : Math.floor(v + 0.5));

/* ---------- Отрезки ---------- */

// ЦДА (цифровой дифференциальный анализатор): шагаем по большей оси на 1,
// по меньшей — на дробное приращение и округляем.
export function* lineDDA(x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) {
    yield { pixels: [[x0, y0]], vars: { k: 0, x: x0, y: y0 }, note: 'Отрезок вырожден в точку' };
    return;
  }
  const xInc = dx / steps;
  const yInc = dy / steps;
  let x = x0;
  let y = y0;
  for (let k = 0; k <= steps; k++) {
    const px = roundHalfAway(x);
    const py = roundHalfAway(y);
    yield {
      pixels: [[px, py]],
      vars: { k, x: +x.toFixed(3), y: +y.toFixed(3), 'round(x)': px, 'round(y)': py },
      note: k === 0
        ? `Шагов: ${steps}, приращения Δx = ${xInc.toFixed(3)}, Δy = ${yInc.toFixed(3)}`
        : `x += ${xInc.toFixed(3)}, y += ${yInc.toFixed(3)}`,
    };
    x += xInc;
    y += yInc;
  }
}

// Брезенхэм: только целочисленная арифметика, параметр решения p
// говорит, сдвигаться ли по второй оси.
export function* lineBresenham(x0, y0, x1, y1) {
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  if (steep) {
    [x0, y0] = [y0, x0];
    [x1, y1] = [y1, x1];
  }
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x1 >= x0 ? 1 : -1;
  const sy = y1 >= y0 ? 1 : -1;
  let p = 2 * dy - dx;
  let x = x0;
  let y = y0;
  const plot = () => (steep ? [y, x] : [x, y]);

  yield {
    pixels: [plot()],
    vars: { k: 0, x: plot()[0], y: plot()[1], p },
    note: `Старт. p₀ = 2Δy − Δx = ${p}${steep ? ' (крутой отрезок: оси поменяны)' : ''}`,
  };
  for (let k = 1; k <= dx; k++) {
    let note;
    if (p < 0) {
      note = `p < 0 → вторая координата не меняется, p += 2Δy`;
      p += 2 * dy;
    } else {
      y += sy;
      note = `p ≥ 0 → сдвиг по второй оси, p += 2(Δy − Δx)`;
      p += 2 * (dy - dx);
    }
    x += sx;
    const [px, py] = plot();
    yield { pixels: [[px, py]], vars: { k, x: px, y: py, p }, note };
  }
}

/* ---------- Окружность и эллипс ---------- */

// Окружность по методу средней точки: считаем 1/8 дуги, остальное — симметрией.
export function* circleMidpoint(xc, yc, r) {
  r = Math.abs(Math.round(r));
  let x = 0;
  let y = r;
  let p = 1 - r;
  let k = 0;
  while (x <= y) {
    const pts = uniquePoints([
      [xc + x, yc + y], [xc - x, yc + y], [xc + x, yc - y], [xc - x, yc - y],
      [xc + y, yc + x], [xc - y, yc + x], [xc + y, yc - x], [xc - y, yc - x],
    ]);
    const vars = { k, x, y, p };
    x++;
    let note;
    if (p < 0) {
      p += 2 * x + 1;
      note = 'p < 0 → средняя точка внутри, y остаётся';
    } else {
      y--;
      p += 2 * (x - y) + 1;
      note = 'p ≥ 0 → средняя точка снаружи, y − 1';
    }
    yield { pixels: pts, vars, note: `${note}. Отражаем в 8 октантов` };
    k++;
  }
}

// Эллипс по методу средней точки, две области.
// В лабе параметр решения хранился в int, и 0.25·a² терялось при округлении.
// Здесь он вещественный, поэтому форма точная.
export function* ellipseMidpoint(xc, yc, a, b) {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  if (a === 0 || b === 0) {
    for (const s of lineBresenham(xc - a, yc - b, xc + a, yc + b)) yield s;
    return;
  }
  const a2 = a * a;
  const b2 = b * b;
  let x = 0;
  let y = b;
  let fx = 0;              // 2·b²·x
  let fy = 2 * a2 * y;     // 2·a²·y
  let p = b2 - a2 * b + 0.25 * a2;
  let k = 0;
  const sym = () => uniquePoints([[xc + x, yc + y], [xc - x, yc + y], [xc + x, yc - y], [xc - x, yc - y]]);

  // Область 1: наклон касательной по модулю меньше 1, шагаем по x.
  while (fx < fy) {
    const pts = sym();
    const vars = { k, 'обл.': 1, x, y, p: +p.toFixed(2) };
    x++;
    fx += 2 * b2;
    let note;
    if (p < 0) {
      p += fx + b2;
      note = 'Область 1, p < 0 → y остаётся';
    } else {
      y--;
      fy -= 2 * a2;
      p += fx - fy + b2;
      note = 'Область 1, p ≥ 0 → y − 1';
    }
    yield { pixels: pts, vars, note };
    k++;
  }

  // Область 2: шагаем по y вниз до нуля.
  p = b2 * (x + 0.5) ** 2 + a2 * (y - 1) ** 2 - a2 * b2;
  while (y >= 0) {
    const pts = sym();
    const vars = { k, 'обл.': 2, x, y, p: +p.toFixed(2) };
    y--;
    fy -= 2 * a2;
    let note;
    if (p > 0) {
      p += a2 - fy;
      note = 'Область 2, p > 0 → x остаётся';
    } else {
      x++;
      fx += 2 * b2;
      p += fx - fy + a2;
      note = 'Область 2, p ≤ 0 → x + 1';
    }
    yield { pixels: pts, vars, note };
    k++;
  }
}

/* ---------- Заливка многоугольника ---------- */

// Построчная заливка (scanline) с правилом чётности.
// Работает и для вогнутых многоугольников.
// Пиксель (x, y) закрашен, если его центр внутри фигуры.
export function* scanlineFill(points) {
  if (points.length < 3) return;
  const ys = points.map((p) => p[1]);
  const yMin = Math.ceil(Math.min(...ys));
  const yMax = Math.floor(Math.max(...ys));
  const n = points.length;
  for (let y = yMin; y <= yMax; y++) {
    const xs = [];
    for (let i = 0; i < n; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % n];
      // Полуоткрытый интервал по y: вершина не считается дважды.
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((u, v) => u - v);
    const pixels = [];
    const spans = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.ceil(xs[i] - 1e-9);
      const to = Math.floor(xs[i + 1] + 1e-9);
      if (to < from) continue;
      spans.push(`${from}…${to}`);
      for (let x = from; x <= to; x++) pixels.push([x, y]);
    }
    yield {
      pixels,
      scan: { y, xs },
      vars: { y, 'пересечения': xs.map((v) => +v.toFixed(2)).join(', ') || '—', 'отрезки': spans.join(' ') || '—' },
      note: xs.length
        ? `Строка y = ${y}: ${xs.length} пересеч., закрашиваем попарно`
        : `Строка y = ${y}: пересечений нет`,
    };
  }
}

/* ---------- Разбиение вогнутого многоугольника ---------- */

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}

// Убираем повторы и точки, лежащие на одной прямой с соседями.
function simplify(poly) {
  let out = poly.filter((p, i) => {
    const q = poly[(i + 1) % poly.length];
    return Math.abs(p[0] - q[0]) > 1e-9 || Math.abs(p[1] - q[1]) > 1e-9;
  });
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const prev = out[(i - 1 + out.length) % out.length];
      const next = out[(i + 1) % out.length];
      if (Math.abs(cross(prev, out[i], next)) < 1e-9) {
        out = out.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return out;
}

// Пересечение луча (o + t·d, t > 0) с отрезком [a, b].
function rayHit(o, d, a, b) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const den = d[0] * ey - d[1] * ex;
  if (Math.abs(den) < 1e-12) return null;
  const wx = a[0] - o[0];
  const wy = a[1] - o[1];
  const t = (wx * ey - wy * ex) / den;
  const u = (wx * d[1] - wy * d[0]) / den;
  if (t <= 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { t, point: [o[0] + t * d[0], o[1] + t * d[1]] };
}

export function isConvex(poly) {
  const p = signedArea(poly) < 0 ? [...poly].reverse() : poly;
  return p.every((v, i) => cross(p[(i - 1 + p.length) % p.length], v, p[(i + 1) % p.length]) >= -1e-9);
}

// Векторный метод: обходим вершины против часовой стрелки и смотрим на знак
// векторного произведения соседних рёбер. Отрицательный знак — вогнутая вершина.
// Продолжаем входящее ребро до первого пересечения с контуром и режем по нему.
// Части проверяем рекурсивно, пока все не станут выпуклыми.
//
// В лабах вершины сортировались по углу вокруг центра — у вогнутой фигуры это
// меняет саму фигуру. Здесь порядок вершин сохраняется, только направление
// обхода приводится к одному.
export function* splitConcave(input) {
  let start = simplify(input.map((p) => [p[0], p[1]]));
  if (start.length < 3) return;
  if (signedArea(start) < 0) start = start.reverse();

  const done = [];
  const queue = [start];
  const concave = [];
  let guard = 0;

  const snapshot = (extra) => ({
    pixels: [],
    polygons: { done: done.map((p) => p.slice()), queue: queue.map((p) => p.slice()) },
    concave: concave.slice(),
    ...extra,
  });

  yield snapshot({ vars: { 'частей': 1, 'вогнутых': '?' }, note: 'Приводим обход к направлению против часовой стрелки' });

  while (queue.length && guard++ < 200) {
    const poly = queue.shift();
    const n = poly.length;
    let found = -1;
    for (let i = 0; i < n; i++) {
      const prev = poly[i];
      const cur = poly[(i + 1) % n];
      const next = poly[(i + 2) % n];
      if (cross(prev, cur, next) < -1e-9) { found = i; break; }
    }
    if (found < 0) {
      done.push(poly);
      yield snapshot({
        vars: { 'частей': done.length + queue.length, 'вершин': n },
        note: `Часть из ${n} вершин выпуклая, готово`,
      });
      continue;
    }

    const a = poly[found];
    const v = poly[(found + 1) % n];
    concave.push(v);
    const dir = [v[0] - a[0], v[1] - a[1]];
    const vi = (found + 1) % n;

    let best = null;
    for (let j = 0; j < n; j++) {
      // Рёбра, примыкающие к вогнутой вершине, пропускаем.
      if (j === found || j === vi) continue;
      const hit = rayHit(v, dir, poly[j], poly[(j + 1) % n]);
      if (hit && (!best || hit.t < best.t)) best = { ...hit, edge: j };
    }
    if (!best) { done.push(poly); continue; }

    const P = best.point;
    const partA = [v];
    for (let k = (vi + 1) % n; k !== (best.edge + 1) % n; k = (k + 1) % n) partA.push(poly[k]);
    partA.push(P);
    const partB = [P];
    for (let k = (best.edge + 1) % n; k !== (vi + 1) % n; k = (k + 1) % n) partB.push(poly[k]);

    const A = simplify(partA);
    const B = simplify(partB);
    for (const part of [A, B]) if (part.length >= 3) queue.push(part);

    yield snapshot({
      cut: [v, P],
      vars: {
        'вершина': `(${fmt(v[0])}, ${fmt(v[1])})`,
        'разрез до': `(${fmt(P[0])}, ${fmt(P[1])})`,
        'частей': done.length + queue.length,
      },
      note: `Вершина (${fmt(v[0])}, ${fmt(v[1])}) вогнутая: продолжаем ребро и режем фигуру на две`,
    });
  }

  yield snapshot({ vars: { 'выпуклых частей': done.length, 'вогнутых вершин': concave.length }, note: 'Все части выпуклые' });
}

/* ---------- Вспомогательное ---------- */

const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2));

function uniquePoints(pts) {
  const seen = new Set();
  return pts.filter(([x, y]) => {
    const key = `${x},${y}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Все пиксели алгоритма разом (для сцен и тестов).
export function collect(gen) {
  const out = [];
  for (const step of gen) for (const p of step.pixels) out.push(p);
  return out;
}

// Заливка фигуры по её контуру: для каждой строки берём крайние пиксели
// контура и закрашиваем промежуток. Так работает заливка кругов и эллипсов
// в сценах: контур строит тот же алгоритм средней точки.
export function spansFromOutline(pixels) {
  const rows = new Map();
  for (const [x, y] of pixels) {
    const r = rows.get(y);
    if (!r) rows.set(y, [x, x]);
    else { if (x < r[0]) r[0] = x; if (x > r[1]) r[1] = x; }
  }
  return [...rows].map(([y, [x0, x1]]) => ({ y, x0, x1 }));
}
