/* Original artwork drawn in code: jungle temple backdrop and treasure chest. */
'use strict';
BA.art = (() => {
  const leaf = (x, y, r, s, fill) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0C30-28 85-30 130 0C85 30 30 28 0 0Z" fill="${fill}"/>`;
  const fan = (x, y, from, to, n, s, fill) => Array.from({ length: n }, (_, i) => leaf(x, y, from + (to - from) * i / (n - 1), s * (i % 2 ? 0.78 : 1), fill)).join('');
  const vine = (x, len, sway) => {
    let out = `<path d="M${x} -20 Q${x + sway} ${len / 2} ${x + sway / 3} ${len}" stroke="#14452c" stroke-width="5" fill="none"/>`;
    for (let i = 1; i < 9; i++) {
      const t = i / 9, px = x + 2 * (1 - t) * t * sway + t * t * sway / 3, py = -20 + t * (len + 20);
      out += leaf(px, py, i % 2 ? 35 : 145, 0.24, i % 3 ? '#1f6b40' : '#2b8450');
    }
    return out;
  };
  const step = (y, w, h, fill) => `<rect x="${800 - w / 2}" y="${y}" width="${w}" height="${h}" fill="${fill}"/><rect x="${800 - w / 2 - 14}" y="${y}" width="${w + 28}" height="12" fill="#46574c"/>`;
  const bricks = (y, w) => Array.from({ length: Math.floor(w / 62) }, (_, i) => `<path d="M${800 - w / 2 + 40 + i * 62} ${y + 18}v24" stroke="#14201a" stroke-width="3"/>`).join('');

  const scene = () => `<svg class="scene-svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="ba-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#03100c"/><stop offset=".55" stop-color="#0d3a2a"/><stop offset="1" stop-color="#06140f"/></linearGradient>
      <radialGradient id="ba-glow"><stop offset="0" stop-color="#ffd97a" stop-opacity=".85"/><stop offset="1" stop-color="#ffd97a" stop-opacity="0"/></radialGradient>
      <linearGradient id="ba-ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cdeec2" stop-opacity=".2"/><stop offset="1" stop-color="#cdeec2" stop-opacity="0"/></linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#ba-sky)"/>
    <path d="M620 0h120L560 900H250zM900 0h90l330 900h-190z" fill="url(#ba-ray)"/>
    <path d="M0 520Q120 380 240 470Q330 330 470 460Q560 380 660 470L940 470Q1040 340 1150 450Q1290 320 1390 460Q1500 380 1600 470V900H0Z" fill="#0a241a"/>
    ${step(700, 940, 200, '#1d2b23')}${bricks(712, 940)}${step(590, 700, 110, '#24342a')}${bricks(600, 700)}${step(480, 500, 110, '#2b3d31')}${bricks(490, 500)}${step(370, 320, 110, '#324638')}
    <path d="M690 370V300L800 240L910 300V370Z" fill="#2b3d31"/><path d="M668 304L800 226L932 304" stroke="#46574c" stroke-width="14" fill="none"/>
    <ellipse cx="800" cy="790" rx="300" ry="190" fill="url(#ba-glow)" class="pulse"/>
    <path d="M720 900V690Q800 610 880 690V900Z" fill="#0b120e"/><path d="M742 900V702Q800 648 858 702V900Z" fill="url(#ba-glow)"/>
    <g fill="#26372d"><rect x="240" y="430" width="90" height="470"/><rect x="1270" y="430" width="90" height="470"/></g>
    <g fill="#46574c"><rect x="222" y="410" width="126" height="34"/><rect x="1252" y="410" width="126" height="34"/><rect x="250" y="560" width="70" height="14"/><rect x="1280" y="560" width="70" height="14"/></g>
    <path d="M800 292l22 26-22 26-22-26z" fill="#d9a441"/>
    ${vine(150, 520, 60)}${vine(330, 340, -40)}${vine(1210, 300, 50)}${vine(1440, 560, -70)}${vine(520, 190, 30)}${vine(1060, 170, -30)}
    <g class="sway">${fan(-20, -10, 0, 90, 8, 2.3, '#0c3522')}${fan(-30, 900, -85, -5, 8, 2.6, '#082418')}</g>
    <g class="sway late">${fan(1620, -10, 90, 180, 8, 2.3, '#0c3522')}${fan(1630, 900, 185, 265, 8, 2.6, '#082418')}</g>
    ${fan(40, 930, -110, -30, 6, 1.9, '#05170f')}${fan(1560, 930, 210, 290, 6, 1.9, '#05170f')}
  </svg>`;

  const backdrop = () => {
    const flies = Array.from({ length: 14 }, (_, i) => `<i style="left:${(i * 67 + 9) % 97}%;top:${(i * 41 + 23) % 83 + 8}%;animation-delay:-${i * 1.3}s;animation-duration:${9 + i % 5}s"></i>`).join('');
    return `<div class="backdrop">${scene()}<div class="mist"></div><div class="mist two"></div><div class="flies">${flies}</div></div>`;
  };

  const chest = () => `<svg class="chest" viewBox="0 0 240 200" role="img" aria-label="Treasure chest">
    <ellipse cx="120" cy="178" rx="100" ry="12" fill="#000" opacity=".4"/>
    <g class="chest-light"><path d="M50 98L-6 4L60 40L78-14L112 50L140-18L162 46L226 0L190 98Z" fill="#ffe08a" opacity=".55"/><ellipse cx="120" cy="96" rx="78" ry="20" fill="#fff3bd"/></g>
    <g class="chest-lid">
      <path d="M38 96V78Q40 42 120 40Q200 42 202 78V96Z" fill="#6b4320" stroke="#2b1a0b" stroke-width="3"/>
      <path d="M62 96V51h16v45zM162 96V51h16v45z" fill="#d9a441"/><rect x="36" y="86" width="168" height="12" rx="3" fill="#d9a441"/>
    </g>
    <rect x="42" y="98" width="156" height="76" rx="6" fill="#5a3819" stroke="#2b1a0b" stroke-width="3"/>
    <path d="M46 124h148M46 148h148" stroke="#3d2510" stroke-width="3"/>
    <path d="M62 98h16v76H62zM162 98h16v76h-16z" fill="#c99335"/><rect x="42" y="98" width="156" height="9" fill="#e9bd5a"/>
    <g class="chest-lock"><rect x="103" y="92" width="34" height="38" rx="6" fill="#f1d58a" stroke="#8a611d" stroke-width="3"/><circle cx="120" cy="107" r="5" fill="#3d2510"/><path d="M117 108h6l2 13h-10z" fill="#3d2510"/></g>
  </svg>`;

  return { backdrop, chest };
})();
