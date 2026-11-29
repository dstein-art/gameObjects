# Groups of Game Objects

Most games have lots of the same kind of thing: coins, enemies, bullets, bricks, platforms. A **GameGroup** keeps them together, so you can make, check, change and remove them all at once.
{: .lead }

## Making a group

```js
let coins;

function setup() {
  createCanvas(640, 360);
  coins = new GameGroup();
}
```

## Adding objects with `create()`

The easiest way to fill a group is **`group.create()`**. It makes a new GameObject and adds it to the group in one step. It takes the same arguments as `new GameObject()`.

Even better, give the group **defaults** when you make it. Every object it creates gets those settings:

```js
coins = new GameGroup({
  shape: 'circle',
  color: 'gold',
  isStatic: true,
  isSensor: true,
});

coins.create(100, 200, 20);   // a gold, static, sensor circle
coins.create(150, 200, 20);
coins.create(200, 200, 20, { color: 'silver' });   // you can still override
```

You can also add objects you already made:

```js
let boss = new GameObject(300, 100, 80);
enemies.add(boss);
enemies.add(a, b, c);     // several at once
```

## Looping through a group

Use `for...of` to do something to every object in the group:

```js
for (let enemy of enemies) {
  enemy.moveToward(player, 2);
}
```

Or `forEach`, if you prefer:

```js
enemies.forEach((enemy) => enemy.moveToward(player, 2));
```

It's safe to destroy objects while you loop through a group.

You can also reach a member by its position, like an array: `enemies[0]` is the first, `enemies[enemies.length - 1]` the last.

```js
for (let i = 0; i < enemies.length; i++) {
  enemies[i].moveToward(player, 2);
}
```

> **Watch out:** a group **isn't really an array**. It works like one where it can (`enemies[i]`, `enemies.length`, `for...of`), but array methods a group doesn't have, like `push()` and `sort()`, don't work. When you need a real array, use `enemies.toArray()`.

[[demo: swarm | 340]]

## Putting an object in a slot

`enemies[i] = myObject` puts `myObject` at position `i`. It only changes the slot: the object that was there **leaves the group, but stays in the game**. It's still drawn, and still bumps into things.

That's because **groups don't own objects**. An object can be in several groups at once, and taking it out of one doesn't remove it from the game. Only `destroy()` does that. So to *replace* an enemy, destroy the old one first:

```js
enemies[0].destroy();                       // gone from the game
enemies[0] = new GameObject(100, 50, 30);   // the new one takes its place
```

Moving objects around inside a group is safe: an object that's already in the group swaps places with the one in the slot, so nothing gets lost. That means swapping and sorting work:

```js
[cards[0], cards[1]] = [cards[1], cards[0]];   // swap the first two

// put the cards in order, left to right
let sorted = cards.toArray().sort((a, b) => a.x - b.x);
for (let i = 0; i < sorted.length; i++) cards[i] = sorted[i];
```

`enemies[enemies.length] = myObject` adds to the end, just like `enemies.add(myObject)`. Skipping past the end (`enemies[50] = ...` in a group of 3) does nothing, and prints a warning.

## Finding a member by name

Give an object a `name`, and every group it's in can find it by that name:

```js
let level = new GameGroup();
level.create(100, 300, 40, { name: 'player' });
level.create(500, 300, 40, { name: 'door', isStatic: true });

level.player.velocityX = 3;
if (level.player.isTouching(level.door)) gameManager.endLevel();
```

Use names that work in code: letters and numbers, starting with a letter, like `player` or `coin2`. Names the group already uses for itself, like `length`, `add` or `visible`, can't be used: GameObjects prints a warning and suggests another one. If two members have the same name, the first one keeps it.

## Counting and picking

| | |
|---|---|
| `group.length` | How many objects are in the group |
| `group[i]`, `group.get(i)` | The object at position `i` |
| `group.player` | The member named `player` |
| `group.first`, `group.last` | The first or last object |
| `group.random()` | A random object |
| `group.has(obj)` | Is this object in the group? |
| `group.closestTo(x, y)`, `group.closestTo(obj)` | The nearest object |
| `group.filter(fn)`, `group.find(fn)` | Searching, like the array methods |
| `group.toArray()` | A plain array copy |

```js
if (coins.length === 0) {
  text('You collected every coin!', 20, 40);
}

let target = enemies.closestTo(player);
let lowHealth = enemies.filter((e) => e.data.health < 2);
```

[[demo: closest | 320]]

## Changing everything at once

**`group.set()`** changes properties on every object in the group:

```js
enemies.set({ color: 'blue', bounce: 1 });   // every enemy is blue and bouncy
```

`set()` always changes **every** member. To change just one, use its name or position: `enemies.boss.color = 'red'`, or `enemies[0].color = 'red'`.

**Showing, hiding and turning off.** `enemies.hide()` and `enemies.show()` hide and show them all, and `enemies.visible` is `true` when they're all showing. `enemies.disabled = true` freezes them all and takes them out of the game until you set it back to `false` (see [turning an object off](game-objects.html#turning-an-object-off)).

## Removing objects

- **`group.remove(obj)`** takes an object **out of the group**, but it stays in the game.
- **`obj.destroy()`** removes an object from the game **and** from every group it's in.
- **`group.destroyAll()`** destroys everything in the group.

```js
enemies.remove(friendlySlime);   // it isn't an enemy any more, but still exists
coins.destroyAll();              // wipe all the coins
```

## One object, many groups

An object can be in as many groups as you like. A purple slime might be in `enemies` **and** in `slimes`. When it's destroyed, it leaves all of them.

```js
let slime = enemies.create(200, 100, 40);
slimes.add(slime);
```

## All the objects: `world.objects`

The world keeps a group of **everything**, called `world.objects`:

```js
text('Objects: ' + world.objects.length, 10, 20);
world.objects.set({ color: 'black' });   // a blackout!
```

## Groups and collisions

Groups really shine with collisions. You can ask whether the player is touching **any** platform, or run code whenever **any** bullet hits **any** enemy:

```js
if (player.isTouching(platforms)) { /* we're standing on something */ }

bullets.onCollide(enemies, (bullet, enemy) => {
  bullet.destroy();
  enemy.destroy();
});
```

All of this is covered in [Collisions and Overlaps](collisions.html).

[[demo: group-rain | 320]]

## Quick reference

| | |
|---|---|
| `new GameGroup(defaults)` | Make a group, optionally with default options |
| `create(x, y, w, h, options)` | Make a new object in the group |
| `add(...objects)`, `remove(obj)` | Add or take out (without destroying) |
| `group[i] = obj` | Put an object in a slot (the old one leaves the group, but not the game) |
| `group.player` | The member named `player` |
| `destroyAll()` | Destroy every object in the group |
| `length`, `get(i)`, `first`, `last`, `random()`, `has(obj)` | Counting and picking |
| `for (let o of group)`, `forEach`, `filter`, `find`, `map`, `some`, `every` | Looping |
| `closestTo(x, y)` | Nearest object |
| `set({ ... })` | Change properties on all of them |
| `visible`, `show()`, `hide()`, `disabled` | Show, hide or turn off all of them |
| `on`, `off`, `once`, `onCollide`, `onCollideEnd`, `whileTouching`, `isTouching`, `ignore` | Collisions for the whole group |
| `draw()` | Draw just this group (when automatic drawing is off) |
