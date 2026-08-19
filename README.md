# Magnetic Asteroid Shepherd

3D neon-circuit racing in Three.js. You are a magnetic asteroid shepherd:
haul rocks with a cyan tether, then gamble on **parasitic power-ups** that
also corrupt your core and will overheat you if you get greedy.

## Run

Modules and textures will not load from `file://`. Serve the folder:

```bash
cd /home/ubuntu/threejs_magneticasteroidshepherd
./start.sh
# or: python3 -m http.server 8765 --bind 127.0.0.1
```

Open [http://127.0.0.1:8765](http://127.0.0.1:8765).

## Controls

| Input | Action |
| --- | --- |
| `A` / `D` or arrows | Steer |
| `W` / `↑` | Extra throttle |
| `S` / `↓` | Brake |
| `Space` or hold click | Magnetic shepherd (pull asteroids, spend Flux) |
| `Shift` | Eject a parasite |
| Mouse X | Fine steer |
| `Esc` | Return to menu |

## How to play

- Auto-thrusts along a looping 3-lap / 8-racer circuit.
- Hold magnet to **shepherd** nearby asteroids into your wake. Cyan magnetic cores restore Flux and score big.
- Magenta **parasitic orbs** attach to the hull: they raise your multiplier and top speed, and they fill **Parasitic Corruption / Overheat risk**.
- At 65% corruption, Critical Boost is active. At 100% you overheat: shield dump, speed crash, parasites ejected.
- Hitting unshepherded rocks chips Shield Integrity. Survive three laps.

## Scoring

Speed, shepherding, and parasitic boosts feed the PTS counter. Multiplier is shown top-right as `xN.N`.

## Assets

Extracted from the design mockup:
- `assets/ui/title_badge.png` — hex title lockup
- `assets/ui/speedo_hud.png` / `speedo_extract.png` — speedo chrome reference
- `assets/bg/design_ref.png` — full mockup reference

Generated with `agy -p "generate image"` then chroma-keyed:
- `assets/sprites/player_ship.png` — shepherd racer
- `assets/sprites/rival_gold.png`, `rival_orange.png`, `rival_teal.png`, `rival_orb.png`
- `assets/sprites/asteroid_dark.png`, `asteroid_craggy.png`, `asteroid_magnetic.png`
- `assets/sprites/parasite_orb.png`
- `assets/bg/sky_nebula.png`
- `assets/ui/speedo_bezel.png`
