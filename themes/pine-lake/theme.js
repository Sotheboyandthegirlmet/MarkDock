import { advance, activity, changeTask, family, schedule, petAt, play } from "./scripts/life.js"
import { tall, wide, orbit, paint, launch } from "./scripts/scene.js"
import { cabin } from "./scripts/cabin.js"

const { canvas, on, state, settings, ui, storage, audio } = MarkDock
const landscape = canvas.get("lake")
const portrait = canvas.get("portrait")
const room = canvas.get("cabin")
function mapFor({ width, height }) {
  return width < height * .96 ? tall : wide
}
const wrap = h => (h % 24 + 24) % 24
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi))
function localHour() {
  const now = new Date()
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600 + now.getMilliseconds() / 3600000
}
const digits = n => String(Math.floor(n)).padStart(2, "0")
const clock = h => digits(h) + ":" + digits(h * 60 % 60)
const demo = settings.get("start-fast")
const start = demo ? 6.25 : localHour()
const world = {
  t: 0, wind: 0, hour: start, clock: clock(start), period: schedule(start),
  map: mapFor(MarkDock.viewport), live: !demo, fast: demo, drag: null, hover: false,
  inside: false, called: false, stoked: 0, wag: 0, purr: 0, music: false, lights: [], lamp: settings.get("lamp"),
  blanket: 0, cover: 0, storm: false, rain: 0, snow: 0, quiet: settings.get("quiet")
}

// Automatic fronts change every few minutes and also respond to time travel.
// The weather button cycles through the five overrides, then back to automatic.
const forecast = [0, 1, 0, 1, 0, 2, 1, 3, 2, 0, 1, 4, 1, 0]
const names = ["晴", "多云", "小雨", "雷雨", "飘雪"]
let weather = -1
function climate(dt) {
  const index = Math.floor(world.t / settings.get("interval")) + Math.floor(world.hour / 4)
  const mode = weather < 0 ? forecast[index % forecast.length] : weather
  const f = Math.min(1, dt * 1.9)
  world.cover += ([0, .45, .83, 1, .55][mode] - world.cover) * f
  world.rain += (Number(mode === 2 || mode === 3) - world.rain) * f
  world.snow += (Number(mode === 4) - world.snow) * f
  world.storm = mode === 3
  if (mode < 2 && world.rain > .24) world.rainbow = world.t
  world.wet = mode === 2 || world.storm
  world.frost = mode === 4
  world.blanket = clamp(world.blanket + dt * (world.frost ? .2 : -.32), 0, 1)
  world.wind += dt * (1 + world.cover * 1.8 + .24 * Math.sin(world.t * .5))
  state.set("sky", mode === 0 && !orbit(world.hour, world.map).day ? 5 : mode)
  state.set("auto", weather < 0)
  text("forecast", names[mode])
}

// Only the eight discoveries are kept between visits.
const stamps = ["time", "fish", "cat", "dog", "trail", "rain", "snow", "light"]
const album = new Set()
function discover(key) {
  if (album.has(key)) return
  album.add(key)
  state.set("stamp-" + key, true)
  text("count", album.size + " / " + stamps.length)
  storage.set("stamps", [...album])
}
const last = {}
function text(id, value) {
  if (last[id] === value) return
  ui.setText(id, value)
  last[id] = value
}
function starLights({ starred = 0 }) {
  world.stars = Math.min(12, starred)
  text("garland", "星标书签为木屋点亮了 " + world.stars + " / 12 盏星灯")
}
starLights(MarkDock.bookmarks.stats())
on("bookmarks", starLights)

function update(dt) {
  world.hour = wrap(world.hour)
  world.clock = clock(world.hour)
  const period = schedule(world.hour)
  climate(dt)
  if (period !== world.period || world.wet) world.called = false
  world.period = period
  state.set("can-call", !world.wet && (period === "out" || period === "dusk"))
  state.set("called", world.called)
  advance(world, dt)
  const { brother, sister, snowman } = world.family
  state.set("angler-home", !brother.distance)
  state.set("picker-home", !sister.distance)
  if (world.inside && world.wet && !brother.distance && !sister.distance) discover("rain")
  if (world.frost && snowman >= 5 && !world.inside) discover("snow")
  text("clock", world.clock)
  const status = activity(world)
  text("activity", status)
  if (world.inside) {
    const away = brother.distance && sister.distance && world.family.route !== "home"
    text("indoors", away ? "兄妹在湖边" : status)
  }
  state.set("live", world.live)
  state.set("fast", world.fast)
  state.set("drag", !!world.drag)
  state.set("hover", world.hover)
  state.set("period", world.period)
  state.set("tall", world.map.tall)
  state.set("pet", world.pet || null)
  state.set("evening", world.hour < 6 || world.hour >= 18)
  // Refresh the dimmed backdrop occasionally. Keep the two drawing batches
  // separate so heavy weather cannot exhaust a frame's canvas budget.
  if (world.inside && world.t < world.nextBackdrop) return cabin(room.getContext("2d"), world)
  world.nextBackdrop = world.t + .65
  const surface = world.map.tall ? portrait : landscape
  paint(surface.getContext("2d"), world)
}

