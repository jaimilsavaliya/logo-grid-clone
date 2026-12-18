# Logo Grid clone (v3, studio rebuild)

A working clone of **https://one.design/logo-grid**. It's plain HTML, CSS and JS with no build step and no backend. Open `index.html` through any static server.

```
python3 -m http.server 8000   # then open http://localhost:8000
```

## Files

| File | What it does |
|---|---|
| `index.html` | Studio markup, following the original's DOM: top bar, canvas column, 320px settings panel, 84px rail, grid picker sheet, dialogs |
| `styles.css` | Design tokens measured from the live site (`g1 #111`, `g2 #1f1f1f`, `g3 #2a2a2a`, `g4 #3a3a3a`, `t2 #a3a3a3`, 10/8/18px radii and so on) |
| `engine.js` | Geometry. Holds the 27 grids + None (same ids, names, density ranges and angle/gap options as the original), the logic that repeats each grid outward, and a **planar arrangement** of segments and circular arcs into faces. This is what makes Shape Builder cells exact. It also handles joining same-colour cells into one shape and corner rounding |
| `app.js` | The app. Shape Builder, zoom and pan, panel controls, grid picker, undo/redo, exports, Brand Library, search palette |
| `assets/paper.jpg` | Generated paper texture for the Pro card |

## How it was checked against the original

I drove both sites in headless Chromium at 1440×900 and diffed the screenshots pixel by pixel:

| State | Mean pixel diff (0–255) |
|---|---|
| Canvas on first load (grid lines) | **0.0** (identical) |
| Canvas after the same 7 clicks and 1 drag (17 filled cells) | **0.15** |
| Light canvas with hover highlight | **0.27** |
| Whole page on first load | 2.3 (left over: the brand wordmark and the Pro card's paper photo) |
| Grid picker sheet | 5.2 (sheet and card positions match exactly; only the thumbnails differ slightly) |

Measured layout boxes match the original, for example: workspace columns 1004 / 320 / 84 px, stage at [286, 253, 448, 448], picker sheet 360 px with 104×78 cards.

## Features

- **Grids**: all 27 plus None. Each has its own density label and range, Angle or Gap where it applies, Rotation, Shift right/down and Line thickness. The grid repeats outward like the original. You can stack a second grid (Grid 2). *Logo follows the grid* carries the logo along when the grid changes
- **Shape Builder**: click or drag to fill, Alt-click or Erase to empty, right-click for a menu. Cells of one colour join into one shape
- **Mirror** left/right and top/bottom, and **turn copies** 2–8 times round the middle
- **Shapes**: line, rectangle, triangle and circle, drawn with snapping (Shift and Alt modifiers work). Select to move or resize, arrow keys to nudge, *Extend to edges* for lines, rotation, *Logo follows shapes*
- **Style**: up to 10 colours with hex entry and drag-to-reorder, Filled or Outline, corner radius with an option to round inner corners too
- **Logo**: export as Logo only, Whole square or On its grid. Background none or a colour, plus *Room round it*
- **Export**: SVG (one path per colour), PDF, PNG and WebP at 512, 1080 or 2048 px, a ZIP logo pack (SVG, PNGs, favicons, manifest) and a draw-on WebM video
- **Other**: undo/redo, zoom menu, pinch/Ctrl+scroll zoom, Space or Hand to pan, `'` to hide the grid, light/dark canvas (Colour 1 swaps between white and #111 like the original), Brand Library and autosave in localStorage, `/` or Ctrl+K search palette, tools mega-menu, primary nav, What's new, How to

## Not copied, on purpose

The original's 3.25 MB minified bundle and 842 KB CSS weren't copied. All the code here is new; the original was used only as a reference for layout, behaviour and grid maths. There are no accounts or payments, and Upgrade/Pro labels have been removed so everything is free and unlocked. The One Design name and mark are kept only to make the study clone faithful; this project isn't affiliated with One Design.
