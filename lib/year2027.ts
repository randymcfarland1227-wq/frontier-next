/**
 * Map › 2027 (Randy, Dec 24): the whole year on one timeline. Categories run down the side, dates run
 * across, and every item is a bar (a stretch of days) or a point (one day) on its lane.
 *
 * Sources, all checked Dec 24, 2026:
 * - In season: "Calendar of Maryland Harvests", Maryland Manual On-Line (Maryland State Archives),
 *   which says harvest times are approximate. Blue crabs: Maryland DNR, Chesapeake Bay season Apr 1–Dec 15.
 * - Moon, Sun signs, retrogrades, daylight: lib/year2027Sky.ts (worked out with an ephemeris, Eastern time).
 * - Full moon names, Blue Moon and supermoons: nineplanets.org full moon calendar 2027.
 * - Eclipses: NASA (eclipse.gsfc.nasa.gov, Eclipses During 2027).
 * - Federal holidays (observed dates): OPM's 2027 schedule as listed by fedpayscale.org.
 * - Health plan sign-up end: Maryland Health Connection (open enrollment Nov 1, 2026 to Jan 15, 2027).
 */
import { ECLIPSES, JUPITER_VIRGO, MOON_SIGNS, PHASES, RETROGRADES, SEASONS, SUN_SIGNS, SUNRISE, SUNSET } from "./year2027Sky";
import { HOUSE_STRETCHES, HOUSE_TOPIC, MY_DAYS, PLANS, TRANSITS, eclipseYou, houseName, lunationYou, retroYou, signHouseList, signHouses, stretchNote } from "./year2027Me";

export const YEAR = 2027;
export const DAYS = 365;
const EPOCH = Date.UTC(YEAR, 0, 1);

/** "2027-05-15" or "2027-05-15T07:17" (Eastern time) → days since Jan 1, 2027 00:00 (fractions for times). */
export function dayOf(s: string): number {
  const [d, t = "00:00"] = s.split("T");
  const [y, m, dd] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  return (Date.UTC(y, m - 1, dd, h, mi) - EPOCH) / 86400000;
}
const clampDay = (n: number) => Math.min(DAYS, Math.max(0, n));

