/**
 * Map › 2027, made personal (Randy, Dec 25): his birth chart (Dec 27, 2000, 1:24 PM, Towson MD) laid over the year.
 * Natal positions come from his natal-chart repo (data/chart.json, Swiss Ephemeris) and match a separate PyEphem
 * check to the hundredth of a degree. Tropical zodiac, Placidus houses (his chart site's main system).
 * Transit windows and exact dates: scripts/year2027/transits.py. Everything here is Eastern time.
 *
 * Planning rows mix his own goals (summer body, trips, job search, a move to Denver or Chicago) with published
 * seasonal data: Google Flights booking windows, LinkedIn job-posting seasons (via Fortune, Sep 2026) and
 * Apartment List's rent seasonality study.
 */
import { ECLIPSE_HOUSES, HOUSE_WINDOWS, LUNATION_HOUSES, RETRO_HOUSES, type Contact } from "./year2027MeSky";

export const NATAL: Record<string, number> = {
  Sun: 276.3178, Moon: 298.5139, Mercury: 277.4491, Venus: 322.2554, Mars: 212.454, Jupiter: 62.5561, Saturn: 54.7883,
  Uranus: 318.4488, Neptune: 305.1804, Pluto: 253.616, "North Node": 105.4679, Ascendant: 41.2719, Midheaven: 294.0476,
};
const CUSPS = [41.2719, 70.4768, 92.6437, 114.0476, 139.2628, 174.1971, 221.2719, 250.4768, 272.6437, 294.0476, 319.2628, 354.1971];
const SIGN = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];

/** What each house covers, in his life's terms. */
export const HOUSE_TOPIC = [
  "",
  "you, your body and how you come across",
  "your own money, what you value and your self-worth",
  "talking, writing, short trips and siblings (Riley)",
  "home, family and where you live",
  "creativity, music, romance and fun",
  "daily work, health habits and your dog",
  "partners and one-on-one relationships",
  "shared money, debt and deep change",
  "travel, learning and the big picture",
  "career, reputation and where you're headed",
  "friends, community and your network",
  "rest, time alone and quiet healing",
];
const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];
export const houseName = (h: number) => `your ${ORD[h]} house`;

export function houseOf(lon: number): number {
  for (let i = 0; i < 12; i++) {
    const a = CUSPS[i];
    const b = CUSPS[(i + 1) % 12];
    if ((((lon - a) % 360) + 360) % 360 < (((b - a) % 360) + 360) % 360) return i + 1;
  }
  return 1;
}
export function degText(lon: number): string {
  const s = Math.floor(lon / 30);
  const d = lon - s * 30;
  let deg = Math.floor(d);
  let min = Math.round((d - deg) * 60);
  if (min === 60) { deg += 1; min = 0; }
  return `${deg}°${String(min).padStart(2, "0")}′ ${SIGN[s]}`;
}
/** "Natal Venus (22°15′ Aquarius, your 11th house)" */
export function natalText(name: string): string {
  const lon = NATAL[name];
  const label = name === "Ascendant" ? "Your rising sign (Ascendant)" : name === "Midheaven" ? "Your Midheaven (career point)" : name === "North Node" ? "Your North Node" : `Your natal ${name}`;
  return `${label}, ${degText(lon)}${name === "Ascendant" || name === "Midheaven" ? "" : `, ${ORD[houseOf(lon)]} house`}`;
}

/** Which of his houses a sign covers: "your 12th house, then your 1st from 11°". */
export function signHouses(sign: number): string {
  const parts: Array<[number, number]> = [];
  for (let x = 0; x < 30; x++) {
    const h = houseOf(sign * 30 + x + 0.5);
    if (!parts.length || parts[parts.length - 1][1] !== h) parts.push([x, h]);
  }
  return parts.map(([x, h], i) => (i === 0 ? houseName(h) : `then your ${ORD[h]} from ${x}°`)).join(", ");
}
export function signHouseList(sign: number): number[] {
  const out: number[] = [];
  for (let x = 0; x < 30; x++) {
    const h = houseOf(sign * 30 + x + 0.5);
    if (!out.includes(h)) out.push(h);
  }
  return out;
}

