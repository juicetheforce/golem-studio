# Design values (from the "Nocturne" design system in the mockups)

These values were extracted from the Claude Design mockups of the admin app (`mockup.css`, `markup/`). They come from the "Nocturne" design system that ships in the export (`project/_ds/nocturne-*/styles.css` and its `readme.md`, in `~/local-ai-generator-admin-ui/`), plus the inline styles the artboards use. The mockups are drawn at 1x (the PNGs are 2x screenshots), so the pixel values below are real on-screen sizes.

## Colour

| Token | Value | Use |
|---|---|---|
| bg | `#161826` | Window ground |
| surface | `#232532` | Title bar (1a, 1d, 1e–1l), cards, inputs, dialog |
| text | `#e9e9ed` | Primary text, headings, readout numbers |
| accent | `#9184d9` | Running dot, VRAM gauge and bar, selected rail item, active tab, primary button outline, kickers, success icons |
| accent-2 | `#a7a1db` | A machine-derived stand-in; Nocturne is a mono scheme, so treat it as the accent. The mockups don't use it. |
| divider | `#e9e9ed` at 16% | Hairlines and outlines; freestanding rules fade out over 48px at each end |
| canvas | `#0f1019` | The design canvas behind the artboards; not part of the app |

The GPU gauge, bar and graph use **accent-600** so they sit a step behind VRAM. There is no red, amber or green anywhere: warnings (1h's low disk) are a neutral-300 icon, and the error card (1l) uses the accent for its warning icon.

### Tonal ramps

On this dark ground Nocturne uses 700–900 for tinted fills and tracks, 500 as the base, and 100–300 for text on tints and for emphasis.

| Step | Neutral | Accent |
|---|---|---|
| 100 | `#f3f5fe` | `#f5f4ff` |
| 200 | `#e4e7f5` | `#e7e5fe` |
| 300 | `#cfd3e5` | `#d2cefd` |
| 400 | `#b2b6ca` | `#b5abfc` |
| 500 | `#9397ab` | `#968ae0` |
| 600 | `#75798c` | `#796cbf` |
| 700 | `#595d6c` | `#5d5294` |
| 800 | `#3f424d` | `#423a6a` |
| 900 | `#292b31` | `#2b2741` |

How the mockups use the neutral ramp:

| Step | Use |
|---|---|
| neutral-300 | Emphasised secondary text: the newest log line, change-list items, dialog body, the "Stopped" heading |
| neutral-400 | Unselected rail items, window controls, ghost buttons, log body, bar labels |
| neutral-500 | Meta lines under headings, section labels, units, Uninstall in the rail, the stopped status ring |
| neutral-600 | Log timestamps and levels, rail footer (GPU, Invoke version), pending steps |
| neutral-800 | `.tag-neutral` fill |
| neutral-900 | Gauge and bar tracks; dialog backdrop at 55% |

## Type

| Role | Value | Notes |
|---|---|---|
| UI and headings | Inter 400/500 | Headings are 500 and never bolder; line-height 1.12, letter-spacing −0.015em |
| Log and technical text | `ui-monospace, Menlo, monospace` | 12px, line-height 1.75–1.8; 11px for the stack-trace line in 1l |
| Kicker | 11px uppercase, 0.1em letter spacing, accent | "Service", "Update available" |
| Section label | 11px uppercase, 0.08em letter spacing, neutral-500 | "What will change", "Changes", "Log" |

Sizes actually used:

| Size | Where |
|---|---|
| 30px | Status heading in 1b ("Running") |
| 28px | Status heading in 1a and 1l |
| 24px | Page headings in the maintenance pages (1e–1j); the stat numbers in 1i |
| 22px | 1c's oversized Open Invoke button |
| 20px | Readouts in 1d's cards; dialog title (Nocturne default) |
| 17px | Arc gauge value (SVG text, weight 500) |
| 15px | Large buttons (1a, 1l); "Running" in 1d's status strip; body default |
| 14px | Buttons, list rows (1g, 1h), gauge labels, dialog body |
| 13px | Title bar and tabs, rail items, meta lines under headings |
| 12px | Secondary values, bar labels, footnotes, log text |
| 11px | Kickers and section labels, rail footer |
| 10px | Tags and badges, the gauge's sub-line |

Numbers in 1c use `font-variant-numeric: tabular-nums`.

## Spacing, radius and shadows

Spacing scale (Nocturne, density 0.7x): 2.8, 5.6, 8.4, 11.2, 16.8 and 22.4px. The artboards mostly use round values on top of it:

| Where | Value |
|---|---|
| Page content | padding 26px 30px (maintenance pages), 28px 36px 20px 20px (1b); gap 18–26px between blocks |
| Rail item | padding 8px 10px, 10px icon gap, 2px between items |
| Card | padding 14px 16px (12px 14px for 1i's stat cards) |
| List row | padding 9–12px 4px |
| Log strip | padding 10px 20px |

| Radius | Value | Use |
|---|---|---|
| sm | 4px | Checkboxes, highlighted log rows |
| md | 8px | Buttons, inputs, cards, selected rail item |
| lg | 14px | Dialog, 1c's big button |
| — | 2px | Bars and their tracks |
| — | 10px | The artboard frame (window corners) |

| Shadow | Value | Use |
|---|---|---|
| sm | `0 0 0 1px #3f424d` | Edge only |
| md | `0 0 0 1px #595d6c, 0 6px 18px rgba(0,0,0,0.55)` | The window frame |
| lg | `0 0 0 1px #9397ab, 0 16px 40px rgba(0,0,0,0.65)` | Dialog |
| dot glow | `0 0 10px` accent (8px dot); `0 0 12px` (10px dot in 1a) | Running status dot |
| bar glow | `0 0 10px` accent | The update progress bar in 1f only |
| button glow | `0 0 60px` accent at 25% | 1c's Open Invoke only |

## Recurring patterns

**Title bar.** 38px tall, padding 0 6px 0 14px, 13px weight 500. A Phosphor `sparkle` in the accent and "Golem Studio" on the left (the sparkle turns neutral-500 when stopped, 1l). Window controls `minus`, `square`, `x` on the right in neutral-400, 8px padding, 4px apart. It sits on the surface colour, except in 1b and 1c where it's the window ground. Where there are tabs (1a, 1e–1l) they sit 36px after the name, 22px apart, 13px weight 400; the active tab is accent with a 1px accent underline, the other neutral-500.

**Side rail (1b).** 168px wide, padding 10px, no border. Items are 13px, with Phosphor icons at the text size: `gauge` Overview, `scroll` Logs, `wrench` Maintenance. The footer is pinned to the bottom, 11px neutral-600, line-height 1.5: "RTX 4070 · 12 GB / Invoke 5.4.0".

**Sub-rail (1e–1j).** 200px wide, padding 18px 10px, with a solid 1px divider on its right. Items: `arrow-circle-up` Updates (with a `.tag-accent` count badge, 10px, padding 1px 7px), `shield-check` Verify, `cube` Models, `clock-counter-clockwise` Rollback, and `trash` Uninstall pinned to the bottom in neutral-500.

**Selected rail item.** Accent at 12% as the fill (`color-mix(in srgb, accent 12%, transparent)`), accent text and icon, radius md. Unselected items are neutral-400 with no fill.

**Fading divider rule.** Freestanding rules fade in and out over 48px at each end:
`linear-gradient(to right, transparent, divider 48px, divider calc(100% - 48px), transparent) no-repeat top / 100% 1px`, painted as the top edge of each list row, the log block in 1b and the footnote inside 1e's card. Structural borders (the sub-rail edge, the log strip's top edge) stay solid 1px divider.

**Arc gauge (1b).** An 88×88 SVG, `viewBox="0 0 88 88"`:

| Part | Value |
|---|---|
| Arc path | `M14 66 A38 38 0 1 1 74 66`: radius 38, centre about (44, 42.7), open at the bottom; the arc spans about 256° with a 104° gap |
| Stroke | 6px, round caps, no fill |
| Track | neutral-900, the full path |
| Value | the same path with `pathLength="100"` and `stroke-dasharray="<percent> 100"`; accent for VRAM, accent-600 for GPU |
| Value text | 17px weight 500, text colour, centred at y 50 ("7.4", "41 %") |
| Sub text | 10px neutral-500, centred at y 66 ("of 12 GB", "58 °C") |
| Label beside it | 16px gap; 14px weight 500 title, 12px neutral-500 line ("62 % in use", "idle between jobs") |
| Spacing | the two gauges sit 44px apart |

**Linear bars (1a, 1c, 1f, 1l).** 4px tall (3px in 1c), radius 2px, neutral-900 track; accent fill for VRAM, accent-600 for GPU. Stopped (1l): neutral-500 fill and the whole block at 55% opacity.

**Sparkline (1d).** 48px tall, 1.5px stroke in the gauge colour, filled below at 12% of the same colour.

**Status dot.** Running: an 8px accent circle (10px in 1a) with a `0 0 10px` accent glow. Stopped (1l): a 10px hollow ring, 2px neutral-500 border, no glow, and the heading turns neutral-300.

**Buttons are accent outlines, not fills.** Primary: 1px accent border, accent text, transparent background; hover fills accent at 12%, pressed 22%. Secondary: 1px divider border, text colour. Ghost: no border, accent text; the mockups override it to neutral-400 for tertiary actions (Restart, See log, Show details). Default padding 5.6px 10.08px at 14px; the large status-card buttons are 10px 18px at 15px. Icon buttons are 36×36 (1d). Icons sit 6px before the label.

**Disabled is 45% opacity** (`.btn:disabled`): "Open Invoke" while stopped (1l), "Remove Golem Studio" before the confirmation is typed (1j).

**Cards.** Surface fill, radius md, padding 14px 16px, no border or shadow.

**Tags.** 10px, padding 1px 7px, radius 6px. `.tag-accent` (accent-800 fill, accent-100 text) for the Updates count and "current"; `.tag-neutral` (neutral-800, neutral-100) for "live" and model types.

**Log.** Mono 12px. Timestamps and levels neutral-600, body neutral-400, the newest line neutral-300, the oldest line faded to 55–60% opacity. 1k lays rows out in columns of 64px, 44px and the rest, 12px apart; a WARN row gets an accent 8% fill, radius 4px, with the level in accent-300. The collapsed log strip (1a, 1l) is one line at the bottom: `caret-up`, time, message, and "Log" on the right in the UI font.

**Step list (1f) and check list (1h).** 18px icons: `check-circle` in the accent for done or passed, `circle-notch` in the accent for the current step, `circle` in neutral-600 for pending, `warning-circle` in neutral-300 for a warning. Finished steps drop to neutral-500 text.

**Dialog (1j).** Backdrop neutral-900 at 55%, covering everything below the title bar; the page behind at 50% opacity. Dialog 480px wide, padding 22px 24px, 14px gap. Checkboxes are 18px squares, radius 4px, accent fill with a `#161826` check. The typed confirmation is a `.field` with an `.input`.

## Icons

Phosphor, regular weight, from `@phosphor-icons/web` 2.1.1. Used in the mockups: `sparkle`, `minus`, `square`, `x`, `gear`, `gauge`, `scroll`, `wrench`, `arrow-square-out`, `stop`, `play`, `arrow-clockwise`, `arrow-circle-up`, `arrows-clockwise`, `shield-check`, `cube`, `clock-counter-clockwise`, `trash`, `check`, `check-circle`, `circle`, `circle-notch`, `plus-circle`, `minus-circle`, `warning`, `warning-circle`, `info`, `caret-up`, `caret-down`, `arrow-line-down`, `copy`, `download-simple`.
