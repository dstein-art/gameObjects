# Making Game Objects for power5

[power5.cc](https://power5.cc) is a p5.js editor with a Scene Editor: you place game objects on a canvas, set them up in a panel, and save the level as a scene file that [`loadScene()`](api.html#scenes-loadscene) builds. This page is for anyone writing a class, or a whole library, of game objects that should show up there.

Everything here is plain JavaScript data. None of it makes your code depend on power5: a sketch that loads p5, Matter.js and GameObjects works the same with or without it.

## What a class tells the editor

A game object class can carry three static fields. All three are **plain data**, with no functions and no class references, because the editor copies them out of the sketch's frame.

| Field | What it's for |
|---|---|
| `static about` | How the class appears in the palette |
| `static properties` | The settings in its panel |
| `static events` | The events it can fire, for the Events panel |

A subclass gets its parents' entries too, and its own entries win. `GameObject.propertiesOf(Robot)`, `GameObject.eventsOf(Robot)` and `GameObjects.aboutOf(Robot)` return the merged result.

### `static about`

```js
class Robot extends GameObject {
  static about = {
    label: 'Robot',
    icon: '🤖',
    category: 'Enemies',
    help: 'Walks back and forth and turns around at walls.',
    docs: 'https://example.com/robot',
    tags: ['enemy', 'walker'],
    size: { width: 40, height: 40 },
  };
}
```

| Key | Meaning |
|---|---|
| `label` | Its name in the palette |
| `icon` | One emoji or symbol |
| `category` | The palette section it goes in |
| `help` | One or two sentences about what it does |
| `docs` | A link to its help page |
| `tags` | Words to find it by when searching |
| `place` | `false` keeps it out of the palette, for a base class nobody places |
| `size` | `{ width, height }` when it's first placed |

A class without `about` still shows up, with its class name as its label.

### `static properties`

Each setting the panel should show, with its kind (`number`, `bool`, `color`, `select`, `text` or `angle`) and a default:

```js
class Robot extends GameObject {
  static properties = {
    walkSpeed: { kind: 'number', label: 'Walk speed', min: 0, max: 10, step: 0.5, def: 2, help: 'Pixels per frame.' },
    angry: { kind: 'bool', label: 'Angry', def: false, help: 'Angry robots chase the player.' },
  };
}
```

Robot's panel shows these plus everything GameObject declares (`x`, `bounce`, `isStatic`...). The [API](api.html#properties-as-data) lists every key.

### `static events`

The events your class fires with `this.emit()`, so the editor can offer them:

```js
class Robot extends GameObject {
  static events = {
    defeated: { label: 'Is defeated', args: ['me', 'by'], help: 'Runs when {me} runs out of health.', verb: 'Is beaten by' },
  };
}
```

See [your own events](api.html#your-own-events-emit) in the API.

## Registering your classes: `GameObjects.classes`

`GameObjects.classes` is the list of game object classes, by name: it starts as `{ GameObject, Mochi }`. Add yours to it, and scene files can use them, even in a sketch that doesn't use power5:

```js
GameObjects.classes.Robot = Robot;
```

A class in a sketch's own files doesn't need this: `loadScene()` finds `class Robot` by name. A library should register its classes, so they're found by the name you give them even after the file is minified (minifying renames classes).

## A library of game objects: `power5Libraries`

A library of game objects (say, *PlatformKit*, with moving platforms and springs) tells power5 about itself by adding one entry to a global array, at the end of its file, after GameObjects:

```js
class MovingPlatform extends GameObject {
  static about = { label: 'Moving platform', icon: '⇆', category: 'Platforms', help: 'Slides back and forth.' };
  static properties = {
    distance: { kind: 'number', label: 'Distance', min: 0, max: 600, step: 10, def: 200, help: 'How far it slides.' },
  };
}

GameObjects.classes.MovingPlatform = MovingPlatform;    // scenes can use it, with or without power5

(window.power5Libraries = window.power5Libraries || []).push({
  id: 'platformkit',           // short, lowercase, and never changes: it's saved in scene files
  name: 'PlatformKit',
  version: '1.0.0',
  docs: 'https://example.com/platformkit',
  gameObjects: { MovingPlatform },   // { Name: Class }, never an array
});
```

GameObjects adds its own entry the same way, with the id `gameobjects`.

- **Name the classes in an object**, `{ MovingPlatform }`, not an array: the names stay right in a minified file.
- **Load order:** the library's `<script>` goes after `gameobjects.js` in `index.html`, because its classes extend GameObject.

## Scene files that use libraries

power5 writes the library of each object into the scene file, with `lib`, and lists the versions at the top:

```json
{
  "libraries": { "gameobjects": "0.2.2", "platformkit": "1.0.0" },
  "objects": [
    { "type": "MovingPlatform", "lib": "platformkit", "x": 200, "y": 300 }
  ]
}
```

`loadScene()` looks the class up in that library's entry, then in `GameObjects.classes`, then in the sketch. `lib` is never passed on to the object, and `libraries` is only for the editor.

If a library isn't loaded, its objects are left out and the rest of the scene still loads, with one message: *GameObjects: level1 has a MovingPlatform from the library 'platformkit', which isn't loaded, so it was left out. Add its script tag to index.html.* An object without `lib` whose class can't be found is reported as before, since that's usually a typo.
