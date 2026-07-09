
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const $ = id => document.getElementById(id);

const screens = ['menu', 'how', 'game', 'result'].reduce(
  (a, id) => (a[id] = $(id), a),
  {}
);

const ui = {
  cityName: $('cityName'),
  timeLeft: $('timeLeft'),
  score: $('score'),
  combo: $('combo'),
  trainsLeft: $('trainsLeft'),
  resultLabel: $('resultLabel'),
  resultTitle: $('resultTitle'),
  finalScore: $('finalScore'),
  finalMistakes: $('finalMistakes'),
  finalMedal: $('finalMedal')
};

const C = {
  red: '#ff4d6d',
  blue: '#4dabf7',
  green: '#39d98a',
  yellow: '#ffd166',
  rail: '#d8e5f5',
  rail2: '#60718a',
  dark: '#101b2b'
};

const level = {
  city: 'London',
  duration: 125,

  nodes: {
    A: { x: 90, y: 130 },
    B: { x: 270, y: 130 },
    C: { x: 470, y: 245 },
    D: { x: 675, y: 245 },
    E: { x: 900, y: 130 },
    R: { x: 1080, y: 130, station: 'red' },

    F: { x: 90, y: 345 },
    G: { x: 270, y: 345 },
    H: { x: 470, y: 445 },
    I: { x: 675, y: 445 },
    J: { x: 900, y: 555 },
    BL: { x: 1080, y: 555, station: 'blue' },

    K: { x: 90, y: 555 },
    L: { x: 270, y: 555 },
    M: { x: 900, y: 345 },
    GR: { x: 1080, y: 345, station: 'green' }
  },

  edges: [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'D'],
    ['D', 'E'],
    ['E', 'R'],
    ['F', 'G'],
    ['G', 'C'],
    ['C', 'H'],
    ['H', 'I'],
    ['I', 'J'],
    ['J', 'BL'],
    ['K', 'L'],
    ['L', 'H'],
    ['D', 'M'],
    ['M', 'GR'],
    ['D', 'I'],
    ['B', 'G'],
    ['G', 'L'],
    ['I', 'M']
  ],

  switches: {
    B: ['C', 'G'],
    C: ['D', 'H'],
    D: ['E', 'M', 'I'],
    G: ['C', 'L'],
    H: ['I', 'C'],
    I: ['J', 'M'],
    L: ['H', 'G']
  },

  spawns: [
    {
      from: 'A',
      to: 'B',
      color: 'red',
      target: 'red',
      speed: 84,
      delay: 0
    },
    {
      from: 'F',
      to: 'G',
      color: 'blue',
      target: 'blue',
      speed: 74,
      delay: 4
    },
    {
      from: 'K',
      to: 'L',
      color: 'green',
      target: 'green',
      speed: 92,
      delay: 9
    },
    {
      from: 'A',
      to: 'B',
      color: 'blue',
      target: 'blue',
      speed: 105,
      delay: 16
    },
    {
      from: 'F',
      to: 'G',
      color: 'red',
      target: 'red',
      speed: 88,
      delay: 23
    },
    {
      from: 'K',
      to: 'L',
      color: 'green',
      target: 'green',
      speed: 115,
      delay: 31
    },
    {
      from: 'A',
      to: 'B',
      color: 'green',
      target: 'green',
      speed: 100,
      delay: 40
    },
    {
      from: 'F',
      to: 'G',
      color: 'blue',
      target: 'blue',
      speed: 112,
      delay: 50
    },
    {
      from: 'K',
      to: 'L',
      color: 'red',
      target: 'red',
      speed: 96,
      delay: 59
    }
  ]
};

let state;
let last = 0;
let raf;

