"use client";

/**
 * Day mode scenery (CSS shows it only outside dark mode): a painted park landscape behind the page.
 * Built like a painting rather than clip art: a deep sunlit sky, soft textured clouds, hazy far ridges
 * (atmospheric perspective), tree masses lit from the sun's side, a lake catching the sky, a meadow
 * with real grass blades in front, light rays and a fine paper grain. SVG filters (turbulence +
 * displacement) give clouds and foliage natural, irregular edges. Decorative only (aria-hidden, no
 * pointer events); only clouds, rays and birds move, via transform/opacity.
 */

/** Small seeded random so the scene is the same on every render. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Clump = { cx: number; base: number; w: number; h: number; seed: number; shade: string; mid: string; lit: string; trunk?: boolean };

/** A tree mass: a dark body, a mid layer, then sunlit highlights toward the upper right (the sun's side). */
function TreeMass({ cx, base, w, h, seed, shade, mid, lit, trunk = true }: Clump) {
  const r = rng(seed);
  const unit = Math.min(w, h);
  const inCrown = (n: number, size: [number, number]) => Array.from({ length: n }, () => {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    return { x: cx + Math.cos(a) * d * w * 0.5, y: base - h * 0.56 + Math.sin(a) * d * h * 0.42, s: (size[0] + r() * size[1]) * unit };
  });
  const body = inCrown(46, [0.09, 0.12]);
  const leaves = inCrown(Math.round(120 + w * 0.5), [0.018, 0.03]);
  /* light comes from the upper right: how sunlit a point of the crown is, 0..1 */
  const light = (x: number, y: number) => Math.max(0, Math.min(1, 0.5 + ((x - cx) / w) * 0.9 - ((y - (base - h * 0.56)) / h) * 1.1));
  return (
    <g>
      {trunk ? <path d={`M${cx - w * 0.035} ${base} C${cx - w * 0.02} ${base - h * 0.2} ${cx - w * 0.03} ${base - h * 0.35} ${cx - w * 0.01} ${base - h * 0.45} L${cx + w * 0.015} ${base - h * 0.45} C${cx + w * 0.02} ${base - h * 0.3} ${cx + w * 0.015} ${base - h * 0.15} ${cx + w * 0.04} ${base} Z`} fill="#3a2f22" /> : null}
      <g filter="url(#skp-leaf)">
        {body.map((b, i) => <circle key={`s${i}`} cx={b.x} cy={b.y + b.s * 0.2} r={b.s} fill={shade} />)}
        {body.filter((b) => light(b.x, b.y) > 0.3).map((b, i) => <circle key={`m${i}`} cx={b.x + b.s * 0.15} cy={b.y - b.s * 0.12} r={b.s * 0.72} fill={mid} opacity={0.55 + light(b.x, b.y) * 0.45} />)}
        {leaves.map((b, i) => {
          const l = light(b.x, b.y);
          const fill = l > 0.62 ? lit : l > 0.38 ? mid : shade;
          return <circle key={`l${i}`} cx={b.x} cy={b.y} r={b.s} fill={fill} opacity={0.5 + l * 0.5} />;
        })}
      </g>
      <g filter="url(#skp-fleck)">
        {leaves.filter((b) => light(b.x, b.y) > 0.7).map((b, i) => <circle key={`f${i}`} cx={b.x + 2} cy={b.y - 2} r={b.s * 0.45} fill="#e8f7b0" opacity=".55" />)}
      </g>
    </g>
  );
}

/** Grass blades along the front edge: many thin curved strokes, darker at the root, sunlit at the tips. */
function Grass() {
  const r = rng(11);
  const blades = Array.from({ length: 460 }, () => {
    const x = r() * 1640 - 20;
    const h = 26 + r() * 70 * (x < 380 || x > 1260 ? 1.25 : 0.8);
    const lean = (r() - 0.35) * 26;
    const tone = ["#3f8f2e", "#4fa232", "#62b63a", "#2f7a28", "#78c648"][Math.floor(r() * 5)];
    return { x, h, lean, tone, w: 1.4 + r() * 2.2 };
  });
  return (
    <g>
      {blades.map((b, i) => (
        <path key={i} d={`M${b.x} 1004 Q${b.x + b.lean * 0.3} ${1004 - b.h * 0.6} ${b.x + b.lean} ${1004 - b.h}`} stroke={b.tone} strokeWidth={b.w} strokeLinecap="round" fill="none" />
      ))}
    </g>
  );
}

/** Wildflowers sprinkled through the meadow: tiny soft dots, denser toward the front. */
function Wildflowers() {
  const r = rng(29);
  const tones = ["#fffdf2", "#ffe066", "#ffb3c7", "#ffffff", "#d9c2ff", "#fff3a8"];
  return (
    <g opacity=".95">
      {Array.from({ length: 170 }, (_, i) => {
        const y = 850 + Math.pow(r(), 0.7) * 140;
        const x = r() * 1600;
        const s = 1.2 + ((y - 850) / 140) * 3.2;
        return <circle key={i} cx={x} cy={y} r={s} fill={tones[i % tones.length]} />;
      })}
    </g>
  );
}