const contactText = (c: Contact[]) =>
  c.map(([p, how, orb]) => `${how === "on" ? "lands on" : how === "opposite" ? "opposes" : "squares"} your ${p === "Ascendant" ? "rising sign" : p === "Midheaven" ? "Midheaven" : `natal ${p}`} (${orb}° away)`).join(" and ");

/** The "For you" line on a new or full moon. */
export function lunationYou(at: string, kind: "new" | "full"): string | undefined {
  const m = LUNATION_HOUSES[at];
  if (!m) return undefined;
  if (at.startsWith("2027-12-27")) return "A new moon on your birthday, right on top of your Sun. About as clean a fresh start as a year gives: set the intention for 27 that night.";
  const base = kind === "new"
    ? `Falls in ${houseName(m.house)}: ${HOUSE_TOPIC[m.house]}. A good few days to start something there.`
    : `Lights up ${houseName(m.house)}: ${HOUSE_TOPIC[m.house]}. Something there comes to a head or into view.`;
  return m.contacts.length ? `${base} It ${contactText(m.contacts)}, so expect it to feel personal.` : base;
}

const ECLIPSE_NOTE: Record<string, string> = {
  "2027-02-06": "Right on your natal Uranus in your career house. Expect a sudden turn in work or direction: an offer, a change of plan, or a push to do things your own way. Notice what opens up in the two weeks after; don't force it.",
  "2027-02-20": "In your 5th house (creativity, romance, fun), squaring your natal Jupiter. Something you've been building for fun or for love shows its results; let go of what's run its course.",
  "2027-07-18": "On your Midheaven and natal Moon: the most personal eclipse of your year. A career chapter or a public role reaches a turning point, and you'll feel it emotionally. Watch what ends or wraps up around this date and the months after.",
  "2027-08-02": "In your 4th house (home and family), squaring your rising sign. A new start at home: where you live, who you live with, or how you show up for family. A strong marker for the move question.",
  "2027-08-17": "On your natal Venus in your 11th house, squaring your natal Saturn. Friendships, love and money values get a reality check; real connections show themselves and thin ones fade.",
};
export function eclipseYou(at: string): string | undefined {
  const note = ECLIPSE_NOTE[at.slice(0, 10)];
  const m = ECLIPSE_HOUSES[at];
  return note || (m ? `Falls in ${houseName(m.house)}: ${HOUSE_TOPIC[m.house]}.` : undefined);
}

const RETRO_NOTE: Record<string, string> = {
  Mercury: "Good for redoing, reviewing and reconnecting there; double-check plans, messages and anything you sign.",
  Mars: "Your drive turns inward here: rework rather than start fresh, and keep your temper slow.",
  Jupiter: "Growth here slows down to let you take stock before the next push.",
  Saturn: "Time to fix the foundations here rather than add more weight.",
  Uranus: "Changes here happen inside you first, then show later.",
  Neptune: "The fog lifts a little here; you see more clearly what was wishful thinking.",
  Pluto: "Deep change here works under the surface; let it.",
};
export function retroYou(start: string, planet: string): string | undefined {
  const m = RETRO_HOUSES[start];
  if (!m) return undefined;
  const where = m.houses.map((h) => `${houseName(h)} (${HOUSE_TOPIC[h]})`).join(" and ");
  const on = m.on.length ? ` It crosses your natal ${m.on.join(" and ")}.` : "";
  const asp = m.aspects.length ? ` It also ${m.aspects.map(([p, w]) => `${w === "opposite" ? "opposes" : "squares"} your ${p === "Midheaven" ? "Midheaven" : `natal ${p}`}`).join(", ")}.` : "";
  return `In ${where}.${on}${asp} ${RETRO_NOTE[planet] || ""}`.trim();
}

/* ---------- Big transits to his chart ---------- */