function show(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function node(id) {
  return level.nodes[id];
}

function edgeKey(a, b) {
  return [a, b].sort().join('-');
}

const edgeSet = new Set(
  level.edges.map(e => edgeKey(...e))
);

function connected(a, b) {
  return edgeSet.has(edgeKey(a, b));
}

function neighbors(id) {
  return level.edges.flatMap(([a, b]) =>
    a === id ? [b] : b === id ? [a] : []
  );
}

function reset() {
  cancelAnimationFrame(raf);

  state = {
    running: true,
    t: 0,
    timeLeft: level.duration,
    score: 0,
    combo: 1,
    mistakes: 0,
    delivered: 0,
    crashFlash: 0,
    switches: {},
    trains: [],
    particles: [],
    spawned: new Set()
  };

  Object.keys(level.switches).forEach(id => {
    state.switches[id] = {
      index: 0,
      anim: 0
    };
  });

  ui.cityName.textContent = level.city;

  show('game');

  last = performance.now();
  raf = requestAnimationFrame(loop);
}

function spawnTrain(s, i) {
  state.trains.push({
    id: i,
    from: s.from,
    to: s.to,
    color: s.color,
    target: s.target,
    speed: s.speed,
    p: 0,
    alive: true,
    done: false,
    wrong: false,
    trail: []
  });
}

function activeNext(id, cameFrom) {
  const sw = level.switches[id];

  if (!sw) {
    const ns = neighbors(id).filter(n => n !== cameFrom);
    return ns[0] || cameFrom;
  }

  const selected =
    sw[state.switches[id].index % sw.length];

  if (selected === cameFrom) {
    const alternative = sw.find(
      n => n !== cameFrom && connected(id, n)
    );

    return alternative || selected;
  }

  return selected;
}

function updateTrain(tr, dt) {
  if (!tr.alive || tr.done) return;

  const a = node(tr.from);
  const b = node(tr.to);
  const len = dist(a, b);

  tr.p += (tr.speed * dt) / len;

  const x = a.x + (b.x - a.x) * tr.p;
  const y = a.y + (b.y - a.y) * tr.p;

  tr.x = x;
  tr.y = y;

  tr.trail.push({
    x,
    y,
    life: 0.5,
    color: tr.color
  });

  if (tr.trail.length > 18) {
    tr.trail.shift();
  }

  if (tr.p >= 1) {
    // Vozlišče, iz katerega je vlak pravkar pripeljal
    const cameFrom = tr.from;

    // Vlak je prispel do trenutnega vozlišča "to"
    tr.from = tr.to;
    tr.p = 0;

    const here = node(tr.from);

    // Preverjanje terminala / postaje
    if (here.station) {
      if (here.station === tr.target) {
        tr.done = true;

        state.delivered++;
        state.score += 140 * state.combo;
        state.combo = Math.min(8, state.combo + 1);

        burst(
          here.x,
          here.y,
          C[tr.color],
          16
        );
      } else {
        tr.done = true;
        tr.wrong = true;

        state.mistakes++;
        state.score = Math.max(
          0,
          state.score - 120
        );

        state.combo = 1;

        shake();

        burst(
          here.x,
          here.y,
          '#ff4d6d',
          22
        );
      }

      return;
    }

    // POMEMBNO:
    // posredujemo dejansko vozlišče,
    // iz katerega je vlak pripeljal
    const next = activeNext(
      tr.from,
      cameFrom
    );

    tr.fromPrev = cameFrom;

    if (
      !next ||
      !connected(tr.from, next)
    ) {
      crash(tr);
      return;
    }

    tr.to = next;
  }
}

function crash(tr) {
  tr.alive = false;

  state.mistakes++;
  state.score = Math.max(
    0,
    state.score - 180
  );

  state.combo = 1;
  state.crashFlash = 0.25;

  shake();

  burst(
    tr.x || node(tr.from).x,
    tr.y || node(tr.from).y,
    '#ff6b6b',
    34
  );
}

function checkCollisions() {
  const active = state.trains.filter(
    t => t.alive && !t.done
  );

  for (let i = 0; i < active.length; i++) {
    for (
      let j = i + 1;
      j < active.length;
      j++
    ) {
      if (
        Math.hypot(
          active[i].x - active[j].x,
          active[i].y - active[j].y
        ) < 30
      ) {
        crash(active[i]);
        crash(active[j]);
      }
    }
  }
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 220,
      vy: (Math.random() - 0.5) * 220,
      life: 0.55,
      color
    });
  }
}

function updateParticles(dt) {
  state.particles.forEach(p => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  });

  state.particles = state.particles.filter(
    p => p.life > 0
  );
}

