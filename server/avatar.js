// Generates friendly illustrated avatar portraits as SVG data URIs,
// so the demo has "family photos" without shipping any image files.
const SKIN = ['#f1c7a3', '#e0ac7e', '#c68c5b', '#a86f45', '#f5d3b8'];
const HAIR = ['#2b1d16', '#4a2f20', '#7b4a2a', '#c9c9c9', '#1f1f2e', '#8b5a2b'];
const BG = ['#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff', '#fdffb6', '#a0c4ff', '#ffadad'];

function hash(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

export function avatarSvg(name, opts = {}) {
  const h = hash(name);
  const skin = SKIN[h % SKIN.length];
  const hair = opts.grey ? '#d9d9d9' : HAIR[(h >> 3) % HAIR.length];
  const bg = BG[(h >> 5) % BG.length];
  // Hairstyle: 0 short, 1 long, 2 bun. Gender (if given) picks short vs long/bun; otherwise the name decides.
  const style = opts.style ?? (opts.gender === 'male' ? 0 : opts.gender === 'female' ? 1 + ((h >> 7) % 2) : (h >> 7) % 3);
  const shirt = ['#ef476f', '#06d6a0', '#118ab2', '#ffd166', '#8338ec', '#fb5607'][(h >> 9) % 6];
  const glasses = opts.glasses ?? ((h >> 11) % 3 === 0);
  const hairBack = style === 1 ? `<path d="M52 92 Q50 40 100 38 Q150 40 148 92 L150 150 Q100 160 50 150Z" fill="${hair}"/>` : '';
  const hairTop = style === 2
    ? `<circle cx="100" cy="36" r="16" fill="${hair}"/><path d="M58 88 Q60 48 100 46 Q140 48 142 88 Q130 66 100 64 Q70 66 58 88Z" fill="${hair}"/>`
    : `<path d="M56 90 Q56 44 100 44 Q144 44 144 90 Q134 64 100 62 Q66 64 56 90Z" fill="${hair}"/>`;
  const specs = glasses ? `<g fill="none" stroke="#333" stroke-width="3"><circle cx="82" cy="96" r="11"/><circle cx="118" cy="96" r="11"/><path d="M93 96h14"/></g>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
<rect width="200" height="200" fill="${bg}"/>
<circle cx="40" cy="40" r="60" fill="#fff" opacity=".25"/>
${hairBack}
<path d="M40 200 Q42 150 100 146 Q158 150 160 200Z" fill="${shirt}"/>
<rect x="88" y="128" width="24" height="24" rx="8" fill="${skin}"/>
<ellipse cx="100" cy="96" rx="42" ry="46" fill="${skin}"/>
${hairTop}
<circle cx="82" cy="98" r="4.5" fill="#2d2d2d"/><circle cx="118" cy="98" r="4.5" fill="#2d2d2d"/>
<circle cx="72" cy="114" r="7" fill="#ff8fa3" opacity=".45"/><circle cx="128" cy="114" r="7" fill="#ff8fa3" opacity=".45"/>
<path d="M86 118 Q100 130 114 118" stroke="#7a3b2e" stroke-width="4" fill="none" stroke-linecap="round"/>
${specs}
</svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