export type Transit = {
  id: string;
  title: string;
  windows: Array<[start: string, end: string]>;
  exact: string[];
  tone: "easy" | "hard" | "big";
  where: string;
  means: string;
  look: string;
};
export const TRANSITS: Transit[] = [
  {
    id: "ura-jup", title: "Uranus on your Jupiter", windows: [["2026-11-22", "2027-04-28"]], exact: ["2026-12-24", "2027-03-25"], tone: "big",
    where: "Your 1st house, on your natal Jupiter (2°33′ Gemini)",
    means: "Luck shows up sideways: sudden openings, lucky breaks and a strong pull toward freedom. It happens about once in 84 years.",
    look: "Say yes to the unexpected offer or idea, especially around Mar 25. Good timing for a bold move like a new city or a new kind of work.",
  },
  {
    id: "jup-sat-1", title: "Jupiter square your Saturn", windows: [["2026-12-25", "2027-02-06"], ["2027-06-18", "2027-07-10"]], exact: ["2027-01-19", "2027-06-28"], tone: "hard",
    where: "From your 5th house to your natal Saturn in your 1st",
    means: "Wanting more runs into what you can actually carry. Growth asks for structure.",
    look: "Don't overcommit around Jan 19 and Jun 28. Trim one obligation before taking on a new one.",
  },
  {
    id: "nn-ven", title: "North Node on your Venus", windows: [["2026-12-15", "2027-02-10"]], exact: ["2027-01-11"], tone: "big",
    where: "Your 11th house, on your natal Venus (22°15′ Aquarius)",
    means: "People and connections that feel fated: a friend, a community or a relationship that points the way forward.",
    look: "Show up to the group, the event or the invite in January. The right people are part of the path this year.",
  },
  {
    id: "plu-nep", title: "Pluto on your Neptune", windows: [["2026-12-26", "2027-03-02"], ["2027-07-20", "2028-01-09"]], exact: ["2027-01-27", "2027-09-03", "2027-11-30"], tone: "big",
    where: "Your 10th house, on your natal Neptune (5°11′ Aquarius)",
    means: "Your dreams about work and purpose get rebuilt from the ground up. Your whole age group feels this one, but it lands in your career house.",
    look: "Let go of the version of the dream that no longer fits, and keep the part that still pulls at you, like music.",
  },
  {
    id: "jup-ven", title: "Jupiter opposite your Venus", windows: [["2027-01-25", "2027-02-25"], ["2027-05-31", "2027-06-26"]], exact: ["2027-02-09", "2027-06-13"], tone: "easy",
    where: "From your 5th house to your natal Venus in your 11th",
    means: "More of everything good: dates, friends, fun, treats. Also more spending.",
    look: "Great for socializing and romance around Feb 9 and Jun 13 (right in Pride Month). Set a fun budget first.",
  },
  {
    id: "jup-ura", title: "Jupiter opposite your Uranus", windows: [["2027-02-24", "2027-06-02"]], exact: ["2027-03-13", "2027-05-14"], tone: "hard",
    where: "From your 4th house (home) to your natal Uranus in your 10th (career)",
    means: "Restless for change at home and at work. The urge to break out of what's been boxing you in peaks.",
    look: "Channel it into a plan, not a sudden exit. Mar 13 and May 14 are strong dates to make a decision about where you live.",
  },
  {
    id: "sat-plu", title: "Saturn trine your Pluto", windows: [["2027-02-21", "2027-03-19"]], exact: ["2027-03-05"], tone: "easy",
    where: "From your 12th house to your natal Pluto in your 8th",
    means: "Quiet staying power. Good for steady, private work on debt, credit or long-term change.",
    look: "Pick one hard thing in money or habits and grind on it in early March.",
  },
  {
    id: "sat-node", title: "Saturn square your North Node", windows: [["2027-03-09", "2027-04-02"]], exact: ["2027-03-20"], tone: "hard",
    where: "From your 12th house to your North Node in your 3rd",
    means: "A check-in on whether your daily effort matches where you want your life to go.",
    look: "Around the spring equinox, cut one thing that keeps you busy but not moving.",
  },
  {
    id: "sat-ven", title: "Saturn sextile your Venus", windows: [["2027-05-03", "2027-05-29"], ["2027-10-27", "2028-02-10"]], exact: ["2027-05-15", "2027-11-16"], tone: "easy",
    where: "From your 12th house to your natal Venus in your 11th",
    means: "Relationships and money settle into something real and lasting.",
    look: "Good for committing: to a person, a budget or a friendship you want to keep. Make it official around May 15 or Nov 16.",
  },
  {
    id: "nep-sun", title: "Neptune square your Sun and Mercury", windows: [["2027-04-22", "2027-10-03"]], exact: ["2027-06-04", "2027-08-15"], tone: "hard",
    where: "From your 12th house to your natal Sun and Mercury in your 9th",
    means: "A dreamy, foggy stretch. Who you are and where you're going can feel blurry; inspiration and confusion arrive together.",
    look: "Great for music and art. Read contracts and offers twice, get second opinions, and protect your sleep.",
  },
  {
    id: "sat-mc", title: "Saturn square your Midheaven", windows: [["2027-05-18", "2027-06-18"], ["2027-10-04", "2027-11-12"]], exact: ["2027-05-31", "2027-10-22"], tone: "hard",
    where: "From your 12th house to your Midheaven (24°03′ Capricorn)",
    means: "A pressure test on career. What you've built gets weighed, and slow results can feel heavy.",
    look: "Keep going; the work you do now counts later. Use these weeks to tighten your résumé story and portfolio rather than pile on applications.",
  },
  {
    id: "sat-moon", title: "Saturn presses on your Moon", windows: [["2027-07-09", "2027-09-11"]], exact: [], tone: "hard",
    where: "From your 12th house toward your natal Moon in your 10th",
    means: "Saturn comes within a degree of squaring your Moon and stops just short. Feelings feel heavier; you may want more space.",
    look: "Plan lighter weeks in late July and August, and lean on routines that steady you.",
  },
  {
    id: "jup-half", title: "Jupiter square your Jupiter, sextile your Mars", windows: [["2027-07-29", "2027-08-17"]], exact: ["2027-08-06", "2027-08-07"], tone: "easy",
    where: "Your 5th house, to your natal Jupiter (1st) and Mars (6th)",
    means: "Your half-way point in Jupiter's 12-year cycle, plus a burst of energy. Growth checks in with you.",
    look: "Good for a fresh push on fitness or a creative project in early August.",
  },
  {
    id: "jup-sun", title: "Jupiter trine your Sun and Mercury", windows: [["2027-08-16", "2027-09-09"]], exact: ["2027-08-24", "2027-08-30"], tone: "easy",
    where: "From your 5th house to your natal Sun and Mercury in your 9th",
    means: "Confidence and luck line up. You come across well and people listen.",
    look: "One of your best windows of the year to pitch, interview and apply. It lines up with the fall hiring rise.",
  },
  {
    id: "jup-asc", title: "Jupiter trine your rising sign", windows: [["2027-09-08", "2027-09-27"]], exact: ["2027-09-16"], tone: "easy",
    where: "From your 5th house to your Ascendant (11°16′ Taurus)",
    means: "You look and feel good, and first impressions land.",
    look: "Photos, dates, interviews and meeting new people all go well around Sep 16.",
  },
  {
    id: "jup-plu", title: "Jupiter square your Pluto", windows: [["2027-09-19", "2027-10-08"]], exact: ["2027-09-27"], tone: "hard",
    where: "From your 5th house to your natal Pluto in your 8th",
    means: "Big ambition and big appetite. Power struggles over money or control can flare.",
    look: "Go for it, but don't overreach on credit. Read the fine print on anything financial.",
  },
  {
    id: "jup-mc", title: "Jupiter trine your Midheaven", windows: [["2027-11-12", "2027-12-13"]], exact: ["2027-11-24"], tone: "easy",
    where: "From your 5th house to your Midheaven (24°03′ Capricorn)",
    means: "Career luck. Recognition, an offer or a step up becomes possible.",
    look: "Keep applications and conversations moving into late November, even though hiring usually slows in December.",
  },
  {
    id: "jup-sat-2", title: "Jupiter trine your Saturn and Moon", windows: [["2027-11-17", "2028-02-07"]], exact: ["2027-11-30"], tone: "easy",
    where: "From your 6th house to your natal Saturn (1st) and Moon (10th)",
    means: "Steady, grounded good luck. Effort pays off and you feel more settled.",
    look: "A solid stretch to lock in habits, a lease or a job you can build on.",
  },
];