function shake() {
  canvas.classList.remove('shake');
  void canvas.offsetWidth;
  canvas.classList.add('shake');
}

function loop(now) {
  const dt = Math.min(
    0.033,
    (now - last) / 1000
  );

  last = now;

  if (!state.running) return;

  state.t += dt;

  state.timeLeft = Math.max(
    0,
    level.duration - state.t
  );

  level.spawns.forEach((s, i) => {
    if (
      state.t >= s.delay &&
      !state.spawned.has(i)
    ) {
      state.spawned.add(i);
      spawnTrain(s, i);
    }
  });

  state.trains.forEach(
    tr => updateTrain(tr, dt)
  );

  checkCollisions();
  updateParticles(dt);

  Object.values(state.switches).forEach(sw => {
    sw.anim = Math.max(
      0,
      sw.anim - dt * 4
    );
  });

  state.crashFlash = Math.max(
    0,
    state.crashFlash - dt
  );

  draw();
  updateUI();

  const allSpawned =
    state.spawned.size === level.spawns.length;

  const allFinished =
    state.trains.every(
      t => t.done || !t.alive
    );

  if (
    state.timeLeft <= 0 ||
    (allSpawned && allFinished)
  ) {
    return finish();
  }

  raf = requestAnimationFrame(loop);
}

function updateUI() {
  ui.timeLeft.textContent =
    Math.ceil(state.timeLeft);

  ui.score.textContent =
    state.score;

  ui.combo.textContent =
    'x' + state.combo;

  ui.trainsLeft.textContent =
    level.spawns.length - state.delivered;
}

function finish() {
  state.running = false;

  cancelAnimationFrame(raf);

  const success =
    state.delivered >=
      Math.ceil(level.spawns.length * 0.75) &&
    state.mistakes < 5;

  const medal =
    state.mistakes === 0 &&
    state.delivered === level.spawns.length
      ? 'Platina'
      : state.score > 850
        ? 'Zlato'
        : state.score > 520
          ? 'Srebro'
          : 'Bron';

  ui.resultLabel.textContent =
    success
      ? 'Stopnja končana'
      : 'Stopnja ni končana';

  ui.resultTitle.textContent =
    success
      ? 'Dobro opravljeno'
      : 'Poskusi znova';

  ui.finalScore.textContent =
    state.score;

  ui.finalMistakes.textContent =
    state.mistakes;

  ui.finalMedal.textContent =
    medal;

  show('result');
}

function draw() {
  ctx.clearRect(
    0,
    0,
    canvas.width,
    canvas.height
  );

  drawCity();
  drawTracks();
  drawStations();
  drawSwitches();
  drawTrains();
  drawParticles();
  drawHints();

  if (state.crashFlash > 0) {
    ctx.fillStyle =
      `rgba(255,77,109,${state.crashFlash * 0.8})`;

    ctx.fillRect(
      0,
      0,
      canvas.width,
      canvas.height
    );
  }
}

function drawCity() {
  ctx.save();

  ctx.strokeStyle =
    'rgba(255,255,255,.035)';

  ctx.lineWidth = 1;

  for (
    let x = 40;
    x < canvas.width;
    x += 80
  ) {
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.lineTo(x, 650);
    ctx.stroke();
  }

  for (
    let y = 50;
    y < canvas.height;
    y += 80
  ) {
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(1140, y);
    ctx.stroke();
  }

  ctx.fillStyle =
    'rgba(255,255,255,.05)';

  for (let i = 0; i < 22; i++) {
    const x =
      70 + (i * 97) % 1000;

    const y =
      70 + ((i * 173) % 540);

    ctx.fillRect(
      x,
      y,
      34 + ((i * 11) % 42),
      22 + ((i * 7) % 38)
    );
  }

  ctx.restore();
}

function segment(a, b, style) {
  ctx.save();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = style.outer;
  ctx.lineWidth = 24;

  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  ctx.strokeStyle = style.inner;
  ctx.lineWidth = 12;

  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  ctx.strokeStyle = style.tie;
  ctx.lineWidth = 2;

  const len = dist(a, b);
  const dx = (b.x - a.x) / len;
  const dy = (b.y - a.y) / len;

  for (
    let d = 22;
    d < len;
    d += 28
  ) {
    const x = a.x + dx * d;
    const y = a.y + dy * d;

    ctx.beginPath();

    ctx.moveTo(
      x - dy * 10,
      y + dx * 10
    );

    ctx.lineTo(
      x + dy * 10,
      y - dx * 10
    );

    ctx.stroke();
  }

  ctx.restore();
}

