# Release History

Every major release of GameObjects.js, newest first. Each one lists the lines that load it, what changed, and where its help files are.

Small releases (like v0.2.1) fix things without breaking sketches, and your sketch picks them up by itself: `@v0.2` in the script line always loads the newest v0.2 release. A **major** release (like v0.2 after v0.1) can change how things work, so a sketch only moves to it when you change the script line. Sketches that load `@v0.1` keep getting v0.1.

## v0.3 (current)

**Released December 6, 2026** · Help files: [Learn](getting-started.html) · [API Reference](api.html) · [Example Games](examples.html) · [Making Game Objects for power5](power5.html)

v0.3 lets editors like power5.cc list GameObjects' game objects, and those of other libraries built on it, in their Scene Editor. **There are no breaking changes:** a sketch that works with v0.2 works the same with v0.3. Only the script line changes, from `@v0.2` to `@v0.3`.

### Load the scripts in this order in `index.html`

```html
<!-- 1. p5.js and p5.sound -->
<script src="https://cdn.jsdelivr.net/npm/p5@2.3.4/lib/p5.js"></script>
<script src="https://cdn.jsdelivr.net/npm/p5.sound@0.4.2/dist/p5.sound.min.js"></script>
<!-- 2. the physics engine -->
<script src="https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js"></script>
<!-- 3. GameObjects -->
<script src="https://cdn.jsdelivr.net/gh/dstein-art/gameObjects@v0.3/gameobjects.min.js"></script>
```

### New in v0.3

- **[Making Game Objects for power5](power5.html):** a new page on writing game objects, or a whole library of them, for power5.cc's Scene Editor.
- **`static about`** on a class says how an editor shows it: a label, an icon, a category and a sentence of help. GameObject, Mochi and the world have one. `GameObjects.aboutOf(cls)` reads it.
- **`GameObjects.classes`** lists the classes scenes can use, by name. A library adds its own: `GameObjects.classes.MovingPlatform = MovingPlatform`.
- **`power5Libraries`:** GameObjects adds itself to this global list, for editors to find. Nothing in GameObjects depends on it.
- **Scenes:** an object can say which library its class comes from (`"lib": "platformkit"`). If that library isn't loaded, the object is left out with a message, and the rest of the scene still loads.

## v0.2

**Released November 29, 2026** · Help files: the current ones ([Learn](getting-started.html) · [API Reference](api.html) · [Example Games](examples.html)), since v0.3 only added to them