const asUtc = (s: string) => {
  const [d, t] = s.split("T");
  const [y, m, dd] = d.split("-").map(Number);
  const [h, mi] = (t || "00:00").split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, dd, h, mi));
};
/** "Sat, Feb 6" (the date as written, never shifted by the browser's zone). */
export function dateText(s: string, withDay = true): string {
  return asUtc(s).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", ...(withDay ? { weekday: "short" } : {}) });
}
/** "7:17 AM" */
export function timeText(s: string): string {
  return asUtc(s).toLocaleTimeString("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
}
export const whenText = (s: string) => `${dateText(s)}, ${timeText(s)}`;
export function minText(min: number): string {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 || 12}:${String(min % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
function lengthText(days: number): string {
  if (days < 1.5) return `${Math.max(1, Math.round(days * 24))} hours`;
  if (days < 14) return `${Math.round(days * 2) / 2} days`.replace(".5", "½");
  if (days < 60) return `about ${Math.round(days / 7)} weeks`;
  return `about ${Math.round(days / 30.4)} months`;
}
const plusDay = (s: string) => {
  const d = asUtc(s.split("T")[0]);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export type Fact = [label: string, value: string];
export type Item = {
  id: string;
  lane: LaneId;
  start: number; // day of year (0–365, fractions for times)
  end?: number; // no end = a single point (one day, or a moment)
  label: string; // text on the timeline
  title: string; // pop-out heading
  tone: string; // colour
  facts: Fact[];
  note?: string;
  you?: string; // what it means for Randy's own chart or plans
  glyph?: string; // short mark shown when the bar is too thin for the label
  core?: [number, number]; // a stronger middle part (a retrograde inside its shadow)
  ticks?: number[]; // exact dates inside a bar
  stars?: boolean;
};

export type LaneId =
  | "off" | "fun" | "due"
  | "fruit" | "veg" | "local"
  | "phase" | "msign"
  | "ssign" | "retro" | "turns"
  | "light"
  | "transits" | "stretch" | "mydays"
  | "body" | "trips" | "work" | "home";
export type Lane = { id: LaneId; name: string; hint?: string; kind?: "pack" | "strip" | "phase" | "light" };
export type Category = { id: string; name: string; where?: string; tone: string; lanes: Lane[]; source: string };

export const CATEGORIES: Category[] = [
  {
    id: "days", name: "Days", tone: "#ff8fb1", source: "Federal holidays from OPM's 2027 schedule; the health plan date from Maryland Health Connection.",
    lanes: [
      { id: "off", name: "Days off", hint: "Federal holidays, on the day they're observed" },
      { id: "fun", name: "Celebrations" },
      { id: "due", name: "Deadlines" },
    ],
  },
  {
    id: "plan", name: "Plan your year", tone: "#5ce0d0", source: "Your goals timed against Google Flights booking data, LinkedIn job-posting seasons and Apartment List rent seasons, with your chart's timing on top.",
    lanes: [
      { id: "body", name: "Body & energy" },
      { id: "trips", name: "Trips & fun" },
      { id: "work", name: "Work & money", hint: "Hiring seasons and your best push" },
      { id: "home", name: "Home & the move" },
    ],
  },
  {
    id: "food", name: "In season", where: "Maryland", tone: "#7ad97a", source: "Maryland State Archives' Calendar of Maryland Harvests (approximate); blue crabs from Maryland DNR.",
    lanes: [
      { id: "fruit", name: "Fruit" },
      { id: "veg", name: "Vegetables" },
      { id: "local", name: "Also local", hint: "Syrup, honey, cider, crabs, trees" },
    ],
  },
  {
    id: "moon", name: "Moon", where: "Eastern time", tone: "#c9c4ff", source: "Worked out with an ephemeris; full moon names from the traditional list.",
    lanes: [
      { id: "phase", name: "Phases", hint: "Brightening toward full, fading toward new", kind: "phase" },
      { id: "msign", name: "Moon sign", hint: "Changes every 2 to 3 days", kind: "strip" },
    ],
  },
  {
    id: "me", name: "Your chart", where: "Born Dec 27, 2000, 1:24 PM, Towson", tone: "#ff8fd8", source: "Your birth chart (tropical, Placidus houses) from your chart site, checked against a separate calculation; transits worked out with an ephemeris.",
    lanes: [
      { id: "transits", name: "Your transits", hint: "Slow planets touching your chart. Ticks mark exact dates" },
      { id: "stretch", name: "Through your houses", hint: "Where Jupiter, Venus and Mars spend time" },
      { id: "mydays", name: "Your dates", hint: "Eclipses on your chart and your birthday" },
    ],
  },
  {
    id: "sky", name: "Sky & astrology", tone: "#ffc874", source: "Worked out with an ephemeris (tropical zodiac); eclipses from NASA.",
    lanes: [
      { id: "ssign", name: "Sun sign", hint: "Each sign's season", kind: "strip" },
      { id: "retro", name: "Retrogrades", hint: "Solid: retrograde. Faded: the shadow before and after" },
      { id: "turns", name: "Eclipses & turns" },
    ],
  },
  {
    id: "light", name: "Daylight", where: "Baltimore", tone: "#ffd86b", source: "Sunrise and sunset for Baltimore, worked out with an ephemeris.",
    lanes: [{ id: "light", name: "Sunrise to sunset", kind: "light" }],
  },
];

/* ---------- Days ---------- */

const day = (id: string, lane: LaneId, d: string, label: string, tone: string, note?: string, extra: Fact[] = []): Item => ({
  id, lane, start: dayOf(d), label, title: label, tone, facts: [["Date", dateText(d)], ...extra], note,
});
const OFF = "#ff8fb1";
const FUN = "#ffb36b";
/** Like dateText, with the year added when it isn't 2027. */
const dateYear = (s: string) => `${dateText(s)}${s.startsWith(String(YEAR)) ? "" : `, ${s.slice(0, 4)}`}`;
const DUE = "#ff6b6b";
const DAYS_ITEMS: Item[] = [
  day("ny", "off", "2027-01-01", "New Year's Day", OFF),
  day("mlk", "off", "2027-01-18", "Martin Luther King Jr. Day", OFF),
  day("pres", "off", "2027-02-15", "Presidents' Day", OFF, "Officially Washington's Birthday."),
  day("mem", "off", "2027-05-31", "Memorial Day", OFF),
  day("jun", "off", "2027-06-18", "Juneteenth (observed)", OFF, "June 19 is a Saturday, so the day off is Friday, June 18."),
  day("jul4", "off", "2027-07-05", "Independence Day (observed)", OFF, "July 4 is a Sunday, so the day off is Monday, July 5."),
  day("labor", "off", "2027-09-06", "Labor Day", OFF),
  day("col", "off", "2027-10-11", "Columbus Day / Indigenous Peoples' Day", OFF),
  day("vet", "off", "2027-11-11", "Veterans Day", OFF),
  day("thx", "off", "2027-11-25", "Thanksgiving", OFF),
  day("xmo", "off", "2027-12-24", "Christmas (observed)", OFF, "Christmas is a Saturday, so the day off is Friday, Dec 24."),
  day("nyo", "off", "2027-12-31", "New Year's Day 2028 (observed)", OFF, "Jan 1, 2028 is a Saturday, so the day off is Friday, Dec 31."),
  day("lny", "fun", "2027-02-06", "Lunar New Year", FUN, "Year of the Goat begins."),
  day("mardi", "fun", "2027-02-09", "Mardi Gras", FUN),
  day("val", "fun", "2027-02-14", "Valentine's Day", FUN),
  day("stp", "fun", "2027-03-17", "St. Patrick's Day", FUN),
  day("easter", "fun", "2027-03-28", "Easter", FUN),
  day("mom", "fun", "2027-05-09", "Mother's Day", FUN),
  {
    id: "pride", lane: "fun", start: dayOf("2027-06-01"), end: dayOf("2027-07-01"), label: "Pride Month", title: "Pride Month", tone: "#c77dff",
    facts: [["When", "All of June"]], stars: true,
  },
  day("dad", "fun", "2027-06-20", "Father's Day", FUN),
  day("hall", "fun", "2027-10-31", "Halloween", FUN),
  day("xeve", "fun", "2027-12-24", "Christmas Eve", FUN),
  day("xmas", "fun", "2027-12-25", "Christmas Day", FUN),
  day("bday", "fun", "2027-12-27", "Your & Riley's birthday", "#ffd86b", "You both turn 27."),
  day("nye", "fun", "2027-12-31", "New Year's Eve", FUN),
  day("ins", "due", "2027-01-15", "Health plan sign-up ends", DUE, "Last day of open enrollment on Maryland Health Connection. Signing up Jan 1 to 15 starts coverage Feb 1. After that, only a big life change (like losing a job's coverage) opens a new window."),
  day("tax", "due", "2027-04-15", "Tax returns due", DUE, "Federal and Maryland returns are both due."),
];

/* ---------- In season (Maryland) ---------- */

type Crop = [name: string, from: string, to: string, note?: string];
const FRUIT: Crop[] = [
  ["Strawberries", "05-15", "06-20"],
  ["Sweet cherries", "06-10", "07-10"],
  ["Raspberries", "06-15", "07-10", "Black and red. Red raspberries come back for a second run in late summer."],
  ["Sour cherries", "06-15", "07-15"],
  ["Blueberries", "06-20", "08-01"],
  ["Blackberries", "07-05", "08-01"],
  ["Peaches", "07-05", "09-20"],
  ["Cantaloupes", "07-15", "09-15"],
  ["Plums", "07-15", "09-15"],
  ["Nectarines", "07-25", "08-25"],
  ["Watermelons", "07-25", "10-01"],
  ["Thornless blackberries", "08-01", "09-10"],
  ["Grapes", "08-15", "09-20"],
  ["Pears", "08-15", "10-15"],
  ["Apples", "08-15", "11-05"],
  ["Fall raspberries", "08-31", "09-25", "The red raspberries' second run."],
];
const VEG: Crop[] = [
  ["Asparagus", "04-25", "06-15"],
  ["Spinach", "05-01", "05-31"],
  ["Green peas", "06-01", "07-01"],
  ["Cabbage", "06-01", "09-15"],
  ["Snap beans", "06-10", "09-15"],
  ["Pole beans", "06-25", "08-30"],
  ["Summer squash", "06-25", "09-01"],
  ["Sweet corn", "06-25", "09-15", "Yellow and white."],
  ["Cucumbers", "07-01", "09-01", "Pickling cucumbers run July 1 to Aug 1."],
  ["Potatoes", "07-01", "09-30"],
  ["Beets", "07-04", "09-01"],
  ["Tomatoes", "07-04", "09-15"],
  ["Carrots", "07-10", "09-15"],
  ["Broccoli", "07-10", "11-01"],
  ["Okra", "07-15", "08-30"],
  ["Black-eyed peas", "07-20", "08-30"],
  ["Lima beans", "07-20", "09-01"],
  ["Eggplant", "07-25", "09-10"],
  ["Peppers", "07-25", "09-15"],
  ["Winter squash", "08-01", "09-30"],
  ["Turnips", "08-15", "11-01"],
  ["Sweet potatoes", "09-05", "12-15"],
  ["Pumpkins", "09-10", "11-30"],
];
const LOCAL: Crop[] = [
  ["Maple syrup", "02-07", "02-21", "When the sap runs."],
  ["Blue crabs", "04-01", "12-15", "Chesapeake Bay crabbing season (Maryland DNR). The Atlantic coast and coastal bays stay open to Dec 31."],
  ["Honey", "07-01", "10-30"],
  ["Cider", "07-21", "09-20"],
  ["Christmas trees", "12-01", "12-31"],
];
function crops(list: Crop[], lane: LaneId, tones: string[], kind: string): Item[] {
  return list.map(([name, from, to, note], i) => {
    const s = `${YEAR}-${from}`;
    const e = `${YEAR}-${to}`;
    return {
      id: `${lane}-${i}`, lane, start: dayOf(s), end: dayOf(plusDay(e)), label: name, title: name, tone: tones[i % tones.length],
      facts: [["In season", `${dateText(s, false)} to ${dateText(e, false)}`], ["How long", lengthText(dayOf(plusDay(e)) - dayOf(s))], ["Kind", kind]],
      note: note ? `${note} Weather can move these dates a week or two.` : "Weather can move these dates a week or two.",
    };
  });
}
const FOOD_ITEMS: Item[] = [
  ...crops(FRUIT, "fruit", ["#ff7a9a", "#ff9e7a", "#f774c8", "#ffb35c"], "Fruit"),
  ...crops(VEG, "veg", ["#6fd68a", "#9ad66f", "#4fd1b5", "#b6e05a"], "Vegetable"),
  ...crops(LOCAL, "local", ["#ffc15c", "#5cb8ff", "#ffd86b", "#e0a35c", "#4fd18b"], "Local"),
];

/* ---------- Moon ---------- */

export const SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
/** Zodiac glyphs, forced to text style so phones don't turn them into emoji. */
export const GLYPH = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"].map((g) => `${g}\uFE0E`);
const ELEMENT = ["Fire", "Earth", "Air", "Water"];
const ELEMENT_TONE = ["#ff8a5c", "#8fd46a", "#7cc8ff", "#7d8bff"];
export const signTone = (i: number) => ELEMENT_TONE[i % 4];

/** Traditional full moon names for 2027, with what makes each one special. */
const FULL_NAMES: Record<string, [string, string?]> = {
  "2027-01": ["Wolf Moon", "Supermoon, the biggest full moon of 2027."],
  "2027-02": ["Snow Moon", "Supermoon, with a faint penumbral lunar eclipse."],
  "2027-03": ["Worm Moon"],
  "2027-04": ["Pink Moon"],
  "2027-05": ["Flower Moon", "A seasonal Blue Moon: the third of four full moons between the spring equinox and the summer solstice."],
  "2027-06": ["Strawberry Moon"],
  "2027-07": ["Buck Moon", "The smallest full moon of 2027 (a micromoon)."],
  "2027-08": ["Sturgeon Moon", "Penumbral lunar eclipse, the one 2027 eclipse well placed for Baltimore (about 3:14 AM)."],
  "2027-09": ["Harvest Moon", "The full moon closest to the fall equinox."],
  "2027-10": ["Hunter's Moon"],
  "2027-11": ["Beaver Moon"],
  "2027-12": ["Cold Moon"],
};
const PHASE_WORD = { new: "New moon", first: "First quarter", full: "Full moon", last: "Last quarter" } as const;

export type Lunation = { start: number; full: number; end: number; fullAt: string; newAt: string; name: string; fullSign: string; newSign: string; note?: string; nextNewAt: string };
export type PhaseMark = { at: string; day: number; kind: "new" | "first" | "full" | "last"; where: string };
export const PHASE_MARKS: PhaseMark[] = PHASES.map(([at, kind, where]) => ({ at, kind, where, day: dayOf(at) }));

/** One lunation = new moon → full → next new moon. */
export const LUNATIONS: Lunation[] = (() => {
  const news = PHASE_MARKS.filter((p) => p.kind === "new");
  const fulls = PHASE_MARKS.filter((p) => p.kind === "full");
  const out: Lunation[] = [];
  for (let i = 0; i < news.length - 1; i++) {
    const full = fulls.find((f) => f.day > news[i].day && f.day < news[i + 1].day);
    if (!full || news[i + 1].day < 0 || news[i].day > DAYS) continue;
    const [name, note] = FULL_NAMES[full.at.slice(0, 7)] || ["Full Moon"];
    out.push({ start: news[i].day, full: full.day, end: news[i + 1].day, fullAt: full.at, newAt: news[i].at, nextNewAt: news[i + 1].at, name, fullSign: full.where, newSign: news[i].where, note });
  }
  return out;
})();
/** The Dec 23, 2026 full moon lights the first days of January before the year's first new moon. */
export const LEAD_IN = (() => {
  const prevFull = PHASE_MARKS.filter((p) => p.kind === "full" && p.day < 0).pop();
  const firstNew = PHASE_MARKS.find((p) => p.kind === "new" && p.day > 0);
  return prevFull && firstNew ? { full: prevFull.day, end: firstNew.day } : null;
})();

export function phaseFacts(p: PhaseMark): { title: string; facts: Fact[]; note?: string; you?: string } {
  const lun = LUNATIONS.find((l) => l.fullAt === p.at);
  const title = p.kind === "full" && lun ? `${lun.name}` : PHASE_WORD[p.kind];
  const facts: Fact[] = [["When", whenText(p.at)], ["Moon at", p.where]];
  if (p.kind === "full") facts.unshift(["Phase", "Full moon"]);
  const you = p.kind === "new" || p.kind === "full" ? lunationYou(p.at, p.kind) : undefined;
  return { title, facts, you, note: p.kind === "full" ? lun?.note : p.kind === "new" ? "The Moon sits between Earth and the Sun, so it's dark. A common time to set intentions." : "Half lit." };
}

const MOON_ITEMS: Item[] = MOON_SIGNS.map(([at, sign], i) => {
  const next = MOON_SIGNS[i + 1];
  const s = dayOf(at);
  const e = next ? dayOf(next[0]) : s + 2.5;
  return { s, e, at, next, sign, i };
})
  .filter((m) => m.e > 0 && m.s < DAYS)
  .map(({ s, e, at, next, sign, i }) => ({
    id: `msign-${i}`, lane: "msign", start: clampDay(s), end: clampDay(e), label: SIGNS[sign], glyph: GLYPH[sign], tone: signTone(sign),
    title: `Moon in ${SIGNS[sign]}`,
    facts: [["Enters", whenText(at)], ["Leaves", next ? whenText(next[0]) : "—"], ["How long", lengthText(e - s)], ["Element", ELEMENT[sign % 4]], ["In your chart", signHouses(sign)]],
    you: `Your mood and attention lean toward ${signHouseList(sign).map((h) => HOUSE_TOPIC[h]).join(", then ")} for these couple of days.`,
  }));

/* ---------- Sky & astrology ---------- */

const SUN_ITEMS: Item[] = SUN_SIGNS.map(([at, sign], i) => {
  const next = SUN_SIGNS[i + 1];
  return { at, sign, i, s: dayOf(at), e: next ? dayOf(next[0]) : DAYS + 30, next };
})
  .filter((x) => x.e > 0 && x.s < DAYS)
  .map(({ at, sign, i, s, e, next }) => ({
    id: `ssign-${i}`, lane: "ssign", start: clampDay(s), end: clampDay(e), label: `${SIGNS[sign]} season`, glyph: GLYPH[sign], tone: signTone(sign),
    title: `${SIGNS[sign]} season`,
    facts: [["Sun enters", whenText(at)], ["Sun leaves", next ? whenText(next[0]) : "—"], ["Element", ELEMENT[sign % 4]], ["In your chart", signHouses(sign)]],
    you: sign === 9
      ? "Your birthday season. The Sun crosses your natal Sun and Mercury in your 9th house, then reaches your Midheaven: a natural time to set the year's direction."
      : `The month's spotlight falls on ${signHouseList(sign).map((h) => HOUSE_TOPIC[h]).join(", then ")}.`,
  }));

const PLANET_GLYPH: Record<string, string> = { Mercury: "☿", Venus: "♀", Mars: "♂", Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇" };
const PLANET_TONE: Record<string, string> = { Mercury: "#7cc8ff", Mars: "#ff6b6b", Jupiter: "#ffb35c", Saturn: "#d9c27a", Uranus: "#5ce0d0", Neptune: "#8f9bff", Pluto: "#c77dff" };
const RETRO_ITEMS: Item[] = RETROGRADES.map((r, i) => {
  const s = dayOf(r.shadowStart || r.start);
  const e = dayOf(r.shadowEnd || r.end);
  const facts: Fact[] = [
    ["Turns back", `${whenText(r.start)} at ${r.from}`],
    ["Turns forward", `${whenText(r.end)} at ${r.to}`],
  ];
  if (r.shadowStart && r.shadowEnd) facts.push(["Shadow", `${dateText(r.shadowStart)} to ${dateText(r.shadowEnd)}`]);
  return {
    id: `retro-${i}`, lane: "retro", start: clampDay(s), end: clampDay(e), core: [clampDay(dayOf(r.start)), clampDay(dayOf(r.end))],
    label: `${PLANET_GLYPH[r.planet]}\uFE0E ${r.planet} retrograde`, glyph: `${PLANET_GLYPH[r.planet]}\uFE0E`, tone: PLANET_TONE[r.planet] || "#ccc",
    title: `${r.planet} retrograde`, facts, you: retroYou(r.start, r.planet),
    note: `Retrograde means ${r.planet} looks like it's moving backward from Earth for a while. ${r.shadowStart ? "The shadow is the stretch before and after, when it covers the same degrees." : "It's a slow outer planet, so this lasts months."}${dayOf(r.start) < 0 ? " This one started in 2026." : ""}${dayOf(r.end) > DAYS ? " It ends in 2028." : ""}`,
  };
});

const TURN_TONE = "#ffc874";
const TURN_ITEMS: Item[] = [
  ...ECLIPSES.map(([at, kind, name, where], i): Item => ({
    id: `ecl-${i}`, lane: "turns", start: dayOf(at), label: name.replace(" eclipse", ""), title: name, tone: kind === "solar" ? "#ffb35c" : "#c9c4ff",
    glyph: kind === "solar" ? "●" : "◐",
    you: eclipseYou(at),
    facts: [["Greatest", whenText(at)], ["At", where], ["Seen from Baltimore", at.startsWith("2027-08-17") ? "Yes, around 3 AM in the southwest sky, as a slight dimming" : at.startsWith("2027-02-20") ? "Barely: the Moon is just rising as it peaks" : "No"]],
    note: kind === "solar"
      ? name.startsWith("Total") ? "The Moon fully covers the Sun along a path through Spain, North Africa and the Middle East." : "The Moon covers the Sun's middle, leaving a ring of fire, over South America and the South Atlantic."
      : "Penumbral means the Moon only passes through Earth's faint outer shadow, so it dims a little rather than turning red.",
  })),
  ...SEASONS.map(([at, name], i): Item => ({
    id: `season-${i}`, lane: "turns", start: dayOf(at), label: name, title: name, tone: TURN_TONE, glyph: "✦",
    facts: [["Exact moment", whenText(at)]],
    note: name.includes("equinox") ? "Day and night are close to equal." : name.startsWith("Summer") ? "The longest day of the year." : "The shortest day of the year.",
  })),
  {
    id: "jup-virgo", lane: "turns", start: dayOf(JUPITER_VIRGO), label: "♃\uFE0E Jupiter into Virgo", title: "Jupiter enters Virgo", tone: "#ffb35c", glyph: "♃\uFE0E",
    facts: [["When", whenText(JUPITER_VIRGO)], ["Stays until", "Late August 2028"]],
    note: "Jupiter changes signs about once a year. It's been in Leo since mid-2026.",
  },
];

/* ---------- Daylight (Baltimore) ---------- */

export const DAYLIGHT = { rise: SUNRISE, set: SUNSET };
export const CLOCKS: Array<{ day: number; text: string }> = [
  { day: dayOf("2027-03-14T02:00"), text: "Clocks forward" },
  { day: dayOf("2027-11-07T02:00"), text: "Clocks back" },
];
export function daylightFacts(i: number): Fact[] {
  const rise = SUNRISE[i];
  const set = SUNSET[i];
  const len = set - rise;
  return [["Sunrise", minText(rise)], ["Sunset", minText(set)], ["Daylight", `${Math.floor(len / 60)}h ${len % 60}m`]];
}

/* ---------- Your chart ---------- */

const TRANSIT_TONE = { easy: "#6fe3b6", hard: "#ff8a7a", big: "#c99bff" } as const;
const TRANSIT_KIND = { easy: "Easy, supportive", hard: "Tension that pushes growth", big: "Major, rare" } as const;
const ME_ITEMS: Item[] = [
  ...TRANSITS.flatMap((t) =>
    t.windows
      .map(([from, to], wi): Item => {
        const s = dayOf(from);
        const e = dayOf(plusDay(to));
        const inside = t.exact.filter((x) => x >= from && x <= to);
        return {
          id: `tr-${t.id}-${wi}`, lane: "transits", start: clampDay(s), end: clampDay(e), label: t.title, title: t.title, tone: TRANSIT_TONE[t.tone],
          ticks: inside.map(dayOf).filter((d) => d >= 0 && d <= DAYS),
          facts: [
            ["In effect", `${dateYear(from)} to ${dateYear(to)}`],
            ["Exact", inside.length ? inside.map(dateYear).join(" and ") : t.exact.length ? t.exact.map(dateYear).join(" and ") : "Comes within a degree, never exact"],
            ["Where", t.where],
            ["Feel", TRANSIT_KIND[t.tone]],
          ],
          note: t.means, you: t.look,
        };
      })
      .filter((it) => it.end! > 0 && it.start < DAYS),
  ),
  ...HOUSE_STRETCHES.map(([planet, house, from, to], i): Item => ({
    id: `st-${i}`, lane: "stretch", start: clampDay(dayOf(from)), end: clampDay(dayOf(to)),
    label: `${PLANET_GLYPH[planet]}\uFE0E ${planet} in your ${houseName(house).replace("your ", "")}`, glyph: `${PLANET_GLYPH[planet]}\uFE0E`,
    title: `${planet} in ${houseName(house)}`, tone: planet === "Jupiter" ? "#ffb35c" : planet === "Venus" ? "#ff8fd8" : "#ff6b6b",
    facts: [["From", dateText(from)], ["To", to >= "2028" ? "Into 2028" : dateText(to)], ["House covers", HOUSE_TOPIC[house]]],
    you: stretchNote(planet, house),
  })),
  ...MY_DAYS.map((d): Item => ({
    id: `my-${d.id}`, lane: "mydays", start: dayOf(d.at), label: d.label, title: d.title, tone: "#ff8fd8", glyph: d.glyph,
    facts: [["When", d.at.includes("T") ? whenText(d.at) : dateText(d.at)]], you: d.note,
  })),
];

/* ---------- Plan your year ---------- */

const PLAN_TONE = { body: "#ff9e7a", trips: "#5cb8ff", work: "#b6e05a", home: "#ffd86b" } as const;
const PLAN_ITEMS: Item[] = PLANS.map((p) => ({
  id: `plan-${p.id}`, lane: p.lane, start: dayOf(p.start), end: p.end ? dayOf(plusDay(p.end)) : undefined, label: p.label, title: p.title, tone: PLAN_TONE[p.lane],
  facts: p.facts, note: p.source ? `${p.note ? `${p.note} ` : ""}Source: ${p.source}.` : p.note, you: p.you,
}));

/* ---------- All items ---------- */

export const ITEMS: Item[] = [...DAYS_ITEMS, ...PLAN_ITEMS, ...FOOD_ITEMS, ...MOON_ITEMS, ...ME_ITEMS, ...SUN_ITEMS, ...RETRO_ITEMS, ...TURN_ITEMS];

/** Day of year for "now" on Randy's clock, or null outside 2027. */
export function todayIndex(now: Date): number | null {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now)
    .reduce<Record<string, string>>((o, x) => ({ ...o, [x.type]: x.value }), {});
  const d = dayOf(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`);
  return d >= 0 && d < DAYS ? d : null;
}
export function daysUntilYear(now: Date): number {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return Math.ceil(-dayOf(p));
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTH_START = MONTHS.map((_, i) => (Date.UTC(YEAR, i, 1) - EPOCH) / 86400000);

/**
 * Stack a lane's items into rows so nothing overlaps. A bar takes its own length (its label sits
 * inside and trims if the bar is short); a point takes its mark plus its label. `px` = pixels per day.
 */
export function pack(items: Item[], px: number, labelPx: (text: string) => number): Map<string, number> {
  const rows: number[] = [];
  const at = new Map<string, number>();
  for (const it of [...items].sort((a, b) => a.start - b.start || (b.end ?? b.start) - (a.end ?? a.start))) {
    const left = it.start * px;
    const right = it.end != null ? it.end * px + 3 : left + 14 + labelPx(it.label) + 8;
    let r = rows.findIndex((x) => x <= left);
    if (r < 0) r = rows.push(0) - 1;
    rows[r] = right;
    at.set(it.id, r);
  }
  return at;
}