function drawTracks() {
  level.edges.forEach(([aa, bb]) =>
    segment(
      node(aa),
      node(bb),
      {
        outer: 'rgba(29,47,73,.95)',
        inner: 'rgba(185,204,229,.88)',
        tie: 'rgba(13,27,47,.75)'
      }
    )
  );

  Object.entries(level.switches).forEach(
    ([id, routes]) => {
      const a = node(id);

      const target =
        routes[
          state.switches[id].index %
          routes.length
        ];

      if (connected(id, target)) {
        segment(
          a,
          node(target),
          {
            outer: 'rgba(255,209,102,.45)',
            inner: 'rgba(255,209,102,.95)',
            tie: 'rgba(10,20,30,.55)'
          }
        );
      }
    }
  );
}

function drawStations() {
  Object.entries(level.nodes)
    .filter(([, n]) => n.station)
    .forEach(([id, n]) => {
      const color = C[n.station];

      ctx.save();

      ctx.shadowColor = color;
      ctx.shadowBlur = 22;
      ctx.fillStyle = color;

      roundRect(
        n.x - 55,
        n.y - 38,
        110,
        76,
        22,
        true,
        false
      );

      ctx.shadowBlur = 0;

      ctx.fillStyle =
        'rgba(6,12,22,.78)';

      roundRect(
        n.x - 43,
        n.y - 25,
        86,
        50,
        15,
        true,
        false
      );

      ctx.fillStyle = '#fff';
      ctx.font = '900 15px Inter, Arial';
      ctx.textAlign = 'center';

      ctx.fillText(
        n.station.toUpperCase(),
        n.x,
        n.y - 3
      );

      ctx.font = '800 11px Inter, Arial';

      ctx.fillStyle =
        'rgba(255,255,255,.7)';

      ctx.fillText(
        'TERMINAL',
        n.x,
        n.y + 15
      );

      ctx.restore();
    });
}

function drawSwitches() {
  Object.entries(level.switches).forEach(
    ([id, routes]) => {
      const n = node(id);
      const sw = state.switches[id];

      ctx.save();

      ctx.shadowColor = C.yellow;
      ctx.shadowBlur = 18 + sw.anim * 18;

      ctx.fillStyle = C.yellow;

      ctx.beginPath();

      ctx.arc(
        n.x,
        n.y,
        27 + sw.anim * 5,
        0,
        Math.PI * 2
      );

      ctx.fill();

      ctx.shadowBlur = 0;

      ctx.fillStyle = '#142033';

      ctx.beginPath();

      ctx.arc(
        n.x,
        n.y,
        16,
        0,
        Math.PI * 2
      );

      ctx.fill();

      const target =
        node(
          routes[
            sw.index % routes.length
          ]
        );

      const ang = Math.atan2(
        target.y - n.y,
        target.x - n.x
      );

      ctx.translate(n.x, n.y);
      ctx.rotate(ang);

      ctx.fillStyle = C.yellow;

      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-6, -8);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 8);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      ctx.fillStyle =
        'rgba(255,255,255,.75)';

      ctx.font =
        '800 11px Inter, Arial';

      ctx.textAlign = 'center';

      ctx.fillText(
        'KLIK',
        n.x,
        n.y + 44
      );
    }
  );
}

