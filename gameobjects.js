/*!
 * GameObjects.js v0.2.3
 * Physics-powered game objects for p5.js, built on Matter.js.
 * by David Stein — MIT License
 *
 * Requires (load these BEFORE gameobjects.js):
 *   - p5.js  (1.x or 2.x)
 *   - Matter.js 0.20+  https://brm.io/matter-js/
 *
 * A ready-made world called `world` is created when this file loads, so
 * sketches can start making GameObjects straight away.
 *
 * Optional: if the sketch has a drawOnTop() function, it runs every frame
 * after all the game objects are drawn (for a score, messages, a HUD).
 * Drawing happens in layers (p5.layers): the world is layer 100, other
 * libraries add their own, and the sketch's drawOnTop() runs after them all.
 *
 * Angles (rotation, direction, rotationSpeed) follow p5's angleMode(): radians
 * unless the sketch calls angleMode(DEGREES). obj.angle is always radians.
 *
 * Events: obj.on('collide', target, fn), off(), once(), emit(). Classes list
 * their events and settable properties as data (static events, static properties).
 * Scenes: loadScene(data) or await loadScene('level1') → a GameGroup of the level.
 *
 * Core classes:
 *   GameWorld   — the physics world (gravity, camera, walls, joints, drawing)
 *   GameObject  — a single physical thing you can see and move
 *   GameGroup   — a collection of GameObjects you can manage together
 *   GameManager — score, levels, and the start and end of the game (`gameManager`)
 *   Mochi       — a ready-made character with blinking eyes and moods
 */
