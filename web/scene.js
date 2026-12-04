// Paints the backdrop: a dusk sky over mountains, a hilltop castle and layers of pine forest.
(function () {
  'use strict';
  const host = document.querySelector('.sky');
  if (!host) return;

  let seed = 20261010;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const between = (a, b) => a + (b - a) * rnd();
  const W = 1600, H = 900;
  const pts = list => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  function pine(x, base, h, w) {
    const tiers = 4 + Math.floor(rnd() * 2);
    const left = [[x, base - h]];
    let lastY = base;
    for (let t = 1; t <= tiers; t++) {
      const y = base - h + h * 0.86 * t / tiers;
      const half = (w / 2) * (0.35 + 0.65 * t / tiers);
      left.push([x - half, y]);
      if (t < tiers) left.push([x - half * 0.45, y - h * 0.03]);
      lastY = y;
    }
    const trunk = Math.max(1.5, w * 0.06);
    left.push([x - trunk, lastY], [x - trunk, base + 2]);
    const right = left.slice(1).reverse().map(([px, py]) => [2 * x - px, py]);
    return pts([...left, ...right]);
  }

  function forest(base, hMin, hMax, gap, fill) {
    let out = `<rect x="0" y="${base - 4}" width="${W}" height="${H - base + 4}" fill="${fill}"/>`;
    for (let x = -20; x < W + 40; x += gap * between(0.6, 1.3)) {
      const h = between(hMin, hMax);
      out += `<polygon points="${pine(x, base + between(-6, 6), h, h * between(0.36, 0.46))}" fill="${fill}"/>`;
    }
    return out;
  }

  function ridge(yMin, yMax, step, fill) {
    const p = [[0, H]];
    for (let x = 0; x <= W + step; x += step) {
      p.push([x, between(yMin, yMax)]);
      p.push([x + step / 2, between(yMin, yMax) + between(20, 60)]);
    }
    p.push([W + step, H]);
    return `<polygon points="${pts(p)}" fill="${fill}"/>`;
  }

  function castle(cx, ground, fill) {
    const light = '#f3c26b';
    let s = `<ellipse cx="${cx}" cy="${ground + 70}" rx="300" ry="95" fill="${fill}"/>`;
    s += `<rect x="${cx - 110}" y="${ground - 60}" width="220" height="64" fill="${fill}"/>`;
    for (let x = cx - 110; x < cx + 110; x += 16) s += `<rect x="${x}" y="${ground - 70}" width="9" height="12" fill="${fill}"/>`;
    const towers = [[cx - 125, 120, 30], [cx + 95, 110, 30], [cx - 22, 165, 40], [cx + 40, 95, 22]];
    for (const [x, h, w] of towers) {
      s += `<rect x="${x}" y="${ground - h}" width="${w}" height="${h}" fill="${fill}"/>`;
      s += `<polygon points="${pts([[x - 5, ground - h], [x + w / 2, ground - h - w * 1.5], [x + w + 5, ground - h]])}" fill="${fill}"/>`;
      s += `<line x1="${x + w / 2}" y1="${ground - h - w * 1.5}" x2="${x + w / 2}" y2="${ground - h - w * 1.5 - 16}" stroke="${fill}" stroke-width="2"/>`;
      s += `<polygon points="${pts([[x + w / 2, ground - h - w * 1.5 - 16], [x + w / 2 + 14, ground - h - w * 1.5 - 12], [x + w / 2, ground - h - w * 1.5 - 8]])}" fill="${fill}"/>`;
      for (let k = 0; k < 2; k++) {
        if (rnd() < 0.75) s += `<rect class="win" x="${x + w / 2 - 3}" y="${ground - h + 18 + k * 34}" width="6" height="10" rx="3" fill="${light}"/>`;
      }
    }
    for (let k = 0; k < 6; k++) if (rnd() < 0.7) s += `<rect class="win" x="${cx - 95 + k * 36}" y="${ground - 38}" width="5" height="8" rx="2.5" fill="${light}"/>`;
    s += `<path d="M${cx - 14} ${ground + 4}v-26a14 14 0 0 1 28 0v26z" fill="#e9a94f" opacity="0.55"/>`;
    return s;
  }

  let stars = '';
  for (let k = 0; k < 140; k++) {
    const r = between(0.5, 1.7);
    stars += `<circle cx="${between(0, W).toFixed(0)}" cy="${between(0, 480).toFixed(0)}" r="${r.toFixed(1)}" fill="#fff6dc"
      opacity="${between(0.25, 0.9).toFixed(2)}" ${rnd() < 0.2 ? `class="tw" style="animation-delay:${between(0, 6).toFixed(1)}s"` : ''}/>`;
  }

  const svg = `
  <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0c1027"/><stop offset="0.42" stop-color="#262247"/>
        <stop offset="0.62" stop-color="#553756"/><stop offset="0.75" stop-color="#9a5249"/>
        <stop offset="0.86" stop-color="#d48850"/>
      </linearGradient>
      <radialGradient id="moonHalo"><stop offset="0" stop-color="#f6e7bf" stop-opacity="0.35"/><stop offset="1" stop-color="#f6e7bf" stop-opacity="0"/></radialGradient>
      <linearGradient id="mistG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#c9b7d6" stop-opacity="0"/><stop offset="0.5" stop-color="#c9b7d6" stop-opacity="0.22"/>
        <stop offset="1" stop-color="#c9b7d6" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#skyG)"/>
    ${stars}
    <circle cx="1080" cy="150" r="150" fill="url(#moonHalo)"/>
    <circle cx="1080" cy="150" r="50" fill="#f4e6c2"/>
    <circle cx="1062" cy="138" r="9" fill="#e2d0a4"/><circle cx="1097" cy="168" r="13" fill="#e2d0a4"/><circle cx="1100" cy="130" r="5" fill="#e2d0a4"/>
    ${ridge(430, 520, 110, '#3e3760')}
    ${ridge(500, 580, 80, '#332e52')}
    ${castle(560, 560, '#2a2745')}
    <rect class="mist m1" x="-200" y="560" width="${W + 400}" height="120" fill="url(#mistG)"/>
    ${forest(655, 40, 85, 16, '#262640')}
    ${forest(745, 85, 160, 30, '#1b1e30')}
    <rect class="mist m2" x="-200" y="700" width="${W + 400}" height="110" fill="url(#mistG)"/>
    ${forest(905, 190, 330, 64, '#10141d')}
  </svg>`;
  host.innerHTML = svg;
})();