let frame, previous
function request() {
  if (frame == null) frame = requestAnimationFrame(animate)
}
function animate(now) {
  frame = undefined
  const elapsed = previous == null ? 0 : Math.max(0, now - previous)
  if (!world.drag && elapsed && elapsed < (world.quiet ? 122 : 47)) {
    request()
    return
  }
  previous = now
  const dt = Math.min(.16, elapsed / 1000)
  world.t += dt
  if (!world.drag) {
    if (world.live) world.hour = localHour()
    else world.hour += elapsed / 3600000 * (world.fast ? 1440 / settings.get("day-length") : 1)
  }
  update(dt)
  request()
}
function owlAt(p) {
  const owl = world.owl
  return owl && Math.abs(owl.x - p.x) < 17 && Math.abs(owl.y - p.y) < 18
}
function hit(p) {
  const body = orbit(world.hour, world.map)
  return (p.x - body.x) ** 2 + (p.y - body.y) ** 2 <= 28 ** 2
}
function slide(p) {
  const { east, west } = world.map
  const drag = world.drag
  const dx = p.x - drag.x
  if (!drag.moved && Math.abs(dx) < 1) return
  world.live = false
  world.fast = false
  drag.moved = true
  discover("time")
  // Touch the end of the arc to hand off, then drag back with the new body.
  const x = clamp(drag.body.x + dx, east, west)
  const edge = x <= east + 3 ? east : x >= west - 3 ? west : null
  if (edge !== null) {
    if (drag.edge !== edge) drag.body.day = !drag.body.day
    world.hour = edge === east ? (drag.body.day ? 6 : 5.99) : (drag.body.day ? 17.99 : 18)
  } else {
    const offset = 12 * (x - east) / (west - east)
    world.hour = wrap(drag.body.day ? 6 + offset : 30 - offset)
  }
  drag.edge = edge
}
function release() {
  world.drag = null
  world.hover = false
  world.pet = null
}

// Only the visible map draws frames. The other canvas stays idle.
for (const surface of [landscape, portrait]) {
  surface.on("pointerdown", p => {
    if (world.inside || !(p.buttons & 1)) return
    const { east, west, width, height, shore } = world.map
    const pet = petAt(world.family, p)
    if (hit(p)) {
      const body = orbit(world.hour, world.map)
      const edge = body.x <= east + 3 ? east : body.x >= west - 3 ? west : null
      world.drag = { body, edge, x: p.x, moved: false }
    } else if (owlAt(p)) {
      if (world.flight === undefined || world.t >= world.flight + 6) world.flight = world.t
    } else if (changeTask(world.family, p)) {
      discover("trail")
    } else if (pet) {
      play(world.family, pet)
      discover(pet.dog ? "dog" : "cat")
    } else if (p.y > shore && p.y < height - 58 && Math.abs(p.x - width / 2) < width * .31) {
      if (!world.wet && !orbit(world.hour, world.map).day) {
        launch(world, p.x, p.y)
        discover("light")
      } else {
        world.ripple = { time: world.t, x: p.x, y: p.y }
        if (orbit(world.hour, world.map).day) discover("fish")
      }
    }
  })
  surface.on("pointermove", p => {
    if (world.drag && !(p.buttons & 1)) release()
    if (world.drag) slide(p)
    world.hover = hit(p)
    const pet = petAt(world.family, p)
    world.pet = pet ? (pet.dog ? "dog" : "cat") : owlAt(p) ? "owl" : null
  })
  surface.on("pointerup", p => {
    if (world.drag) slide(p)
    release()
  })
  surface.on("pointerleave", release)
  surface.on("pointercancel", release)
}

on("action:journal", () => {
  release()
  state.set("journal", !state.get("journal"))
})
on("action:visit", () => {
  release()
  world.inside = !world.inside
  world.nextBackdrop = world.t + .65
  state.set("inside", world.inside)
})
on("action:call", () => { world.called = !world.called })
on("action:fire", () => { world.stoked = world.t + 3 })
for (const animal of ["cat", "dog"]) {
  on("action:" + animal, () => {
    world[animal === "cat" ? "purr" : "wag"] = world.t + 2
    discover(animal)
  })
}
function silence() {
  if (!world.music) return
  world.music = false
  audio.pause("waltz")
  state.set("music", false)
}
on("action:music", () => {
  if (world.music) return silence()
  audio.setVolume("waltz", settings.get("volume") / 100)
  audio.play("waltz")
  world.music = true
  state.set("music", true)
})
on("action:scenery", () => {
  release()
  state.set("scenery", !state.get("scenery"))
})
on("action:weather", () => { weather = weather === 4 ? -1 : weather + 1 })
on("action:next", () => {
  release()
  world.live = false
  world.fast = false
  world.hour = [6.25, 7, 9, 12, 15, 17.75, 19, 21].find(h => h > world.hour + .01) ?? 6.25
})
on("action:speed", () => {
  release()
  world.live = false
  world.fast = !world.fast
})
on("action:sync", () => {
  release()
  world.hour = localHour()
  world.live = true
  world.fast = false
})
settings.onChange("quiet", value => { world.quiet = value })
settings.onChange("lamp", value => { world.lamp = value })
settings.onChange("start-fast", enabled => {
  release()
  world.fast = enabled
  world.live = !enabled
  world.hour = enabled ? 6.25 : localHour()
})
on("suspend", () => {
  release()
  silence()
})
on("viewport", viewport => {
  const next = mapFor(viewport)
  if (next !== world.map) {
    release()
    world.ripple = null
    world.map = next
    world.nextBackdrop = 0
    previous = undefined
  }
  request()
})
on("resume", () => {
  previous = undefined
  request()
})
state.set("ready", true)
const saved = storage.get("stamps")
if (Array.isArray(saved)) {
  for (const key of stamps) if (saved.includes(key)) {
    album.add(key)
    state.set("stamp-" + key, true)
  }
}
text("count", album.size + " / " + stamps.length)
climate(1)
world.family = family(world)
update(0)
request()
