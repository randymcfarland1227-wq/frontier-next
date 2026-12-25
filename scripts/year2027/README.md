# 2027 sky data (Map › 2027)

Makes `lib/year2027Sky.ts`: moon signs, moon phases, Sun sign seasons, retrogrades (with Mercury and Mars shadows),
eclipses, equinoxes/solstices and Baltimore sunrise/sunset, all in Eastern time.

Run from the repo root, with Python 3 and PyEphem (`pip install ephem`):

```
python3 scripts/year2027/astro.py && python3 scripts/year2027/build.py && python3 scripts/year2027/emit.py
```

The `.json` files it writes in this folder are scratch and not committed. Hand-kept data (produce, holidays,
full moon names, eclipse list from NASA) lives in `lib/year2027.ts`.