/** Planets moving through his houses, the stretches worth seeing. */
export const HOUSE_STRETCHES = HOUSE_WINDOWS.filter(([p, h]) => p === "Jupiter" || (p === "Venus" && [1, 5, 7, 10].includes(h)) || (p === "Mars" && [5, 10].includes(h)));
const STRETCH_NOTE: Record<string, string> = {
  "Jupiter-5": "Jupiter grows whatever it touches. In your 5th house that's creativity, music, romance and fun: say yes to joy and to making things.",
  "Jupiter-4": "Jupiter backs up into your home house: room to grow where you live, with family, or by planning a move.",
  "Jupiter-6": "Jupiter moves into daily work and health habits: a good season to build routines and find work that fits your days.",
  "Venus-1": "Venus crosses your rising sign: your glow-up window. You feel good in your body and others notice.",
  "Venus-5": "Venus in your fun and romance house: the sweetest stretch of the year for dates, play and creative work.",
  "Venus-7": "Venus in your partnership house: good for one-on-one connection and smoothing things over.",
  "Venus-10": "Venus in your career house: charm works at work. Good for networking and being seen.",
  "Mars-5": "Mars spends half the year in your 5th house (retrograde Jan 10 to Apr 1): drive goes into creativity, fitness and fun, with a slower start before April.",
  "Mars-10": "Mars reaches your career house, starting a push that carries into early 2028.",
};
export const stretchNote = (p: string, h: number) => STRETCH_NOTE[`${p}-${h}`] || `${p} moves through ${houseName(h)}: ${HOUSE_TOPIC[h]}.`;

