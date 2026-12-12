// Песочница: пиксельная сетка, перетаскиваемые точки и пошаговое проигрывание.
import {
  lineDDA, lineBresenham, circleMidpoint, ellipseMidpoint, scanlineFill, splitConcave,
} from './algorithms.js';

const COLS = 48;
const ROWS = 30;
const MAX_STEPS = 2000;

const PRESETS = {
  star: [[24, 27], [28, 18], [38, 17], [30, 11], [33, 2], [24, 7], [15, 2], [18, 11], [10, 17], [20, 18]],
  arrow: [[6, 4], [40, 4], [40, 26], [30, 26], [30, 12], [18, 18], [6, 26]],
  lab: [[10, 8], [23, 15], [23, 28], [30, 15], [23, 2]],
};

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const ALGORITHMS = {
  dda: {
    title: 'Отрезок: ЦДА',
    lab: 'Лаба 2',
    about: 'Цифровой дифференциальный анализатор. Делаем столько шагов, какова длина отрезка по большей оси. На каждом шаге прибавляем к x и y дробные приращения и округляем до ближайшего пикселя. Просто, но нужны вещественные числа.',
    hint: 'Перетащите концы отрезка или кликните по сетке, чтобы перенести ближайший.',
    kind: 'handles',
    handles: () => [[3, 4], [42, 23]],
    run: ([a, b]) => lineDDA(a[0], a[1], b[0], b[1]),
    ideal: (ctx, g, [a, b]) => { ctx.beginPath(); ctx.moveTo(...g.px(a)); ctx.lineTo(...g.px(b)); ctx.stroke(); },
  },
  bresenham: {
    title: 'Отрезок: Брезенхэм',
    lab: 'Лаба 3',
    about: 'Только целые числа. Параметр решения p показывает, с какой стороны от идеальной прямой лежит середина между двумя кандидатами, и пересчитывается одним сложением. Работает во всех восьми октантах: для крутых отрезков оси меняются местами.',
    hint: 'Перетащите концы отрезка. Сравните с ЦДА на тех же точках.',
    kind: 'handles',
    handles: () => [[3, 4], [42, 23]],
    run: ([a, b]) => lineBresenham(a[0], a[1], b[0], b[1]),
    ideal: (ctx, g, [a, b]) => { ctx.beginPath(); ctx.moveTo(...g.px(a)); ctx.lineTo(...g.px(b)); ctx.stroke(); },
  },
  circle: {
    title: 'Окружность: средняя точка',
    lab: 'Лаба 4',
    about: 'Считаем только 1/8 окружности, от вершины до диагонали, а остальные семь частей получаем отражением. Знак p говорит, внутри или снаружи окружности лежит средняя точка между двумя соседними пикселями.',
    hint: 'Левая точка — центр, правая задаёт радиус.',
    kind: 'handles',
    handles: () => [[23, 14], [35, 14]],
    run: ([c, r]) => circleMidpoint(c[0], c[1], Math.round(dist(c, r))),
    ideal: (ctx, g, [c, r]) => {
      ctx.beginPath(); ctx.arc(...g.px(c), Math.round(dist(c, r)) * g.cell, 0, Math.PI * 2); ctx.stroke();
    },
    info: ([c, r]) => `центр (${c[0]}, ${c[1]}), r = ${Math.round(dist(c, r))}`,
  },
  ellipse: {
    title: 'Эллипс: средняя точка',
    lab: 'Лаба 5',
    about: 'Четверть эллипса делится на две области: там, где касательная пологая, шагаем по x, где крутая — по y. Остальные три четверти получаются симметрией.',
    fixed: 'В лабе параметр решения хранился в int, и слагаемое 0.25·a² терялось. Здесь он вещественный.',
    hint: 'Центр и угол описанного прямоугольника: полуоси a и b.',
    kind: 'handles',
    handles: () => [[23, 14], [41, 24]],
    run: ([c, k]) => ellipseMidpoint(c[0], c[1], Math.abs(k[0] - c[0]), Math.abs(k[1] - c[1])),
    ideal: (ctx, g, [c, k]) => {
      ctx.beginPath();
      ctx.ellipse(...g.px(c), Math.abs(k[0] - c[0]) * g.cell, Math.abs(k[1] - c[1]) * g.cell, 0, 0, Math.PI * 2);
      ctx.stroke();
    },
    info: ([c, k]) => `a = ${Math.abs(k[0] - c[0])}, b = ${Math.abs(k[1] - c[1])}`,
  },
  scanline: {
    title: 'Заливка: построчная',
    lab: 'Итоговая лаба',
    about: 'Для каждой строки пикселей ищем, где она пересекает рёбра многоугольника, сортируем точки и закрашиваем промежутки попарно: между 1-й и 2-й, 3-й и 4-й. Работает и для вогнутых фигур, в отличие от GL_POLYGON.',
    hint: 'Перетаскивайте вершины, клик по пустому месту добавляет новую в конец контура.',
    kind: 'polygon',
    handles: () => PRESETS.star.map((p) => p.slice()),
    run: (pts) => scanlineFill(pts),
    ideal: polygonPath,
  },
  split: {
    title: 'Разбиение вогнутого многоугольника',
    lab: 'Лабы 6 и 7_3',
    about: 'Обходим вершины против часовой стрелки и считаем векторное произведение соседних рёбер. Отрицательное — вершина вогнутая. Продолжаем входящее ребро до первого пересечения с контуром, режем по нему и повторяем для обеих частей, пока все не станут выпуклыми.',
    fixed: 'В лабах вершины сортировались по углу вокруг центра, а у вогнутой фигуры это меняет саму фигуру. Здесь порядок вершин сохраняется.',
    hint: 'Перетаскивайте вершины или выберите пример ниже.',
    kind: 'polygon',
    handles: () => PRESETS.arrow.map((p) => p.slice()),
    run: (pts) => splitConcave(pts),
    ideal: polygonPath,
  },
};