/** A soft cumulus: white body over a cool shadow, both run through the cloud filter. */
const Cloud = ({ className }: { className: string }) => (
  <svg className={`sk-pk-cloud ${className}`} viewBox="0 0 520 220">
    <g filter="url(#skp-cloud)">
      <g fill="#b9cfe4" transform="translate(0 16)">
        <ellipse cx="260" cy="140" rx="200" ry="44" /><ellipse cx="190" cy="112" rx="88" ry="62" /><ellipse cx="300" cy="96" rx="104" ry="76" /><ellipse cx="380" cy="128" rx="80" ry="48" />
      </g>
      <g fill="#ffffff">
        <ellipse cx="260" cy="136" rx="196" ry="40" /><ellipse cx="190" cy="108" rx="84" ry="58" /><ellipse cx="300" cy="90" rx="100" ry="72" /><ellipse cx="380" cy="122" rx="76" ry="44" />
      </g>
    </g>
  </svg>
);

const RIDGE_FAR = "M0 560 C110 520 190 470 300 482 C410 494 470 430 590 440 C700 450 760 500 880 476 C1010 450 1080 400 1200 418 C1320 436 1420 470 1600 450 V720 H0 Z";
const RIDGE_MID = "M0 640 C160 600 280 612 420 586 C560 560 660 600 800 596 C960 592 1060 552 1220 566 C1360 578 1480 606 1600 596 V760 H0 Z";
const HILL_NEAR = "M0 720 C200 672 380 700 560 690 C760 678 900 640 1100 660 C1290 680 1440 700 1600 688 V1000 H0 Z";
const MEADOW = "M0 820 C260 790 520 808 800 800 C1080 792 1340 772 1600 790 V1000 H0 Z";