/** Single dates: his eclipses and the birthday points. */
export const MY_DAYS: Array<{ id: string; at: string; label: string; title: string; note: string; glyph: string }> = [
  { id: "ecl-ura", at: "2027-02-06T11:00", label: "Eclipse on your Uranus", title: "Solar eclipse on your Uranus", glyph: "●", note: ECLIPSE_NOTE["2027-02-06"] },
  { id: "node-10", at: "2027-03-10", label: "Nodes shift to career", title: "North Node enters your 10th house", glyph: "☊\uFE0E", note: "For about the next year and a half, the pull of your path points to career, reputation and public direction. Effort there counts double." },
  { id: "merc-sun", at: "2027-06-10T14:16", label: "Mercury stations opposite your Sun", title: "Mercury turns retrograde opposite your Sun", glyph: "☿\uFE0E", note: "Mercury stops almost exactly opposite your Sun. Expect a week of mixed messages and second thoughts; good for revisiting plans, not launching them." },
  { id: "ecl-mc", at: "2027-07-18T12:03", label: "Eclipse on your Midheaven", title: "Lunar eclipse on your Midheaven and Moon", glyph: "◐", note: ECLIPSE_NOTE["2027-07-18"] },
  { id: "ecl-asc", at: "2027-08-02T06:07", label: "Eclipse in your home house", title: "Solar eclipse in your 4th house", glyph: "●", note: ECLIPSE_NOTE["2027-08-02"] },
  { id: "ecl-ven", at: "2027-08-17T03:14", label: "Eclipse on your Venus", title: "Lunar eclipse on your Venus", glyph: "◐", note: ECLIPSE_NOTE["2027-08-17"] },
  { id: "bday-nm", at: "2027-12-27T15:12", label: "Birthday new moon on your Sun", title: "New moon on your birthday", glyph: "●", note: "The new moon falls on Dec 27, within half a degree of your natal Sun. A rare clean reset that lines up with turning 27." },
  { id: "sr", at: "2027-12-28T02:29", label: "Solar return", title: "Your solar return", glyph: "☉\uFE0E", note: "The Sun comes back to its exact birth position (6°19′ Capricorn) at 2:29 AM on Dec 28. Astrologers cast your year-ahead chart for this moment, for wherever you are that night." },
];