(function (global) {
  'use strict';

  if (typeof global.Matter === 'undefined') {
    throw new Error(
      "GameObjects: Matter.js isn't loaded. Add this line BEFORE gameobjects.js in your index.html:\n" +
        '<script src="https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js"></script>'
    );
  }

  let M = global.Matter;
  let { Engine, Bodies, Body, Composite, Events, Query, Constraint, Vector } = M;

  let DEG = 180 / Math.PI;
  let STEP_MS = 1000 / 60; // fixed physics step: one step per frame at 60fps
  let FORCE_SCALE = 0.001; // makes applyForce() numbers friendly (1 instead of 0.001)

  // ---------------------------------------------------------------------------
  // Shared library state
  // ---------------------------------------------------------------------------
  let lib = {
    p: null, // the p5 instance we draw with
    world: null, // the current GameWorld
    manager: null, // the GameManager (score, levels, game start and end)
    version: '0.2.3',
  };

  function getP5() {
    // a global-mode sketch is p5.instance (in p5 1.x the instance seen at 'init'
    // isn't always the one setup() runs on); instance mode uses the one we're drawn by
    if (global.p5 && global.p5.instance) return global.p5.instance;
    if (lib.p) return lib.p;
    return null;
  }

  // ---------------------------------------------------------------------------
  // Messages: every warning reads "GameObjects: what went wrong. What to do."
  // and is shown only once, even if the code that causes it runs every frame.
  // ---------------------------------------------------------------------------
  let warned = new Set();
  function warnOnce(key, message) {
    if (warned.has(key)) return;
    warned.add(key);
    console.warn('GameObjects: ' + message);
  }

  // ---------------------------------------------------------------------------
  // Angles follow the sketch's angleMode(): radians unless the sketch calls
  // angleMode(DEGREES). It's read every time, so changing it mid-sketch works.
  // obj.angle is always radians, whatever the mode.
  // ---------------------------------------------------------------------------
  function usesDegrees() {
    let p = getP5();
    if (!p) return false; // p5's default is RADIANS
    let mode = typeof p._angleMode === 'string' ? p._angleMode : null; // p5 1.x
    if (mode === null && typeof p.angleMode === 'function') {
      try {
        mode = p.angleMode(); // p5 2.x: angleMode() with no arguments returns the mode
      } catch (e) {
        mode = null;
      }
    }
    return mode === 'degrees';
  }
  function toRadians(a) { return usesDegrees() ? a / DEG : a; }
  function fromRadians(rad) { return usesDegrees() ? rad * DEG : rad; }

  // ---------------------------------------------------------------------------
  // Declarations: classes list their events and properties as data
  // (static events = {...}, static properties = {...}). These walk the class
  // chain, so a subclass gets its parents' entries, and its own entries win.
  // ---------------------------------------------------------------------------
  function declared(cls, key) {
    if (cls && typeof cls !== 'function') cls = cls.constructor; // an instance works too
    let chain = [];
    for (let c = cls; c && c !== Function.prototype; c = Object.getPrototypeOf(c)) chain.unshift(c);
    let out = {};
    for (let c of chain) {
      if (Object.prototype.hasOwnProperty.call(c, key) && c[key] && typeof c[key] === 'object') {
        Object.assign(out, c[key]);
      }
    }
    return out;
  }

  // How many single-letter edits turn a into b (for "Did you mean ...?")
  function editDistance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        let keep = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = keep;
      }
    }
    return row[b.length];
  }

  // The closest name in a list, or null if nothing is close
  function closestName(name, names) {
    let plain = String(name).replace(/^on(?=[A-Z])/, ''); // onCollide → Collide
    plain = plain.charAt(0).toLowerCase() + plain.slice(1);
    let best = null;
    let bestD = Infinity;
    for (let n of names) {
      let d = Math.min(editDistance(String(name).toLowerCase(), n.toLowerCase()), editDistance(plain, n));
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return bestD <= Math.max(2, Math.floor(String(name).length / 3)) ? best : null;
  }

  let IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

  function currentWorld() {
    if (!lib.world) new GameWorld(); // makes itself current
    return lib.world;
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof GameObject);
  }

  // A fresh copy of plain objects and arrays, at any depth, so each group member
  // gets its own data. Anything else (images, sounds, other game objects,
  // functions) stays shared, as you'd expect.
  function copyData(v) {
    if (Array.isArray(v)) return v.map(copyData);
    if (v !== null && typeof v === 'object') {
      let proto = Object.getPrototypeOf(v);
      if (proto === Object.prototype || proto === null) {
        let out = {};
        for (let k of Object.keys(v)) out[k] = copyData(v[k]);
        return out;
      }
    }
    return v;
  }

  // A class that extends GameObject and declares a property with a built-in
  // name (class Car extends GameObject { speed = 5 }) gets a plain property that
  // hides the real one, so car.speed = 10 does nothing. JavaScript can't stop
  // that, so the first time each such class is updated we look for it and warn.
  let checkedClasses = new WeakSet();
  function checkSubclass(obj) {
    let cls = obj.constructor;
    if (cls === GameObject || checkedClasses.has(cls)) return;
    checkedClasses.add(cls);
    let builtIn = Object.getOwnPropertyDescriptors(GameObject.prototype);
    for (let name of Object.getOwnPropertyNames(obj)) {
      let d = builtIn[name];
      if (!d || name === 'constructor') continue;
      let isProperty = d.get || d.set;
      let isMethod = typeof d.value === 'function' && typeof obj[name] !== 'function';
      if (!isProperty && !isMethod) continue;
      let what = isProperty ? 'property' : 'method';
      warnOnce(
        'hides:' + (cls.name || '') + ':' + name,
        `class ${cls.name || '(your class)'} has its own "${name}", which hides GameObject's ` +
          `built-in ${name} ${what}, so changing it won't do anything. ` +
          `Give yours a different name (for example my${name[0].toUpperCase() + name.slice(1)}), ` +
          `or set the built-in one in the constructor after super(): this.${name} = ...`
      );
    }
  }

  // Apply a color value (string, number, array or p5.Color) with fill()/stroke()
  function applyColor(p, fnName, value) {
    if (value === null || value === undefined || value === false) {
      fnName === 'fill' ? p.noFill() : p.noStroke();
    } else if (Array.isArray(value)) {
      p[fnName](...value);
    } else {
      p[fnName](value);
    }
  }

  // ---------------------------------------------------------------------------
  // Collision-filter bits (used by .ignore())
  // Bit 0 is the default category everyone belongs to. Each group/object that
  // takes part in an ignore() rule gets its own bit, allocated on demand.
  // When it has no ignore() rules left (unignore(), or the object is destroyed)
  // the bit goes back on a free list, so only 30 can be in use AT THE SAME TIME.
  // ---------------------------------------------------------------------------
  let nextBit = 1;
  let freeBits = [];
  function allocBit() {
    if (freeBits.length) return freeBits.pop();
    if (nextBit > 30) {
      throw new Error(
        'GameObjects: too many ignore() rules at once (up to 30 objects or groups can use ignore() at the same time). ' +
          'Put the objects in a GameGroup and call ignore() on the group, ' +
          'for example ship.ignore(bullets) instead of bullet.ignore(ship) for every bullet.'
      );
    }
    return 1 << nextBit++;
  }
  function releaseBit(entity) {
    // free the bit once nothing ignores this object/group and it ignores nothing
    if (entity._bit && entity._ignores.size === 0) {
      freeBits.push(entity._bit);
      entity._bit = 0;
    }
  }

  // ===========================================================================
  // GameObject
  // ===========================================================================
  class GameObject {
    /**
     * new GameObject(x, y)                       → 40×40 box
     * new GameObject(x, y, size)                 → size×size box
     * new GameObject(x, y, width, height)
     * new GameObject(x, y, width, height, options)
     * new GameObject(x, y, size, options)
     * new GameObject(options)                    → options.x, options.y, ...
     *
     * options.shape: 'box' (default), 'circle', 'polygon', 'triangle'
     *   circle  → width is the diameter
     *   polygon → use options.sides (default 6); width is the diameter
     *   custom  → options.vertices = [[x, y], [x, y], ...] (relative to the centre)
     */
    constructor(x, y, width, height, options) {
      // ---- sort out the flexible argument list ----
      if (isPlainObject(x)) {
        options = x;
        x = options.x;
        y = options.y;
        width = options.width;
        height = options.height;
      } else if (isPlainObject(width)) {
        options = width;
        width = options.width;
        height = options.height;
      } else if (isPlainObject(height)) {
        options = height;
        height = options.height;
      }
      options = Object.assign({}, options || {});

      let world = options.world || currentWorld();
      let p = getP5();
      x = x ?? (p ? p.width / 2 : 0);
      y = y ?? (p ? p.height / 2 : 0);
      width = width ?? 40;
      height = height ?? width;

      this.world = world;
      this.shape = options.shape || (options.vertices ? 'custom' : 'box');
      if (this.shape === 'rect' || this.shape === 'rectangle') this.shape = 'box';
      this._w = width;
      this._h = this.shape === 'circle' || this.shape === 'polygon' || this.shape === 'triangle' ? width : height;

      // ---- build the Matter.js body ----
      let bodyOpts = {
        restitution: options.bounce ?? 0.2,
        friction: options.friction ?? 0, // no grip unless you ask for it
        frictionAir: options.airFriction ?? 0, // nothing slows down unless you ask for it
        isStatic: !!options.isStatic,
        isSensor: !!options.isSensor,
        angle: options.angle ?? toRadians(options.rotation ?? 0), // rotation follows angleMode(); angle is radians
      };
      if (options.density !== undefined) bodyOpts.density = options.density;
      if (options.cornerRadius && this.shape === 'box') {
        bodyOpts.chamfer = { radius: options.cornerRadius };
      }
      this.cornerRadius = options.cornerRadius || 0;

      let body;
      if (this.shape === 'circle') {
        body = Bodies.circle(x, y, width / 2, bodyOpts);
      } else if (this.shape === 'polygon') {
        body = Bodies.polygon(x, y, options.sides || 6, width / 2, bodyOpts);
      } else if (this.shape === 'triangle') {
        // an equilateral triangle with one point facing right (rotation 0)
        let r = width / 2;
        let tri = [0, 1, 2].map((i) => ({
          x: Math.cos((i * 2 * Math.PI) / 3) * r,
          y: Math.sin((i * 2 * Math.PI) / 3) * r,
        }));
        body = Bodies.fromVertices(x, y, [tri], bodyOpts);
        Body.setPosition(body, { x, y });
      } else if (this.shape === 'custom') {
        let verts = (options.vertices || []).map((v) => (Array.isArray(v) ? { x: v[0], y: v[1] } : v));
        body = Bodies.fromVertices(x, y, [verts], bodyOpts);
        // fromVertices moves the centre to the centroid; put it back where asked
        Body.setPosition(body, { x, y });
        this._w = body.bounds.max.x - body.bounds.min.x;
        this._h = body.bounds.max.y - body.bounds.min.y;
      } else {
        body = Bodies.rectangle(x, y, width, height, bodyOpts);
      }
      body.gameObject = this;
      this.body = body;
      if (options.mass !== undefined) Body.setMass(body, options.mass);
      this._inertia = body.inertia;

      // ---- appearance ----
      // (null means "none", so only fall back to a default when the option is missing)
      this.color = pick(options, 'color', randomPastel()); // the fill color
      this.stroke = pick(options, 'stroke', 0); // the outline color
      this.strokeWeight = options.strokeWeight ?? 1;
      this.image = options.image || null;
      this.imageOffsetX = options.imageOffsetX || 0;
      this.imageOffsetY = options.imageOffsetY || 0;
      this.label = options.label ?? null;
      this.labelColor = pick(options, 'labelColor', 0);
      this.labelSize = options.labelSize ?? 14;
      this.visible = options.visible ?? true;
      this.flipX = !!options.flipX;
      this.flipY = !!options.flipY;
      this.depth = options.depth ?? 0;
      this.opacity = options.opacity ?? 255;
      this.showRotation = options.showRotation ?? true; // circles draw a line so you can see them roll

      // ---- animation ----
      this._animations = {};
      this._anim = null; // { name, frames, frameDelay, loop, index, counter, playing }

      // ---- game logic ----
      this._groups = new Set();
      this._touching = new Set();
      this._handlers = [];
      this._bit = 0;
      this._ignores = new Set();
      this._disabled = null; // while disabled: what to give back when it's turned on again

      this._name = options.name ?? '';
      this.lifespan = options.lifespan ?? Infinity; // frames until auto-destroy
      this.draggable = !!options.draggable;
      this.keep = !!options.keep; // loadScene() leaves it in the world
      this.destroyed = false;
      this.data = options.data || {}; // free space for your own stuff (score, hp, ...)

      if (options.fixedRotation) this.fixedRotation = true;

      world._addObject(this);
      if (options.group) {
        let gs = Array.isArray(options.group) ? options.group : [options.group];
        gs.forEach((g) => g.add(this));
      }
      if (options.disabled) this.disabled = true;
    }

    // ---------------- name ----------------
    /** A name, so code can find it: group.player when it's in a group (and world.objects.player). */
    get name() { return this._name; }
    set name(v) {
      let old = this._name;
      this._name = v ?? '';
      if (old !== this._name) for (let g of this._groups) g._renamed(this, old);
    }

    // ---------------- showing and hiding ----------------
    /** Show the object (visible = true). */
    show() { this.visible = true; return this; }
    /** Hide the object (visible = false). It still moves and collides; use disabled to freeze it too. */
    hide() { this.visible = false; return this; }

    // ---------------- position & rotation ----------------
    get x() { return this.body.position.x; }
    set x(v) { this._place(v, this.body.position.y); }
    get y() { return this.body.position.y; }
    set y(v) { this._place(this.body.position.x, v); }

    /** Move instantly to (x, y). Keeps velocity. */
    setPosition(x, y) {
      this._place(x, y);
      return this;
    }

    // Static objects moved by small steps (moving platforms) get a velocity for
    // one physics step, so things standing on them are carried along.
    // Big jumps are treated as teleports.
    _place(x, y) {
      let b = this.body;
      let slide = b.isStatic && !this._disabled && Math.hypot(x - b.position.x, y - b.position.y) < 50;
      Body.setPosition(b, { x, y }, slide);
      if (slide) this.world._movedStatics.add(this);
    }

    _turn(rad) {
      let b = this.body;
      let slide = b.isStatic && !this._disabled && Math.abs(rad - b.angle) < 0.5;
      Body.setAngle(b, rad, slide);
      if (slide) this.world._movedStatics.add(this);
    }

    /**
     * Rotation in the sketch's angleMode(): radians unless you call
     * angleMode(DEGREES) in setup(). 0 = pointing right, clockwise is positive.
     */
    get rotation() { return fromRadians(this.body.angle); }
    set rotation(a) { this._turn(toRadians(a)); }

    /** Rotation in RADIANS, whatever the angleMode(). */
    get angle() { return this.body.angle; }
    set angle(rad) { this._turn(rad); }

    /** Spin speed per frame, in the sketch's angleMode() (radians or degrees per frame). */
    get rotationSpeed() { return fromRadians(this._getSpin()); }
    set rotationSpeed(a) { this._setSpin(toRadians(a)); }

    /** Turn to face a point (or another GameObject). */
    lookAt(x, y) {
      if (x instanceof GameObject) ({ x, y } = x);
      this.angle = Math.atan2(y - this.y, x - this.x);
      this._setSpin(0);
      return this;
    }

    // Velocity and spin, by way of these so that a disabled object keeps the
    // values code gives it and gets them back when it's turned on again.
    _getVel() { return this._disabled ? this._disabled.velocity : this.body.velocity; }
    _setVel(vx, vy) {
      if (this._disabled) this._disabled.velocity = { x: vx, y: vy };
      else Body.setVelocity(this.body, { x: vx, y: vy });
    }
    _getSpin() { return this._disabled ? this._disabled.spin : Body.getAngularVelocity(this.body); }
    _setSpin(v) {
      if (this._disabled) this._disabled.spin = v;
      else Body.setAngularVelocity(this.body, v);
    }

    // ---------------- size ----------------
    /** The width; setting it sets the width and the height (good for squares, circles and Mochi). */
    get size() { return this._w; }
    set size(v) { this.setSize(v, v); }
    get width() { return this._w; }
    set width(v) { this.setSize(v, this.shape === 'box' || this.shape === 'custom' ? this._h : v); }
    get height() { return this._h; }
    set height(v) { this.setSize(this.shape === 'box' || this.shape === 'custom' ? this._w : v, v); }

    setSize(w, h = w) {
      if (w <= 0 || h <= 0) return this;
      let sx = w / this._w;
      let sy = h / this._h;
      if (sx === 1 && sy === 1) return this;
      let a = this.body.angle;
      Body.setAngle(this.body, 0); // scale in local space, then rotate back
      Body.scale(this.body, sx, sy);
      Body.setAngle(this.body, a);
      this._w = w;
      this._h = h;
      if (isFinite(this.body.inertia)) this._inertia = this.body.inertia;
      if (this._fixedRotation) Body.setInertia(this.body, Infinity);
      return this;
    }

    // ---------------- movement ----------------
    get velocityX() { return this._getVel().x; }
    set velocityX(v) { this._setVel(v, this._getVel().y); }
    get velocityY() { return this._getVel().y; }
    set velocityY(v) { this._setVel(this._getVel().x, v); }

    /** Set velocity in pixels per frame. */
    setVelocity(vx, vy) {
      this._setVel(vx, vy);
      return this;
    }

    /** Current speed in pixels per frame. */
    get speed() { let v = this._getVel(); return Math.hypot(v.x, v.y); }
    set speed(s) {
      let v = this._getVel();
      let dir = Math.atan2(v.y, v.x);
      this.setVelocity(Math.cos(dir) * s, Math.sin(dir) * s);
    }

    /** Direction of travel, in the sketch's angleMode() (radians unless angleMode(DEGREES)). */
    get direction() { let v = this._getVel(); return fromRadians(Math.atan2(v.y, v.x)); }
    set direction(a) {
      let s = this.speed;
      let rad = toRadians(a);
      this.setVelocity(Math.cos(rad) * s, Math.sin(rad) * s);
    }

    /** Add to the current velocity (an instant nudge, ignores mass). */
    push(vx, vy) {
      this.setVelocity(this.velocityX + vx, this.velocityY + vy);
      return this;
    }

    /** Apply a physical force at the centre (heavier objects move less). */
    applyForce(fx, fy) {
      Body.applyForce(this.body, this.body.position, { x: fx * FORCE_SCALE, y: fy * FORCE_SCALE });
      return this;
    }

    /** Set velocity so it heads toward a point at the given speed. */
    moveToward(x, y, speed = 3) {
      if (x instanceof GameObject) {
        speed = y ?? speed;
        ({ x, y } = x);
      }
      let dx = x - this.x;
      let dy = y - this.y;
      let d = Math.hypot(dx, dy);
      if (d < speed) {
        this.setVelocity(dx, dy); // close enough: arrive
      } else {
        this.setVelocity((dx / d) * speed, (dy / d) * speed);
      }
      return this;
    }

    /** Move in the direction it is facing (its rotation). */
    moveForward(speed = 3) {
      this.setVelocity(Math.cos(this.angle) * speed, Math.sin(this.angle) * speed);
      return this;
    }

    stop() {
      this._setVel(0, 0);
      this._setSpin(0);
      return this;
    }

    distanceTo(x, y) {
      if (x instanceof GameObject) ({ x, y } = x);
      return Math.hypot(x - this.x, y - this.y);
    }

    // ---------------- physical properties ----------------
    // While disabled, a moving object is held as a static body, and Matter keeps
    // its real bounce, friction, mass and density in body._original.
    _real() { return this._disabled && this.body._original ? this.body._original : this.body; }
    get bounce() { return this._real().restitution; }
    set bounce(v) { this._real().restitution = v; }
    get friction() { return this._real().friction; }
    set friction(v) { this._real().friction = v; }
    get airFriction() { return this.body.frictionAir; }
    set airFriction(v) { this.body.frictionAir = v; }
    get density() {
      let d = this._disabled;
      if (d && d.density !== undefined) return d.density;
      return this._real().density;
    }
    set density(v) {
      if (this._disabled && this.body._original) {
        this._disabled.density = v; // applied when it's turned on again
        delete this._disabled.mass;
      } else this._changeMass(() => Body.setDensity(this.body, v));
    }
    get mass() {
      let d = this._disabled;
      if (d && d.mass !== undefined) return d.mass;
      return this._real().mass;
    }
    set mass(v) {
      if (this._disabled && this.body._original) {
        this._disabled.mass = v; // applied when it's turned on again
        delete this._disabled.density;
      } else this._changeMass(() => Body.setMass(this.body, v));
    }

    // Change the mass and keep the saved inertia (how hard it is to spin) right.
    // While fixedRotation is on the body's inertia is Infinity, so instead of
    // copying that we scale the saved inertia: for the same shape, inertia
    // grows in step with mass.
    _changeMass(change) {
      let oldMass = this.body.mass;
      change();
      if (isFinite(this.body.inertia)) {
        this._inertia = this.body.inertia;
      } else if (isFinite(oldMass) && oldMass > 0 && isFinite(this.body.mass)) {
        this._inertia *= this.body.mass / oldMass;
      }
    }

    /** Static objects never move (floors, walls, platforms). */
    get isStatic() { return this._disabled ? this._disabled.isStatic : this.body.isStatic; }
    set isStatic(v) {
      if (this._disabled) {
        this._disabled.isStatic = !!v; // used when it's turned on again
        return;
      }
      Body.setStatic(this.body, !!v);
      if (!v && this._fixedRotation) Body.setInertia(this.body, Infinity);
    }

    /** Sensors detect touches but nothing bounces off them (coins, goals, triggers). */
    get isSensor() { return this._disabled ? this._disabled.isSensor : this.body.isSensor; }
    set isSensor(v) {
      if (this._disabled) this._disabled.isSensor = !!v;
      else this.body.isSensor = !!v;
    }

    /** When true the object never spins (great for players). */
    get fixedRotation() { return !!this._fixedRotation; }
    set fixedRotation(v) {
      this._fixedRotation = !!v;
      if (this._disabled) return; // set on the body when it's turned on again
      if (v) {
        Body.setAngularVelocity(this.body, 0);
        Body.setInertia(this.body, Infinity);
      } else {
        Body.setInertia(this.body, this._inertia);
      }
    }

    /**
     * A disabled object is frozen where it is and takes no part in collisions:
     * nothing hits it and it hits nothing. Its update() doesn't run, it can't be
     * dragged and its events don't fire, but it's still drawn. Turned on again,
     * it gets back its own physics settings and the velocity and spin it had.
     */
    get disabled() { return !!this._disabled; }
    set disabled(v) {
      v = !!v;
      if (v === !!this._disabled || this.destroyed) return;
      let b = this.body;
      if (v) {
        this._disabled = {
          isStatic: b.isStatic,
          isSensor: b.isSensor,
          filter: Object.assign({}, b.collisionFilter),
          velocity: { x: b.velocity.x, y: b.velocity.y },
          spin: b.angularVelocity,
          size: [this._w, this._h],
        };
        if (this.world._drag && this.world._drag.obj === this) this.world._endDrag();
        if (!b.isStatic) Body.setStatic(b, true); // frozen in place
        b.collisionFilter = { group: 0, category: this._disabled.filter.category, mask: 0 }; // collides with nothing
      } else {
        let d = this._disabled;
        this._disabled = null;
        b.collisionFilter = d.filter;
        b.isSensor = d.isSensor;
        if (!d.isStatic) {
          Body.setStatic(b, false);
          if (d.size[0] !== this._w || d.size[1] !== this._h) this._changeMass(() => Body.setDensity(b, b.density));
          if (d.density !== undefined) this.density = d.density;
          if (d.mass !== undefined) this.mass = d.mass;
          if (this._fixedRotation) Body.setInertia(b, Infinity);
          else Body.setInertia(b, this._inertia);
          Body.setVelocity(b, d.velocity);
          Body.setAngularVelocity(b, this._fixedRotation ? 0 : d.spin);
        }
      }
    }
    /**
     * Set the fill color, with the same arguments as p5's fill():
     *   obj.fill('red')   obj.fill(255, 0, 0)   obj.fill(0, 128)   obj.fill(null)
     * The same as setting obj.color.
     */
    fill(...args) {
      if (args.length === 0) return this;
      this.color = args.length === 1 ? args[0] : args;
      return this;
    }

    // ---------------- events ----------------
    /**
     * Run fn when an event happens: obj.on('collide', coins, (me, other) => {...})
     * The target (a GameObject or GameGroup) is optional: leave it out for "anything".
     * Events: 'collide', 'collideEnd', 'touching', and any your class declares
     * in static events and fires with emit().
     */
    on(event, target, fn) { return addHandler(this, event, target, fn, false); }
    /** Like on(), but the handler runs only once. */
    once(event, target, fn) { return addHandler(this, event, target, fn, true); }
    /**
     * Take handlers off: off('collide') takes them all off, off('collide', fn)
     * one handler, off('collide', target) the ones for that target.
     */
    off(event, target, fn) { return removeHandlers(this, event, target, fn); }
    /** Fire an event of your own: this.emit('defeated', by) runs every on('defeated', fn) handler as fn(this, by). */
    emit(event, ...args) {
      if (this.destroyed || this._disabled) return this;
      fireEvent(this, event, args);
      return this;
    }

    /** Shortcut for on('collide', target, fn): fn(me, other) runs when it starts touching target. */
    onCollide(target, fn) { return this.on('collide', target, fn); }
    /** Shortcut for on('collideEnd', target, fn): fn(me, other) runs when it stops touching target. */
    onCollideEnd(target, fn) { return this.on('collideEnd', target, fn); }
    /** Shortcut for on('touching', target, fn): fn(me, other) runs every frame while touching target. */
    whileTouching(target, fn) { return this.on('touching', target, fn); }

    /** true if touching target right now (GameObject, GameGroup, or anything if left out). */
    isTouching(target) {
      if (!target) return this._touching.size > 0;
      if (target instanceof GameObject) return this._touching.has(target);
      if (target instanceof GameGroup) {
        for (let o of this._touching) if (target.has(o)) return true;
      }
      return false;
    }

    /** Array of every GameObject this one is touching right now. */
    getTouching() {
      return [...this._touching];
    }

    /** Pass straight through target (a GameObject or GameGroup) — no collisions between them. */
    ignore(target) {
      linkIgnore(this, target);
      return this;
    }

    /** Collide with target again after ignore(). */
    unignore(target) {
      unlinkIgnore(this, target);
      return this;
    }

    // ---------------- mouse ----------------
    /** true if the mouse is over this object (works with the camera). */
    isMouseOver() {
      let m = this.world.mouse;
      return Query.point([this.body], m).length > 0;
    }

    /** true while this object is being dragged with the mouse. */
    get isDragging() {
      return this.world._drag !== null && this.world._drag.obj === this;
    }

    // ---------------- groups ----------------
    get groups() { return [...this._groups]; }
    isIn(group) { return this._groups.has(group); }

    // ---------------- screen helpers ----------------
    /** true if the object is completely outside the visible area. */
    isOffscreen(margin = 0) {
      let b = this.body.bounds;
      let v = this.world.camera.viewBounds();
      return (
        b.max.x < v.left - margin ||
        b.min.x > v.right + margin ||
        b.max.y < v.top - margin ||
        b.min.y > v.bottom + margin
      );
    }

    // ---------------- images & animation ----------------
    /**
     * Add a named animation: frames is an array of p5.Images.
     * frameDelay = how many frames each picture is shown for.
     */
    addAnimation(name, frames, frameDelay = 6, loop = true) {
      this._animations[name] = { frames, frameDelay, loop };
      if (!this._anim) this.playAnimation(name);
      return this;
    }

    playAnimation(name, restart = false) {
      let a = this._animations[name];
      if (!a) {
        let have = Object.keys(this._animations);
        warnOnce(
          'anim:' + name,
          `there's no animation called "${name}". ` +
            (have.length ? `Use one of: ${have.join(', ')}.` : 'Add it first with addAnimation(name, frames).')
        );
        return this;
      }
      if (this._anim && this._anim.name === name && !restart) {
        this._anim.playing = true;
        return this;
      }
      this._anim = { name, ...a, index: 0, counter: 0, playing: true };
      return this;
    }

    pauseAnimation() {
      if (this._anim) this._anim.playing = false;
      return this;
    }

    get animation() { return this._anim ? this._anim.name : null; }
    get animationFrame() { return this._anim ? this._anim.index : 0; }
    set animationFrame(i) { if (this._anim) this._anim.index = i % this._anim.frames.length; }
    get animationDone() {
      let a = this._anim;
      return !!a && !a.loop && a.index === a.frames.length - 1 && !a.playing;
    }

    _stepAnimation() {
      let a = this._anim;
      if (!a || !a.playing || a.frames.length < 2) return;
      if (++a.counter >= a.frameDelay) {
        a.counter = 0;
        if (a.index < a.frames.length - 1) a.index++;
        else if (a.loop) a.index = 0;
        else a.playing = false;
      }
    }

    // ---------------- per-frame hooks (override these in a subclass) ----------------
    /** Called once per frame before physics. Override for custom behaviour. */
    update() {}

    /**
     * Draws the object in local space: (0, 0) is the centre and the canvas is
     * already rotated. Override to give your object a custom look.
     */
    drawShape(p) {
      let img = this._anim ? this._anim.frames[this._anim.index] : this.image;
      if (img) {
        p.imageMode(p.CENTER);
        if (this.opacity < 255) p.tint(255, this.opacity);
        p.image(img, this.imageOffsetX, this.imageOffsetY, this._w, this._h);
      } else {
        applyColor(p, 'fill', this.color);
        applyColor(p, 'stroke', this.stroke);
        if (this.stroke !== null && this.stroke !== undefined) p.strokeWeight(this.strokeWeight);
        if (this.opacity < 255 && this.color !== null && this.color !== undefined) {
          let c = p.color(...(Array.isArray(this.color) ? this.color : [this.color]));
          c.setAlpha(this.opacity);
          p.fill(c);
        }
        if (this.shape === 'circle') {
          p.ellipseMode(p.CENTER);
          p.circle(0, 0, this._w);
          // a line so you can see it roll
          if (!this._fixedRotation && !this.body.isStatic && this.showRotation) p.line(0, 0, this._w / 2, 0);
        } else if (this.shape === 'box') {
          p.rectMode(p.CENTER);
          p.rect(0, 0, this._w, this._h, this.cornerRadius);
        } else {
          this._drawLocalVertices(p);
        }
      }
      if (this.label !== null && this.label !== undefined && this.label !== '') {
        p.noStroke();
        applyColor(p, 'fill', this.labelColor);
        p.textAlign(p.CENTER, p.CENTER);
        p.textSize(this.labelSize);
        p.text(String(this.label), 0, 0);
      }
    }

    _drawLocalVertices(p) {
      let b = this.body;
      let parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
      let c = Math.cos(-b.angle);
      let s = Math.sin(-b.angle);
      for (let part of parts) {
        p.beginShape();
        for (let v of part.vertices) {
          let dx = v.x - b.position.x;
          let dy = v.y - b.position.y;
          p.vertex(dx * c - dy * s, dx * s + dy * c);
        }
        p.endShape(p.CLOSE);
      }
    }

    /** Draw this object now. Normally the world does this for you. */
    draw(p = getP5()) {
      if (!this.visible || this.destroyed || !p) return;
      let a = this.body.angle;
      let c = Math.cos(a);
      let s = Math.sin(a);
      p.push();
      // applyMatrix ignores angleMode(), so DEGREES/RADIANS sketches both work
      p.applyMatrix(c, s, -s, c, this.x, this.y);
      if (this.flipX || this.flipY) p.scale(this.flipX ? -1 : 1, this.flipY ? -1 : 1);
      p.rectMode(p.CENTER);
      p.ellipseMode(p.CENTER);
      p.imageMode(p.CENTER);
      this.drawShape(p);
      p.pop();
    }

    // ---------------- removal ----------------
    /** Remove from the world and from every group. */
    destroy() {
      if (this.destroyed) return;
      if (this._disabled) this.disabled = false; // give the body back as it was
      this.destroyed = true;
      this.world._removeObject(this);
    }

    /** Every event a class declares (its own and its parents'): GameObject.eventsOf(Robot) */
    static eventsOf(cls = this) { return declared(cls, 'events'); }
    /** Every property a class declares for editors and panels: GameObject.propertiesOf(Mochi) */
    static propertiesOf(cls = this) { return declared(cls, 'properties'); }
  }

  // ---------------------------------------------------------------------------
  // GameObject's events and properties, as data (power5.cc builds its Events
  // panel, inspectors and autocomplete from these). A class of yours can add
  // its own the same way: class Robot extends GameObject { static events = {...} }
  // In help text, {me} is the object and {with} is the target.
  // ---------------------------------------------------------------------------
  GameObject.events = {
    collide: {
      label: 'Starts touching',
      args: ['me', 'other'],
      target: true,
      help: 'Runs once when {me} starts touching {with}.',
      verb: 'Hits',
    },
    collideEnd: {
      label: 'Stops touching',
      args: ['me', 'other'],
      target: true,
      help: 'Runs once when {me} stops touching {with}.',
      verb: 'Leaves',
    },
    touching: {
      label: 'While touching',
      args: ['me', 'other'],
      target: true,
      help: 'Runs every frame while {me} is touching {with}.',
      verb: 'Touches',
    },
  };

  // What an editor shows in its palette. Plain data only (no functions), so it
  // can be copied between frames. Subclasses inherit it; their own entries win.
  GameObject.about = {
    label: 'Game object',
    icon: '▢',
    category: 'Basics',
    help: 'A shape that moves, collides and can be clicked or dragged.',
    docs: 'https://www.gameobjects.org/docs/game-objects.html',
    tags: ['box', 'circle', 'shape', 'sprite', 'physics'],
    size: { width: 40, height: 40 },
  };

  GameObject.properties = {
    name: { kind: 'text', label: 'Name', def: '', help: 'A name, so code can find it: level.player, or group.player in a group.' },
    x: { kind: 'number', label: 'X', step: 1, def: 0, help: 'Where its centre is, across, in pixels.' },
    y: { kind: 'number', label: 'Y', step: 1, def: 0, help: 'Where its centre is, down, in pixels.' },
    width: { kind: 'number', label: 'Width', min: 1, step: 1, def: 40, help: 'How wide it is, in pixels. For a circle, its diameter.' },
    height: { kind: 'number', label: 'Height', min: 1, step: 1, def: 40, help: 'How tall it is, in pixels.' },
    size: { kind: 'number', label: 'Size', min: 1, step: 1, def: 40, help: 'Sets the width and the height together.' },
    rotation: { kind: 'angle', label: 'Rotation', step: 1, def: 0, help: 'Which way it points. 0 is to the right; it turns clockwise. In code it follows angleMode().' },
    color: { kind: 'color', label: 'Color', def: null, help: 'The fill color. Left empty, each object gets a random pastel.' },
    stroke: { kind: 'color', label: 'Outline', def: 0, help: 'The outline color, or none.' },
    strokeWeight: { kind: 'number', label: 'Outline width', min: 0, max: 20, step: 0.5, def: 1, help: 'How thick the outline is.' },
    opacity: { kind: 'number', label: 'Opacity', min: 0, max: 255, step: 1, def: 255, help: '255 is solid, 0 is invisible.' },
    label: { kind: 'text', label: 'Label', def: '', help: 'Text drawn in the middle of it.' },
    labelColor: { kind: 'color', label: 'Label color', def: 0, help: 'The color of the label.' },
    labelSize: { kind: 'number', label: 'Label size', min: 4, max: 200, step: 1, def: 14, help: 'How big the label is.' },
    depth: { kind: 'number', label: 'Depth', step: 1, def: 0, help: 'Higher depths are drawn on top.' },
    flipX: { kind: 'bool', label: 'Flip across', def: false, help: 'Draws it mirrored left to right.' },
    flipY: { kind: 'bool', label: 'Flip up and down', def: false, help: 'Draws it upside down.' },
    visible: { kind: 'bool', label: 'Visible', def: true, help: 'Hidden objects still move and collide. Use disabled to freeze one too.' },
    bounce: { kind: 'number', label: 'Bounce', min: 0, max: 1, step: 0.05, def: 0.2, help: 'How bouncy it is: 0 is no bounce, 1 bounces back as high.' },
    friction: { kind: 'number', label: 'Friction', min: 0, max: 1, step: 0.05, def: 0, help: 'How much it grips what it slides on. 0 is like ice.' },
    airFriction: { kind: 'number', label: 'Air friction', min: 0, max: 1, step: 0.01, def: 0, help: 'How quickly it slows down by itself. 0 never slows down.' },
    density: { kind: 'number', label: 'Density', min: 0.0001, max: 1, step: 0.001, def: 0.001, help: 'How heavy it is for its size. Heavier objects push lighter ones.' },
    isStatic: { kind: 'bool', label: 'Static', def: false, help: 'Static objects never move: floors, walls and platforms.' },
    isSensor: { kind: 'bool', label: 'Sensor', def: false, help: 'Sensors notice touches but nothing bounces off them: coins, goals, triggers.' },
    fixedRotation: { kind: 'bool', label: 'Never spins', def: false, help: 'Keeps it upright. Good for players.' },
    disabled: { kind: 'bool', label: 'Disabled', def: false, help: 'Frozen in place: no collisions, no update(), no events. Still drawn.' },
    draggable: { kind: 'bool', label: 'Draggable', def: false, help: 'Lets the player drag it with the mouse or a finger.' },
    keep: { kind: 'bool', label: 'Keep when the next scene loads', def: false, help: 'loadScene() leaves it in the game instead of removing it.' },
    lifespan: { kind: 'number', label: 'Lifespan', min: 0, step: 1, def: Infinity, help: 'Frames until it destroys itself. Empty means it lasts forever.' },
    showRotation: { kind: 'bool', label: 'Show rolling', def: true, help: 'Circles draw a line from the centre, so you can see them roll.' },
  };

  // ---------------------------------------------------------------------------
  // Events — on(), off(), once() and emit(), shared by GameObject and GameGroup.
  // A handler is { event, target, fn, once }. It runs as fn(me, ...args): for
  // collisions that's fn(me, other). The target, if there is one, has to match
  // the first argument (the other object, for collisions).
  // ---------------------------------------------------------------------------
  function addHandler(owner, event, target, fn, once) {
    if (typeof target === 'function' && fn === undefined) {
      fn = target;
      target = null;
    }
    if (typeof event !== 'string' || !event) {
      warnOnce('on-name', `on() needs an event name first, like on('collide', fn).`);
      return owner;
    }
    if (typeof fn !== 'function') {
      warnOnce('on-fn:' + event, `on('${event}', ...) needs a function to run. Pass one last, like on('${event}', (me, other) => { ... }).`);
      return owner;
    }
    checkEventName(owner, event);
    owner._handlers.push({ event, target: target ?? null, fn, once: !!once });
    return owner;
  }

  function removeHandlers(owner, event, target, fn) {
    if (typeof target === 'function' && fn === undefined) {
      fn = target;
      target = undefined;
    }
    owner._handlers = owner._handlers.filter(
      (h) =>
        !(
          (event === undefined || h.event === event) &&
          (target === undefined || h.target === target) &&
          (fn === undefined || h.fn === fn)
        )
    );
    return owner;
  }

  function targetMatches(t, other) {
    return t === null || t === undefined || t === other || (t instanceof GameGroup && t.has(other));
  }

  function runHandlers(owner, me, event, args) {
    let list = owner._handlers;
    if (!list.length) return;
    for (let h of list.slice()) {
      if (h.event !== event || !targetMatches(h.target, args[0])) continue;
      if (h.once) owner._handlers = owner._handlers.filter((x) => x !== h);
      h.fn(me, ...args);
    }
  }

  // the object's own handlers, then those of every group it's in
  function fireEvent(obj, event, args) {
    runHandlers(obj, obj, event, args);
    for (let g of [...obj._groups]) runHandlers(g, obj, event, args);
  }

  // A misspelled event never fires, so on() checks the name against the events
  // the class declares. A group can hold any class, so its names are checked a
  // frame later, against every class of object in the world by then.
  let pendingEventChecks = [];
  function checkEventName(owner, event) {
    if (owner instanceof GameObject) {
      let events = declared(owner.constructor, 'events');
      if (!(event in events)) warnUnknownEvent(owner.constructor.name || 'This object', event, Object.keys(events));
    } else {
      pendingEventChecks.push(event);
    }
  }
  function runPendingEventChecks(world) {
    if (!pendingEventChecks.length) return;
    let names = new Set(Object.keys(declared(GameObject, 'events')));
    let classes = new Set();
    for (let o of world.objects._items) classes.add(o.constructor);
    for (let c of classes) for (let n of Object.keys(declared(c, 'events'))) names.add(n);
    for (let event of pendingEventChecks) {
      if (!names.has(event)) warnUnknownEvent('no class of object in the game', event, [...names], true);
    }
    pendingEventChecks = [];
  }
  function warnUnknownEvent(who, event, names, plural) {
    let near = closestName(event, names);
    let has = plural ? `${who} has an event '${event}'.` : `${who} has no event '${event}'.`;
    warnOnce(
      'event:' + who + ':' + event,
      has +
        (near
          ? ` Did you mean '${near}'?`
          : ` ${plural ? 'The' : 'Its'} events are: ${names.join(', ')}. A class of yours can add its own in static events.`)
    );
  }

  function pick(options, key, fallback) {
    return options[key] !== undefined ? options[key] : fallback;
  }

  function randomPastel() {
    let h = Math.floor(Math.random() * 360);
    return `hsl(${h}, 70%, 75%)`;
  }

  // ---------------------------------------------------------------------------
  // ignore() helpers — shared by GameObject and GameGroup
  // ---------------------------------------------------------------------------
  function ensureBit(entity) {
    if (!entity._bit) entity._bit = allocBit();
    return entity._bit;
  }

  function membersOf(entity) {
    return entity instanceof GameGroup ? entity.toArray() : [entity];
  }

  function linkIgnore(a, b) {
    if (!(b instanceof GameObject || b instanceof GameGroup)) {
      throw new Error('GameObjects: ignore() was given something that isn\'t a game object. Pass a GameObject or a GameGroup, like ship.ignore(bullets).');
    }
    ensureBit(a);
    ensureBit(b);
    a._ignores.add(b);
    b._ignores.add(a);
    membersOf(a).forEach(refreshFilter);
    membersOf(b).forEach(refreshFilter);
  }

  function unlinkIgnore(a, b) {
    a._ignores.delete(b);
    b._ignores.delete(a);
    releaseBit(a);
    releaseBit(b);
    membersOf(a).forEach(refreshFilter);
    membersOf(b).forEach(refreshFilter);
  }

  function refreshFilter(obj) {
    // Objects with no ignore() rules stay in the default category (bit 0).
    // Objects that do get only their own bits, so the shared default bit
    // can't sneak them past the mask check.
    let category = obj._bit;
    let ignored = 0;
    for (let e of obj._ignores) ignored |= e._bit;
    for (let g of obj._groups) {
      category |= g._bit;
      for (let e of g._ignores) ignored |= e._bit;
    }
    // a disabled object keeps colliding with nothing: its filter waits until it's turned on
    let filter = obj._disabled ? obj._disabled.filter : obj.body.collisionFilter;
    filter.category = category || 1;
    filter.mask = 0x7fffffff & ~ignored;
    if (obj._disabled) obj.body.collisionFilter.category = filter.category;
  }

  // ===========================================================================
  // GameGroup
  // ===========================================================================
  // A group isn't an array, but this Proxy lets it act like one where it can:
  //   group[i]          reads the i-th member (the same as group.get(i))
  //   group[i] = obj    puts obj in slot i (see _setSlot)
  //   group.player      reads the member named player
  // Everything else goes straight to the group.
  let isIndex = (prop) => typeof prop === 'string' && /^(0|[1-9][0-9]*)$/.test(prop);
  let GROUP_INDEXES = {
    get(target, prop, receiver) {
      if (isIndex(prop)) return target._items[+prop];
      if (typeof prop === 'string' && !(prop in target) && target._names.has(prop)) return target._names.get(prop);
      return Reflect.get(target, prop, receiver);
    },
    set(target, prop, value, receiver) {
      if (isIndex(prop)) {
        target._self._setSlot(+prop, value);
        return true;
      }
      return Reflect.set(target, prop, value, receiver);
    },
    has(target, prop) {
      if (isIndex(prop)) return +prop < target._items.length;
      if (typeof prop === 'string' && target._names.has(prop)) return true;
      return Reflect.has(target, prop);
    },
    deleteProperty(target, prop) {
      if (isIndex(prop)) return true; // use group.remove(obj)
      return Reflect.deleteProperty(target, prop);
    },
  };

  class GameGroup {
    /**
     * new GameGroup()
     * new GameGroup({ color: 'gold', isSensor: true })  → defaults for group.create()
     */
    constructor(defaults = {}) {
      this._items = [];
      this._names = new Map(); // name → member, for group.player
      this._handlers = [];
      this._bit = 0;
      this._ignores = new Set();
      this.defaults = defaults;
      this.name = defaults.name || '';
      // A group isn't an array, but group[0], group[1]... read and set its
      // members like one, and group.player finds the member named player.
      let self = new Proxy(this, GROUP_INDEXES);
      Object.defineProperty(this, '_self', { value: self });
      Object.defineProperty(this, '_raw', { value: this });
      return self;
    }

    // ---- members by name: group.player ----
    // A member whose name is a JavaScript name (player, coin2) can be found as
    // group.player. A name the group itself uses (length, add, visible...) can't.
    // If two members share a name, the first one keeps it.
    _claimName(obj) {
      let name = obj.name;
      if (typeof name !== 'string' || !IDENTIFIER.test(name)) return;
      let owner = this._names.get(name);
      if (owner === obj) return;
      let quiet = this._quiet; // world.objects holds everything, so it doesn't complain
      if (name in this._raw) {
        if (!quiet) {
          warnOnce(
            'name-clash:' + name,
            `an object is named "${name}", which a group already uses (group.${name}), so group.${name} can't find it. ` +
              'Give the object another name, like ' + name + '1, or find it with group.find(o => o.name === "' + name + '").'
          );
        }
        return;
      }
      if (owner) {
        if (!quiet) {
          warnOnce(
            'name-twice:' + (this.name || '') + ':' + name,
            `two objects in ${this.name ? 'the group "' + this.name + '"' : 'a group'} are named "${name}", ` +
              `so ${this.name || 'group'}.${name} is the first one. Give each object its own name.`
          );
        }
        return;
      }
      this._names.set(name, obj);
    }
    _releaseName(obj, name) {
      if (this._names.get(name) !== obj) return;
      this._names.delete(name);
      let next = this._items.find((o) => o !== obj && o.name === name); // the next one with that name takes it
      if (next) this._names.set(name, next);
    }
    _renamed(obj, oldName) {
      this._releaseName(obj, oldName);
      this._claimName(obj);
    }

    // ---- writing a slot: group[i] = obj ----
    // An object from outside the group takes slot i, and the one that was there
    // leaves the group (it stays in the world). An object already in the group
    // trades places with the one in slot i, so swaps and sorting are safe.
    // group[group.length] = obj adds it to the end.
    _setSlot(i, obj) {
      let items = this._items;
      if (!(obj instanceof GameObject) || obj.destroyed) {
        warnOnce(
          'slot-value',
          `group[${i}] = ... needs a GameObject that hasn't been destroyed. ` +
            'To take an object out of a group, use group.remove(obj).'
        );
        return;
      }
      if (i > items.length) {
        warnOnce(
          'slot-gap',
          `group[${i}] = ... skips past the end of the group (it has ${items.length}). ` +
            'Use group[group.length] = obj or group.add(obj) to add to the end.'
        );
        return;
      }
      // g[0].destroy(); g[0] = newOne;  puts newOne where the destroyed one was
      let v = this._vacated;
      this._vacated = null;
      let refill = v && v.version === this._version && v.index === i && items.indexOf(obj) === -1;
      if (i === items.length || refill) {
        this.add(obj);
        if (refill) {
          items.splice(items.indexOf(obj), 1);
          items.splice(i, 0, obj);
        }
        return;
      }
      let old = items[i];
      if (old === obj) return;
      let j = items.indexOf(obj);
      if (j !== -1) {
        items[j] = old; // already in the group: the two trade places
        items[i] = obj;
        this._version = (this._version || 0) + 1;
        return;
      }
      this.remove(old); // the old member leaves the group, but stays in the world
      this.add(obj);
      let k = items.indexOf(obj);
      items.splice(k, 1);
      items.splice(i, 0, obj);
    }

    get length() { return this._items.length; }
    get size() { return this._items.length; }
    get(i) { return this._items[i]; }
    get first() { return this._items[0]; }
    get last() { return this._items[this._items.length - 1]; }
    has(obj) { return obj instanceof GameObject && obj._groups.has(this); }
    toArray() { return this._items.slice(); }
    [Symbol.iterator]() { return this._items.slice()[Symbol.iterator](); }
    forEach(fn) { this._items.slice().forEach(fn); return this; }
    filter(fn) { return this._items.filter(fn); }
    map(fn) { return this._items.map(fn); }
    find(fn) { return this._items.find(fn); }
    some(fn) { return this._items.some(fn); }
    every(fn) { return this._items.every(fn); }
    random() { return this._items[Math.floor(Math.random() * this._items.length)]; }

    /**
     * Make a new GameObject in this group, using the group's defaults.
     * group.create(x, y), group.create(x, y, size), group.create(x, y, width, height, options),
     * or group.create({ x, y, width, height, ...options }).
     */
    create(x, y, width, height, options) {
      if (isPlainObject(x)) {
        options = x;
        x = options.x;
        y = options.y;
        width = options.width;
        height = options.height;
      } else if (isPlainObject(width)) {
        options = width;
        width = undefined;
      } else if (isPlainObject(height)) {
        options = height;
        height = undefined;
      }
      // The group's own name (and any group setting) stays with the group: members
      // don't inherit them from the defaults. A name or group passed in here is kept.
      let defaults = Object.assign({}, this.defaults);
      delete defaults.group;
      delete defaults.name;
      if (defaults.data !== undefined) defaults.data = copyData(defaults.data); // each member gets its own data
      let opts = Object.assign(defaults, options || {});
      let obj = new GameObject(x, y, width ?? opts.width, height ?? opts.height, opts);
      this.add(obj);
      return obj;
    }

    /** Add one or more GameObjects (or arrays of them). */
    add(...objs) {
      for (let o of objs.flat()) {
        if (!(o instanceof GameObject) || o.destroyed || o._groups.has(this)) continue;
        o._groups.add(this);
        this._items.push(o);
        this._claimName(o);
        this._version = (this._version || 0) + 1;
        if (this._bit || this._ignores.size) refreshFilter(o);
      }
      return this;
    }

    /** Take an object out of this group (it stays in the world). */
    remove(obj) {
      let i = this._items.indexOf(obj);
      if (i === -1) return this;
      this._items.splice(i, 1);
      obj._groups.delete(this);
      this._releaseName(obj, obj.name);
      this._version = (this._version || 0) + 1;
      this._vacated = { index: i, version: this._version }; // so group[i] = newOne can fill the gap
      if (!obj.destroyed) refreshFilter(obj);
      return this;
    }

    /** Destroy every object in this group. */
    destroyAll() {
      this._items.slice().forEach((o) => o.destroy());
      return this;
    }

    /**
     * Set properties on every member: group.set({ color: 'red', bounce: 1 })
     * (Each member gets the same values. To change one member, use its name or
     * index: group.player.color = 'red', or group[0].color = 'red'.)
     */
    set(props) {
      if (!isPlainObject(props)) {
        warnOnce(
          'group-set',
          "group.set() needs an object of properties. Write group.set({ color: 'red' }) to set them on every member."
        );
        return this;
      }
      this._items.forEach((o) => Object.assign(o, props));
      return this;
    }

    // ---- showing, hiding and turning off every member ----
    /** true when every member is visible. Setting it shows or hides them all. */
    get visible() { return this._items.every((o) => o.visible); }
    set visible(v) { this._items.forEach((o) => (o.visible = !!v)); }
    show() { this.visible = true; return this; }
    hide() { this.visible = false; return this; }
    /** true when every member is disabled. Setting it turns them all off or on. */
    get disabled() { return this._items.length > 0 && this._items.every((o) => o.disabled); }
    set disabled(v) { this._items.forEach((o) => (o.disabled = !!v)); }

    /** Closest member to a point or GameObject. */
    closestTo(x, y) {
      let best = null;
      let bestD = Infinity;
      for (let o of this._items) {
        let d = o.distanceTo(x, y);
        if (d < bestD && o !== x) {
          bestD = d;
          best = o;
        }
      }
      return best;
    }

    // ---- events for the whole group: fn(member, ...) runs for any member ----
    /** group.on('collide', target, (member, other) => {...}) — runs for whichever member it happens to. */
    on(event, target, fn) { return addHandler(this, event, target, fn, false); }
    once(event, target, fn) { return addHandler(this, event, target, fn, true); }
    off(event, target, fn) { return removeHandlers(this, event, target, fn); }
    onCollide(target, fn) { return this.on('collide', target, fn); }
    onCollideEnd(target, fn) { return this.on('collideEnd', target, fn); }
    whileTouching(target, fn) { return this.on('touching', target, fn); }

    /** true if any member is touching target. */
    isTouching(target) {
      return this._items.some((o) => o.isTouching(target));
    }

    ignore(target) { linkIgnore(this, target); return this; }
    unignore(target) { unlinkIgnore(this, target); return this; }

    /** Draw every member now (sorted by depth). */
    draw(p = getP5()) {
      this._items
        .slice()
        .sort((a, b) => a.depth - b.depth)
        .forEach((o) => o.draw(p));
      return this;
    }
  }

  // ===========================================================================
  // Camera
  // ===========================================================================
  class GameCamera {
    constructor(world) {
      this.world = world;
      this._x = null; // null = centre of the canvas
      this._y = null;
      this.zoom = 1;
      this._target = null;
      this._ease = 1;
      this._offX = 0;
      this._offY = 0;
    }

    // The camera's centre. If the world has a size (world.width, world.height),
    // the camera stays inside it, so the screen never shows past its edges.
    get x() {
      let p = getP5();
      let view = p ? p.width : 0;
      return this._limit(this._x ?? view / 2, this.world._width, view);
    }
    set x(v) { this._x = v; }
    get y() {
      let p = getP5();
      let view = p ? p.height : 0;
      return this._limit(this._y ?? view / 2, this.world._height, view);
    }
    set y(v) { this._y = v; }

    _limit(v, size, view) {
      if (size == null || !(view > 0)) return v;
      let half = view / (2 * (this.zoom || 1));
      if (size <= half * 2) return size / 2; // the world is smaller than the screen: keep it centred
      return Math.min(Math.max(v, half), size - half);
    }

    /** Keep a GameObject in view. ease: 1 = locked on, 0.1 = smooth follow. */
    follow(obj, ease = 0.1, offsetX = 0, offsetY = 0) {
      this._target = obj;
      this._ease = ease;
      this._offX = offsetX;
      this._offY = offsetY;
      return this;
    }

    stopFollowing() {
      this._target = null;
      return this;
    }

    reset() {
      this._x = this._y = null;
      this.zoom = 1;
      this._target = null;
      return this;
    }

    _update() {
      let t = this._target;
      if (!t) return;
      if (t.destroyed) {
        this._target = null;
        return;
      }
      this.x += (t.x + this._offX - this.x) * this._ease;
      this.y += (t.y + this._offY - this.y) * this._ease;
    }

    /** Convert screen (canvas) coordinates to world coordinates. */
    screenToWorld(sx, sy) {
      let p = getP5();
      let w = p ? p.width : 0;
      let h = p ? p.height : 0;
      return { x: (sx - w / 2) / this.zoom + this.x, y: (sy - h / 2) / this.zoom + this.y };
    }

    /** Convert world coordinates to screen (canvas) coordinates. */
    worldToScreen(wx, wy) {
      let p = getP5();
      let w = p ? p.width : 0;
      let h = p ? p.height : 0;
      return { x: (wx - this.x) * this.zoom + w / 2, y: (wy - this.y) * this.zoom + h / 2 };
    }

    viewBounds() {
      let tl = this.screenToWorld(0, 0);
      let p = getP5();
      let br = this.screenToWorld(p ? p.width : 0, p ? p.height : 0);
      return { left: tl.x, top: tl.y, right: br.x, bottom: br.y };
    }

    /** Start drawing in world space (use for your own drawings that should scroll). */
    begin(p = getP5()) {
      p.push();
      p.translate(p.width / 2, p.height / 2);
      p.scale(this.zoom);
      p.translate(-this.x, -this.y);
    }

    /** Back to screen space (for a HUD / score). */
    end(p = getP5()) {
      p.pop();
    }
  }

  // ===========================================================================
  // Link (joints between objects)
  // ===========================================================================
  class GameLink {
    constructor(world, constraint, a, b) {
      this.world = world;
      this.constraint = constraint;
      this.a = a;
      this.b = b;
      this.visible = true;
      this.stroke = 80;
      this.strokeWeight = 2;
      this.destroyed = false;
    }

    get length() { return this.constraint.length; }
    set length(v) { this.constraint.length = v; }
    get stiffness() { return this.constraint.stiffness; }
    set stiffness(v) { this.constraint.stiffness = v; }

    _ends() {
      let c = this.constraint;
      let pa = c.bodyA ? Vector.add(c.bodyA.position, c.pointA) : c.pointA;
      let pb = c.bodyB ? Vector.add(c.bodyB.position, c.pointB) : c.pointB;
      return [pa, pb];
    }

    draw(p = getP5()) {
      if (!this.visible || this.destroyed) return;
      let [pa, pb] = this._ends();
      p.push();
      applyColor(p, 'stroke', this.stroke);
      p.strokeWeight(this.strokeWeight);
      p.line(pa.x, pa.y, pb.x, pb.y);
      p.pop();
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      Composite.remove(this.world.engine.world, this.constraint);
      this.world._links.delete(this);
    }
  }

  // ===========================================================================
  // GameWorld
  // ===========================================================================
  let COLLISION_EVENTS = { start: 'collide', end: 'collideEnd', active: 'touching' };

  class GameWorld {
    /**
     * new GameWorld()                       → normal downward gravity
     * new GameWorld({ gravityY: 0 })        → space / top-down game
     * new GameWorld({ gravityX: 0, gravityY: 1, debug: true })
     */
    constructor(options = {}) {
      this.engine = Engine.create();
      this.engine.gravity.x = options.gravityX ?? 0;
      this.engine.gravity.y = options.gravityY ?? 1;
      this.objects = new GameGroup({ name: 'all' });
      this.objects._quiet = true; // holds everything: names are found, but clashes aren't reported
      this.camera = new GameCamera(this);
      this.autoUpdate = options.autoUpdate ?? true;
      this.autoDraw = options.autoDraw ?? true;
      this.debug = !!options.debug;
      this.paused = false;
      this.timeScale = options.timeScale ?? 1;
      this.background = options.background ?? null; // e.g. 220 → world clears the canvas for you
      this._width = options.width ?? null; // null = the canvas size, and the camera can go anywhere
      this._height = options.height ?? null;

      this._links = new Set();
      this._movedStatics = new Set();
      this._drag = null;
      this._wasPressed = false;
      this._stepping = false;
      this._pendingRemove = [];
      this._updatedFrame = -1;
      this._drawnFrame = -1;
      this.frame = 0;

      Events.on(this.engine, 'collisionStart', (e) => this._handleCollisions(e, 'start'));
      Events.on(this.engine, 'collisionActive', (e) => this._handleCollisions(e, 'active'));
      Events.on(this.engine, 'collisionEnd', (e) => this._handleCollisions(e, 'end'));

      lib.world = this;
    }

    /** Make this the world new GameObjects are created in. */
    makeCurrent() {
      lib.world = this;
      return this;
    }

    /**
     * The size of the world, from (0, 0) to (width, height). It's the canvas
     * size until you set it. Once set, the camera stays inside it and
     * addWalls() walls it in. Set it back to null to go back to the canvas size.
     */
    get width() {
      let p = getP5();
      return this._width ?? (p ? p.width : 0);
    }
    set width(v) { this._width = v == null ? null : Number(v); }
    get height() {
      let p = getP5();
      return this._height ?? (p ? p.height : 0);
    }
    set height(v) { this._height = v == null ? null : Number(v); }
    /** Set the world's size: world.setSize(2000, 1200) */
    setSize(width, height = width) {
      this.width = width;
      this.height = height;
      return this;
    }

    get gravityX() { return this.engine.gravity.x; }
    set gravityX(v) { this.engine.gravity.x = v; }
    get gravityY() { return this.engine.gravity.y; }
    set gravityY(v) { this.engine.gravity.y = v; }
    setGravity(x, y) {
      this.engine.gravity.x = x;
      this.engine.gravity.y = y;
      return this;
    }

    /** Mouse position in world coordinates (same as mouseX/mouseY when the camera hasn't moved). */
    get mouse() {
      let p = getP5();
      if (!p) return { x: 0, y: 0 };
      return this.camera.screenToWorld(p.mouseX, p.mouseY);
    }
    get mouseX() { return this.mouse.x; }
    get mouseY() { return this.mouse.y; }

    // ---------------- object bookkeeping ----------------
    _addObject(obj) {
      Composite.add(this.engine.world, obj.body);
      this.objects.add(obj);
    }

    _removeObject(obj) {
      if (this._stepping) {
        this._pendingRemove.push(obj);
        obj.visible = false;
        return;
      }
      this._reallyRemove(obj);
    }

    _reallyRemove(obj) {
      Composite.remove(this.engine.world, obj.body);
      for (let g of [...obj._groups]) g.remove(obj);
      for (let other of obj._touching) other._touching.delete(obj);
      obj._touching.clear();
      for (let e of [...obj._ignores]) unlinkIgnore(obj, e);
      for (let link of [...this._links]) {
        if (link.a === obj || link.b === obj) link.destroy();
      }
      if (this._drag && this._drag.obj === obj) this._endDrag();
      if (this.camera._target === obj) this.camera._target = null;
    }

    /**
     * Start over: destroy every object and link in the world (walls and kept
     * objects too). loadScene() does its own clearing, which spares those.
     */
    clear() {
      this.objects.destroyAll();
      [...this._links].forEach((l) => l.destroy());
      return this;
    }

    /** All objects under a point. */
    objectsAt(x, y) {
      return Query.point(this._bodies(), { x, y }).map((b) => b.gameObject);
    }

    /** All objects crossed by a line from (x1, y1) to (x2, y2). */
    raycast(x1, y1, x2, y2, width = 1) {
      let a = { x: x1, y: y1 };
      let b = { x: x2, y: y2 };
      return this.objects
        .filter((o) => Query.ray([o.body], a, b, width).length > 0)
        .sort((p, q) => p.distanceTo(x1, y1) - q.distanceTo(x1, y1));
    }

    _bodies() {
      return this.objects.toArray().map((o) => o.body);
    }

    /**
     * Put static walls around the world (world.width × world.height, which is the
     * canvas until you set it), or a given area, so things can't escape.
     * Returns a GameGroup with the walls: { top, bottom, left, right } are also set on it.
     */
    addWalls(options = {}) {
      let t = options.thickness ?? 100;
      let x = options.x ?? 0;
      let y = options.y ?? 0;
      let w = options.width ?? (this.width || 400);
      let h = options.height ?? (this.height || 400);
      let style = {
        isStatic: true,
        color: pick(options, 'color', null),
        stroke: pick(options, 'stroke', null),
        bounce: options.bounce ?? 0.2,
        friction: options.friction ?? 0,
        world: this,
      };
      let walls = new GameGroup({ name: 'walls' });
      walls.top = new GameObject(x + w / 2, y - t / 2, w + t * 2, t, style);
      walls.bottom = new GameObject(x + w / 2, y + h + t / 2, w + t * 2, t, style);
      walls.left = new GameObject(x - t / 2, y + h / 2, t, h + t * 2, style);
      walls.right = new GameObject(x + w + t / 2, y + h / 2, t, h + t * 2, style);
      walls.add(walls.top, walls.bottom, walls.left, walls.right);
      for (let wall of walls) wall._isWall = true; // loadScene() keeps the walls
      if (options.top === false) walls.top.destroy();
      return walls;
    }

    // ---------------- joints ----------------
    /**
     * Join two objects together.
     * options.length    distance kept between them (default: current distance)
     * options.stiffness 1 = solid rod, 0.01 = very springy (default 0.7)
     * options.damping   0..1, reduces wobble
     * options.offsetA / offsetB  {x, y} attach points relative to each centre
     */
    connect(a, b, options = {}) {
      let c = Constraint.create({
        bodyA: a.body,
        bodyB: b.body,
        pointA: options.offsetA || { x: 0, y: 0 },
        pointB: options.offsetB || { x: 0, y: 0 },
        length: options.length,
        stiffness: options.stiffness ?? 0.7,
        damping: options.damping ?? 0,
      });
      Composite.add(this.engine.world, c);
      let link = new GameLink(this, c, a, b);
      this._links.add(link);
      return link;
    }

    /** Pin an object to a fixed point in the world (like a nail or a pendulum hinge). */
    pin(obj, x = obj.x, y = obj.y, options = {}) {
      let c = Constraint.create({
        pointA: { x, y },
        bodyB: obj.body,
        pointB: options.offset || { x: 0, y: 0 },
        length: options.length,
        stiffness: options.stiffness ?? 1,
        damping: options.damping ?? 0,
      });
      Composite.add(this.engine.world, c);
      let link = new GameLink(this, c, null, obj);
      this._links.add(link);
      return link;
    }

    get links() { return [...this._links]; }

    // ---------------- collisions ----------------
    _handleCollisions(event, type) {
      for (let pair of event.pairs) {
        let a = pair.bodyA.parent.gameObject;
        let b = pair.bodyB.parent.gameObject;
        if (!a || !b || a === b) continue;
        if (type === 'start') {
          a._touching.add(b);
          b._touching.add(a);
        } else if (type === 'end') {
          a._touching.delete(b);
          b._touching.delete(a);
        }
        this._dispatch(a, b, type);
        this._dispatch(b, a, type);
      }
    }

    _dispatch(self, other, type) {
      if (self.destroyed || other.destroyed || self._disabled) return;
      fireEvent(self, COLLISION_EVENTS[type], [other]);
    }

    // ---------------- mouse dragging ----------------
    _updateDrag() {
      let p = getP5();
      if (!p) return;
      let pressed = !!p.mouseIsPressed;
      let m = this.mouse;
      if (pressed && !this._wasPressed) {
        let hits = this.objectsAt(m.x, m.y).filter((o) => o.draggable && !o._disabled);
        if (hits.length) {
          hits.sort((a, b) => b.depth - a.depth);
          this._startDrag(hits[0], m);
        }
      } else if (!pressed && this._wasPressed) {
        this._endDrag();
      }
      this._wasPressed = pressed;

      if (this._drag) {
        let d = this._drag;
        if (d.constraint) {
          d.constraint.pointA = { x: m.x, y: m.y };
        } else {
          d.obj.setPosition(m.x - d.dx, m.y - d.dy);
        }
      }
    }

    _startDrag(obj, m) {
      if (obj.isStatic) {
        this._drag = { obj, dx: m.x - obj.x, dy: m.y - obj.y, constraint: null };
        return;
      }
      let c = Constraint.create({
        pointA: { x: m.x, y: m.y },
        bodyB: obj.body,
        pointB: { x: m.x - obj.x, y: m.y - obj.y },
        length: 0,
        stiffness: 0.2,
        damping: 0.1,
      });
      Composite.add(this.engine.world, c);
      this._drag = { obj, constraint: c };
    }

    _endDrag() {
      if (!this._drag) return;
      if (this._drag.constraint) Composite.remove(this.engine.world, this._drag.constraint);
      this._drag = null;
    }

    /** The object being dragged right now (or null). */
    get dragging() {
      return this._drag ? this._drag.obj : null;
    }

    // ---------------- the game loop ----------------
    /**
     * Advance the game one frame: runs each object's update(), physics,
     * collisions, animations and lifespans. Called automatically before draw()
     * unless you call it yourself.
     */
    update() {
      let p = getP5();
      let fc = p ? p.frameCount : this.frame + 1;
      if (this._inAutoHook !== true) {
        // the sketch is calling update() itself → stop doing it automatically
        this.autoUpdate = false;
      }
      if (fc === this._updatedFrame) return this;
      this._updatedFrame = fc;

      this._updateDrag();
      if (this.paused) return this;

      this.frame++;
      runPendingEventChecks(this);
      for (let o of this.objects) {
        if (o.destroyed || o._disabled) continue;
        checkSubclass(o);
        o.update();
      }

      this._stepping = true;
      try {
        Engine.update(this.engine, STEP_MS * this.timeScale);
      } finally {
        this._stepping = false;
      }
      // moving platforms only carry things for the step after they moved
      for (let o of this._movedStatics) {
        let b = o.body;
        b.velocity.x = b.velocity.y = 0;
        b.angularVelocity = 0;
        b.positionPrev.x = b.position.x;
        b.positionPrev.y = b.position.y;
        b.anglePrev = b.angle;
      }
      this._movedStatics.clear();
      this._flushRemovals();
      // startGame()/endLevel()/endGame() called inside a collision callback wait until here
      if (lib.manager) lib.manager._runQueued();

      for (let o of this.objects) {
        if (o.destroyed) continue;
        o._stepAnimation();
        if (o._disabled) continue; // frozen: its lifespan waits too
        if (o.lifespan !== Infinity && --o.lifespan <= 0) o.destroy();
      }
      this._flushRemovals();
      this.camera._update();
      return this;
    }

    _flushRemovals() {
      let list = this._pendingRemove;
      this._pendingRemove = [];
      list.forEach((o) => this._reallyRemove(o));
    }

    /**
     * Draw every object (sorted by depth) through the camera. Called
     * automatically after your draw() unless you call it yourself.
     */
    draw(p = getP5()) {
      if (!p) return this;
      let fc = p.frameCount;
      if (this._inAutoHook !== true) this._drawnFrame = fc; // manual draw this frame → skip auto

      p.push();
      if (this.background !== null && this.background !== undefined) {
        Array.isArray(this.background) ? p.background(...this.background) : p.background(this.background);
      }
      this.camera.begin(p);
      for (let link of this._links) link.draw(p);
      this.objects.draw(p);
      if (this.debug) this._drawDebug(p);
      this.camera.end(p);
      p.pop();
      return this;
    }

    _drawDebug(p) {
      p.push();
      p.noFill();
      p.strokeWeight(1 / this.camera.zoom);
      for (let o of this.objects) {
        let b = o.body;
        p.stroke(o.isSensor ? 'orange' : o.isTouching() ? 'red' : 'lime');
        let parts = b.parts.length > 1 ? b.parts.slice(1) : [b];
        for (let part of parts) {
          p.beginShape();
          for (let v of part.vertices) p.vertex(v.x, v.y);
          p.endShape(p.CLOSE);
        }
        p.stroke('magenta');
        p.line(b.position.x - 4, b.position.y, b.position.x + 4, b.position.y);
        p.line(b.position.x, b.position.y - 4, b.position.x, b.position.y + 4);
      }
      p.pop();
    }
  }

  GameWorld.about = {
    label: 'World',
    help: 'The physics world every game object lives in: gravity, speed of time, background and walls.',
    docs: 'https://www.gameobjects.org/docs/api.html#gameworld',
  };

  GameWorld.properties = {
    width: { kind: 'number', label: 'Width', min: 1, step: 10, def: null, help: 'How wide the world is. Empty means the canvas width. The camera stays inside it, and addWalls() walls it in.' },
    height: { kind: 'number', label: 'Height', min: 1, step: 10, def: null, help: 'How tall the world is. Empty means the canvas height.' },
    gravityX: { kind: 'number', label: 'Gravity across', min: -5, max: 5, step: 0.1, def: 0, help: 'Pulls everything sideways. Positive is to the right.' },
    gravityY: { kind: 'number', label: 'Gravity down', min: -5, max: 5, step: 0.1, def: 1, help: 'Pulls everything down. 0 for space or a top-down game.' },
    timeScale: { kind: 'number', label: 'Speed of time', min: 0, max: 3, step: 0.1, def: 1, help: '1 is normal speed, 0.5 is slow motion.' },
    background: { kind: 'color', label: 'Background', def: null, help: 'If set, the world clears the canvas to this color every frame.' },
    paused: { kind: 'bool', label: 'Paused', def: false, help: 'Stops physics and update(). Objects are still drawn.' },
    debug: { kind: 'bool', label: 'Show shapes', def: false, help: 'Draws the physics outline of every object.' },
  };

  // ===========================================================================
  // Extra helpers
  // ===========================================================================

  /**
   * Cut a sprite sheet image into an array of frames (for addAnimation).
   * spriteSheet(img, frameWidth, frameHeight)          → all frames, left→right, top→bottom
   * spriteSheet(img, frameWidth, frameHeight, count)   → just the first count frames
   */
  function spriteSheet(img, frameWidth, frameHeight = frameWidth, count = Infinity, startIndex = 0) {
    let cols = Math.floor(img.width / frameWidth);
    let rows = Math.floor(img.height / frameHeight);
    let frames = [];
    for (let i = startIndex; i < cols * rows && frames.length < count; i++) {
      let cx = (i % cols) * frameWidth;
      let cy = Math.floor(i / cols) * frameHeight;
      frames.push(img.get(cx, cy, frameWidth, frameHeight));
    }
    return frames;
  }

  // ===========================================================================
  // Mochi — a ready-made character: blinking eyes, moods, squash and stretch
  // ===========================================================================
  //   let mochi = new Mochi(x, y);            // 48 pixels, rice-cake white
  //   mochi.walk(-1 | 0 | 1);   mochi.jump();   mochi.isOnGround
  //   mochi.watch(target);      mochi.mood = 'happy' | 'surprised' | 'sleepy' | 'hurt' | 'angry'
  //   mochi.react(mood, seconds);   mochi.say(text, seconds)
  // All the animation happens while it's drawn, so a class that extends Mochi
  // can write its own update() freely.
  let MOCHI_MOODS = ['happy', 'surprised', 'sleepy', 'hurt', 'angry'];
  let MOCHI_FPS = 60; // the library steps physics 60 times a second; timings below use the same

  class Mochi extends GameObject {
    constructor(x, y, size = 48, options = {}) {
      if (isPlainObject(x)) {
        options = x;
        x = options.x;
        y = options.y;
        size = options.size ?? options.width ?? 48;
      } else if (typeof size === 'object') {
        options = size;
        size = 48;
      }
      super(
        x,
        y,
        size,
        size,
        Object.assign(
          {
            color: '#fbf3e6', // the creamy white of a rice cake
            stroke: '#d8c3a8', // a soft, warm outline
            strokeWeight: 2,
            cornerRadius: size * 0.42, // a soft, squishy squircle
            fixedRotation: true, // stays upright
          },
          options
        )
      );

      // things you can change
      this.mood = MOCHI_MOODS.includes(options.mood) ? options.mood : 'happy';
      this.walkSpeed = options.walkSpeed ?? 4;
      this.jumpPower = options.jumpPower ?? 11;
      this.reactions = options.reactions ?? true; // surprised by hard landings
      this.naps = options.naps ?? true; // gets sleepy when left alone
      this.cheeks = options.cheeks ?? true;
      this.facing = 1; // 1 right, -1 left

      // inside workings
      this._watching = null;
      this._blink = 0; // frames left of the current blink
      this._glance = { x: 0, y: 0, until: 0 };
      this._squash = 0; // + is squashed flat, - is stretched tall
      this._squashSpeed = 0;
      this._wasOnGround = false;
      this._fallSpeed = 0;
      this._still = 0; // frames without moving
      this._reaction = null; // { mood, until }
      this._bubble = null; // { text, until }
      this._frame = -1;
      this._time = 0;
    }

    // ---------------------------------------------------------------- moving

    /** Walk left (-1), right (1) or stop (0). Call it every frame while a key is held. */
    walk(direction = 0) {
      this.velocityX = direction * this.walkSpeed;
      if (direction !== 0) this.facing = direction < 0 ? -1 : 1;
      return this;
    }

    /** Mochi's size: setting it keeps the soft corners in proportion. */
    get size() { return this.width; }
    set size(v) {
      if (!(v > 0)) return;
      this.cornerRadius = this.cornerRadius * (v / this.width);
      this.setSize(v, v);
    }

    /** Jump, if standing on something. Returns true if it jumped. */
    jump(power = this.jumpPower) {
      if (!this.isOnGround) return false;
      this.velocityY = -power;
      this._squash = -0.22; // stretch up
      this._squashSpeed = 0;
      return true;
    }

    /** True while Mochi is standing on something solid (not a sensor, not a wall beside it). */
    get isOnGround() {
      let engine = this.world && this.world.engine;
      if (!engine) return false;
      for (let pair of engine.pairs.list) {
        if (!pair.isActive || pair.isSensor) continue;
        let c = pair.collision;
        let a = c.parentA || c.bodyA;
        let b = c.parentB || c.bodyB;
        if (a !== this.body && b !== this.body) continue;
        // Matter's contact normal points from B toward A. Turn it into the direction
        // from Mochi toward the other body: standing on something, that points down.
        let down = a === this.body ? -c.normal.y : c.normal.y;
        if (down > 0.5) return true;
      }
      return false;
    }

    // ---------------------------------------------------------------- personality

    /** Follow something with the eyes: an object, a point { x, y }, 'mouse', or null to look around. */
    watch(target = 'mouse') {
      this._watching = target;
      return this;
    }

    /** Show a mood for a moment (in seconds), then go back to the usual one. */
    react(mood, seconds = 1) {
      if (MOCHI_MOODS.includes(mood)) this._reaction = { mood, until: this._time + seconds * MOCHI_FPS };
      return this;
    }

    /** Show a speech bubble for a few seconds. say('') or say() removes it. */
    say(text = '', seconds = 2.5) {
      this._bubble = text === '' ? null : { text: String(text), until: this._time + seconds * MOCHI_FPS };
      return this;
    }

    /** The mood showing right now: a reaction, a nap, or the usual mood. */
    get expression() {
      if (this._reaction && this._time < this._reaction.until) return this._reaction.mood;
      if (this.naps && this._still > 6 * MOCHI_FPS && this.mood === 'happy') return 'sleepy';
      return this.mood;
    }

    // ---------------------------------------------------------------- drawing

    drawShape(p) {
      this._tick(p);
      let w = this.width;
      let h = this.height;
      let mood = this.expression;

      // squash and stretch from the bottom, plus a little bob when walking
      p.push();
      let bob = 0;
      if (this._wasOnGround && Math.abs(this.velocityX) > 0.5) bob = -Math.abs(Math.sin(this._time * 0.3)) * h * 0.05;
      p.translate(0, h / 2 + bob);
      p.scale(1 + this._squash, 1 - this._squash);
      p.translate(0, -h / 2);

      // body
      applyColor(p, 'fill', this.color);
      applyColor(p, 'stroke', this.stroke);
      if (this.stroke !== null && this.stroke !== undefined) p.strokeWeight(this.strokeWeight);
      p.rect(0, 0, w, h, this.cornerRadius);

      // where the eyes look
      let look = this._lookOffset();
      let ex = w * 0.2;
      let ey = -h * 0.06;
      let lx = look.x * w * 0.07;
      let ly = look.y * h * 0.06;

      // cheeks
      if (this.cheeks && mood !== 'angry') {
        p.noStroke();
        p.fill(255, 140, 160, mood === 'hurt' ? 70 : 110);
        p.ellipse(-w * 0.31 + lx * 0.4, h * 0.1, w * 0.17, h * 0.1);
        p.ellipse(w * 0.31 + lx * 0.4, h * 0.1, w * 0.17, h * 0.1);
      }

      // eyes
      let ink = p.color(59, 47, 47);
      for (let side of [-1, 1]) {
        let x = side * ex + lx;
        let y = ey + ly;
        drawMochiEye(p, mood, x, y, w, h, this._blink > 0, side, ink);
      }

      // eyebrows, when angry
      if (mood === 'angry') {
        p.stroke(ink);
        p.strokeWeight(Math.max(1.5, w * 0.045));
        for (let side of [-1, 1]) {
          let x = side * ex + lx;
          // outer end high, inner end low: a frown
          p.line(x + side * w * 0.09, ey + ly - h * 0.17, x - side * w * 0.07, ey + ly - h * 0.1);
        }
      }

      // mouth
      drawMochiMouth(p, mood, lx * 0.5, h * 0.14 + ly * 0.3, w, h, ink);

      p.pop();

      // floating z's while sleepy
      if (mood === 'sleepy') {
        p.noStroke();
        p.fill(120, 110, 140, 200);
        p.textAlign(p.CENTER, p.CENTER);
        for (let i = 0; i < 2; i++) {
          let t = ((this._time / MOCHI_FPS + i * 0.8) % 1.6) / 1.6; // 0 → 1
          p.textSize(w * (0.18 + i * 0.07));
          p.text('z', w * (0.4 + t * 0.25), -h * (0.55 + t * 0.4));
        }
      }

      // speech bubble
      if (this._bubble) drawSpeechBubble(p, this._bubble.text, -h / 2 - 10, w);
    }

    // ---------------------------------------------------------------- inside workings

    // Runs once per frame, from drawShape(), so it keeps working even when a
    // class that extends Mochi writes its own update().
    _tick(p) {
      let frame = p.frameCount;
      if (frame === this._frame) return;
      this._frame = frame;
      this._time++;

      // blinking: now and then, sometimes twice
      if (this._blink > 0) this._blink--;
      else if (Math.random() < 0.008) this._blink = Math.random() < 0.2 ? 14 : 7;

      // landing: squish, and maybe look surprised
      let onGround = this.isOnGround;
      if (onGround && !this._wasOnGround && this._fallSpeed > 3) {
        this._squash = Math.min(0.08 + this._fallSpeed * 0.022, 0.38);
        this._squashSpeed = 0;
        // landing harder than its own jump would: it fell from higher than it can jump
        if (this.reactions && this._fallSpeed > this.jumpPower * 1.1) this.react('surprised', 0.8);
      }
      this._wasOnGround = onGround;
      this._fallSpeed = Math.max(0, this.velocityY);

      // the squish springs back
      this._squashSpeed += -0.22 * this._squash;
      this._squashSpeed *= 0.72;
      this._squash += this._squashSpeed;

      // sitting still for a while
      if (this.speed < 0.15 && !this.world.dragging) this._still++;
      else this._still = 0;

      // finished moments
      if (this._reaction && this._time >= this._reaction.until) this._reaction = null;
      if (this._bubble && this._time >= this._bubble.until) this._bubble = null;
    }

    // Which way the eyes look, from -1 to 1 in x and y
    _lookOffset() {
      let target = this._watching;
      let tx = null;
      let ty = null;
      if (target === 'mouse') {
        tx = this.world.mouseX;
        ty = this.world.mouseY;
      } else if (target && typeof target.x === 'number' && typeof target.y === 'number' && !target.destroyed) {
        tx = target.x;
        ty = target.y;
      }
      if (tx !== null) {
        let dx = tx - this.x;
        let dy = ty - this.y;
        let d = Math.hypot(dx, dy);
        if (d < 1) return { x: 0, y: 0 };
        let pull = Math.min(1, d / 80); // looks fully across once it's a little way off
        return { x: (dx / d) * pull, y: (dy / d) * pull };
      }
      // nothing to watch: look where it's going, or glance around now and then
      if (Math.abs(this.velocityX) > 0.5) return { x: this.facing * 0.8, y: 0.1 };
      if (this._time > this._glance.until) {
        let quiet = Math.random() < 0.5;
        this._glance = {
          x: quiet ? 0 : Math.random() * 1.6 - 0.8,
          y: quiet ? 0 : Math.random() * 0.8 - 0.4,
          until: this._time + 60 + Math.random() * 120,
        };
      }
      return this._glance;
    }
  }

  Mochi.about = {
    label: 'Mochi',
    icon: '☺',
    category: 'Characters',
    help: 'A ready-made character with blinking eyes and moods. Call walk() and jump().',
    docs: 'https://www.gameobjects.org/docs/api.html#mochi',
    tags: ['character', 'player', 'face', 'mochi'],
    size: { width: 48, height: 48 },
  };

  Mochi.properties = {
    size: { kind: 'number', label: 'Size', min: 8, max: 400, step: 1, def: 48, help: 'How big Mochi is, in pixels.' },
    color: { kind: 'color', label: 'Color', def: '#fbf3e6', help: 'Its body color.' },
    stroke: { kind: 'color', label: 'Outline', def: '#d8c3a8', help: 'The outline color, or none.' },
    strokeWeight: { kind: 'number', label: 'Outline width', min: 0, max: 20, step: 0.5, def: 2, help: 'How thick the outline is.' },
    fixedRotation: { kind: 'bool', label: 'Never spins', def: true, help: 'Mochi stays upright.' },
    mood: { kind: 'select', label: 'Mood', options: MOCHI_MOODS.slice(), def: 'happy', help: 'The face it usually makes.' },
    walkSpeed: { kind: 'number', label: 'Walk speed', min: 0, max: 20, step: 0.5, def: 4, help: 'How fast walk() moves it, in pixels per frame.' },
    jumpPower: { kind: 'number', label: 'Jump power', min: 0, max: 40, step: 0.5, def: 11, help: 'How high jump() sends it.' },
    reactions: { kind: 'bool', label: 'Reactions', def: true, help: 'Looks surprised after a hard landing.' },
    naps: { kind: 'bool', label: 'Naps', def: true, help: 'Gets sleepy when it sits still for a while.' },
    cheeks: { kind: 'bool', label: 'Cheeks', def: true, help: 'Pink cheeks.' },
  };

  // ------------------------------------------------------------------ drawing helpers

  function drawMochiEye(p, mood, x, y, w, h, blinking, side, ink) {
    let ew = w * 0.13;
    let eh = h * 0.2;
    p.noFill();
    p.stroke(ink);
    p.strokeWeight(Math.max(1.5, w * 0.045));

    if (mood === 'sleepy' || blinking) {
      // closed: a soft curve
      p.bezier(x - ew * 0.6, y, x - ew * 0.3, y + eh * 0.25, x + ew * 0.3, y + eh * 0.25, x + ew * 0.6, y);
      return;
    }
    if (mood === 'hurt') {
      // > <  (each eye points in, toward the nose)
      let s = side; // -1 is the left eye ">", 1 is the right eye "<"
      p.line(x + s * ew * 0.5, y - eh * 0.3, x - s * ew * 0.4, y);
      p.line(x - s * ew * 0.4, y, x + s * ew * 0.5, y + eh * 0.3);
      return;
    }

    let big = mood === 'surprised' ? 1.25 : 1;
    p.noStroke();
    p.fill(ink);
    p.ellipse(x, y, ew * big, eh * big);
    // the shine that makes it look alive
    p.fill(255);
    p.ellipse(x - ew * 0.2 * big, y - eh * 0.22 * big, ew * 0.38 * big, ew * 0.38 * big);
  }

  function drawMochiMouth(p, mood, x, y, w, h, ink) {
    let mw = w * 0.13;
    p.stroke(ink);
    p.strokeWeight(Math.max(1.2, w * 0.035));
    p.noFill();
    if (mood === 'surprised') {
      p.noStroke();
      p.fill(ink);
      p.ellipse(x, y + h * 0.02, w * 0.1, h * 0.12);
    } else if (mood === 'sleepy') {
      p.line(x - mw * 0.35, y, x + mw * 0.35, y);
    } else if (mood === 'hurt') {
      // a wobbly line
      p.bezier(x - mw * 0.7, y, x - mw * 0.25, y - h * 0.04, x + mw * 0.25, y + h * 0.04, x + mw * 0.7, y);
    } else if (mood === 'angry') {
      p.bezier(x - mw * 0.6, y + h * 0.03, x - mw * 0.2, y - h * 0.03, x + mw * 0.2, y - h * 0.03, x + mw * 0.6, y + h * 0.03);
    } else {
      // happy: a little smile
      p.bezier(x - mw * 0.6, y - h * 0.01, x - mw * 0.3, y + h * 0.06, x + mw * 0.3, y + h * 0.06, x + mw * 0.6, y - h * 0.01);
    }
  }

  function drawSpeechBubble(p, text, bottom, w) {
    p.push();
    p.textSize(14);
    p.textAlign(p.CENTER, p.CENTER);
    let tw = p.textWidth(text);
    let bw = Math.max(tw + 20, 34);
    let bh = 28;
    let cy = bottom - 10 - bh / 2;
    p.fill(255);
    p.stroke(60);
    p.strokeWeight(1.5);
    p.rectMode(p.CENTER);
    p.rect(0, cy, bw, bh, 10);
    // the tail
    p.triangle(-6, cy + bh / 2 - 1, 6, cy + bh / 2 - 1, 0, cy + bh / 2 + 9);
    p.noStroke();
    p.rect(0, cy + bh / 2 - 2, 11, 3); // hide the line where the tail meets the bubble
    p.fill(40);
    p.text(text, 0, cy + 1);
    p.pop();
  }

  // ===========================================================================
  // GameManager — score, levels, and the start and end of the game
  // ===========================================================================
  // One is made automatically as `gameManager`. It keeps the score and level and
  // calls these functions in your sketch, if you write them:
  //   gameStarted()        after gameManager.startGame()
  //   levelStarted(level)  when a level begins (level 1 straight after gameStarted)
  //   levelStarted(level)  again after gameManager.restartLevel()
  //   levelEnded(level)    after gameManager.endLevel(), before the next level starts
  //   gameEnded(won)       after gameManager.endGame(), or after the last level
  let CALLBACKS = ['gameStarted', 'gameEnded', 'levelStarted', 'levelEnded'];

  class GameManager {
    constructor() {
      this.state = 'title'; // 'title' (not started yet), 'playing' or 'over'
      this.level = 0; // 1 for the first level, 0 before the game starts
      this.levels = Infinity; // how many levels there are: finishing the last one wins
      this.won = false; // true when the game ended because the last level was finished
      this.highScore = 0; // the best score since the page loaded
      this._score = 0;
      this._levelStartScore = 0; // the score when the current level began (for restartLevel)
      this._queue = [];
      lib.manager = this;
    }

    get score() {
      return this._score;
    }
    set score(v) {
      this._score = v;
      if (v > this.highScore) this.highScore = v;
    }

    /** Add points to the score (use a negative number to take some away). */
    addScore(points = 1) {
      this.score = this._score + points;
      return this;
    }

    get isPlaying() {
      return this.state === 'playing';
    }
    get isOver() {
      return this.state === 'over';
    }

    /** Start (or restart) the game: score 0, level 1. Calls gameStarted() then levelStarted(1). */
    startGame() {
      return this._later('startGame', () => {
        this.state = 'playing';
        this.won = false;
        this._score = 0;
        this.level = 1;
        callBack('gameStarted');
        this._beginLevel();
      });
    }

    /** Finish the current level. Calls levelEnded(level), then starts the next one (or ends the game after the last). */
    endLevel() {
      return this._later('endLevel', () => {
        if (this.state !== 'playing') return;
        let finished = this.level;
        callBack('levelEnded', finished);
        if (this.state !== 'playing' || this.level !== finished) return; // levelEnded() ended or changed the game
        if (finished >= this.levels) {
          this._finish(true);
        } else {
          this.level = finished + 1;
          this._beginLevel();
        }
      });
    }

    /**
     * Play the current level again from the start. Calls levelStarted(level) again
     * (not levelEnded). The score goes back to what it was when the level began,
     * unless you pass { keepScore: true }.
     */
    restartLevel(options = {}) {
      return this._later('restartLevel', () => {
        if (this.state !== 'playing') return;
        if (!options.keepScore) this._score = this._levelStartScore;
        this._beginLevel();
      });
    }

    _beginLevel() {
      this._levelStartScore = this._score;
      callBack('levelStarted', this.level);
    }

    /** End the game now (the player lost, or quit). Calls gameEnded(false). */
    endGame() {
      return this._later('endGame', () => {
        if (this.state === 'playing') this._finish(false);
      });
    }

    _finish(won) {
      this.state = 'over';
      this.won = won;
      callBack('gameEnded', won);
    }

    // Collision callbacks run in the middle of a physics step, where building or
    // clearing a level isn't safe. Calls made then wait until the step is over.
    // The same call made twice in one step (two coins collected at once, say)
    // only counts once, so a level is never skipped.
    _later(kind, action) {
      let w = lib.world;
      if (w && w._stepping) {
        if (!this._queue.some((q) => q.kind === kind)) this._queue.push({ kind, action });
      } else {
        action();
      }
      return this;
    }

    _runQueued() {
      while (this._queue.length) this._queue.shift().action();
    }
  }

  // Find one of the sketch's callbacks: a global function (global mode) or p.name (instance mode)
  function findCallback(name) {
    let p = getP5();
    if (p && typeof p[name] === 'function' && !(name in P5Proto())) return p[name].bind(p);
    if (typeof global[name] === 'function') return global[name];
    return null;
  }
  function P5Proto() {
    return (global.p5 && global.p5.prototype) || {};
  }
  function callBack(name, ...args) {
    checkCallbackSpelling(getP5());
    let fn = findCallback(name);
    if (fn) fn(...args);
  }

  // A callback with the wrong capitals (gamestarted, LevelEnded...) would never run,
  // so point it out once, the first time the game manager looks for its callbacks.
  let checkedCallbackSpelling = false;
  function checkCallbackSpelling(p) {
    if (checkedCallbackSpelling) return;
    checkedCallbackSpelling = true;
    let names = new Set([...Object.keys(global), ...Object.keys(p || {})]);
    for (let right of CALLBACKS) {
      if (findCallback(right)) continue;
      for (let name of names) {
        if (name === right || name.toLowerCase() !== right.toLowerCase()) continue;
        let value;
        try {
          value = global[name] !== undefined ? global[name] : p[name];
        } catch (e) {
          continue;
        }
        if (typeof value === 'function') {
          warnOnce(
            'spell:' + name,
            `found a function called "${name}()", which the game manager never calls. ` +
              `Name it ${right}() (spelled exactly like that) and it will run.`
          );
        }
      }
    }
  }

  // ===========================================================================
  // Scenes — loadScene() builds a level from a scene file (scenes/level1.scene.json)
  // ===========================================================================
  //   {
  //     "width": 640, "height": 360,
  //     "objects": [
  //       { "type": "GameObject", "name": "ground", "x": 320, "y": 345, "width": 640, "height": 30, "isStatic": true },
  //       { "type": "Robot", "name": "robot1", "x": 120, "y": 100, "data.hp": 3,
  //         "events": [{ "on": "collide", "with": "Coin", "call": "collectCoin" }] }
  //     ]
  //   }
  // "type" is a class: GameObject, Mochi, or a class of the sketch that extends
  // GameObject. Every other key is a property set on the object after it's made
  // ("data.hp": 3 sets obj.data.hp). Angles in scene files are always degrees.
  //
  //   let level = loadScene(data);              // from an object
  //   let level = await loadScene('level1');    // fetches scenes/level1.scene.json
  //   level.robot1.x                            // members by name
  //
  // loadScene() removes every object already in the game first, except those
  // with keep = true and the walls from world.addWalls(). A kept object whose
  // name is in the new scene is moved there instead of making a second one.
  // GameObjects.scenes[path] = text hands it files without fetching (power5.cc does).
  let SCENE_MADE_WITH = { type: 1, lib: 1, name: 1, x: 1, y: 1, shape: 1, sides: 1, vertices: 1, size: 1, events: 1 };
  lib.scenes = {};

  // a class (or any global) of the sketch by name, even one declared with
  // `class Robot` or `let robot` at the top of a script
  let globalLookups = {};
  function globalNamed(name) {
    if (typeof name !== 'string' || !IDENTIFIER.test(name)) return undefined;
    let p = getP5();
    if (p && name in p && !(name in P5Proto()) && p[name] !== undefined) return p[name]; // instance mode
    if (!globalLookups[name]) {
      try {
        globalLookups[name] = new Function('return typeof ' + name + ' === "undefined" ? undefined : ' + name);
      } catch (e) {
        globalLookups[name] = () => undefined;
      }
    }
    try {
      return globalLookups[name]();
    } catch (e) {
      return undefined;
    }
  }
  // A class by name: from the library that a scene line names ("lib"), then
  // GameObjects.classes (GameObject, Mochi, and any a library adds), then the
  // sketch's own globals.
  function findClass(name, libId) {
    if (typeof name !== 'string') return null;
    if (libId && Array.isArray(global.power5Libraries)) {
      let entry = global.power5Libraries.find((e) => e && e.id === libId);
      let c = entry && entry.gameObjects && entry.gameObjects[name];
      if (typeof c === 'function') return c;
    }
    if (Object.prototype.hasOwnProperty.call(lib.classes, name) && typeof lib.classes[name] === 'function') {
      return lib.classes[name];
    }
    let c = globalNamed(name);
    return typeof c === 'function' ? c : null;
  }

  function setPath(obj, key, value) {
    let parts = String(key).split('.');
    let t = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (t[parts[i]] == null || typeof t[parts[i]] !== 'object') t[parts[i]] = {};
      t = t[parts[i]];
    }
    t[parts[parts.length - 1]] = value;
  }
  function cloneValue(v) {
    return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  }

  let sceneErrors = new Set();
  function sceneError(message) {
    if (sceneErrors.has(message)) return;
    sceneErrors.add(message);
    console.error('GameObjects: ' + message);
  }

  // Make one object from its line in a scene file
  function makeFromScene(o, where) {
    let type = o.type || 'GameObject';
    let Cls = findClass(type, o.lib);
    if (!Cls && o.lib) {
      // from a library that isn't loaded: leave this object out, keep the rest of the scene
      let e = new Error(`${where}: ${type} is from the library '${o.lib}', which isn't loaded.`);
      e.missingLibrary = String(o.lib);
      e.type = type;
      throw e;
    }
    if (!Cls) {
      throw new Error(`${where}: there's no class called "${type}". Check the spelling, and that index.html loads the file that defines it.`);
    }
    if (Cls !== GameObject && !(Cls.prototype instanceof GameObject)) {
      throw new Error(`${where}: ${type} isn't a game object. Only GameObject and classes that extend it can be in a scene.`);
    }
    let angles = declared(Cls, 'properties');
    // scene files keep angles in degrees; in code they follow angleMode()
    let toCode = (key, v) =>
      angles[key] && angles[key].kind === 'angle' && typeof v === 'number' && !usesDegrees() ? v / DEG : v;
    let x = Number(o.x) || 0;
    let y = Number(o.y) || 0;
    let builtIn = Cls === GameObject || Cls === Mochi;
    let obj;
    if (builtIn) {
      let opts = {};
      for (let k in o) if (!(k in SCENE_MADE_WITH) && k.indexOf('.') === -1) opts[k] = cloneValue(o[k]);
      if (typeof opts.rotation === 'number') {
        opts.angle = opts.rotation / DEG;
        delete opts.rotation;
      }
      if (o.shape) opts.shape = o.shape;
      if (o.sides) opts.sides = o.sides;
      if (o.vertices) opts.vertices = o.vertices;
      obj = Cls === GameObject ? new GameObject(x, y, o.width, o.height, opts) : new Mochi(x, y, Number(o.size) || 48, opts);
    } else {
      obj = new Cls(x, y);
      if (o.size !== undefined && typeof o.size === 'number') obj.size = o.size;
    }
    for (let key in o) {
      if (key in SCENE_MADE_WITH) continue;
      if (builtIn && (key === 'width' || key === 'height')) continue;
      try {
        setPath(obj, key, toCode(key, cloneValue(o[key])));
      } catch (e) {
        warnOnce('scene-set:' + where + ':' + key, `${where}: couldn't set ${key} (${e.message}). Check the value in the scene file.`);
      }
    }
    if (o.name) obj.name = o.name;
    return obj;
  }

  // "with": '' (anything), an object in the scene by name, a class, or a
  // GameObject or GameGroup the sketch has. A list (or "a, b") matches any of them.
  function sceneMatcher(w, group, where) {
    let names = Array.isArray(w) ? w : typeof w === 'string' ? w.split(',') : [];
    names = names.map((n) => String(n).trim()).filter(Boolean);
    if (!names.length) return null;
    return (other) => {
      for (let n of names) {
        let t = group._names.get(n) || globalNamed(n);
        if (t === other) return true;
        if (typeof t === 'function' && (t === GameObject || t.prototype instanceof GameObject)) {
          if (other instanceof t) return true;
        } else if (t instanceof GameGroup) {
          if (t.has(other)) return true;
        } else if (!(t instanceof GameObject)) {
          warnOnce('scene-with:' + where + ':' + n, `${where}: "with" says ${n}, but there's no object, class or group called ${n}. Check the spelling.`);
        }
      }
      return false;
    };
  }

  function hookSceneEvents(obj, list, group, where) {
    if (!Array.isArray(list)) {
      warnOnce('scene-events:' + where, `${where}: "events" should be a list. Write it like [{ "on": "collide", "call": "hit" }].`);
      return;
    }
    for (let ev of list) {
      if (!ev || typeof ev.on !== 'string' || !IDENTIFIER.test(ev.on)) continue;
      if (typeof ev.call !== 'string' || !IDENTIFIER.test(ev.call)) continue; // no function picked yet
      let events = declared(obj.constructor, 'events');
      let name = ev.on;
      if (!(name in events)) {
        warnUnknownEvent(`${where}: ${obj.constructor.name || 'this object'}`, name, Object.keys(events));
        continue;
      }
      let match = events[name].target ? sceneMatcher(ev['with'], group, where) : null;
      let handler = (me, ...args) => {
        if (match && !match(args[0])) return;
        let fn = globalNamed(ev.call);
        if (typeof fn !== 'function') {
          sceneError(`${where}: ${name} calls ${ev.call}(), but there's no function called ${ev.call}. Write function ${ev.call}(me, other) { ... } in your sketch.`);
          return;
        }
        return fn(me, ...args);
      };
      handler._fromScene = true;
      obj.on(name, handler);
    }
  }

  // a kept object is in the next scene too: take off the events the last scene hooked up
  function unhookSceneEvents(obj) {
    obj._handlers = obj._handlers.filter((h) => !(h.fn && h.fn._fromScene));
  }

  function isKept(obj) {
    return !!obj.keep || !!obj._isWall || obj.groups.some((g) => g.name === 'walls');
  }

  function parseScene(text, label) {
    let data = text;
    if (typeof text === 'string') {
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error(`GameObjects: the scene ${label} has a mistake (${e.message}). Fix the file and load it again.`);
      }
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`GameObjects: the scene ${label} isn't a scene. A scene file starts with { and has an "objects" list.`);
    }
    if (data.objects == null) data.objects = [];
    if (!Array.isArray(data.objects)) {
      throw new Error(`GameObjects: in the scene ${label}, "objects" isn't a list. Write it like "objects": [ ... ].`);
    }
    return data;
  }

  function buildScene(data, label) {
    let world = currentWorld();
    let kept = {}; // name → kept object, so the new scene doesn't make a second one
    for (let obj of world.objects.toArray()) {
      if (obj.destroyed) continue;
      if (isKept(obj)) {
        if (obj.name) kept[obj.name] = obj;
      } else {
        obj.destroy();
      }
    }
    let group = new GameGroup({ name: label });
    let hooks = [];
    data.objects.forEach((o, i) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) return;
      let where = `Scene ${label}, ${o.name || 'object ' + (i + 1)}`;
      let obj = o.name && Object.prototype.hasOwnProperty.call(kept, o.name) ? kept[o.name] : null;
      if (obj) {
        // already here from the last scene: move it to where this scene puts it
        delete kept[o.name];
        obj.setPosition(Number(o.x) || 0, Number(o.y) || 0);
        obj.setVelocity(0, 0);
        unhookSceneEvents(obj); // this scene's line says which events it has now
      } else {
        try {
          obj = makeFromScene(o, where);
        } catch (e) {
          if (e.missingLibrary) {
            warnOnce(
              'scene-lib:' + label + ':' + e.missingLibrary + ':' + e.type,
              `${label} has a ${e.type} from the library '${e.missingLibrary}', which isn't loaded, so it was left out. ` +
                'Add its script tag to index.html.'
            );
            return;
          }
          sceneError(e.message);
          return;
        }
      }
      group.add(obj);
      if (o.events) hooks.push([obj, o.events, where]);
    });
    for (let [obj, list, where] of hooks) hookSceneEvents(obj, list, group, where);
    return group;
  }

  // 'level1' → scenes/level1.scene.json; a path ending in .json is used as it is
  function scenePath(ref) {
    let r = String(ref).replace(/^\.?\//, '');
    if (/\.json$/i.test(r)) return r;
    return (r.indexOf('/') === -1 ? 'scenes/' : '') + r + '.scene.json';
  }
  function sceneInRegistry(ref) {
    let r = String(ref).replace(/^\.?\//, '');
    for (let t of [r, 'scenes/' + r + '.scene.json', r + '.scene.json', 'scenes/' + r, 'scenes/' + r + '.json']) {
      if (lib.scenes[t] != null) return t;
    }
    return null;
  }
  function sceneLabel(path) {
    return String(path).split('/').pop().replace(/\.scene\.json$/i, '').replace(/\.json$/i, '');
  }

  /**
   * Build a scene. loadScene(data) builds it from an object and returns a
   * GameGroup of its objects right away. loadScene('level1') uses
   * GameObjects.scenes if the file is there (right away too), and otherwise
   * fetches scenes/level1.scene.json: use await loadScene('level1') in an
   * async setup() (p5 2.x), or loadScene('level1').then(level => ...).
   */
  function loadScene(ref) {
    if (ref && typeof ref === 'object') return buildScene(parseScene(ref, ref.name || 'scene'), ref.name || 'scene');
    if (typeof ref !== 'string' || !ref) {
      throw new Error("GameObjects: loadScene() needs a scene. Give it a name, like loadScene('level1'), or the scene's data.");
    }
    let key = sceneInRegistry(ref);
    if (key) return buildScene(parseScene(lib.scenes[key], sceneLabel(key)), sceneLabel(key));
    let path = scenePath(ref);
    let notFound = (why) => {
      let names = Object.keys(lib.scenes).map((k) => "'" + sceneLabel(k) + "'");
      return new Error(
        `GameObjects: couldn't load the scene "${ref}" from ${path} (${why}). ` +
          (names.length ? 'Scenes you have: ' + names.join(', ') + '.' : 'Check the name, and that the file is in the scenes folder.')
      );
    };
    if (typeof fetch !== 'function') return Promise.reject(notFound("this browser can't fetch files"));
    return fetch(path)
      .catch(() => {
        throw notFound("the file couldn't be read");
      })
      .then((r) => {
        if (!r.ok) throw notFound('error ' + r.status);
        return r.text();
      })
      .then((text) => buildScene(parseScene(text, sceneLabel(path)), sceneLabel(path)));
  }

  // ===========================================================================
  // Hook into the p5 draw loop (supports p5 1.x and 2.x)
  // ===========================================================================
  function onInit() {
    lib.p = this;
  }

  // Touch screens: a finger works like the mouse (mouseX, mouseY, mouseIsPressed,
  // mousePressed()...), so GameObjects' mouse features and dragging work with touch too.
  // Once per canvas, stop the page scrolling or zooming under a finger, and stop the
  // long-press menu and text selection on touch. (A real right-click still works.)
  function makeTouchFriendly(p) {
    let canvas = p.canvas || (p._renderer && (p._renderer.canvas || p._renderer.elt));
    if (!canvas || !canvas.style || canvas._goTouchFriendly) return;
    canvas._goTouchFriendly = true;
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    canvas.style.webkitUserSelect = 'none';
    canvas.style.webkitTouchCallout = 'none';
    let lastTouch = 0;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') lastTouch = Date.now();
    });
    canvas.addEventListener('touchstart', () => (lastTouch = Date.now()), { passive: true });
    canvas.addEventListener('contextmenu', (e) => {
      if (Date.now() - lastTouch < 1500) e.preventDefault(); // a long press, not a right-click
    });
  }

  function onPreDraw() {
    lib.p = this;
    makeTouchFriendly(this);
    let w = lib.world;
    if (w && w.autoUpdate) {
      w._inAutoHook = true;
      try {
        w.update();
      } finally {
        w._inAutoHook = false;
      }
    }
  }

  function onPostDraw() {
    // The world and drawOnTop() are drawn by the shared draw layers (below).
    // A misspelled drawOnTop would silently never run, so point it out once.
    findDrawOnTop(this);

    // a small credit in the top right for the first few seconds
    drawCredit(this);
  }

  // "created with GameObjects.org" in the top right, shown for 5 seconds, fading out in the last one
  let CREDIT_TEXT = 'created with GameObjects.org';
  let CREDIT_TIME = 5000; // milliseconds
  let CREDIT_FADE = 1000;
  function drawCredit(p) {
    if (p._goCreditStart === undefined) p._goCreditStart = p.millis();
    let age = p.millis() - p._goCreditStart;
    if (age >= CREDIT_TIME) return;
    let alpha = Math.min(1, (CREDIT_TIME - age) / CREDIT_FADE);
    p.push();
    p.resetMatrix();
    p.textFont('sans-serif');
    p.textSize(12);
    p.textAlign(p.LEFT, p.CENTER);
    p.textStyle(p.NORMAL);
    let w = p.textWidth(CREDIT_TEXT) + 16;
    p.noStroke();
    p.rectMode(p.CORNER);
    p.fill(0, 215 * alpha);
    let x = p.width - w - 6; // the top right corner
    p.rect(x, 6, w, 22, 6);
    p.fill(255, 255 * alpha);
    p.text(CREDIT_TEXT, x + 8, 17);
    p.pop();
  }

  // drawOnTop() can be a global function (global mode) or p.drawOnTop (instance mode)
  let checkedSpelling = false;
  function findDrawOnTop(p) {
    let fn = typeof p.drawOnTop === 'function' ? p.drawOnTop : null;
    if (!fn && typeof global.drawOnTop === 'function') fn = global.drawOnTop;
    if (!fn && !checkedSpelling) warnAboutSpelling(p);
    checkedSpelling = true;
    return fn;
  }

  // A misspelled drawOnTop would silently never run, so point it out once.
  function warnAboutSpelling(p) {
    let near = /^(drawontop|draw_on_top|drawontops|postdraw|drawafter|drawlast)$/;
    let names = new Set([...Object.keys(global), ...Object.keys(p)]);
    for (let name of names) {
      if (name !== 'drawOnTop' && near.test(name.toLowerCase())) {
        let value;
        try {
          value = global[name] !== undefined ? global[name] : p[name];
        } catch (e) {
          continue;
        }
        if (typeof value === 'function') {
          warnOnce(
            'spell-drawOnTop',
            `found a function called "${name}()", which never runs. ` +
              `Name it drawOnTop() (capital O and T) and it will run after all the objects are drawn.`
          );
          return;
        }
      }
    }
  }

  let P5 = global.p5;
  if (!P5) {
    console.warn("GameObjects: p5.js isn't loaded yet. Put the p5.js <script> line before gameobjects.js in index.html.");
  }

  // ---------------------------------------------------------------------------
  // Draw layers, shared with other libraries: each draws in its own numbered
  // layer after the sketch's draw(), lowest number first, and then the sketch's
  // drawOnTop() runs on top of them all. Add your own with p5.layers.add().
  // (This block is shared word for word with other libraries: don't edit it here.)
  // ---------------------------------------------------------------------------
