# GameObjects.js API Reference

Every class, property and method in GameObjects.js. For a step-by-step introduction with live demos, see the [guide](docs/getting-started.html).

**Version 0.2.3** · Requires p5.js (1.x or 2.x) and Matter.js 0.20+ · Every version's changes: [release history](docs/releases.html) · Using v0.1? See the [v0.1 reference](docs/v0.1/api.html).

## Contents

- [Loading the library](#loading-the-library)
- [Units and conventions](#units-and-conventions)
- [The frame loop](#the-frame-loop)
- [Draw layers](#draw-layers)
    - [Adding your own layer](#adding-your-own-layer)
    - [Taking full control of draw order](#taking-full-control-of-draw-order)
- [drawOnTop()](#drawontop)
- [GameObject](#gameobject)
    - [Creating a game object](#creating-a-game-object)
    - [Shapes](#shapes)
    - [Object options](#object-options)
    - [Position and size](#position-and-size)
    - [Movement](#movement)
    - [Physical properties](#physical-properties)
    - [Appearance](#appearance)
    - [Collisions](#collisions)
    - [Mouse](#mouse)
    - [Animation](#animation)
    - [Groups and removal](#groups-and-removal)
    - [Extending GameObject](#extending-gameobject)
- [GameGroup](#gamegroup)
    - [Creating a group](#creating-a-group)
    - [Group members](#group-members)
    - [Looping and searching](#looping-and-searching)
    - [Changing and removing](#changing-and-removing)
    - [Group collisions](#group-collisions)
- [GameWorld](#gameworld)
    - [World options](#world-options)
    - [World properties](#world-properties)
    - [World methods](#world-methods)
    - [More than one world](#more-than-one-world)
    - [Walls](#walls)
    - [Joints](#joints)
- [GameManager](#gamemanager)
    - [Game manager properties](#game-manager-properties)
    - [Game manager methods](#game-manager-methods)
    - [Game manager callbacks](#game-manager-callbacks)
- [GameCamera](#gamecamera)
- [GameLink](#gamelink)
- [Mochi](#mochi)
    - [Creating Mochi](#creating-mochi)
    - [Mochi properties](#mochi-properties)
    - [Mochi methods](#mochi-methods)
    - [Extending Mochi](#extending-mochi)
- [Events](#events)
    - [on(), off() and once()](#on-off-and-once)
    - [Your own events: emit()](#your-own-events-emit)
    - [Events as data](#events-as-data)
- [Properties as data](#properties-as-data)
- [Scenes: loadScene()](#scenes-loadscene)
- [Starting over](#starting-over)
- [The GameObjects namespace](#the-gameobjects-namespace)
- [Collision targets and callbacks](#collision-targets-and-callbacks)
- [Input: mouse and keys](#input-mouse-and-keys)
    - [Keyboard](#keyboard)
    - [Key codes](#key-codes)
    - [Mouse (p5.js)](#mouse-p5js)
    - [GameObjects mouse extras](#gameobjects-mouse-extras)
    - [Touch screens](#touch-screens)
- [Color names](#color-names)
- [Changes in v0.2](#changes-in-v02)

---

## Loading the library

Load the scripts in this order in `index.html`:

```html
<script src="https://cdn.jsdelivr.net/npm/p5@2.3.4/lib/p5.js"></script>
<script src="https://cdn.jsdelivr.net/npm/p5.sound@0.4.2/dist/p5.sound.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js"></script>
<script src="https://cdn.jsdelivr.net/gh/dstein-art/gameObjects@v0.2/gameobjects.min.js"></script>
<script src="sketch.js"></script>
```

p5.sound is optional: GameObjects doesn't need it.

GameObjects adds these globals: **`world`** (a [GameWorld](#gameworld) created automatically), **`gameManager`** (a [GameManager](#gamemanager) created automatically), `GameWorld`, `GameObject`, `GameGroup`, `GameManager`, `Mochi`, [`loadScene()`](#scenes-loadscene) and the `GameObjects` namespace. It works in p5.js global mode and instance mode. If Matter.js isn't loaded first, it throws an error explaining how to fix it.

## Units and conventions

| Quantity | Unit |
|---|---|
| Position, width, height | pixels; `x` and `y` are the **centre** of an object |
| Velocity, speed | pixels per frame |
| `rotation`, `direction`, `rotationSpeed`, and angles you pass to methods | the sketch's `angleMode()`: **radians** unless you call `angleMode(DEGREES)` (0 = pointing right, positive = clockwise) |
| `angle` | radians |
| `lifespan`, `frameDelay` | frames |
| Colors | anything p5's `fill()` accepts: a [color name](#color-names) like `'red'`, `'#ff8800'`, `[255, 0, 0]`, `[255, 0, 0, 128]`, a `p5.Color`, or `null` for none |

Angles follow `angleMode()`, like p5's own `rotate()`. p5 starts in radians, so to work in degrees put `angleMode(DEGREES)` in `setup()`:

```js
function setup() {
  createCanvas(640, 360);
  angleMode(DEGREES);                                     // now rotation: 45 means 45 degrees
  new GameObject(320, 300, 300, 20, { isStatic: true, rotation: 15 });
}
```

The mode is read every time, so changing it part way through works. `angle` is always radians. Scene files always store degrees, whatever the mode (see [Scenes](#scenes-loadscene)).

Most methods that change an object return the object, so calls can be chained: `ball.setPosition(100, 50).setVelocity(3, 0)`.

## The frame loop

Each frame, while a world is current:

1. **Before `draw()`**, the world's `update()` runs: mouse dragging, each object's `update()`, one physics step (collision callbacks run here), then animations, lifespans and the camera.
2. **Your `draw()`** runs.
3. **After `draw()`**, the [draw layers](#draw-layers) run, lowest number first. The world is layer 100: its `draw()` draws every link and object (sorted by `depth`) through the camera. Other libraries, and your own code, can add layers of their own.
4. **Last, your `drawOnTop()`** runs, if the sketch has one (see [drawOnTop()](#drawontop)).

For the first 5 seconds a sketch runs, a small "created with GameObjects.org" note is shown in the top right, over everything, then it fades away.

If your sketch calls `world.update()` or `world.draw()` itself, the automatic step is skipped for that frame. Calling `update()` yourself switches `autoUpdate` off. Physics runs at a fixed step of 1/60 s per frame, so the game runs in slow motion if the frame rate drops.

## Draw layers

After your `draw()`, everything that draws itself does it in a numbered **layer**, lowest number first, so libraries that draw (GameObjects, and others like [ProControls](https://procontrols.org)) stack up in a known order. Your `drawOnTop()` runs after all of them.

| Layer | Order | What it draws |
|---|---|---|
| `'world'` | `100` | The game world: every link and object, through the camera |
| `'controls'` | `200` | [ProControls](https://procontrols.org)' on-screen controls, if that library is loaded |
| `drawOnTop()` | last | Your sketch's own top layer |

Each layer starts with the transform reset (screen space) and is wrapped in `push()` / `pop()`, so its settings don't leak into the next one.

### Adding your own layer

`p5.layers.add(name, order, fn)` adds a layer. `fn(p)` runs every frame, at its place in the order; `p` is the p5 instance. Adding a layer with a name that's already there replaces it.

```js
function setup() {
  createCanvas(640, 360);
  // a glow drawn over the game objects (100) but under the controls (200)
  p5.layers.add('glow', 150, (p) => {
    p.noStroke();
    p.fill(255, 220, 120, 60);
    p.circle(player.x, player.y, 120);
  });
}
```

| Function | Description |
|---|---|
| `p5.layers.add(name, order, fn)` | Add a layer (or replace the one with that name) |
| `p5.layers.remove(name)` | Take a layer off |
| `p5.layers.list()` | The layers, in order: `[{ name: 'world', order: 100 }, ...]` |

Leave gaps between your numbers (`150`, not `101`) so there's room for more later.

### Taking full control of draw order

`world.autoDraw = false` takes the world out of its layer. Then nothing draws the game objects until your sketch calls `world.draw()`, so you decide exactly when, among your own drawing and other libraries':

```js
function setup() {
  createCanvas(640, 360);
  world.autoDraw = false;          // I'll draw the world myself
}

function draw() {
  background(30);
  drawStars();                     // the sky, behind everything
  world.draw();                    // the game objects
  drawFog();                       // your own drawing, over the game objects
  // anything in a layer (for example on-screen controls) and drawOnTop() still come after draw()
}
```

Calling `world.draw()` in a frame also stops the world's layer drawing it a second time, even with `autoDraw` on.

## drawOnTop()

An optional function your sketch can define, like `setup()` and `draw()`. If it exists, GameObjects calls it every frame **after** all the game objects are drawn, so whatever it draws is on top: a score, lives, messages, a title or game-over screen.

```js
function draw() {
  background(220);
  // game logic: input, rules...
}

function drawOnTop() {
  fill(0);
  textSize(20);
  text('Score: ' + score, 10, 30);
}
```

- **Optional.** If it isn't defined, nothing changes.
- **Screen space.** It's drawn with the transform reset, so the camera doesn't move or zoom it. Use `world.camera.begin()` / `world.camera.end()` inside it to draw something in world coordinates.
- **Isolated.** Its drawing settings (`fill`, `textAlign`, `translate`, ...) are wrapped in `push()` / `pop()`, so they don't affect the next frame.
- **Always runs.** It runs even when `world.paused` is `true` or `world.autoDraw` is `false`.
- **After every layer.** It runs after all the [draw layers](#draw-layers), so it's on top of the world and of anything other libraries draw.
- **Instance mode:** set `p.drawOnTop = () => { ... }`.
- **Spelling:** if `drawOnTop` isn't defined but a function with a similar name is (for example `drawontop` or `postdraw`), a hint is printed in the console once.

---

## GameObject

One physical thing in the game.

### Creating a game object

```js
new GameObject(x, y)                          // a 40 × 40 box
new GameObject(x, y, size)                    // a square
new GameObject(x, y, width, height)
new GameObject(x, y, width, height, options)
new GameObject(x, y, size, options)
new GameObject({ x, y, width, height, ...options })   // everything in one object
```

If `x` and `y` are missing, the object is placed at the centre of the canvas. The new object is added to the current world (or `options.world`) and to `world.objects`.

### Shapes

Set with the `shape` option. Once made, `obj.shape` is read only.

| `shape` | Size | Notes |
|---|---|---|
| `'box'` (default) | `width` × `height` | `cornerRadius` rounds the corners. `'rect'` and `'rectangle'` also work. |
| `'circle'` | `width` is the diameter | Draws a line from the centre so you can see it roll (`showRotation`) |
| `'triangle'` | `width` is the diameter | Equal sides, one point facing right at rotation 0 |
| `'polygon'` | `width` is the diameter | `sides` sets the number of sides (default `6`) |
| `'custom'` | from the points | Give `vertices: [[x, y], ...]` around the centre. They should make a convex shape. |

### Object options

Every option can also be read and changed later as a property, unless it's marked otherwise.

| Option | Default | Description |
|---|---|---|
| `shape` | `'box'` | See [Shapes](#shapes) (only when creating) |
| `sides` | `6` | Sides of a `'polygon'` (only when creating) |
| `vertices` | | Points of a custom shape (only when creating) |
| `cornerRadius` | `0` | Rounded corners for boxes (set only when creating) |
| `isStatic` | `false` | Never moved by physics |
| `isSensor` | `false` | Detects touches but doesn't collide |
| `bounce` | `0.2` | `0` to `1` |
| `friction` | `0` | `0` (ice) to `1` (sticky). No grip unless you set it. |
| `airFriction` | `0` | Slows the object down all the time. Nothing slows down unless you set it. |
| `density` | `0.001` | Weight per area |
| `mass` | from density | Total weight |
| `rotation` | `0` | Starting angle, in the sketch's `angleMode()` |
| `angle` | `0` | Starting angle in radians (instead of `rotation`) |
| `fixedRotation` | `false` | Never spins |
| `color` | random pastel | The fill color (what p5's `fill()` sets), or `null` for none. Can also be set with the [`fill()`](#appearance) method. Any p5 color works, including the 148 [color names](#color-names). |
| `stroke` | `0` (black) | The outline color (what p5's `stroke()` sets), or `null` for none |
| `strokeWeight` | `1` | Outline thickness |
| `opacity` | `255` | `0` to `255` |
| `image` | `null` | A `p5.Image` or `p5.Graphics`, stretched to the object's size |
| `imageOffsetX`, `imageOffsetY` | `0` | Move the picture inside the object |
| `label` | `null` | Text drawn at the centre |
| `labelColor`, `labelSize` | `0`, `14` | |
| `visible` | `true` | `false` hides it (it still moves and collides) |
| `disabled` | `false` | `true` freezes it and takes it out of the game (see [Turning an object off](#turning-an-object-off)) |
| `depth` | `0` | Higher numbers are drawn on top |
| `flipX`, `flipY` | `false` | Mirror the drawing |
| `showRotation` | `true` | Line on circles showing rotation |
| `draggable` | `false` | Can be dragged with the mouse |
| `lifespan` | `Infinity` | Frames until the object destroys itself |
| `name` | `''` | Lets code find it: `group.player` in any group it's in (see [Members by name](#members-by-name)) |
| `keep` | `false` | [`loadScene()`](#scenes-loadscene) leaves it in the game |
| `data` | `{}` | For your own information: `obj.data.health = 3` |
| `group` | | A GameGroup (or array of groups) to join (only when creating) |
| `world` | the current world | The world to add the object to (only when creating) |

### Position and size

| Member | Description |
|---|---|
| `x`, `y` | Centre position. Setting it teleports the object. |
| `setPosition(x, y)` | Teleport. Keeps the velocity. |
| `rotation` | Angle, in the sketch's `angleMode()` |
| `angle` | Angle in radians, always |
| `lookAt(x, y)`, `lookAt(obj)` | Turn to face a point or object, and stop spinning |
| `size` | The width. Setting it sets the width and the height. |
| `width`, `height` | Size. Setting either resizes the physics shape. For circles, triangles and polygons, both change together. |
| `setSize(width, height)` | Resize. `height` defaults to `width`. |
| `distanceTo(x, y)`, `distanceTo(obj)` | Distance from the centre, in pixels |
| `isOffscreen(margin)` | `true` when the object is completely outside the camera's view, plus `margin` pixels (default `0`) |

**Moving static objects:** setting `x`, `y`, `rotation` or calling `setPosition()` on a static object in steps smaller than 50 px (or 0.5 radians) each frame counts as sliding, so things standing on it are carried along. Bigger jumps are teleports.

### Movement

| Member | Description |
|---|---|
| `velocityX`, `velocityY` | Velocity in pixels per frame |
| `setVelocity(vx, vy)` | Set both parts |
| `speed` | Pixels per frame. Setting it keeps the direction. |
| `direction` | Direction of travel, in the sketch's `angleMode()`. Setting it keeps the speed. |
| `rotationSpeed` | Spin per frame, in the sketch's `angleMode()` |
| `push(vx, vy)` | Add to the velocity. Ignores weight. |
| `applyForce(fx, fy)` | Push from the centre. Heavier objects move less. Values around `0.1`–`5` suit objects of normal size. |
| `moveToward(x, y, speed)`, `moveToward(obj, speed)` | Point the velocity at a target. `speed` defaults to `3`. Slows down to arrive exactly. |
| `moveForward(speed)` | Move the way the object is facing (its `rotation`). `speed` defaults to `3`. |
| `stop()` | Zero velocity and spin |

### Physical properties

| Property | Description |
|---|---|
| `isStatic` | Never moved by physics. Can be switched on and off. |
| `isSensor` | Overlaps instead of colliding, but still reports touches |
| `bounce` | `0` to `1`. Two touching objects use the higher bounce. |
| `friction` | `0` to `1`. Two touching objects use the lower friction. |
| `airFriction` | Slowing down over time |
| `density` | Changing it updates the mass |
| `mass` | Total weight |
| `fixedRotation` | Never spins |
| `body` | The Matter.js body, for advanced use |
| `world` | The GameWorld the object belongs to (read only) |

### Appearance

| Property | Description |
|---|---|
| `color` | The fill color, or `null` for none |
| `fill(...)` | Set `color` using the same arguments as p5's `fill()`: `obj.fill('red')`, `obj.fill(255, 0, 0)`, `obj.fill(0, 128)`, `obj.fill(null)`. Returns the object. |
| `stroke`, `strokeWeight` | The outline color (or `null` for none) and its thickness |
| `opacity` | `0` (invisible) to `255` (solid) |
| `image` | A picture instead of a shape |
| `imageOffsetX`, `imageOffsetY` | Move the picture inside the object |
| `label`, `labelColor`, `labelSize` | Text at the centre |
| `visible` | Hide or show. A hidden object still moves and collides. |
| `show()`, `hide()` | The same as `visible = true` and `visible = false`. Return the object. |
| `depth` | Drawing order |
| `flipX`, `flipY` | Mirror |
| `showRotation` | Line on circles |
| `draw()` | Draw the object now. The world normally does this. |

### Collisions

See [Collision targets and callbacks](#collision-targets-and-callbacks) for what `target` can be.

Collisions are [events](#events): `on('collide', target, fn)`. The three shortcuts call `on()`.

| Method | Returns | Description |
|---|---|---|
| `on('collide', target, fn)`, `onCollide(target, fn)` | object | Run `fn(thisObject, other)` once, when touching starts |
| `on('collideEnd', target, fn)`, `onCollideEnd(target, fn)` | object | Run `fn(thisObject, other)` once, when touching stops |
| `on('touching', target, fn)`, `whileTouching(target, fn)` | object | Run `fn(thisObject, other)` every frame while touching |
| `isTouching(target)` | boolean | Touching right now? |
| `getTouching()` | array | Everything touching this object |
| `ignore(target)` | object | Pass through `target` without colliding or reporting touches. Up to 30 objects or groups can have `ignore()` rules at the same time; destroying an object or calling `unignore()` frees its place. Prefer ignoring a whole group. |
| `unignore(target)` | object | Collide with `target` again |

### Mouse

| Member | Description |
|---|---|
| `isMouseOver()` | `true` if the mouse is over the object's shape (uses world coordinates) |
| `draggable` | Can be grabbed and thrown. Static objects are moved directly. |
| `isDragging` | `true` while the object is being dragged (read only) |

### Animation

| Member | Description |
|---|---|
| `addAnimation(name, frames, frameDelay, loop)` | Add an animation. `frames` is an array of `p5.Image` or `p5.Graphics`. `frameDelay` (default `6`) is how many frames each picture is shown. `loop` defaults to `true`. The first animation added starts playing. |
| `playAnimation(name, restart)` | Switch animation. If it's already playing it carries on, unless `restart` is `true`. |
| `pauseAnimation()` | Freeze on the current frame |
| `animation` | Name of the current animation, or `null` (read only) |
| `animationFrame` | Index of the current picture. Can be set. |
| `animationDone` | `true` when a non-looping animation has finished (read only) |

A playing animation is drawn instead of `image` and the shape. Use [`GameObjects.spriteSheet()`](#the-gameobjects-namespace) to cut frames out of a sheet.

### Groups and removal

| Member | Description |
|---|---|
| `groups` | Array of the groups the object is in (read only) |
| `isIn(group)` | Is the object in this group? |
| `destroy()` | Remove from the world, every group, joints, the camera and the mouse. Safe inside collision callbacks. |
| `destroyed` | `true` once destroyed |
| `lifespan` | Frames left before it destroys itself (`Infinity` = never) |
| `name`, `data` | A name to find it by, and your own information |
| `keep` | `true` and [`loadScene()`](#scenes-loadscene) leaves it in the game |

### Turning an object off

| Property | Description |
|---|---|
| `disabled` | `true` turns the object off: it's frozen where it is, and it takes no part in collisions (nothing hits it and it hits nothing). Its `update()` doesn't run, it can't be dragged, its events don't fire and its `lifespan` waits. It is still drawn, exactly as before: how a turned-off object looks is up to you. |

```js
door.disabled = true;     // frozen, and the player walks through it
door.opacity = 120;       // if you want it to look different, say so
door.disabled = false;    // back as it was, moving the way it was moving
```

Turned on again, the object gets back its own physics settings (`isStatic`, `isSensor`, what it [ignores](#collisions)) and the velocity and spin it had. Code can still change its properties while it's off: setting `door.isStatic = true` or `door.velocityX = 3` while it's disabled takes effect when it's turned on.

### Extending GameObject

Make your own kinds of object with `class ... extends GameObject` and override these two methods (your class can also have [its own events](#your-own-events-emit) and [properties for editors](#properties-as-data)):

| Method | Description |
|---|---|
| `update()` | Runs once every frame, just before the physics step. Empty by default. |
| `drawShape(p)` | Draws the object. `(0, 0)` is the object's centre, the drawing is already rotated and flipped, and `rectMode`, `ellipseMode` and `imageMode` are `CENTER`. `p` is the p5 instance: use `p.fill()`, `p.rect()` and so on. |

```js
class Enemy extends GameObject {
  constructor(x, y) {
    super(x, y, 30, { fixedRotation: true });
    this.data.health = 3;
  }
  update() {
    this.moveToward(player, 2);
  }
  drawShape(p) {
    p.fill('purple');
    p.circle(0, 0, this.width);
  }
}
```

Don't give your class its own property with a built-in name, like `speed = 5` or `x = 0` at the top of the class. That makes a plain property that hides the real one, so `enemy.speed = 10` would do nothing. Use a different name (`topSpeed`), or set the built-in one in the constructor after `super()`: `this.speed = 5`. GameObjects prints a warning in the console if it finds one.

---

## GameGroup

A collection of game objects. **Groups don't own objects:** an object can be in any number of groups, and taking it out of one (with `remove()` or `group[i] = other`) leaves it in the world, still drawn and colliding. Only `destroy()` takes an object out of the game.

### Creating a group

```js
let coins = new GameGroup();
let coins = new GameGroup({ shape: 'circle', isSensor: true, isStatic: true, color: 'gold' });
```

The optional object holds **defaults** for objects made with `create()`. Its `name` (if given) becomes the group's `name`. Each member gets its own copy of `data`, so `new GameGroup({ data: { hp: 3 } })` gives every enemy its own `hp`.

| Property | Description |
|---|---|
| `defaults` | The defaults used by `create()`. Can be changed. |
| `name` | For your own use |

### Group members

| Member | Returns | Description |
|---|---|---|
| `create(x, y, width, height, options)`, `create({ x, y, ...options })` | GameObject | Make a new object with the group's defaults (overridden by `options`) and add it to the group. Takes the same arguments as `new GameObject()`. Members don't inherit the group's `name`, but a `name` in `options` is used. |
| `add(...objects)` | group | Add objects or arrays of objects. Destroyed objects and existing members are skipped. |
| `remove(obj)` | group | Take an object out of the group. It stays in the world. |
| `has(obj)` | boolean | Is the object in this group? |
| `length`, `size` | number | Number of objects |
| `[i]`, `get(i)` | GameObject | Object at position `i`: `group[0]` is the first. `group[i] = obj` puts an object in that slot (see [Writing to a group by index](#writing-to-a-group-by-index)). |
| `group.player` | GameObject | The member named `player` (see [Members by name](#members-by-name)) |
| `first`, `last` | GameObject | First and last object |
| `random()` | GameObject | A random member |

### Looping and searching

Groups can be looped over with `for (let obj of group)`, or with an index and `group[i]`. It's safe to destroy objects while looping with `for...of`.

A group is **not an array**. It works like one where it can (`group[i]`, `group[i] = obj`, `length`, `for...of`), but array methods it doesn't list below, like `push()` and `sort()`, don't exist. `toArray()` gives you a real array.

| Method | Returns | Description |
|---|---|---|
| `forEach(fn)` | group | Run `fn(obj, index)` for each member |
| `filter(fn)`, `map(fn)` | array | Like the array methods |
| `find(fn)` | GameObject | First member where `fn(obj)` is true |
| `some(fn)`, `every(fn)` | boolean | Like the array methods |
| `toArray()` | array | A copy of the members as a plain array |
| `closestTo(x, y)`, `closestTo(obj)` | GameObject | The nearest member (an object is never closest to itself) |

### Writing to a group by index

`group[i] = obj` puts `obj` in slot `i`. Assigning only changes the slot:

- **An object from outside the group** takes slot `i`, and the object that was there **leaves the group but stays in the world**: it's still drawn and still collides. It isn't destroyed. To replace an object for good, destroy the old one yourself first:

  ```js
  enemies[0].destroy();
  enemies[0] = new GameObject(100, 50);   // the new one takes the empty slot
  ```

- **An object already in the group** trades places with the one in slot `i`, so nothing leaves. That makes swaps and sorting safe:

  ```js
  [cards[0], cards[1]] = [cards[1], cards[0]];        // swap two members

  let sorted = cards.toArray().sort((a, b) => a.x - b.x);
  for (let i = 0; i < sorted.length; i++) cards[i] = sorted[i];   // now in order, left to right
  ```

- **`group[group.length] = obj`** adds to the end, the same as `group.add(obj)`.
- `group[i] = group[i]` does nothing. Skipping past the end (`group[10] = obj` in a group of 3), or assigning something that isn't a live GameObject, does nothing and prints a warning once.

`group[i]` and `group.get(i)` read the same member.

### Members by name

When an object with a name joins a group, the group can find it by that name:

```js
let level = new GameGroup();
level.add(new GameObject({ x: 100, y: 50, name: 'player' }));
level.player.color = 'red';
world.objects.player;   // every object is in world.objects, so this works too
```

The name has to be a JavaScript name (letters, digits, `_` and `$`, not starting with a digit), like `player` or `coin2`. The name follows the object: it's cleared when the object leaves the group or is destroyed, and it moves if `obj.name` changes. A name the group itself uses (`length`, `add`, `visible`, `name`, ...) can't be used this way: it prints a warning once, and the group's own member wins. If two members have the same name, the first one keeps it (with a warning), and the next takes over if the first leaves.

### Changing and removing

| Method | Returns | Description |
|---|---|---|
| `set(properties)` | group | Assign the same properties to **every** member. To change one member, use its name or index: `group.player.color = 'red'`. |
| `visible` | boolean | `true` when every member is visible. Setting it shows or hides them all. |
| `show()`, `hide()` | group | Show or hide every member |
| `disabled` | boolean | `true` when every member is [disabled](#turning-an-object-off). Setting it turns them all off or on. |
| `destroyAll()` | group | Destroy every member |
| `draw()` | group | Draw the members now, sorted by `depth` |

```js
coins.set({ color: 'gold', bounce: 0.8 });   // every coin is gold and bouncy
```

`set()` always means "set these on every member". (In power5.cc, patches and panels use `set(name, value)` to set one thing by name; a group's `set()` doesn't work that way.)

### Group collisions

The same as for a single object, but they apply to **every** member, including ones added later. In callbacks, the first argument is the member involved.

| Method | Returns | Description |
|---|---|---|
| `on(event, target, fn)`, `once(...)`, `off(...)` | group | [Events](#events) for every member: `fn(member, ...)` |
| `onCollide(target, fn)` | group | `fn(member, other)` once, when touching starts |
| `onCollideEnd(target, fn)` | group | `fn(member, other)` once, when touching stops |
| `whileTouching(target, fn)` | group | `fn(member, other)` every frame while touching |
| `isTouching(target)` | boolean | Is any member touching `target`? |
| `ignore(target)` | group | Members pass through `target`. `group.ignore(group)` makes members ignore each other. |
| `unignore(target)` | group | Collide again |

`ignore()` can be used by up to 30 different groups and objects. Ignores add up: an object in a group that ignores walls won't hit walls, even if it's in other groups too.

---

## GameWorld

The physics world: gravity, every object, the camera, joints and drawing.

**You don't need to make one.** GameObjects creates a world when it loads and makes it available as the global **`world`**. Change its settings in `setup()`:

```js
function setup() {
  createCanvas(640, 360);
  world.gravityY = 0;      // a top-down game
  world.debug = true;
  new GameObject(100, 100, 40);
}
```

You can still make a world yourself, for example to pass options all at once. Making a world makes it the **current** world, the one new objects go into and the one `world` refers to:

```js
world = new GameWorld({ gravityY: 0, debug: true });
```

If your sketch declares its own `let world`, your variable is used instead of the built-in one, and the old style keeps working: `let world;` then `world = new GameWorld();` in `setup()`.

### World options

| Option | Default | Description |
|---|---|---|
| `gravityX` | `0` | Sideways gravity |
| `gravityY` | `1` | Downward gravity. Use `0` for space or top-down games. |
| `debug` | `false` | Draw physics outlines (see `debug` below) |
| `autoUpdate` | `true` | Update automatically before `draw()` |
| `autoDraw` | `true` | Draw the world in its [layer](#draw-layers) (layer 100) after `draw()`. Turn it off to call `world.draw()` yourself: see [Taking full control of draw order](#taking-full-control-of-draw-order). For text on top, use [`drawOnTop()`](#drawontop) instead. |
| `timeScale` | `1` | Speed of time: `0.5` is slow motion |
| `background` | `null` | If set, the world clears the canvas with this color before drawing |
| `width`, `height` | the canvas | The size of the world (see [A world bigger than the screen](#a-world-bigger-than-the-screen)) |

### World properties

| Property | Type | Description |
|---|---|---|
| `gravityX`, `gravityY` | number | Gravity. Read or change any time. |
| `objects` | GameGroup | Every object in the world |
| `camera` | GameCamera | The camera (see [GameCamera](#gamecamera)) |
| `paused` | boolean | `true` freezes physics, animations and lifespans. Objects are still drawn. |
| `timeScale` | number | `1` is normal, `0.3` slow motion, `2` fast |
| `debug` | boolean | Draws every physics outline: green normally, red while touching, orange for sensors, with a magenta cross at each centre |
| `background` | color or `null` | Clears the canvas before the world draws |
| `width`, `height` | number | The size of the world, from `(0, 0)` to `(width, height)`. It's the canvas size until you set it. Once set, the camera stays inside it and `addWalls()` walls it in. Set it to `null` to go back to the canvas size. |
| `autoUpdate`, `autoDraw` | boolean | Automatic update and draw (see [The frame loop](#the-frame-loop)) |
| `mouseX`, `mouseY` | number | Mouse position in **world** coordinates (read only). Differs from p5's `mouseX` once the camera moves. |
| `mouse` | `{ x, y }` | Both of the above at once (read only) |
| `dragging` | GameObject or `null` | The object being dragged with the mouse (read only) |
| `links` | array of GameLink | Every joint in the world (read only) |
| `frame` | number | How many physics steps have run (read only) |
| `engine` | Matter.Engine | The Matter.js engine, for advanced use |

### World methods

| Method | Returns | Description |
|---|---|---|
| `setGravity(x, y)` | world | Set both parts of gravity |
| `setSize(width, height)` | world | Set `width` and `height` together |
| `update()` | world | Run one frame: dragging, `update()` on each object, physics, collisions, animations, lifespans, camera. Called automatically. |
| `draw()` | world | Draw all links and objects through the camera. Called automatically. |
| `addWalls(options)` | GameGroup | Static walls around the world (the canvas, unless you've set `width` and `height`). See [Walls](#walls). |
| `connect(a, b, options)` | GameLink | Join two objects. See [Joints](#joints). |
| `pin(obj, x, y, options)` | GameLink | Pin an object to a point in the world. See [Joints](#joints). |
| `objectsAt(x, y)` | array | Objects under a point (world coordinates) |
| `raycast(x1, y1, x2, y2, width)` | array | Objects crossed by a line, nearest to `(x1, y1)` first. `width` defaults to `1`. |
| `clear()` | world | **Start over:** destroy every object and link, walls and [kept](#scenes-loadscene) objects too. Groups keep their settings and collision rules. See [Starting over](#starting-over). |
| `makeCurrent()` | world | Make this the current world: new objects go into it, it runs automatically, and the global `world` refers to it |

### More than one world

Most games need only one world. Use `world.clear()` to restart or change levels. A second world is useful when you want two separate physics scenes, such as a title screen with its own falling letters while a paused game waits underneath.

- Only the **current** world (the newest, or the one you called `makeCurrent()` on) updates and draws by itself. Run any other world with `otherWorld.update()` and `otherWorld.draw()`.
- New objects go into the current world, or the world given in their `world` option. Objects can't move between worlds.
- The limit of 30 groups/objects using `ignore()` is shared by all worlds.

### Walls

`world.addWalls(options)` makes four static walls around the world, which is the canvas unless you've set `world.width` and `world.height` (or around any rectangle you give it) and returns them as a GameGroup. The group also has `top`, `bottom`, `left` and `right` properties.

| Option | Default | Description |
|---|---|---|
| `x`, `y`, `width`, `height` | `0`, `0`, `world.width`, `world.height` | The area to wall in |
| `thickness` | `100` | Wall thickness. The walls sit just outside the area. |
| `color`, `stroke` | `null` | Invisible by default |
| `bounce`, `friction` | `0.2`, `0` | |
| `top` | `true` | `false` leaves the top open |

```js
let walls = world.addWalls();
walls.bottom.destroy();                                    // an open bottom, like Breakout
world.addWalls({ x: 0, y: 0, width: 2000, height: 1400 }); // walls around one area
```

### A world bigger than the screen

Physics has no edges: objects can be anywhere, even far off the canvas. To make a level bigger than the screen, give the world a size, and the camera and the walls use it:

```js
function setup() {
  createCanvas(640, 360);              // the screen shows 640 × 360...
  world.setSize(2000, 1200);           // ...of a 2000 × 1200 world
  world.addWalls();                    // walls around the whole world
  player = new GameObject(100, 1100, 40, { fixedRotation: true });
  world.camera.follow(player);         // the camera follows, and stops at the world's edges
}
```

- **The camera stays inside the world:** it never shows past `(0, 0)` or `(width, height)`, even when it follows the player to an edge, or when you set `world.camera.x` yourself. When zoomed out, it keeps the whole view inside. A world smaller than the screen stays centred.
- **`addWalls()`** walls in the whole world.
- Until you set them, `world.width` and `world.height` are the canvas size and the camera can go anywhere, as before.

### Joints

`world.connect(a, b, options)` joins two GameObjects. `world.pin(obj, x, y, options)` joins one object to a fixed point in the world (`x` and `y` default to the object's position). Both return a [GameLink](#gamelink).

| Option | `connect` default | `pin` default | Description |
|---|---|---|---|
| `length` | current distance | current distance | Distance to keep |
| `stiffness` | `0.7` | `1` | `1` = solid rod, `0.01` = very stretchy |
| `damping` | `0` | `0` | `0` to `1`. Higher values stop the wobbling sooner. |
| `offsetA`, `offsetB` | `{x: 0, y: 0}` | | `connect`: attach points on `a` and `b`, from their centres |
| `offset` | | `{x: 0, y: 0}` | `pin`: attach point on the object, from its centre |

```js
world.connect(a, b, { length: 100, stiffness: 0.02, damping: 0.05 });  // a spring
world.pin(ball, 320, 40);                                             // a pendulum
```

---

## GameManager

Every sketch has one, as **`gameManager`**, created automatically. It keeps the score and the level, knows whether the game is on, and calls your callback functions when the game and its levels start and end.

```js
function setup() {
  createCanvas(640, 360);
  gameManager.levels = 3;
  gameManager.startGame();          // calls gameStarted(), then levelStarted(1)
}

function levelStarted(level) {
  world.clear();
  // build level 1, 2 or 3
}

function draw() {
  if (player.isTouching(exit)) gameManager.endLevel();   // levelEnded(1), then levelStarted(2)
  if (player.y > height) gameManager.endGame();          // gameEnded(false)
}
```

### Game manager properties

| Property | Type | Description |
|---|---|---|
| `score` | number | The score. `startGame()` sets it to `0`. |
| `highScore` | number | The best score since the page loaded. Updated whenever `score` goes above it. Set it from `getItem()` to remember it between visits. |
| `level` | number | The current level: `1` for the first, `0` before the game starts |
| `levels` | number | How many levels the game has. Finishing the last one ends the game with `won` set to `true`. Default `Infinity` (levels never run out). |
| `state` | string | `'title'` before the first `startGame()`, `'playing'` while the game is on, `'over'` after it ends |
| `isPlaying` | boolean | `state === 'playing'` (read only) |
| `isOver` | boolean | `state === 'over'` (read only) |
| `won` | boolean | `true` if the game ended because the last level was finished |

### Game manager methods

| Method | Returns | Description |
|---|---|---|
| `startGame()` | gameManager | Start, or restart: `score` `0`, `level` `1`, `state` `'playing'`. Calls `gameStarted()`, then `levelStarted(1)`. |
| `endLevel()` | gameManager | Finish the current level. Calls `levelEnded(level)`, then `levelStarted(level + 1)`. After the last level (see `levels`), it ends the game and calls `gameEnded(true)` instead. Does nothing unless the game is playing. |
| `restartLevel(options)` | gameManager | Play the current level again from the start: calls `levelStarted(level)` again (not `levelEnded()`), and `level` stays the same. The score goes back to what it was when the level began; pass `{ keepScore: true }` to keep it. Does nothing unless the game is playing. |
| `endGame()` | gameManager | End the game now. Calls `gameEnded(false)`. Does nothing unless the game is playing. |
| `addScore(points)` | gameManager | Add to the score (`1` if left out). A negative number takes points away. |

`startGame()`, `endLevel()`, `restartLevel()` and `endGame()` are all safe to call from anywhere, including inside collision callbacks: if the physics is in the middle of a step, the game manager waits until the step is over. Calling the same one more than once in a single step counts once, so two coins collected together can't skip a level.

### Game manager callbacks

Write any of these functions in your sketch and the game manager calls them. All are optional. In instance mode, put them on the p5 instance (`p.gameStarted = () => {...}`).

| Function | Called |
|---|---|
| `gameStarted()` | By `startGame()`, before the first level starts |
| `levelStarted(level)` | When a level begins: `1` straight after `gameStarted()`, then after each `endLevel()`, and again after `restartLevel()` |
| `levelEnded(level)` | By `endLevel()`, with the number of the level that was finished |
| `gameEnded(won)` | By `endGame()` (`won` is `false`), or after the last level (`won` is `true`) |

If GameObjects finds a function whose name differs only in capitals, like `gamestarted()`, it prints a hint in the console.

---

## GameCamera

Every world has one, as `world.camera`. It chooses which part of the world is shown. By default it shows the canvas area, so world and screen coordinates match.

| Member | Description |
|---|---|
| `x`, `y` | The world point at the centre of the screen. Defaults to the centre of the canvas. If the world has a size (`world.width`, `world.height`), the camera stays inside it. |
| `zoom` | `1` is normal, `2` is twice as close |
| `follow(obj, ease, offsetX, offsetY)` | Follow an object each frame. `ease` (default `0.1`) is how much of the gap closes per frame: `1` locks on. Offsets shift the view. Stops automatically if the object is destroyed. |
| `stopFollowing()` | Stop following |
| `reset()` | Back to the canvas centre, zoom `1`, not following |
| `screenToWorld(x, y)` | Convert a screen point to `{ x, y }` in the world |
| `worldToScreen(x, y)` | Convert a world point to `{ x, y }` on the screen |
| `viewBounds()` | `{ left, top, right, bottom }` of the visible area, in world coordinates |
| `begin()`, `end()` | Draw your own things in world space between these two calls |

---

## GameLink

A joint made by `world.connect()` or `world.pin()`.

| Member | Description |
|---|---|
| `a`, `b` | The two objects (`a` is `null` for a pin) |
| `length` | Distance to keep. Can be changed. |
| `stiffness` | `0` to `1`. Can be changed. |
| `visible` | Draw the link as a line (default `true`) |
| `stroke`, `strokeWeight` | Line style (default `80`, `2`) |
| `destroy()` | Remove the joint. Joints are also removed when either object is destroyed. |
| `destroyed` | `true` once removed |
| `constraint` | The Matter.js constraint, for advanced use |

---

## Mochi

A ready-made character: a `GameObject` with a face. Its eyes blink and look around, it has moods, and it squishes when it lands. It also knows how to walk and jump. Mochi is a `GameObject`, so everything in the [GameObject](#gameobject) section works on it too: collisions, groups, dragging, `destroy()` and more.

```js
let mochi = new Mochi(200, 100);                              // 48 pixels, rice-cake white
let pinky = new Mochi(300, 100, 40, { color: 'pink' });       // any size and color

function draw() {
  let direction = 0;
  if (keyIsDown(LEFT_ARROW)) direction = -1;
  if (keyIsDown(RIGHT_ARROW)) direction = 1;
  mochi.walk(direction);
}

function keyPressed() {
  if (key === ' ') mochi.jump();
}
```

### Creating Mochi

```js
new Mochi(x, y)
new Mochi(x, y, size)
new Mochi(x, y, size, options)
new Mochi(x, y, options)        // size 48
```

`size` is the width and height in pixels (default `48`). `options` takes any [GameObject option](#object-options), plus these:

| Option | Default | Description |
|---|---|---|
| `color` | `'#fbf3e6'` | The body color: the creamy white of a rice cake |
| `stroke` | `'#d8c3a8'` | The outline color |
| `mood` | `'happy'` | The starting mood (see `mood` below) |
| `walkSpeed` | `4` | How fast `walk()` moves |
| `jumpPower` | `11` | How high `jump()` goes |
| `reactions` | `true` | Look surprised after falling from higher than it can jump |
| `naps` | `true` | Get sleepy after sitting still for 6 seconds |
| `cheeks` | `true` | Draw pink cheeks |

Mochi has `fixedRotation: true` and rounded corners by default, so it stays upright. Like any GameObject, everything can also go in one object: `new Mochi({ x: 200, y: 100, size: 40, mood: 'sleepy' })`.

### Mochi properties

| Property | Type | Description |
|---|---|---|
| `mood` | string | `'happy'`, `'surprised'`, `'sleepy'`, `'hurt'` or `'angry'`. Changes the eyes and the mouth. |
| `expression` | string | The face showing right now: a `react()`, a nap, or the `mood` (read only) |
| `isOnGround` | boolean | `true` while standing on something solid: the floor, a platform, another object. Not a wall beside it, and not a sensor. (read only) |
| `facing` | number | `1` facing right, `-1` facing left. `walk()` sets it. |
| `walkSpeed`, `jumpPower` | number | Change them any time |
| `reactions`, `naps`, `cheeks` | boolean | See the options above |

### Mochi methods

| Method | Returns | Description |
|---|---|---|
| `walk(direction)` | mochi | `-1` walk left, `1` walk right, `0` stop. Call it every frame (in `draw()`). |
| `jump(power)` | boolean | Jump, but only when standing on something. Returns `true` if it jumped. `power` defaults to `jumpPower`. |
| `watch(target)` | mochi | The eyes follow `target`: a GameObject, a point `{ x, y }`, or `'mouse'`. `watch(null)` goes back to looking where it's walking and glancing around. |
| `react(mood, seconds)` | mochi | Show a mood for a moment (default `1` second), then go back to `mood` |
| `say(text, seconds)` | mochi | A speech bubble above Mochi for a few seconds (default `2.5`). `say('')` removes it. |

### Extending Mochi

Mochi does all its animation (blinking, squishing, looking around) while it's drawn. So a class that extends Mochi can write its own `update()` without calling `super.update()`:

```js
class Hero extends Mochi {
  update() {
    if (this.y > height) this.setPosition(100, 100);   // fell off? back to the start
  }
}
```

To draw something extra, like a hat, override `drawShape(p)`, call `super.drawShape(p)` first, then draw on top. The drawing is already moved to Mochi's center.

---

## The GameObjects namespace

| Member | Description |
|---|---|
| `GameObjects.spriteSheet(image, frameWidth, frameHeight, count, start)` | Cut a sprite sheet into an array of frames, reading left to right, top to bottom. `frameHeight` defaults to `frameWidth`. `count` (default: all) and `start` (default `0`) choose a run of frames. |
| `GameObjects.world` | The current world (the same as the global `world`) |
| `GameObjects.currentWorld` | The current world |
| `GameObjects.Matter` | The Matter.js library |
| `GameObjects.version` | `'0.2.3'` |
| `GameObjects.GameWorld`, `.GameObject`, `.GameGroup`, `.GameCamera`, `.GameLink`, `.Mochi` | The classes |
| `GameObjects.loadScene(scene)` | The same as the global [`loadScene()`](#scenes-loadscene) |
| `GameObjects.scenes` | Scene files handed to `loadScene()` without fetching: `GameObjects.scenes['scenes/level1.scene.json'] = text` |
| `GameObjects.eventsOf(cls)`, `GameObjects.propertiesOf(cls)` | Every [event](#events-as-data) or [property](#properties-as-data) a class declares, its parents' included. Work for `GameWorld` too. |
| `GameObjects.classes` | The game object classes scenes and editors can use, by name: `{ GameObject, Mochi }` to start with. Add yours: `GameObjects.classes.Robot = Robot` (see [Making game objects for power5](docs/power5.html)). |
| `GameObjects.aboutOf(cls)` | A class's `static about` (how editors show it), its parents' included |
| `GameObjects.sceneTools` | `make(line, where)` and `findClass(name, lib)`, for scene editors |

GameObjects also adds itself to the global `power5Libraries` array (id `'gameobjects'`), which editors like power5.cc read. See [Making game objects for power5](docs/power5.html).

```js
let sheet = await loadImage('hero.png');
let run = GameObjects.spriteSheet(sheet, 48, 48, 4, 4);   // frames 4, 5, 6, 7
```

---

## Events

Things that happen to an object are **events**. Collisions are events, and your own classes can add more.

| Event | When | Handler |
|---|---|---|
| `'collide'` | the object starts touching the target | `fn(me, other)`, once |
| `'collideEnd'` | it stops touching the target | `fn(me, other)`, once |
| `'touching'` | while it touches the target | `fn(me, other)`, every frame |

Event names are lowerCamel and have no "on" in front.

### on(), off() and once()

GameObject and GameGroup both have these. The target is optional (see [Collision targets](#collision-targets-and-callbacks)).

| Method | Returns | Description |
|---|---|---|
| `on(event, target, fn)`, `on(event, fn)` | object | Run `fn` every time the event happens. An event can have many handlers. |
| `once(event, target, fn)`, `once(event, fn)` | object | The same, but only the first time |
| `off(event)` | object | Take off every handler for the event |
| `off(event, fn)` | object | Take off that handler |
| `off(event, target)`, `off(event, target, fn)` | object | Take off the handlers for that target |
| `emit(event, ...args)` | object | Fire an event (GameObject only, see below) |

```js
player.on('collide', coins, (me, coin) => {
  coin.destroy();
  gameManager.addScore(1);
});
player.once('collide', lava, () => player.say('Ouch!'));
player.off('collide', coins);
```

`onCollide(target, fn)`, `onCollideEnd(target, fn)` and `whileTouching(target, fn)` are shortcuts for `on('collide', ...)`, `on('collideEnd', ...)` and `on('touching', ...)`.

A misspelled event name never fires, so `on()` checks it against the events the class declares, and prints a hint once: `GameObjects: Robot has no event 'colide'. Did you mean 'collide'?` For a group, the check waits a frame, so its members exist by then.

Handlers don't run while an object is [disabled](#turning-an-object-off).

### Your own events: emit()

A class of yours can have events of its own. Declare them in `static events` (see the next section), fire them with `this.emit(event, ...args)`, and every handler hooked up with `on()` runs as `fn(me, ...args)`. Handlers on the object's groups run too.

```js
class Robot extends GameObject {
  static events = {
    defeated: { label: 'Is defeated', args: ['me', 'by'], help: 'Runs when {me} runs out of health.' },
  };
  hit(by) {
    this.data.hp -= 1;
    if (this.data.hp <= 0) this.emit('defeated', by);
  }
}

robot.on('defeated', (me, by) => {
  me.destroy();
  gameManager.addScore(10);
});
```

With a target, `on(event, target, fn)` runs only when the first argument after `me` is that object (or a member of that group).

### Events as data

Every class lists its events in a `static events` object, keyed by event name. Editors like power5.cc read it for their Events panel and autocomplete. GameObject's own:

```js
static events = {
  collide:    { label: 'Starts touching', args: ['me', 'other'], target: true, help: 'Runs once when {me} starts touching {with}.', verb: 'Hits' },
  collideEnd: { label: 'Stops touching',  args: ['me', 'other'], target: true, help: 'Runs once when {me} stops touching {with}.', verb: 'Leaves' },
  touching:   { label: 'While touching',  args: ['me', 'other'], target: true, help: 'Runs every frame while {me} is touching {with}.', verb: 'Touches' },
};
```

| Key | Meaning |
|---|---|
| `label` | A short description for a menu |
| `args` | The names of the handler's arguments |
| `target` | `true` if the event takes a target ("with") |
| `help` | A sentence explaining it. `{me}` is the object and `{with}` is the target. |
| `verb` | A word for it in a sentence ("player Hits coin") |

`GameObject.eventsOf(Robot)` returns every event of a class, walking up the class chain: Robot's own, plus GameObject's. A subclass's entry wins over its parent's.

---

## Properties as data

GameObject, Mochi and GameWorld list their settable properties in `static properties`, so editors can build panels for them. Each entry says what kind of value it is:

```js
static properties = {
  bounce: { kind: 'number', label: 'Bounce', min: 0, max: 1, step: 0.05, def: 0.2, help: 'How bouncy it is ...' },
  isStatic: { kind: 'bool', label: 'Static', def: false, help: '...' },
  // ...
};
```

| `kind` | Value |
|---|---|
| `'number'` | a number, with optional `min`, `max` and `step` |
| `'bool'` | `true` or `false` |
| `'color'` | a color |
| `'select'` | one of `options` (an array) |
| `'text'` | a string |
| `'angle'` | an angle: panels show degrees, and code uses `angleMode()` |

Every entry also has `label`, `def` (the default) and `help`. GameObject declares `name`, `x`, `y`, `width`, `height`, `size`, `rotation`, `color`, `stroke`, `strokeWeight`, `opacity`, `label`, `labelColor`, `labelSize`, `depth`, `flipX`, `flipY`, `visible`, `bounce`, `friction`, `airFriction`, `density`, `isStatic`, `isSensor`, `fixedRotation`, `disabled`, `draggable`, `keep`, `lifespan` and `showRotation`. Mochi adds `mood`, `walkSpeed`, `jumpPower`, `reactions`, `naps` and `cheeks`, and changes some defaults. GameWorld declares `width`, `height`, `gravityX`, `gravityY`, `timeScale`, `background`, `paused` and `debug`.

`GameObject.propertiesOf(Mochi)` returns every property of a class, its parents' included. Your own classes can declare theirs the same way.

---

## Scenes: loadScene()

A scene is a JSON file that lists the objects in a level and where they are. Keep them in a `scenes` folder: `scenes/level1.scene.json`.

```json
{
  "width": 640,
  "height": 360,
  "objects": [
    { "type": "GameObject", "name": "ground", "x": 320, "y": 345, "width": 640, "height": 30, "isStatic": true },
    { "type": "Robot", "name": "robot1", "x": 120, "y": 100, "data.hp": 3,
      "events": [{ "on": "collide", "with": "Coin", "call": "collectCoin" }] },
    { "type": "Mochi", "name": "player", "x": 60, "y": 300, "keep": true }
  ]
}
```

- **`type`** is a class: `GameObject`, `Mochi`, or a class of your sketch that extends GameObject. A class of yours is made with `new Robot(x, y)`.
- **`name`** lets code find the object: `level.robot1`.
- **Every other key** is a property set on the object after it's made. Dotted keys set nested fields: `"data.hp": 3` sets `obj.data.hp`.
- **Angles are always degrees** in a scene file (`"rotation": 90`), whatever the sketch's `angleMode()`.
- **`lib`** (optional) names the library a class comes from, like `"lib": "platformkit"`. If that library isn't loaded, the object is left out, with a message, and the rest of the scene loads. A top-level `"libraries"` list of versions is for editors and is ignored. See [Making game objects for power5](docs/power5.html#scene-files-that-use-libraries).
- **`events`** hook up handlers: `on` is the [event](#events), `with` (optional) is what it's with, and `call` is the name of a function in your sketch. The function is looked up by name when the event fires, and runs as `collectCoin(me, other)`. `with` can be an object in the scene by name, a class (`Coin`: any coin), or a GameObject or GameGroup variable of your sketch; `"a, b"` matches either.

Loading:

```js
let level;

async function setup() {                  // p5 2.x: setup() can wait
  createCanvas(640, 360);
  level = await loadScene('level1');      // fetches scenes/level1.scene.json
  level.robot1.color = 'red';
}
```

| Call | Returns |
|---|---|
| `loadScene(data)` | A GameGroup, right away, built from a scene object |
| `loadScene('level1')` | A Promise of the GameGroup. It fetches `scenes/level1.scene.json` (a path ending in `.json` is used as it is). In p5 1.x, use `loadScene('level1').then(level => { ... })`. |

The group has the scene's objects, [by name](#members-by-name), and its `name` is the scene's name (`'level1'`).

**What loadScene() clears:** it removes every object already in the world first, so each scene starts fresh, except objects with `keep = true` and the walls from `world.addWalls()`. A kept object whose name is in the new scene is reused: it's moved to the scene's spot, stopped, and given that scene's events, instead of a second one being made. That's how a player carries from level to level:

```js
player.keep = true;
level = await loadScene('level2');   // the same player, at level 2's start
```

**Handing it files:** if `GameObjects.scenes[path]` has the file's text (or the scene object), `loadScene()` uses it straight away, without fetching, and returns the group right away. power5.cc does this: `GameObjects.scenes['scenes/level1.scene.json'] = text`. `loadScene('level1')` finds it under `scenes/level1.scene.json`, `level1.scene.json` or `level1`.

If something in a scene is wrong (a class that doesn't exist, a function that isn't there), that object or event is skipped and a message explains it once.

## Starting over

`world.clear()` is how to start over: it destroys every object and link in the world, walls and kept objects included. Groups you made stay, empty, with their settings and collision rules, so you can fill them again.

```js
function levelStarted(level) {
  world.clear();
  world.addWalls();
  buildLevel(level);
}
```

`loadScene()` does its own clearing, which spares kept objects and walls (see above).

---

## Collision targets and callbacks

The collision methods (`on('collide', ...)`, `onCollide`, `onCollideEnd`, `whileTouching`, `isTouching`, `ignore`) take a **target**:

| Target | Meaning |
|---|---|
| a GameObject | just that object |
| a GameGroup | any member of the group, including members added later |
| left out | anything at all (not for `ignore`) |

```js
player.onCollide(coins, (me, coin) => coin.destroy());   // any coin
ball.onCollide((me, other) => bumpSound.play());         // anything
```

Callbacks are given `(self, other)`. For groups, `self` is the member involved.

- **Timing:** callbacks run during the physics step, before your `draw()`.
- **Destroying:** objects destroyed inside a callback are removed safely after the step.
- **Sensors** (`isSensor: true`) trigger callbacks and `isTouching()` but don't collide.
- **Ignored** pairs never trigger them.
- **Changing levels:** do it from `draw()` (for example after checking `isTouching()`), not from inside a callback.

---

## Input: mouse and keys

GameObjects uses p5.js's own keyboard and mouse tools, and adds a few extras for game objects and the camera. This section lists both. For a walkthrough with demos, see [Player Input and Camera](https://www.gameobjects.org/docs/input-camera.html).

### Keyboard

These come from p5.js.

| Name | Description |
|---|---|
| `keyIsDown(code)` | `true` for **every frame** the key is held. Check it in `draw()` for walking, steering and thrust. |
| `keyPressed()` | Write this function and p5 runs it **once** each time a key goes down. Use it for jumping, shooting and pausing. |
| `keyReleased()` | Runs once each time a key comes up |
| `key` | The last key pressed, as a character: `'a'`, `'A'`, `' '` |
| `keyCode` | The last key pressed, as a number |
| `keyIsPressed` | `true` while any key is held |

```js
function draw() {
  if (keyIsDown(LEFT_ARROW)) player.velocityX = -5;   // held
  if (keyIsDown(RIGHT_ARROW)) player.velocityX = 5;
}

function keyPressed() {
  if (key === ' ') player.velocityY = -12;            // once per press
  if (keyCode === ESCAPE) world.paused = !world.paused;
}
```

### Key codes

`keyIsDown()` and `keyCode` use numbers. p5 names the common ones:

| Key | Code |
|---|---|
| Arrow keys | `LEFT_ARROW`, `RIGHT_ARROW`, `UP_ARROW`, `DOWN_ARROW` |
| Enter, Escape, Backspace, Delete, Tab | `ENTER`, `ESCAPE`, `BACKSPACE`, `DELETE`, `TAB` |
| Shift, Control, Option/Alt | `SHIFT`, `CONTROL`, `OPTION` (`ALT` in p5 2.x) |
| Space bar | `32` |
| Letters | The capital letter's code: `65` (A) to `90` (Z), or `'W'.charCodeAt(0)` |
| Number keys | `48` (0) to `57` (9) |

### Mouse (p5.js)

These come from p5.js. `mouseX` and `mouseY` are **screen** positions: once the camera moves, use the GameObjects versions below.

| Name | Description |
|---|---|
| `mouseX`, `mouseY` | The mouse position on the canvas (screen coordinates) |
| `mouseIsPressed` | `true` while a mouse button is held |
| `mouseButton` | Which button: `LEFT`, `RIGHT` or `CENTER` |
| `mousePressed()` | Runs once when a button goes down |
| `mouseReleased()` | Runs once when a button comes up |
| `mouseClicked()` | Runs once after a full click (down and up) |
| `mouseDragged()` | Runs every time the mouse moves with a button held |
| `mouseWheel(event)` | Runs when the wheel scrolls. `event.delta` is positive for scrolling down. |

### GameObjects mouse extras

| Name | Description |
|---|---|
| `world.mouseX`, `world.mouseY` | The mouse position in the **game world**, which takes the camera's position and zoom into account |
| `world.mouse` | Both at once, as `{ x, y }` |
| `obj.isMouseOver()` | `true` if the mouse is over the object's shape |
| `draggable` | An object option: when `true`, the player can grab the object and throw it |
| `obj.isDragging` | `true` while the object is being dragged |
| `world.dragging` | The object being dragged, or `null` |
| `world.objectsAt(x, y)` | Every object under a point. Use `world.mouseX`, `world.mouseY` for the mouse. |
| `world.camera.screenToWorld(x, y)` | Convert any screen point, like a touch, to a world point |

```js
function mousePressed() {
  for (let enemy of enemies) {
    if (enemy.isMouseOver()) enemy.destroy();     // click to zap
  }
}

function draw() {
  turret.lookAt(world.mouseX, world.mouseY);      // aim at the mouse, even with the camera moving
}
```

### Touch screens

On a phone or tablet, a finger works like the mouse: touching sets `mouseX`, `mouseY` and `mouseIsPressed`, and calls `mousePressed()` and `mouseReleased()`. So everything in this section works with touch too: `world.mouseX`, `isMouseOver()`, and dragging `draggable` objects.

GameObjects also sets up the canvas for touch. A finger on the canvas doesn't scroll or zoom the page, and a long press doesn't open the copy menu (a right-click with a real mouse still does). A canvas made smaller with CSS to fit a phone screen still reports positions in canvas pixels.

There's no hovering on a touch screen: after the finger lifts, `mouseX` and `mouseY` stay where it was. Use `mouseIsPressed` to check whether a finger is down. Games that need the keyboard need on-screen buttons to play on a phone.

---

## Color names

Any color p5 understands works for `color`, `stroke`, `labelColor` and `fill()`: a name, a hex code like `'#ff8800'`, or numbers like `[255, 136, 0]`. These are the **148 color names**. Put the name in quotes:

```js
let player = new GameObject(200, 100, 40, 60, { color: 'tomato', stroke: 'navy' });
player.fill('seagreen');
```

Names are all lowercase with no spaces. Every name with `gray` in it can also be spelled `grey`, so `'darkgrey'` works too. On the website, click a color to copy its name.

| Family | Names |
|---|---|
| Reds | `indianred` `lightcoral` `salmon` `darksalmon` `crimson` `red` `firebrick` `darkred` |
| Pinks | `pink` `lightpink` `hotpink` `deeppink` `mediumvioletred` `palevioletred` |
| Oranges | `lightsalmon` `coral` `tomato` `orangered` `darkorange` `orange` |
| Yellows | `gold` `yellow` `lightyellow` `lemonchiffon` `lightgoldenrodyellow` `papayawhip` `moccasin` `peachpuff` `palegoldenrod` `khaki` `darkkhaki` |
| Greens | `greenyellow` `chartreuse` `lawngreen` `lime` `limegreen` `palegreen` `lightgreen` `mediumspringgreen` `springgreen` `mediumseagreen` `seagreen` `forestgreen` `green` `darkgreen` `yellowgreen` `olivedrab` `olive` `darkolivegreen` `mediumaquamarine` `darkseagreen` `lightseagreen` `darkcyan` `teal` |
| Blues and cyans | `aqua` `cyan` `lightcyan` `paleturquoise` `aquamarine` `turquoise` `mediumturquoise` `darkturquoise` `cadetblue` `steelblue` `lightsteelblue` `powderblue` `lightblue` `skyblue` `lightskyblue` `deepskyblue` `dodgerblue` `cornflowerblue` `royalblue` `blue` `mediumblue` `darkblue` `navy` `midnightblue` |
| Purples | `lavender` `thistle` `plum` `violet` `orchid` `fuchsia` `magenta` `mediumorchid` `mediumpurple` `rebeccapurple` `blueviolet` `darkviolet` `darkorchid` `darkmagenta` `purple` `indigo` `slateblue` `darkslateblue` `mediumslateblue` |
| Browns | `cornsilk` `blanchedalmond` `bisque` `navajowhite` `wheat` `burlywood` `tan` `rosybrown` `sandybrown` `goldenrod` `darkgoldenrod` `peru` `chocolate` `saddlebrown` `sienna` `brown` `maroon` |
| Whites | `white` `snow` `honeydew` `mintcream` `azure` `aliceblue` `ghostwhite` `whitesmoke` `seashell` `beige` `oldlace` `floralwhite` `ivory` `antiquewhite` `linen` `lavenderblush` `mistyrose` |
| Greys and black | `gainsboro` `lightgray` `silver` `darkgray` `gray` `dimgray` `lightslategray` `slategray` `darkslategray` `black` |

---

## Changes in v0.2

v0.2 makes GameObjects, ProControls and the power5.cc editor share one way of doing things. Most sketches keep working. These are the changes to check:

- **Angles follow `angleMode()`** (the breaking change). `rotation`, `direction`, `rotationSpeed` and the `rotation` option used to be degrees always. Now they follow the sketch's `angleMode()`, like p5's `rotate()`, and p5 starts in radians. **Fix:** add `angleMode(DEGREES)` to `setup()` in any sketch that uses degrees. `angle` is still radians.
- **`group[i] = obj` works** (it used to do nothing): see [Writing to a group by index](#writing-to-a-group-by-index).
- **Members by name:** a group finds a member named `player` as `group.player`. A member whose name is one the group uses (`length`, `visible`, ...) isn't found that way, and a warning says so.
- **New:** `on()`, `off()`, `once()` and `emit()` ([Events](#events)), `disabled` ([Turning an object off](#turning-an-object-off)), `show()` and `hide()`, `group.visible`, `group.disabled`, `size`, `keep`, [`loadScene()`](#scenes-loadscene), `static events` and `static properties`, `group.create({ ... })`.
- **Draw layers:** after `draw()`, the world draws in layer 100, other libraries add their own layers (ProControls uses 200), and `drawOnTop()` runs after them all. `p5.layers.add()` adds yours. See [Draw layers](#draw-layers).
- **Messages** all start with `GameObjects:`, say what to do, and are shown once.

The [release history](docs/releases.html) lists every breaking change in full, with the script lines for each version. The v0.1 docs are kept at [docs/v0.1](docs/v0.1/getting-started.html). To stay on v0.1, keep `@v0.1` in your script line.

