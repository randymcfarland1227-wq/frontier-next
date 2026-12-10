import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { THEME_PACKS, type ThemePackId } from "./ThemeSky";

/**
 * One button for the whole look (Randy 2026-12-09): theme pack, day/night and (Classic only) sidebar colour.
 * Opens beside the sidebar like the Aa display panel.
 */
export function LookMenu({ pack, onPack, night, onToggleNight, children }: {
  pack: ThemePackId;
  onPack: (id: ThemePackId) => void;
  night: boolean;
  onToggleNight: () => void;
  /** extra controls shown at the bottom (the Classic sidebar colours) */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector<HTMLButtonElement>(".tp-look-toggle")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const current = THEME_PACKS.find((p) => p.id === pack) ?? THEME_PACKS[0];
  const label = `Look: ${current.name}, ${night ? "night" : "day"}`;
  return (
    <div className="sk-display is-side tp-look" ref={root}>
      <button
        type="button"
        className="sk-btn is-small tp-look-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        aria-label={`${label}. Change theme or day and night`}
        title={label}
      >
        <span className="tp-look-sw" style={{ ["--a" as string]: current.day, ["--b" as string]: current.night }} aria-hidden="true" />
        <Icon name={night ? "moon" : "sun"} size={13} />
        <span className="tp-look-name">{current.name}</span>
      </button>
      {open && (
        <div id={id} className="sk-display-options tp-look-panel" aria-label="Look">
          <fieldset>
            <legend>Theme</legend>
            <div className="tp-look-packs">
              {THEME_PACKS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="tp-look-pack"
                  aria-pressed={pack === p.id}
                  onClick={() => onPack(p.id)}
                  title={p.hint}
                >
                  <span className="tp-look-sw is-big" style={{ ["--a" as string]: p.day, ["--b" as string]: p.night }} aria-hidden="true" />
                  <span className="tp-look-pname">{p.name}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Mode</legend>
            <div className="sk-display-choices">
              <button type="button" aria-pressed={!night} onClick={() => night && onToggleNight()}>
                <Icon name="sun" size={13} /> Day
              </button>
              <button type="button" aria-pressed={night} onClick={() => !night && onToggleNight()}>
                <Icon name="moon" size={13} /> Night
              </button>
            </div>
          </fieldset>
          {children}
        </div>
      )}
    </div>
  );
}