function polygonPath(ctx, g, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(...g.px(p)) : ctx.moveTo(...g.px(p))));
  ctx.closePath();
  ctx.stroke();
}

const PART_COLORS = ['#3a6ff7', '#f2994a', '#27ae60', '#bb6bd9', '#eb5757', '#2d9cdb', '#f2c94c', '#6fcf97'];

export class Playground {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector('#grid');
    this.ctx = this.canvas.getContext('2d');
    this.el = {
      title: root.querySelector('#algo-title'),
      lab: root.querySelector('#algo-lab'),
      about: root.querySelector('#algo-about'),
      fixed: root.querySelector('#algo-fixed'),
      hint: root.querySelector('#algo-hint'),
      counter: root.querySelector('#step-counter'),
      note: root.querySelector('#step-note'),
      vars: root.querySelector('#step-vars'),
      history: root.querySelector('#history'),
      play: root.querySelector('#btn-play'),
      speed: root.querySelector('#speed'),
      ideal: root.querySelector('#toggle-ideal'),
      cursor: root.querySelector('#cursor'),
      presets: root.querySelector('#presets'),
      shapeInfo: root.querySelector('#shape-info'),
    };
    this.steps = [];
    this.index = -1;
    this.playing = false;
    this.drag = null;
    this.hover = null;
    this.timer = 0;

    this.#bind();
    new ResizeObserver(() => this.#resize()).observe(this.canvas.parentElement);
    this.select(new URLSearchParams(location.search).get('algo') in ALGORITHMS
      ? new URLSearchParams(location.search).get('algo') : 'bresenham');
  }

  select(id) {
    this.id = id;
    this.algo = ALGORITHMS[id];
    this.points = this.algo.handles();
    for (const b of this.root.querySelectorAll('[data-algo]')) b.setAttribute('aria-pressed', b.dataset.algo === id);
    const { title, lab, about, fixed, hint, kind } = this.algo;
    this.el.title.textContent = title;
    this.el.lab.textContent = lab;
    this.el.about.textContent = about;
    this.el.fixed.hidden = !fixed;
    this.el.fixed.querySelector('span').textContent = fixed ?? '';
    this.el.hint.textContent = hint;
    this.el.presets.hidden = kind !== 'polygon';
    const url = new URL(location.href);
    url.searchParams.set('algo', id);
    history.replaceState(null, '', url);
    this.#recompute(0);
    this.play();
  }