v0.2 makes GameObjects, the [ProControls](https://procontrols.org) library and the power5.cc editor share one way of doing things: events, properties, groups and scenes all work the same way in all three.

### Load the scripts in this order in `index.html`

```html
<!-- 1. p5.js and p5.sound -->
<script src="https://cdn.jsdelivr.net/npm/p5@2.3.4/lib/p5.js"></script>
<script src="https://cdn.jsdelivr.net/npm/p5.sound@0.4.2/dist/p5.sound.min.js"></script>
<!-- 2. the physics engine -->
<script src="https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js"></script>
<!-- 3. GameObjects -->
<script src="https://cdn.jsdelivr.net/gh/dstein-art/gameObjects@v0.2/gameobjects.min.js"></script>
```

### Breaking changes

Check these when you move a sketch from v0.1 to v0.2.

#### 1. Angles follow `angleMode()`

`rotation`, `direction`, `rotationSpeed` and the `rotation:` option used to be degrees, always. Now they work like p5's `rotate()`: radians, unless the sketch calls `angleMode(DEGREES)`. In v0.2, `rotation: 45` means 45 radians (about seven turns).

**To fix it,** add one line to `setup()`:

```js
function setup() {
  createCanvas(640, 360);
  angleMode(DEGREES);   // angles in degrees, like v0.1
}
```

`angle` is still radians, as before. Scene files always use degrees.

#### 2. New built-in names on GameObject

GameObject now has `size`, `disabled`, `keep`, `show()`, `hide()`, `on()`, `off()`, `once()` and `emit()`. If a class of yours already uses one of these names for something else, the two get in each other's way:

- `this.size = 3` used to store a number. Now it **resizes** the object to 3 × 3 pixels. Rename yours, for example to `rockSize`.
- `this.disabled = true` now freezes the object, and `this.keep` decides whether [`loadScene()`](api.html#scenes-loadscene) keeps it.
- A class with its own `on()` or `emit()` method replaces the built-in one, and then collisions on that class stop working (`onCollide()` uses `on()`).
- A property written at the top of a class, like `size = 3` or `name = 'rock'`, hides the built-in one. GameObjects prints a warning in the console when it finds one.

#### 3. New built-in names on GameGroup

GameGroup now has `visible`, `disabled`, `show()`, `hide()`, `on()`, `off()` and `once()`. Setting `enemies.visible = false` used to just store a value; now it hides every enemy.

#### 4. `group[i] = obj` does something

In v0.1 it did nothing (and printed a warning). Now it puts `obj` in slot `i`, and the object that was there leaves the group, though it stays in the game. See [putting an object in a slot](groups.html#putting-an-object-in-a-slot).

#### Smaller changes

These are unlikely to matter, but they changed too:

- `obj.name` now updates the groups the object is in when it changes, so they can find it by name (`group.player`). For the same reason, `'player' in group` is `true` when a member is called `player`.
- GameObjects now defines a global `loadScene()`. A sketch's own `function loadScene` still replaces it.
- Collision handlers are stored differently inside an object (`obj._handlers`). Only code that reads that directly is affected.
- Warnings are shown once instead of every time, and all start with `GameObjects:`.

### New in v0.2

- **Events:** [`on()`, `off()`, `once()` and `emit()`](api.html#events) for collisions (`'collide'`, `'collideEnd'`, `'touching'`) and for your own classes' events. `onCollide()`, `onCollideEnd()` and `whileTouching()` still work.
- **Groups:** [`group[i] = obj`](groups.html#putting-an-object-in-a-slot), [members by name](groups.html#finding-a-member-by-name) (`level.player`), `group.visible`, `show()`, `hide()` and `group.disabled`. `group.create({ x, y, ... })` takes one object.
- **Turning objects off:** [`obj.disabled = true`](game-objects.html#turning-an-object-off) freezes an object and takes it out of collisions until you turn it on again. `show()` and `hide()` too.
- **Scenes:** [`loadScene('level1')`](api.html#scenes-loadscene) builds a level from a scene file, keeps objects marked `keep`, and hooks up their events.
- **For editors:** classes describe their [events](api.html#events-as-data) and [properties](api.html#properties-as-data) as data (`static events`, `static properties`).
- **Draw layers:** after `draw()`, everything that draws itself does it in a numbered [layer](api.html#draw-layers): the world is 100, [ProControls](https://procontrols.org) is 200, and your `drawOnTop()` runs after them all. Add your own with `p5.layers.add(name, order, fn)`, or set `world.autoDraw = false` and call `world.draw()` yourself to [take full control](api.html#taking-full-control-of-draw-order).
- **Starting over:** [`world.clear()`](api.html#starting-over) is the way to start a game over.

## v0.1

**Released November 16, 2026** (with fixes up to v0.1.7, November 22, 2026) · Help files: [Learn](v0.1/getting-started.html) · [API Reference](v0.1/api.html) · [Example Games](v0.1/examples.html) · [Home page](v0.1/index.html)

The first release: game objects with real physics for p5.js, built on Matter.js. It had `GameObject`, `GameGroup`, `GameWorld` (and the ready-made `world`), the camera, joints, sprite sheets and animation, `drawOnTop()`, the `GameManager` (`gameManager`) for score and levels, and Mochi, a ready-made character. In v0.1, rotation is always in degrees.

### Load the scripts in this order in `index.html`

```html
<!-- 1. p5.js and p5.sound -->
<script src="https://cdn.jsdelivr.net/npm/p5@2.3.4/lib/p5.js"></script>
<script src="https://cdn.jsdelivr.net/npm/p5.sound@0.4.2/dist/p5.sound.min.js"></script>
<!-- 2. the physics engine -->
<script src="https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js"></script>
<!-- 3. GameObjects -->
<script src="https://cdn.jsdelivr.net/gh/dstein-art/gameObjects@v0.1/gameobjects.min.js"></script>
```

The v0.1 help files are kept as they were, so a sketch that loads `@v0.1` always has docs that match it.