function drawTrains() {
  state.trains.forEach(tr => {
    if (tr.done || !tr.alive) return;

    const color = C[tr.color];

    tr.trail.forEach(p => {
      ctx.fillStyle = color + '55';

      ctx.beginPath();

      ctx.arc(
        p.x,
        p.y,
        8 * p.life,
        0,
        Math.PI * 2
      );

      ctx.fill();
    });

    const a = node(tr.from);
    const b = node(tr.to);

    const angle = Math.atan2(
      b.y - a.y,
      b.x - a.x
    );

    ctx.save();

    ctx.translate(
      tr.x || a.x,
      tr.y || a.y
    );

    ctx.rotate(angle);

    ctx.shadowColor = color;
    ctx.shadowBlur = 20;
    ctx.fillStyle = color;

    roundRect(
      -26,
      -14,
      52,
      28,
      10,
      true,
      false
    );

    ctx.shadowBlur = 0;

    ctx.fillStyle =
      'rgba(255,255,255,.85)';

    roundRect(
      -12,
      -9,
      18,
      7,
      3,
      true,
      false
    );

    ctx.fillStyle =
      'rgba(0,0,0,.26)';

    roundRect(
      -24,
      10,
      48,
      6,
      3,
      true,
      false
    );

    ctx.restore();

    ctx.save();

    ctx.fillStyle =
      'rgba(8,14,25,.82)';

    roundRect(
      (tr.x || a.x) - 28,
      (tr.y || a.y) - 42,
      56,
      20,
      10,
      true,
      false
    );

    ctx.fillStyle = '#fff';

    ctx.font =
      '900 11px Inter, Arial';

    ctx.textAlign = 'center';

    ctx.fillText(
      '→ ' + tr.target.toUpperCase(),
      tr.x || a.x,
      (tr.y || a.y) - 28
    );

    ctx.restore();
  });
}

function drawParticles() {
  state.particles.forEach(p => {
    ctx.globalAlpha =
      Math.max(0, p.life / 0.55);

    ctx.fillStyle = p.color;

    ctx.beginPath();

    ctx.arc(
      p.x,
      p.y,
      4 + p.life * 5,
      0,
      Math.PI * 2
    );

    ctx.fill();

    ctx.globalAlpha = 1;
  });
}

function drawHints() {
  if (state.t < 8) {
    ctx.save();

    ctx.fillStyle =
      'rgba(7,17,31,.82)';

    roundRect(
      36,
      28,
      540,
      76,
      22,
      true,
      false
    );

 

    ctx.fillStyle = '#fff';
    ctx.font = '900 20px Inter, Arial';
    ctx.textAlign = 'left';

    ctx.fillText(
    'Klikni rumene kretnice, da spremeniš smer',
    58,
    61
    );

    ctx.fillStyle =
      'rgba(255,255,255,.68)';

    ctx.font =
      '14px Inter, Arial';

    ctx.fillText(
      'Barva vlaka se mora ujemati z barvo terminala.',
      58,
      84
    );

    ctx.restore();
  }
}

function roundRect(
  x,
  y,
  w,
  h,
  r,
  fill,
  stroke
) {
  ctx.beginPath();

  ctx.moveTo(x + r, y);

  ctx.arcTo(
    x + w,
    y,
    x + w,
    y + h,
    r
  );

  ctx.arcTo(
    x + w,
    y + h,
    x,
    y + h,
    r
  );

  ctx.arcTo(
    x,
    y + h,
    x,
    y,
    r
  );

  ctx.arcTo(
    x,
    y,
    x + w,
    y,
    r
  );

  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

canvas.addEventListener('click', e => {
  if (!state?.running) return;

  const rect =
    canvas.getBoundingClientRect();

  const sx =
    canvas.width / rect.width;

  const sy =
    canvas.height / rect.height;

  const x =
    (e.clientX - rect.left) * sx;

  const y =
    (e.clientY - rect.top) * sy;

  for (
    const [id, routes]
    of Object.entries(level.switches)
  ) {
    const n = node(id);

    if (
      Math.hypot(
        x - n.x,
        y - n.y
      ) < 38
    ) {
      state.switches[id].index =
        (
          state.switches[id].index + 1
        ) % routes.length;

      state.switches[id].anim = 1;

      burst(
        n.x,
        n.y,
        C.yellow,
        8
      );

      break;
    }
  }
});

$('startBtn').onclick = reset;

$('startFromHowBtn').onclick = reset;

$('howBtn').onclick =
  () => show('how');

$('backBtn').onclick =
  () => show('menu');

$('restartBtn').onclick = reset;

$('againBtn').onclick = reset;

$('menuBtn').onclick = () => {
  cancelAnimationFrame(raf);
  show('menu');
};

$('resultMenuBtn').onclick =
  () => show('menu');

show('menu');