/* ---------- Plan the year ---------- */

export type Plan = { id: string; lane: "body" | "trips" | "work" | "home"; start: string; end?: string; label: string; title: string; facts: Array<[string, string]>; note?: string; you?: string; source?: string };
export const PLANS: Plan[] = [
  {
    id: "body", lane: "body", start: "2027-02-08", end: "2027-05-31", label: "Summer body build", title: "Summer body build",
    facts: [["Start by", "Mon, Feb 8 (16 weeks out)"], ["Latest start", "Mon, Mar 8 (12 weeks out)"], ["Ready by", "Memorial Day, May 31, then Pride Month"]],
    note: "Most training plans need 12 to 16 weeks to show. Starting in February puts you ready for the first summer weekends.",
    you: "Mars, your drive, is retrograde in your 5th house until Apr 1: build the habit quietly through March, then push harder once Mars turns forward. Venus crosses your rising sign May 24 to Jun 17, when you'll feel it most.",
  },
  {
    id: "reset", lane: "body", start: "2027-07-09", end: "2027-09-11", label: "Protect your rest", title: "Protect your rest",
    facts: [["When", "Jul 9 to Sep 11"]],
    note: "Not a summer to run on empty.",
    you: "Saturn presses on your natal Moon from your 12th house, the house of rest. Keep a calmer schedule, sleep well, and don't overbook the weekends.",
  },
  {
    id: "trip-plan", lane: "trips", start: "2027-03-15", end: "2027-05-15", label: "Plan the summer trip", title: "Plan the summer trip",
    facts: [["Decide where and when", "Mid-March to mid-May"], ["Book flights", "3 to 6 weeks before you fly"]],
    note: "Google Flights data says domestic July and August flights are cheapest 14 to 44 days before departure, lowest around 21 days out. So decide early, then book about a month ahead.",
    you: "Jupiter's back in your 5th house from May 22, your fun and adventure season, so a summer trip fits the year's mood.",
    source: "Google Flights booking data",
  },
  {
    id: "trip-sweet", lane: "trips", start: "2027-08-12", end: "2027-09-09", label: "Best trip window for you", title: "Best trip window for you",
    facts: [["When", "Aug 12 to Sep 9"]],
    you: "Venus joins Jupiter in your 5th house: the sweetest stretch of the year for a trip that's about fun, romance or a festival. Ends just as the fall job push begins.",
  },
  {
    id: "thx", lane: "trips", start: "2027-10-01", end: "2027-11-03", label: "Book Thanksgiving flights", title: "Book Thanksgiving flights",
    facts: [["Best", "About 34 days before you fly (around Oct 22)"], ["Good range", "21 to 57 days before"]],
    source: "Google Flights holiday travel data",
  },
  {
    id: "xmas", lane: "trips", start: "2027-10-16", end: "2027-11-19", label: "Book Christmas flights", title: "Book Christmas flights",
    facts: [["Best", "About 56 days before you fly (around Oct 27 for Dec 22)"], ["Good range", "33 to 67 days before"]],
    source: "Google Flights holiday travel data",
  },
  {
    id: "bday-trip", lane: "trips", start: "2027-10-01", end: "2027-11-15", label: "Plan the birthday trip with Riley", title: "Plan the birthday trip with Riley",
    facts: [["Pick the place", "Early October"], ["Book the stay", "By mid-November"]],
    note: "December 27 lands on a Monday in 2027, so a Christmas-weekend trip runs into it.",
    you: "Your birthday has a new moon right on your Sun this year, worth marking somewhere you love.",
  },
  {
    id: "hire-spring", lane: "work", start: "2027-01-04", end: "2027-05-31", label: "Hiring climbs to a May peak", title: "Spring hiring",
    facts: [["When", "January to May"]],
    note: "LinkedIn data shows US job postings rise through spring and usually peak around May.",
    you: "Uranus on your Jupiter through April favors surprising openings. Apply wide and say yes to unusual roles.",
    source: "LinkedIn job-posting data (Fortune, Sep 2026)",
  },
  {
    id: "hire-aug", lane: "work", start: "2027-08-01", end: "2027-08-31", label: "Summer dip", title: "August dip in hiring",
    facts: [["When", "August"]],
    note: "Postings dip in August, about 3% under March, before rising again.",
    source: "LinkedIn job-posting data (Fortune, Sep 2026)",
  },
  {
    id: "hire-fall", lane: "work", start: "2027-08-16", end: "2027-11-24", label: "Your strongest job push", title: "Your strongest job push",
    facts: [["When", "Aug 16 to Nov 24"], ["Peak dates", "Aug 24, Sep 16, Nov 24"]],
    note: "Postings rise again after Labor Day; September runs about 14% above March and October about 11%.",
    you: "Jupiter trines your Sun, Mercury, rising sign and Midheaven one after another. This is the year's clearest window where the market and your chart both say go.",
    source: "LinkedIn job-posting data (Fortune, Sep 2026)",
  },
  {
    id: "hire-dec", lane: "work", start: "2027-12-01", end: "2027-12-31", label: "December slowdown", title: "December slowdown",
    facts: [["When", "December"]],
    note: "Hiring falls sharply in December and picks up again in January.",
    source: "LinkedIn job-posting data (Fortune, Sep 2026)",
  },
  {
    id: "tax-forms", lane: "work", start: "2027-02-01", label: "Tax forms due to you", title: "Tax forms arrive",
    facts: [["By", "Mon, Feb 1"]],
    note: "Employers and agencies must send W-2s and 1099s by Jan 31 (Feb 1 this year, since the 31st is a Sunday). Unemployment pay comes on a 1099-G and counts as income.",
  },
  {
    id: "home-jup", lane: "home", start: "2027-03-05", end: "2027-05-22", label: "Home & move thinking", title: "Home and move stretch",
    facts: [["When", "Mar 5 to May 22"]],
    you: "Jupiter backs into your 4th house (home) while opposing your Uranus: the urge to change where you live peaks. Use it to pick the city and the money target, not to leave in a rush.",
  },
  {
    id: "rent-peak", lane: "home", start: "2027-06-01", end: "2027-08-31", label: "Rents at their highest", title: "Summer rent peak",
    facts: [["When", "June to August"]],
    note: "Apartment List found national rents peak between June and August every year.",
    source: "Apartment List rent seasonality study",
  },
  {
    id: "scout", lane: "home", start: "2027-09-07", end: "2027-10-31", label: "Scout-trip window", title: "City scouting window",
    facts: [["When", "After Labor Day to Halloween"]],
    note: "Rents fall fastest from September to November. Visiting a city like Denver then lets you sign when rents are lowest.",
    you: "Lines up with your Jupiter trines to your rising sign and Sun: you'll make a strong first impression.",
    source: "Apartment List rent seasonality study",
  },
  {
    id: "rent-low", lane: "home", start: "2027-11-01", end: "2027-12-31", label: "Cheapest time to sign a lease", title: "Cheapest time to sign",
    facts: [["When", "November to March, lowest in January"], ["Denver", "About 6% lower in winter than summer"]],
    note: "Nationally, winter rents run about $41 to $52 a month under the summer peak. Denver's swing is one of the largest of 100 cities studied.",
    you: "Jupiter trines your Saturn and Moon from late November: steady, grounded luck for locking in a lease or a job you can build on.",
    source: "Apartment List rent seasonality study",
  },
];