export function DaySky() {
  return (
    <div className="sk-sky-day sk-pk" aria-hidden="true">
      <svg className="sk-pk-scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="skp-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2f8fdd" /><stop offset=".38" stopColor="#6cbcf0" /><stop offset=".62" stopColor="#bfe6fa" /><stop offset=".78" stopColor="#f2f9f2" />
          </linearGradient>
          <radialGradient id="skp-sun" cx="1290" cy="110" r="720" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffffff" /><stop offset=".05" stopColor="#fffbe6" /><stop offset=".14" stopColor="#fff1b0" stopOpacity=".85" />
            <stop offset=".38" stopColor="#ffe9a0" stopOpacity=".28" /><stop offset="1" stopColor="#ffe9a0" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="skp-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8db9d6" /><stop offset="1" stopColor="#cfe6ef" /></linearGradient>
          <linearGradient id="skp-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6fae8c" /><stop offset="1" stopColor="#a9d3a6" /></linearGradient>
          <linearGradient id="skp-near" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3f9a3c" /><stop offset=".6" stopColor="#5db446" /><stop offset="1" stopColor="#86cc58" /></linearGradient>
          <linearGradient id="skp-meadow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7cc84e" /><stop offset=".5" stopColor="#55a83a" /><stop offset="1" stopColor="#2f7a2a" /></linearGradient>
          <radialGradient id="skp-sunlit" cx="1250" cy="700" r="700" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fff6b0" stopOpacity=".5" /><stop offset="1" stopColor="#fff6b0" stopOpacity="0" /></radialGradient>
          <linearGradient id="skp-haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4fbff" stopOpacity="0" /><stop offset=".5" stopColor="#f4fbff" stopOpacity=".75" /><stop offset="1" stopColor="#f4fbff" stopOpacity="0" /></linearGradient>
          <linearGradient id="skp-lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d8f0fb" /><stop offset=".55" stopColor="#7cc2ea" /><stop offset="1" stopColor="#4f9fd0" /></linearGradient>
          <filter id="skp-ridge" x="-5%" y="-20%" width="110%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.006 0.03" numOctaves="4" seed="4" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id="skp-leaf" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="9" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="14" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id="skp-fleck" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.2" numOctaves="2" seed="5" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="8" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <clipPath id="skp-ground"><path d={HILL_NEAR} /></clipPath>
          <filter id="skp-mottle" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.05" numOctaves="4" seed="17" />
            <feColorMatrix values="0 0 0 0 0.12  0 0 0 0 0.35  0 0 0 0 0.1  0 0 0 0.75 -0.28" />
          </filter>
          <filter id="skp-shadow"><feGaussianBlur stdDeviation="8" /></filter>
          <filter id="skp-soft"><feGaussianBlur stdDeviation="1.6" /></filter>
          <filter id="skp-cloud" x="-30%" y="-40%" width="160%" height="180%">
            <feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves="5" seed="7" result="n" />
            <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="b" />
            <feDisplacementMap in="b" in2="n" scale="70" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id="skp-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="2" />
            <feColorMatrix values="0 0 0 0 0.25  0 0 0 0 0.2  0 0 0 0 0.1  0 0 0 0.09 0" />
          </filter>
        </defs>

        {/* sky and the sun's bloom */}
        <rect width="1600" height="1000" fill="url(#skp-sky)" />
        <rect width="1600" height="1000" fill="url(#skp-sun)" />

        {/* far ridges fade into the air */}
        <path d={RIDGE_FAR} fill="url(#skp-far)" opacity=".85" filter="url(#skp-ridge)" />
        <rect y="430" width="1600" height="200" fill="url(#skp-haze)" />
        <g filter="url(#skp-soft)" opacity=".8">
          <TreeMass cx={180} base={600} w={160} h={70} seed={3} shade="#6c9f92" mid="#82b3a1" lit="#a5cdb5" trunk={false} />
          <TreeMass cx={1010} base={580} w={220} h={80} seed={5} shade="#6c9f92" mid="#82b3a1" lit="#a5cdb5" trunk={false} />
          <TreeMass cx={1450} base={605} w={180} h={70} seed={8} shade="#6c9f92" mid="#82b3a1" lit="#a5cdb5" trunk={false} />
        </g>
        <path d={RIDGE_MID} fill="url(#skp-mid)" filter="url(#skp-ridge)" />

        {/* a lake catching the sky, with light on the water */}
        <path d="M520 664 C600 650 780 648 900 656 C990 662 1010 676 940 684 C820 696 620 694 540 684 C490 678 480 670 520 664 Z" fill="url(#skp-lake)" />
        <g stroke="#ffffff" strokeLinecap="round" opacity=".7" className="sk-pk-glint">
          <path d="M600 668 h60 M700 672 h90 M820 666 h50 M650 680 h40 M760 684 h70" strokeWidth="2" />
        </g>

        {/* tree shadows fall away from the sun (to the left) */}
        <g fill="#1f4d26" opacity=".32" filter="url(#skp-shadow)">
          <ellipse cx="290" cy="672" rx="120" ry="9" /><ellipse cx="425" cy="680" rx="72" ry="7" /><ellipse cx="1100" cy="666" rx="140" ry="10" /><ellipse cx="1265" cy="677" rx="86" ry="8" />
        </g>
        {/* mid-distance groves */}
        <TreeMass cx={330} base={668} w={210} h={150} seed={12} shade="#2f6b3a" mid="#3f8a44" lit="#7cbf5a" />
        <TreeMass cx={455} base={676} w={130} h={110} seed={13} shade="#2f6b3a" mid="#468f46" lit="#86c85e" />
        <TreeMass cx={1150} base={660} w={240} h={170} seed={14} shade="#2c6636" mid="#3d8642" lit="#8ccc5e" />
        <TreeMass cx={1300} base={672} w={150} h={120} seed={15} shade="#2f6b3a" mid="#438c45" lit="#8fd062" />

        {/* near hill, sunlit from the right */}
        <path d={HILL_NEAR} fill="url(#skp-near)" />
        <path d={HILL_NEAR} fill="url(#skp-sunlit)" />
        <rect y="640" width="1600" height="360" filter="url(#skp-mottle)" clipPath="url(#skp-ground)" opacity=".8" />
        <path d="M980 1000 C960 940 1060 900 1010 850 C970 810 870 800 900 760 C920 735 990 722 1000 700" stroke="#efe2b8" strokeWidth="22" fill="none" strokeLinecap="round" opacity=".65" filter="url(#skp-soft)" />

        {/* big framing trees, close and slightly soft */}
        <g filter="url(#skp-soft)">
          <TreeMass cx={20} base={900} w={380} h={540} seed={21} shade="#1a4626" mid="#2a6432" lit="#5c9f46" />
          <TreeMass cx={1610} base={880} w={420} h={580} seed={22} shade="#1a4626" mid="#2b6834" lit="#69ad4e" />
        </g>

        {/* meadow, wildflowers and grass up front */}
        <path d={MEADOW} fill="url(#skp-meadow)" />
        <rect y="780" width="1600" height="220" filter="url(#skp-mottle)" opacity=".55" />
        <Wildflowers />
        <Grass />

        {/* paper grain so it reads as painted, not flat */}
        <rect width="1600" height="1000" filter="url(#skp-grain)" opacity=".9" />
      </svg>

      {/* sun rays fall through the air */}
      <i className="sk-pk-ray r1" /><i className="sk-pk-ray r2" /><i className="sk-pk-ray r3" />

      <Cloud className="c1" />
      <Cloud className="c2" />
      <Cloud className="c3" />

      <svg className="sk-sky-bird b1" viewBox="0 0 28 12"><path d="M1 8 Q7 0 14 7 Q21 0 27 8" /></svg>
      <svg className="sk-sky-bird b2" viewBox="0 0 28 12"><path d="M1 8 Q7 0 14 7 Q21 0 27 8" /></svg>
    </div>
  );
}
