# GameObjects.js

**Physics-powered game objects for p5.js**, built on [Matter.js](https://brm.io/matter-js/), the most widely used 2D physics engine for JavaScript.

GameObjects lets you make things that fall, bounce, collide, roll and stack, and manage lots of them at once with groups. It's designed for students learning to make games in p5.js: a small set of readable names, sensible defaults, and nothing to set up beyond one line.

Works with **p5.js 1.x and 2.x**, in global or instance mode.

```js
let player;

function setup() {
  createCanvas(800, 400);
  new GameObject(400, 390, 800, 20, { isStatic: true }); // a floor
  player = new GameObject(100, 100, 40);                  // a 40×40 box that falls onto it
}

function draw() {
  background(220);
  if (keyIsDown(RIGHT_ARROW)) player.velocityX = 5;
  // objects update and draw themselves after draw()
}
```

**📖 Learn:** open [`index.html`](index.html), the home page for the step-by-step guide, five example games with build-it-yourself tutorials, and the API reference. Every demo runs live, and you can edit its code right on the page.

**📚 API reference:** [`API.md`](API.md) lists every class, property and method (also on the site as `docs/api.html`).

---

## Setup

Load the scripts **in this order** in `index.html`:

```html
<script src="https://cdn.jsdelivr.net/npm/p5@2.3.4/lib/p5.js"></script>
<script src="https://cdn.jsdelivr.net/npm/p5.sound@0.4.2/dist/p5.sound.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js"></script>
<script src="https://cdn.jsdelivr.net/gh/dstein-art/gameObjects@v0.3/gameobjects.min.js"></script>
<script src="sketch.js"></script>
```

The help site and example games load p5.js, p5.sound and Matter.js (MIT licensed) from jsDelivr, so they need an internet connection. p5.sound is optional; GameObjects doesn't need it.

There's nothing to download: this works the same in the p5.js Web Editor and on your own computer.

The help site itself loads the local `gameobjects.js`, so it always runs the latest code.

---

## How it works

Every frame:

1. **Before your `draw()`:** each object's `update()` runs, then the physics engine moves everything one step and fires collision callbacks.
2. **Your `draw()`** runs. Read positions, handle keys, draw backgrounds.
3. **After your `draw()`:** the draw layers run, lowest number first. The world is layer 100 and draws every object (sorted by `depth`) through the camera. Other libraries (like [ProControls](https://procontrols.org), layer 200) and your own code (`p5.layers.add(name, order, fn)`) can add layers.
4. **Last, your `drawOnTop()`**, if you wrote one. It's optional, and it's the place for the score, messages and anything else that must be drawn *on top* of the objects. It's in screen space, so the camera doesn't move it.

```js
function drawOnTop() {
  text('Score: ' + score, 10, 20);
}
```

Units are **pixels** and **pixels per frame**. Angles (`rotation`, `direction`, `rotationSpeed`) follow p5's `angleMode()`, like `rotate()` does: radians, unless `setup()` calls `angleMode(DEGREES)`. `angle` is always radians.

---

## API

The full reference is in **[API.md](API.md)**. In brief:

| | |
|---|---|
| `new GameObject(x, y, w, h, options)` | One physical thing: a box, circle, polygon or picture that moves and collides |
| `new GameGroup(defaults)` | A collection of objects to make, loop through and collide as one |
| `world` | The physics world, created automatically: gravity, camera, walls, joints, pausing, debug view |
| `on('collide', ...)` / `onCollide` / `isTouching` / `ignore` | Reacting to touches, on objects and on groups. `on()`, `off()`, `once()` and `emit()` handle every event, your classes' own too. |
| `group[i]`, `group[i] = obj`, `group.player` | Members by position and by name |
| `obj.disabled`, `show()`, `hide()` | Turn an object off, or hide it |
| `loadScene('level1')` | Build a level from `scenes/level1.scene.json` |
| `GameObjects.classes`, `static about` | Make game objects for editors like power5.cc ([guide](docs/power5.html)) |
| `world.camera` | Follow, zoom and scroll |
| `GameObjects.spriteSheet()` | Cut sprite sheets into animation frames |

---

## Examples and help site

Everything to read and play with starts at **[`index.html`](index.html)** in the root of the project. Open it through a local web server (VS Code Live Server, or `npx serve .`), not by double-clicking it.

```text
index.html            home page: links to every section and example game
gameobjects.js        the library
API.md                the API reference (also built into docs/api.html)
docs/
  getting-started.html … levels-score.html   the 10 help sections
  examples.html       the example games
  example-*.html      one page per game: play it, then build it step by step
  api.html            the API reference, built from API.md
  examples/           the example games' sketch files, and each tutorial step
  demos/              the demo sketches used in the help sections
  src/                the help pages, written in Markdown
  build.py            turns docs/src/*.md into the HTML pages
```

### Example games

| | Shows |
|---|---|
| **Physics Sandbox** (5 steps) | Shapes, static objects, walls, groups, dragging, debug view |
| **Joints Playground** (5 steps) | `connect()`, `pin()`, springs, a rope bridge, dragging |
| **Breakout** (6 steps) | Zero gravity, `extends GameObject`, group collisions, pausing |
| **Platformer** (6 steps) | Keyboard control, jumping with `isTouching`, sensor coins, camera follow, HUD on top |
| **Space Shooter** (7 steps) | `lookAt`, `applyForce`, `lifespan`, `ignore()`, splitting rocks, animation from `p5.Graphics` |
| **Mochi's Snack Hunt** (5 steps) | The built-in `Mochi` character, levels as text, `gameManager` levels and lives, `restartLevel()`, patrolling enemies |

Each game has its own page with a step-by-step tutorial, and each is a single file in `docs/examples/`. To use one in the p5.js Web Editor, copy it into `sketch.js` (or use the copy icon on its page) and set up `index.html` as shown in [Setup](#setup).

### Editing the help site

The pages are written in Markdown in `docs/src/` (the API page comes from `API.md`). After editing them, rebuild the HTML with:

```bash
pip install markdown
python3 docs/build.py
```

Run the build after changing `gameobjects.js`, a demo or an example too. It stamps the site with a version number (`?v=...` on the end of each address), so browsers load the new files instead of old copies they saved.

### Releasing a new version for the CDN

Sketches load `gameobjects.min.js` from jsDelivr, which serves a tagged release of this GitHub repository and minifies `gameobjects.js` automatically. After changing `gameobjects.js`, commit and tag a new release:

```bash
git add -A
git commit -m "..."
git tag v0.3.1                 # a new tag for each release
git push && git push --tags
```

`@v0.3` in the setup lines always means the newest `v0.3.x` tag, so small releases need no change to the instructions (jsDelivr can take up to a day to pick up a new tag). For a new version like `v0.4.0`: change `@v0.3` to `@v0.4` in the README, `API.md`, `index.html` and `docs/src/getting-started.md`, bump the version in `gameobjects.js` and `package.json`, add a section to `docs/src/releases.md`, and rebuild the site. If it breaks sketches, also keep the old docs the way v0.1's are kept (below).

### Older versions

[`docs/releases.html`](docs/releases.html) (built from `docs/src/releases.md`) lists every major release, its breaking changes and its script lines. Add a section there for each new major release.

The v0.1 docs, API and examples are kept, as they were, in **`docs/v0.1/`**, with a copy of the v0.1 library (`docs/v0.1/gameobjects.js`) for their demos, so they keep working. Every link inside stays in that folder. Sketches that load `@v0.1` keep getting v0.1. The build script doesn't touch `docs/v0.1/`.

Every demo's code is editable right on the page, using [CodeMirror 5](https://codemirror.net/5/) (MIT) loaded from jsDelivr. Readers change it, press ▶ or Ctrl/⌘+Enter, and errors are shown with their line highlighted. Add a demo to a page with a line like:

```text
[[demo: my-sketch | 360 | keys]]                      docs/demos/my-sketch.js, 360px tall, with a keyboard hint
[[demo: examples/platformer | 800x500 | keys]]        an example game with its canvas size (scaled to fit)
```

### Publishing with GitHub Pages

Set Pages to deploy from the repository **root**. The home page is then `https://<you>.github.io/<repo>/`.

## Advanced: going straight to Matter.js

Every object exposes its Matter.js body as `obj.body` and the world exposes `world.engine`. `GameObjects.Matter` is the Matter.js library itself. Anything Matter.js can do, you can do here.

## License

MIT © David Stein
