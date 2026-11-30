"use client";

/**
 * Day mode scenery (CSS shows it only outside dark mode): a park behind the page — sun, drifting
 * clouds, rolling hills with a path, pines and oaks that sway, a bench and lamp, falling leaves,
 * birds and a butterfly; plus a misty far ridge, far tree line, pond, fence, meadow flowers, a kite, a
 * picnic blanket and pollen drifting up through the sunlight. Decorative only (aria-hidden, no pointer events); animates transform/opacity.
 */

function Pine({ x, h, tone, delay }: { x: number; h: number; tone: string; delay: number }) {
  const w = h * 0.5;
  return (
    <g transform={`translate(${x} ${300 - h})`}>
      <g className="sk-sky-tree" style={{ animationDelay: `${delay}s` }}>
      <rect x={w / 2 - 4} y={h - 18} width="8" height="18" fill="#6b4a2f" />
      <path d={`M${w / 2} 0 L${w} ${h * 0.5} H0 Z`} fill={tone} />
      <path d={`M${w / 2} ${h * 0.22} L${w * 1.05} ${h * 0.78} H${-w * 0.05} Z`} fill={tone} opacity=".92" />
      </g>
    </g>
  );
}

function Oak({ x, r, tone, delay }: { x: number; r: number; tone: string; delay: number }) {
  return (
    <g transform={`translate(${x} ${300 - r * 2.3})`}>
      <g className="sk-sky-tree" style={{ animationDelay: `${delay}s` }}>
      <rect x={r - 5} y={r * 1.3} width="10" height={r * 1.0} rx="3" fill="#6b4a2f" />
      <circle cx={r} cy={r} r={r} fill={tone} />
      <circle cx={r * 0.55} cy={r * 1.2} r={r * 0.62} fill={tone} opacity=".9" />
      <circle cx={r * 1.5} cy={r * 1.15} r={r * 0.6} fill={tone} opacity=".9" />
      <circle cx={r * 0.8} cy={r * 0.55} r={r * 0.4} fill="#ffffff" opacity=".12" />
      </g>
    </g>
  );
}


