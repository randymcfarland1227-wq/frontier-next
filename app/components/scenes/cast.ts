import { BODY_ELF, BODY_HERO, BODY_HEROINE, BODY_SANTA, figure, type Fig } from "./rig";

/** Everyone who can appear on the dashboard, built fresh per scene (each keeps its own spring state). */
export const CAST = {
  zeus: (): Fig =>
    figure({ ...BODY_HERO, wShoulder: 1.2, wChest: 1.04 }, {
      skin: "#d9a37a", skinShade: "#6e4330",
      hair: { color: "#e8e6e0", shade: "#9b9aa6", long: 0.9, style: "wave" },
      beard: { color: "#f1efe8", shade: "#a5a4b0", len: 1.25, wide: 1.05 },
      robe: { color: "#f4efe2", shade: "#a69f93", trim: "#e0b443", hem: 0.86, flare: 0.4 },
      hat: { kind: "laurel", color: "#e2b94a" },
      eyes: "rgb(190,220,255)", sandals: "#8a5a2a",
    }),
  poseidon: (): Fig =>
    figure({ ...BODY_HERO, wWaist: 0.76 }, {
      skin: "#b98c6c", skinShade: "#4b3228",
      hair: { color: "#5f9e9a", shade: "#244d52", long: 1.1, style: "wave" },
      beard: { color: "#6eaea6", shade: "#2a5658", len: 1.35, wide: 1.0 },
      robe: { color: "#1f7d86", shade: "#0b3540", trim: "#b8e6ea", hem: 0.82, flare: 0.5 },
      hat: { kind: "crown", color: "#e6c55a" },
      eyes: "rgb(140,255,240)",
    }),
  hades: (): Fig =>
    figure({ ...BODY_HERO, wShoulder: 1.18 }, {
      skin: "#bfa298", skinShade: "#4a302c",
      hair: { color: "#2a2228", shade: "#0b0709", long: 0.7, style: "wave" },
      beard: { color: "#30262c", shade: "#0b0709", len: 0.95, wide: 0.95 },
      robe: { color: "#3a1f2e", shade: "#12080e", trim: "#ff7a3d", hem: 0.95, flare: 0.55, bare: false },
      hat: { kind: "helm", color: "#4a3a44", trim: "#ff6a2a" },
      eyes: "rgb(255,150,80)",
    }),
  apollo: (): Fig =>
    figure(BODY_HERO, {
      skin: "#e0aa7e", skinShade: "#764a30",
      hair: { color: "#f2c95a", shade: "#a8781f", long: 0.25, style: "curl" },
      robe: { color: "#fff1cf", shade: "#b99a63", trim: "#f0b43a", hem: 0.5, flare: 0.3 },
      hat: { kind: "laurel", color: "#7fb44a" },
      eyes: "rgb(255,226,150)", sandals: "#a06a2c",
    }),
  artemis: (): Fig =>
    figure(BODY_HEROINE, {
      skin: "#e4b896", skinShade: "#7a5040",
      hair: { color: "#5a3a28", shade: "#24140c", long: 1.3, style: "bun" },
      robe: { color: "#dde6f4", shade: "#7c88a6", trim: "#c4d4f0", hem: 0.48, flare: 0.25 },
      hat: { kind: "diadem", color: "#e8f0ff" },
      eyes: "rgb(210,226,255)", sandals: "#7a5a3a",
    }),
  hermes: (): Fig =>
    figure({ ...BODY_HERO, wShoulder: 1.0, wChest: 0.9, rThigh: [0.4, 0.36, 0.22] }, {
      skin: "#d8a27c", skinShade: "#6a4230",
      hair: { color: "#6a4228", shade: "#2a160c", long: 0, style: "curl" },
      robe: { color: "#e7f4d8", shade: "#8aa070", trim: "#c9e27a", hem: 0.35, flare: 0.2 },
      hat: { kind: "petasos", color: "#c9a66a", shade: "#8a6a3a" },
      eyes: "rgb(220,255,190)", wingedFeet: true,
    }),
  santa: (): Fig =>
    figure(BODY_SANTA, {
      skin: "#f0c0a0", skinShade: "#9a6450", cheeks: "rgba(240,100,100,.55)",
      hair: { color: "#f4f4f2", shade: "#b8bcc8", long: 0.15, style: "wave" },
      beard: { color: "#fbfbf8", shade: "#c2c8d4", len: 1.35, wide: 1.25 },
      suit: { top: "#d4202c", topShade: "#5e0a14", legs: "#c21c28", legsShade: "#560a12", trim: "#f6f6f2", belt: "#1c1416", buckle: "#f0c84a", boots: "#1e1618", mitts: "#1f1a1c", hemLen: 0.55 },
      hat: { kind: "santa", color: "#d4202c", shade: "#6a0c16", trim: "#fff" },
    }),
  elfA: (): Fig =>
    figure(BODY_ELF, {
      skin: "#f2c6a2", skinShade: "#a06a50", cheeks: "rgba(240,110,110,.5)",
      hair: { color: "#b5652a", shade: "#5e2c0e", long: 0, style: "curl" },
      suit: { top: "#2f9a4a", topShade: "#0f4a22", legs: "#f4f0ea", legsShade: "#9aa0b0", stripes: "#d4202c", hemZig: true, belt: "#4a2a14", buckle: "#f0c84a", boots: "#2a7a3a", curlToe: true, hemLen: 0.55 },
      hat: { kind: "elf", color: "#2f9a4a", shade: "#0f4a22", trim: "#d4202c" },
      ears: "pointy",
    }),
  elfB: (): Fig =>
    figure({ ...BODY_ELF, head: 1.14 }, {
      skin: "#c98e6a", skinShade: "#6a402a", cheeks: "rgba(230,100,100,.45)",
      hair: { color: "#2a1a12", shade: "#0c0604", long: 0, style: "wave" },
      suit: { top: "#c8202c", topShade: "#5a0a12", legs: "#2f9a4a", legsShade: "#0f4a22", stripes: "#f4f0ea", hemZig: true, belt: "#4a2a14", buckle: "#f0c84a", boots: "#a01a24", curlToe: true, hemLen: 0.55 },
      hat: { kind: "elf", color: "#c8202c", shade: "#5a0a12", trim: "#f4f0ea" },
      ears: "pointy",
    }),
};
export type CastId = keyof typeof CAST;