  /* ----- Шаги ----- */

  #recompute(index) {
    this.steps = [];
    let n = 0;
    for (const s of this.algo.run(this.points)) {
      this.steps.push(s);
      if (++n >= MAX_STEPS) break;
    }
    this.#renderHistory();
    this.goto(index ?? this.steps.length - 1);
  }

  goto(i) {
    this.index = Math.max(-1, Math.min(this.steps.length - 1, i));
    this.draw();
    this.#renderStep();
  }

  play() {
    if (this.index >= this.steps.length - 1) this.goto(-1);
    this.playing = true;
    this.el.play.dataset.state = 'pause';
    this.el.play.setAttribute('aria-label', 'Пауза');
    this.#tick();
  }

  pause() {
    this.playing = false;
    clearTimeout(this.timer);
    this.el.play.dataset.state = 'play';
    this.el.play.setAttribute('aria-label', 'Проиграть');
  }

  #tick() {
    clearTimeout(this.timer);
    if (!this.playing) return;
    if (this.index >= this.steps.length - 1) { this.pause(); return; }
    this.goto(this.index + 1);
    this.timer = setTimeout(() => this.#tick(), 1000 / Number(this.el.speed.value));
  }

  /* ----- Отрисовка ----- */

  #resize() {
    const wrap = this.canvas.parentElement;
    const cs = getComputedStyle(wrap);
    const width = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const cell = Math.max(4, Math.floor(Math.min(width / COLS, 22)));
    const dpr = window.devicePixelRatio || 1;
    this.cell = cell;
    this.canvas.style.width = `${cell * COLS}px`;
    this.canvas.style.height = `${cell * ROWS}px`;
    this.canvas.width = cell * COLS * dpr;
    this.canvas.height = cell * ROWS * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  get grid() {
    const cell = this.cell;
    return {
      cell,
      px: ([x, y]) => [(x + 0.5) * cell, (ROWS - 0.5 - y) * cell],
    };
  }

  draw() {
    if (!this.cell) return;
    const { ctx } = this;
    const g = this.grid;
    const c = g.cell;
    const css = getComputedStyle(this.root);
    const col = (name) => css.getPropertyValue(name).trim();

    ctx.fillStyle = col('--grid-bg');
    ctx.fillRect(0, 0, c * COLS, c * ROWS);

    // Линии сетки, каждая пятая жирнее.
    for (let x = 0; x <= COLS; x++) {
      ctx.fillStyle = x % 5 === 0 ? col('--grid-major') : col('--grid-minor');
      ctx.fillRect(x * c, 0, 1, c * ROWS);
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.fillStyle = (ROWS - y) % 5 === 0 ? col('--grid-major') : col('--grid-minor');
      ctx.fillRect(0, y * c, c * COLS, 1);
    }

    const cellRect = ([x, y]) => [x * c + 1, (ROWS - 1 - y) * c + 1, c - 1, c - 1];
    const inside = ([x, y]) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

    const current = this.steps[this.index];

    if (this.id === 'split') {
      this.#drawSplit(current, g, col);
    } else {
      // Уже поставленные пиксели.
      ctx.fillStyle = col('--pixel');
      for (let i = 0; i < this.index; i++) {
        for (const p of this.steps[i].pixels) if (inside(p)) ctx.fillRect(...cellRect(p));
      }
      if (current) {
        ctx.fillStyle = col('--pixel-now');
        for (const p of current.pixels) if (inside(p)) ctx.fillRect(...cellRect(p));
        if (current.scan) {
          const [, sy] = g.px([0, current.scan.y]);
          ctx.strokeStyle = col('--pixel-now');
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(c * COLS, sy); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = col('--ink');
          for (const x of current.scan.xs) {
            const [sx] = g.px([x, 0]);
            ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    // Идеальная фигура поверх пикселей.
    if (this.el.ideal.checked) {
      ctx.strokeStyle = col('--ideal');
      ctx.lineWidth = 1.5;
      this.algo.ideal(ctx, g, this.points);
    }

    // Ручки.
    this.points.forEach((p, i) => {
      const [x, y] = g.px(p);
      const active = this.drag?.index === i || this.hover === i;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(5, c * 0.38) + (active ? 2 : 0), 0, Math.PI * 2);
      ctx.fillStyle = col('--handle');
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = col('--grid-bg');
      ctx.stroke();
      if (this.algo.kind === 'handles' && c >= 14) {
        ctx.fillStyle = col('--grid-bg');
        ctx.font = `600 ${Math.round(c * 0.45)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(i === 0 ? 'A' : 'B', x, y + 0.5);
      }
    });

    const info = this.algo.info?.(this.points)
      ?? (this.algo.kind === 'polygon'
        ? `${this.points.length} вершин`
        : `A (${this.points[0].join(', ')}) → B (${this.points[1].join(', ')})`);
    this.el.shapeInfo.textContent = info;
  }

  #drawSplit(step, g, col) {
    const { ctx } = this;
    if (!step) {
      ctx.fillStyle = col('--split-queue');
      fillPoly(ctx, g, this.points);
      return;
    }
    step.polygons.done.forEach((poly, i) => {
      ctx.fillStyle = PART_COLORS[i % PART_COLORS.length] + 'aa';
      fillPoly(ctx, g, poly);
      ctx.strokeStyle = col('--ink');
      ctx.lineWidth = 1.5;
      polygonPath(ctx, g, poly);
    });
    for (const poly of step.polygons.queue) {
      ctx.fillStyle = col('--split-queue');
      fillPoly(ctx, g, poly);
      ctx.strokeStyle = col('--muted');
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      polygonPath(ctx, g, poly);
      ctx.setLineDash([]);
    }
    if (step.cut) {
      ctx.strokeStyle = col('--pixel-now');
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(...g.px(step.cut[0])); ctx.lineTo(...g.px(step.cut[1])); ctx.stroke();
      ctx.fillStyle = col('--pixel-now');
      ctx.beginPath(); ctx.arc(...g.px(step.cut[1]), 5, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of step.concave) {
      ctx.strokeStyle = col('--danger');
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(...g.px(p), Math.max(9, g.cell * 0.65), 0, Math.PI * 2); ctx.stroke();
    }
  }

  #renderStep() {
    const s = this.steps[this.index];
    this.el.counter.textContent = this.index < 0
      ? `Шаг 0 из ${this.steps.length}`
      : `Шаг ${this.index + 1} из ${this.steps.length}`;
    this.el.note.textContent = s ? s.note : 'Нажмите «Проиграть» или «Шаг вперёд».';
    this.el.vars.replaceChildren(...Object.entries(s?.vars ?? {}).map(([k, v]) => {
      const row = document.createElement('div');
      row.innerHTML = '<dt></dt><dd></dd>';
      row.firstChild.textContent = k;
      row.lastChild.textContent = v;
      return row;
    }));
    const rows = this.el.history.querySelectorAll('tbody tr');
    rows.forEach((r, i) => r.classList.toggle('current', i === this.index));
    const cur = rows[this.index];
    if (cur) {
      const box = this.el.history.parentElement;
      const top = cur.offsetTop - box.clientHeight / 2;
      box.scrollTo({ top, behavior: 'auto' });
    }
  }

  #renderHistory() {
    const t = this.el.history;
    const keys = [...new Set(this.steps.flatMap((s) => Object.keys(s.vars ?? {})))];
    const head = document.createElement('tr');
    for (const k of ['#', ...keys]) {
      const th = document.createElement('th');
      th.textContent = k;
      head.append(th);
    }
    const body = document.createDocumentFragment();
    this.steps.forEach((s, i) => {
      const tr = document.createElement('tr');
      tr.dataset.i = i;
      for (const v of [i + 1, ...keys.map((k) => s.vars?.[k] ?? '')]) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.append(td);
      }
      body.append(tr);
    });
    t.querySelector('thead').replaceChildren(head);
    t.querySelector('tbody').replaceChildren(body);
  }

  /* ----- Ввод ----- */

  #cellAt(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / this.cell);
    const y = ROWS - 1 - Math.floor((e.clientY - r.top) / this.cell);
    return [Math.max(0, Math.min(COLS - 1, x)), Math.max(0, Math.min(ROWS - 1, y))];
  }

  #handleAt(p) {
    let best = -1;
    let bestD = 1.01;
    this.points.forEach((q, i) => {
      const d = dist(p, q);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  #bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      const p = this.#cellAt(e);
      let i = this.#handleAt(p);
      if (i < 0) {
        if (this.algo.kind === 'polygon') {
          this.points.push(p);
          i = this.points.length - 1;
        } else {
          // Переносим ближайшую точку туда, куда кликнули.
          i = dist(p, this.points[0]) <= dist(p, this.points[1]) ? 0 : 1;
          this.points[i] = p;
        }
      }
      this.pause();
      this.drag = { index: i };
      c.setPointerCapture(e.pointerId);
      this.#recompute();
    });
    c.addEventListener('pointermove', (e) => {
      const p = this.#cellAt(e);
      this.el.cursor.textContent = `x = ${p[0]}, y = ${p[1]}`;
      if (this.drag) {
        const old = this.points[this.drag.index];
        if (old[0] !== p[0] || old[1] !== p[1]) {
          this.points[this.drag.index] = p;
          this.#recompute();
        }
      } else {
        const h = this.#handleAt(p);
        const next = h < 0 ? null : h;
        if (next !== this.hover) { this.hover = next; this.draw(); }
        c.style.cursor = h < 0 ? (this.algo.kind === 'polygon' ? 'copy' : 'crosshair') : 'grab';
      }
    });
    const end = () => {
      if (!this.drag) return;
      this.drag = null;
      this.draw();
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { this.el.cursor.textContent = ''; });

    this.root.querySelectorAll('[data-algo]').forEach((b) => b.addEventListener('click', () => this.select(b.dataset.algo)));
    this.el.play.addEventListener('click', () => (this.playing ? this.pause() : this.play()));
    this.root.querySelector('#btn-prev').addEventListener('click', () => { this.pause(); this.goto(this.index - 1); });
    this.root.querySelector('#btn-next').addEventListener('click', () => { this.pause(); this.goto(this.index + 1); });
    this.root.querySelector('#btn-start').addEventListener('click', () => { this.pause(); this.goto(-1); });
    this.root.querySelector('#btn-end').addEventListener('click', () => { this.pause(); this.goto(this.steps.length - 1); });
    this.el.ideal.addEventListener('change', () => this.draw());
    this.el.history.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-i]');
      if (tr) { this.pause(); this.goto(Number(tr.dataset.i)); }
    });
    this.el.presets.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.preset === 'undo') {
        if (this.points.length > 3) this.points.pop();
      } else {
        this.points = PRESETS[b.dataset.preset].map((p) => p.slice());
      }
      this.#recompute(0);
      this.play();
    });

    document.addEventListener('keydown', (e) => {
      if (this.root.hidden || e.target.closest('input, textarea, select')) return;
      if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); this.playing ? this.pause() : this.play(); }
      else if (e.key === 'ArrowRight') { this.pause(); this.goto(this.index + 1); }
      else if (e.key === 'ArrowLeft') { this.pause(); this.goto(this.index - 1); }
      else if (e.key === 'Home') { this.pause(); this.goto(-1); }
      else if (e.key === 'End') { this.pause(); this.goto(this.steps.length - 1); }
    });
  }
}

function fillPoly(ctx, g, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(...g.px(p)) : ctx.moveTo(...g.px(p))));
  ctx.closePath();
  ctx.fill();
}