/* scattered meadow flowers on the front hill (fixed spots so it never jumps between renders) */
const FLOWERS: Array<[number, number, string]> = [
  [70, 300, "#fff"], [150, 292, "#ffe08a"], [236, 298, "#ffc7d6"], [318, 290, "#fff"], [402, 296, "#ffe08a"],
  [520, 302, "#c9b8ff"], [610, 294, "#fff"], [700, 300, "#ffc7d6"], [790, 292, "#ffe08a"], [880, 298, "#fff"],
  [1170, 294, "#ffc7d6"], [1250, 300, "#fff"], [1330, 292, "#ffe08a"], [1400, 298, "#c9b8ff"], [1120, 304, "#fff"],
];
const Flower = ({ x, y, c }: { x: number; y: number; c: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0 0 V10" stroke="#4f8f4f" strokeWidth="1.4" />
    <circle cx="-2.6" cy="-1" r="2.6" fill={c} /><circle cx="2.6" cy="-1" r="2.6" fill={c} />
    <circle cx="0" cy="-3.6" r="2.6" fill={c} /><circle cx="0" cy="1.6" r="2.6" fill={c} />
    <circle cx="0" cy="-1" r="1.6" fill="#f2b630" />
  </g>
);
/* far tree line: little round crowns along the second ridge */
const FAR_TREES = [60, 96, 128, 300, 334, 372, 410, 690, 726, 760, 1000, 1034, 1290, 1326, 1362, 1398];
const farY = (x: number) => 150 + 24 * Math.sin((x / 1440) * Math.PI * 3.1) + 10;

const Cloud = ({ className }: { className: string }) => (
  <svg className={`sk-sky-cloud ${className}`} viewBox="0 0 200 70">
    <path d="M20 58 C4 58 2 36 22 34 C22 14 52 8 62 24 C72 8 106 10 110 30 C128 20 152 30 148 46 C168 44 182 56 170 62 C150 62 40 62 20 58 Z" />
  </svg>
);

export function DaySky() {
  return (
    <div className="sk-sky-day" aria-hidden="true">
      <div className="sk-sky-sun" />
      <i className="sk-sky-shaft" />
      <i className="sk-sky-shaft is-2" />
      <Cloud className="c1" />
      <Cloud className="c2" />
      <Cloud className="c3" />
      <Cloud className="c4" />
      <i className="sk-sky-haze" />

      <svg className="sk-sky-hills" viewBox="0 0 1440 320" preserveAspectRatio="none">
        {/* far misty ridge, then the meadow hills */}
        <path d="M0 96 C120 60 220 74 330 50 C450 26 560 70 680 58 C820 44 900 16 1040 30 C1180 44 1280 70 1440 52 V320 H0 Z" fill="#c9dfe6" opacity=".7" />
        <path d="M0 140 C180 70 340 110 520 90 C720 66 900 130 1100 96 C1260 70 1360 100 1440 84 V320 H0 Z" fill="#c4dfae" opacity=".9" />
        <g className="sk-sky-fartrees">
          {FAR_TREES.map((x, i) => (
            <g key={x} transform={`translate(${x} ${farY(x) - 40})`}>
              <rect x="-1.5" y="10" width="3" height="10" fill="#6f8f6a" />
              <ellipse cx="0" cy="6" rx={i % 3 === 0 ? 11 : 8} ry={i % 3 === 0 ? 13 : 10} fill={i % 2 ? "#8dbb83" : "#7cae78"} />
            </g>
          ))}
        </g>
        <path d="M0 190 C220 130 420 200 640 160 C860 118 1060 190 1240 150 C1330 132 1400 150 1440 140 V320 H0 Z" fill="#a3cf8e" />
        {/* a pond catching the light */}
        <ellipse cx="330" cy="214" rx="120" ry="15" fill="#a9d8ea" />
        <ellipse cx="330" cy="211" rx="104" ry="9" fill="#cdeaf4" />
        <path className="sk-sky-ripple" d="M262 213 h34 M318 216 h46 M380 211 h22" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        {/* lily pads and reeds at the water's edge */}
        <g fill="#6fae63"><ellipse cx="404" cy="216" rx="9" ry="2.6" /><ellipse cx="420" cy="213" rx="6" ry="2" /><ellipse cx="252" cy="210" rx="7" ry="2.2" /></g>
        <g stroke="#5b8f4f" strokeWidth="2" strokeLinecap="round" fill="none"><path d="M216 216 q-2 -12 2 -20 M222 217 q0 -14 4 -18 M440 215 q2 -12 -1 -18" /></g>
        <g fill="#8a5a36"><ellipse cx="218" cy="196" rx="1.6" ry="4" /><ellipse cx="439" cy="197" rx="1.6" ry="4" /></g>
        <path d="M0 250 C240 200 460 270 720 232 C980 196 1200 268 1440 222 V320 H0 Z" fill="#86bf74" />
        <path d="M0 300 C300 262 620 310 940 282 C1160 262 1320 288 1440 276 V320 H0 Z" fill="#6fae63" />
        <path className="sk-sky-path" d="M1030 320 C1010 290 1090 276 1060 252 C1030 228 930 236 960 206 C984 184 1060 190 1040 168" />
        {/* a short split-rail fence along the path */}
        <g className="sk-sky-fence" stroke="#a07a52" strokeWidth="3" strokeLinecap="round">
          <path d="M1100 300 V276 M1140 296 V272 M1180 292 V268 M1220 290 V266" />
          <path d="M1100 283 L1220 273 M1100 293 L1220 283" strokeWidth="2.4" />
        </g>
        <g className="sk-sky-flowers">{FLOWERS.map(([x, y, c]) => <Flower key={x} x={x} y={y} c={c} />)}</g>
      </svg>

      <svg className="sk-sky-trees sk-sky-trees-l" viewBox="0 0 380 300">
        <Pine x={4} h={250} tone="#2f7d4b" delay={0} />
        <Oak x={92} r={52} tone="#4aa35f" delay={1.2} />
        <Pine x={196} h={190} tone="#3f9a5c" delay={2.4} />
        <Oak x={268} r={36} tone="#5fb36b" delay={0.6} />
      </svg>
      <svg className="sk-sky-trees sk-sky-trees-r" viewBox="0 0 380 300">
        <Oak x={10} r={40} tone="#5fb36b" delay={1.8} />
        <Pine x={92} h={220} tone="#2f7d4b" delay={0.4} />
        <Oak x={176} r={58} tone="#4aa35f" delay={2.2} />
        <Pine x={296} h={260} tone="#1f6a45" delay={1} />
      </svg>

      <svg className="sk-sky-bench" viewBox="0 0 150 80">
        <path d="M118 78 V30 q0 -10 8 -10" stroke="#3b4a44" strokeWidth="3" fill="none" />
        <circle cx="128" cy="16" r="7" fill="#fff6c8" stroke="#3b4a44" strokeWidth="2" />
        <rect x="14" y="40" width="70" height="6" rx="2" fill="#a9733f" />
        <rect x="14" y="52" width="70" height="6" rx="2" fill="#8d5f33" />
        <rect x="14" y="26" width="70" height="6" rx="2" fill="#a9733f" />
        <rect x="18" y="26" width="5" height="52" rx="2" fill="#4a3a2a" />
        <rect x="74" y="26" width="5" height="52" rx="2" fill="#4a3a2a" />
      </svg>

      <svg className="sk-sky-bird b1" viewBox="0 0 28 12"><path d="M1 8 Q7 0 14 7 Q21 0 27 8" /></svg>
      <svg className="sk-sky-bird b2" viewBox="0 0 28 12"><path d="M1 8 Q7 0 14 7 Q21 0 27 8" /></svg>
      <svg className="sk-sky-bird b3" viewBox="0 0 28 12"><path d="M1 8 Q7 0 14 7 Q21 0 27 8" /></svg>
      <svg className="sk-sky-bird b4" viewBox="0 0 28 12"><path d="M1 8 Q7 0 14 7 Q21 0 27 8" /></svg>

      <svg className="sk-sky-butterfly" viewBox="0 0 30 24">
        <g className="sk-sky-wing"><path d="M15 12 C6 0 0 6 4 13 C6 17 12 16 15 12 Z" fill="#ffb347" /><path d="M15 12 C24 0 30 6 26 13 C24 17 18 16 15 12 Z" fill="#ff9d6b" /></g>
        <rect x="14.3" y="6" width="1.4" height="14" rx=".7" fill="#4a3a2a" />
      </svg>


      <svg className="sk-sky-duck d1" viewBox="0 0 30 18"><path d="M3 12 Q4 6 13 8 Q15 2 20 3 Q24 4 23 8 L28 9 L23 10 Q22 15 14 15 Q5 16 3 12 Z" fill="#fffaf0" stroke="#8a7a5a" strokeWidth=".8" /><circle cx="20.5" cy="5.5" r=".9" fill="#2b2a24" /></svg>
      <svg className="sk-sky-duck d2" viewBox="0 0 30 18"><path d="M3 12 Q4 6 13 8 Q15 2 20 3 Q24 4 23 8 L28 9 L23 10 Q22 15 14 15 Q5 16 3 12 Z" fill="#c99a5b" stroke="#7a5a36" strokeWidth=".8" /><path d="M15 3.6 Q20 1 23 6" stroke="#3f8a5a" strokeWidth="2.4" fill="none" /><circle cx="20.5" cy="5.5" r=".9" fill="#2b2a24" /></svg>

      <svg className="sk-sky-kite" viewBox="0 0 120 190">
        <path className="sk-sky-kite-tail" d="M60 92 C48 112 74 128 58 148 C44 166 70 176 60 188" fill="none" stroke="#e98a6a" strokeWidth="2" strokeLinecap="round" />
        <path d="M60 2 L98 46 L60 92 L22 46 Z" fill="#ffd36e" />
        <path d="M60 2 L98 46 L60 46 Z" fill="#ff9f7a" />
        <path d="M60 46 L22 46 L60 92 Z" fill="#8fd0e8" />
        <path d="M60 2 V92 M22 46 H98" stroke="#ffffffaa" strokeWidth="1.5" />
      </svg>

      <svg className="sk-sky-picnic" viewBox="0 0 120 50">
        <path d="M8 36 L70 26 L112 38 L46 50 Z" fill="#f6d9d2" />
        <path d="M24 33.5 L86 23.6 M39 31 L101 21 M27 40 L91 30.5 M18 44 L60 39" stroke="#e58f84" strokeWidth="3" opacity=".55" />
        <rect x="56" y="14" width="26" height="16" rx="3" fill="#c48a4e" />
        <path d="M60 14 C62 2 76 2 78 14" fill="none" stroke="#8d5f33" strokeWidth="2.4" />
      </svg>

      <i className="sk-sky-mote m1" /><i className="sk-sky-mote m2" /><i className="sk-sky-mote m3" /><i className="sk-sky-mote m4" /><i className="sk-sky-mote m5" /><i className="sk-sky-mote m6" /><i className="sk-sky-mote m7" />

      <i className="sk-sky-leaf l1" /><i className="sk-sky-leaf l2" /><i className="sk-sky-leaf l3" /><i className="sk-sky-leaf l4" /><i className="sk-sky-leaf l5" /><i className="sk-sky-leaf l6" />
    </div>
  );
}