// Shared draw layers, v1. The same copy lives in GameObjects and ProControls.
(function () {
  var V = 1;
  if (typeof p5 === 'undefined') return;
  var old = p5.layers;
  if (old && old.version >= V) return; // the same or a newer copy is already here
  var L = { version: V, _list: old ? old._list.slice() : [], _hooked: old ? old._hooked : false };
  L.add = function (name, order, fn) {
    L.remove(name);
    L._list.push({ name: name, order: order, fn: fn });
    L._list.sort(function (a, b) { return a.order - b.order; });
    return L;
  };
  L.remove = function (name) {
    L._list = L._list.filter(function (l) { return l.name !== name; });
    return L;
  };
  L.list = function () {
    return L._list.map(function (l) { return { name: l.name, order: l.order }; });
  };
  L.run = function (p) {
    L._list.slice().forEach(function (l) {
      p.push(); p.resetMatrix();
      try { l.fn(p); } finally { p.pop(); }
    });
    var top = typeof p.drawOnTop === 'function' ? p.drawOnTop
      : typeof window !== 'undefined' && typeof window.drawOnTop === 'function' ? window.drawOnTop : null;
    if (top) { p.push(); p.resetMatrix(); try { top.call(p); } finally { p.pop(); } }
  };
  p5.layers = L;
  if (L._hooked) return; // an earlier copy already hooked post-draw, and it calls p5.layers.run
  L._hooked = true;
  function post() { p5.layers.run(this); }
  if (typeof p5.registerAddon === 'function') {
    p5.registerAddon(function (p5, fn, lifecycles) { lifecycles.postdraw = post; }); // p5 2.x
  } else if (p5.prototype && typeof p5.prototype.registerMethod === 'function') {
    p5.prototype.registerMethod('post', post); // p5 1.x
  }
})();

  // The world is layer 100. world.autoDraw = false skips it, for a sketch that
  // calls world.draw() itself; so does a frame where the sketch already drew it.
  if (P5 && P5.layers) {
    P5.layers.add('world', 100, function (p) {
      let w = lib.world;
      if (!w || !w.autoDraw || w._drawnFrame === p.frameCount) return;
      w._inAutoHook = true;
      try {
        w.draw(p);
      } finally {
        w._inAutoHook = false;
      }
    });
  }

  if (P5) {
    if (typeof P5.registerAddon === 'function') {
      // p5.js 2.x
      P5.registerAddon(function (p5, fn, lifecycles) {
        lifecycles.presetup = onInit;
        lifecycles.predraw = onPreDraw;
        lifecycles.postdraw = onPostDraw;
      });
    } else if (P5.prototype && typeof P5.prototype.registerMethod === 'function') {
      // p5.js 1.x
      P5.prototype.registerMethod('init', onInit);
      P5.prototype.registerMethod('pre', onPreDraw);
      P5.prototype.registerMethod('post', onPostDraw);
    }
  }

  // ===========================================================================
  // Exports
  // ===========================================================================
  lib.GameWorld = GameWorld;
  lib.GameObject = GameObject;
  lib.GameGroup = GameGroup;
  lib.GameCamera = GameCamera;
  lib.GameLink = GameLink;
  lib.GameManager = GameManager;
  lib.Mochi = Mochi;
  lib.spriteSheet = spriteSheet;
  lib.loadScene = loadScene;
  lib.eventsOf = (cls) => declared(cls, 'events');
  lib.propertiesOf = (cls) => declared(cls, 'properties');
  lib.aboutOf = (cls) => declared(cls, 'about');
  lib.sceneTools = { make: makeFromScene, findClass }; // for scene editors (power5.cc)
  lib.Matter = M;
  Object.defineProperty(lib, 'currentWorld', { get: currentWorld });

  global.GameObjects = lib;
  global.GameWorld = GameWorld;
  global.GameObject = GameObject;
  global.GameGroup = GameGroup;
  global.GameManager = GameManager;
  global.Mochi = Mochi;
  global.loadScene = loadScene;

  // ---------------------------------------------------------------------------
  // A ready-made world. Sketches can use `world` straight away without making
  // one: `world.gravityY = 0`, `world.camera.follow(player)`, ...
  // `world` always means the current world, so `new GameWorld({...})` (or
  // `world = new GameWorld({...})`) still works and replaces it.
  // A sketch that declares its own `let world` simply uses its own variable.
  // ---------------------------------------------------------------------------
  new GameWorld(); // becomes the current world
  if (!Object.prototype.hasOwnProperty.call(global, 'world')) {
    Object.defineProperty(global, 'world', {
      configurable: true, // lets sketches still declare their own `let world`
      enumerable: false,
      get() {
        return lib.world;
      },
      set(w) {
        if (w instanceof GameWorld) {
          w.makeCurrent();
        } else {
          // someone is using `world` for something else: let them
          Object.defineProperty(global, 'world', { value: w, writable: true, configurable: true });
        }
      },
    });
  }

  // A ready-made game manager, the same way: `gameManager.startGame()`, `gameManager.score`...
  new GameManager();
  if (!Object.prototype.hasOwnProperty.call(global, 'gameManager')) {
    Object.defineProperty(global, 'gameManager', {
      configurable: true,
      enumerable: false,
      get() {
        return lib.manager;
      },
      set(m) {
        if (m instanceof GameManager) {
          lib.manager = m;
        } else {
          Object.defineProperty(global, 'gameManager', { value: m, writable: true, configurable: true });
        }
      },
    });
  }

  // The game objects an editor can place, by name. A library that extends
  // GameObject adds its own: GameObjects.classes.MovingPlatform = MovingPlatform
  lib.classes = { GameObject, Mochi };

  // Editors that read libraries (power5.cc, and exported sketches through
  // power5.js) find GameObjects here. Nothing else depends on it.
  (global.power5Libraries = global.power5Libraries || []).push({
    id: 'gameobjects',
    name: 'GameObjects',
    version: lib.version,
    docs: 'https://gameobjects.org',
    gameObjects: lib.classes,
    world: GameWorld,
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
})(typeof window !== 'undefined' ? window : globalThis);
