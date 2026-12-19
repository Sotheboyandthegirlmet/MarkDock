import { people } from "./life.js"

const { sin, cos, PI, floor, round, min, max, abs } = Math
const clamp = n => min(1, max(0, n))
export const wide = { tall: false, width: 640, height: 360, shore: 146, east: 184, west: 456 }
export const tall = { tall: true, width: 400, height: 680, shore: 210, east: 76, west: 324 }
const sprites = "assets/sprites.png"

// The moon travels back along the same track. Both bodies meet at the
// horizon so one continuous drag can advance past dusk or dawn.
export function orbit(hour, map) {
  const { east, west } = map
  const day = hour >= 6 && hour < 18
  const u = day ? (hour - 6) / 12 : ((30 - hour) % 24) / 12
  return { day, x: round(east + u * (west - east)), y: round((map.tall ? 110 : 61) - 23 * sin(PI * u)) }
}

export function light(hour) {
  const noon = 6 - abs(hour - 12)
  // Three hand-coloured rows per atlas, cross-faded at dawn and dusk.
  return noon > 0 ? [0, 1, clamp(1 - noon / 2)] : [1, 2, clamp(-noon / 1.45)]
}

function layer(ctx, path, h, rows, x = 0, y = 0, w = 640, scale = 1, opacity = 1, toHeight = round(h * scale)) {
  const [a, b, blend] = rows
  function row(i, strength) {
    ctx.globalAlpha = opacity * strength
    ctx.drawImage(path, 0, h * i, w, h, x, y, round(w * scale), toHeight)
  }
  if (blend < 1) row(a, 1)
  if (blend > 0) row(b, blend)
  ctx.globalAlpha = 1
}

export function glow(ctx, x, y, r, color) {
  const halo = ctx.createRadialGradient(x, y, 1, x, y, r)
  halo.addColorStop(0, color)
  halo.addColorStop(1, "#ffffff00")
  ctx.fillStyle = halo
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

function sky(ctx, world, rows, body, night) {
  const { t, cover, wind } = world
  const { width, shore } = world.map
  layer(ctx, "assets/sky.png", 144, rows, 0, 0, width, 1, 1, shore)
  if (night > .1 && !world.wet) {
    ctx.globalAlpha = night
    for (let i = 0; i < 13; i++) {
      const z = round(3 + 8 * (.5 + .5 * sin(t * 2 + i * 8)))
      ctx.drawImage(sprites, 128, 64, 16, 16, round((i + .5) * width / 13), 8 + i * 31 % (shore - 70), z, z)
    }
    const p = (t + 7) % 15
    if (p < 1.1) {
      ctx.fillStyle = "#fff7c5"
      for (let k = 0; k < 11; k++) {
        ctx.globalAlpha = night * (1 - k / 11) * clamp((1.1 - p) * 4)
        ctx.fillRect(round(width * .66 - 125 * p) + k * 4, round(43 * p) - k, 5, 1)
      }
    }
    ctx.globalAlpha = 1
  }
  for (let i = 0; i < 8; i++) {
    const x = round((i * 157 + wind * (1.35 + i % 3)) % (width + 220)) - 212
    const scale = .28 + i % 4 * .138 + cover * .27
    layer(ctx, "assets/clouds.png", 48, rows, x, 7 + (i * 39) % (shore - 71), 192, scale, .84)
  }
  const afterRain = t - world.rainbow
  if (body.day && afterRain < 28 && !world.wet && !world.frost) {
    // Low, translucent bow behind the ridge, fading into the returning sun.
    const x = round(width * .68), y = shore + 11
    ctx.globalAlpha = .32 * clamp(afterRain / 3) * clamp((28 - afterRain) / 7)
    ctx.lineWidth = 3
    for (const [i, color] of ["#ff9876", "#ffd977", "#fffaaf", "#70f5cb", "#72c6ff", "#c5abff"].entries()) {
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.arc(x, y, shore - 18 - i * 3, PI, 2 * PI)
      ctx.stroke()
    }
    ctx.lineWidth = 1
    ctx.globalAlpha = 1
  }
  if (cover > 0) {
    ctx.fillStyle = "#253154"
    ctx.globalAlpha = cover * .53
    ctx.fillRect(0, 0, width, shore)
    ctx.globalAlpha = 1
  }
  const { x, y, day } = body
  ctx.globalAlpha = world.drag || world.hover ? 1 : 1 - .67 * cover
  glow(ctx, x, y, round(67 + sin(t * 1.8) * 4), day ? "#fff695da" : "#b6e2ffb5")
  const cell = day ? (world.hour < 7.25 || world.hour > 16.75 ? 2 : 0) : 1
  ctx.drawImage(sprites, cell * 64, 0, 64, 64, x - 32, y - 32, 64, 64)
  ctx.globalAlpha = 1
  if (world.hover || world.drag) {
    ctx.fillStyle = "#fff8dfbd"
    ctx.beginPath()
    for (let h = 6; h <= 18; h += .5) {
      const pt = orbit(h, world.map)
      if (abs(pt.x - x) > 26) ctx.rect(pt.x, pt.y, 2, 2)
    }
    ctx.fill()
    ctx.fillStyle = "#fffbe3"
    for (let sign of [-1, 1]) {
      for (let j = 0; j < 4; j++) ctx.fillRect(x + sign * (32 - j), y - j, 2, 1 + j * 2)
    }
  }
}

function ducks(ctx, world, night) {
  if (night > .35 || world.wet || world.frost) return
  const { t, map, family } = world
  const { width, height, tall } = map
  const feed = family.brother.job === "喂鸭" ? family.brother.work : 0
  const near = clamp(min(feed, 9 - feed) / 2)
  const pier = tall ? 166 : 196
  const swim = width * (.56 + .093 * sin(t * .14))
  const x = round(swim + (pier + 61 - swim) * near)
  const y = height - 95 + round(near * (tall ? 2 : 5))
  const dir = near ? (feed < 7 ? -1 : 1) : (cos(t * .14) < 0 ? -1 : 1)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(dir, 1)
  for (let i = 0; i < 4; i++) {
    const size = i ? 13 : 21
    const u = -i * 17, v = round(sin(t * 2 - i) * 2 + i * 1.6 + near * 2 * sin(t * 6 - i))
    ctx.drawImage("assets/friends.png", i ? 45 : 20, 98, 23, 18, u - size, v - round(size * .72), size, round(size * .8))
    ctx.fillStyle = "#d3fff9"
    ctx.fillRect(u - size - 5, v + 2, 9, 1)
  }
  ctx.restore()
}

// Lanterns drift away from the shore. Store proportional coordinates so
// they stay on the water when switching between portrait and landscape.
export function launch(world, x, y) {
  const { width, shore, height } = world.map
  if (world.lights.length >= 6) world.lights.shift()
  world.lights.push({ u: x / width, v: (y - shore) / (height - 64 - shore), born: world.t })
}

function lanterns(ctx, world) {
  const { t, map, family, lamp } = world
  const { width, height, shore } = map
  if (world.wet || world.hour >= 6 && world.hour < 18) {
    world.lights.length = 0
    return
  }
  for (const p of family.actors) {
    if (p.person.job !== "放灯" || p.person.work < 2.5 || t < p.person.nextLamp) continue
    p.person.nextLamp = t + 5
    launch(world, p.x + (p.person.girl ? -12 : 46), height - (p.person.girl ? 74 : 104))
  }
  for (const item of world.lights) {
    const a = (t - item.born) / 23
    if (a >= 1) continue
    const x = round(width * (item.u + (.5 - item.u) * a) + 10 * sin(5 * a))
    const y = round(shore + item.v * (height - 64 - shore) * (1 - a * .84) + sin(t * 3))
    const r = round(6 - 3 * a)
    ctx.globalAlpha = clamp(5 - a * 5)
    glow(ctx, x, y - 4, r * 4, lamp + "a0")
    ctx.fillStyle = "#a44a38"
    ctx.fillRect(x - r - 2, y - 2, 2 * r + 4, 3)
    ctx.fillStyle = lamp
    ctx.fillRect(x - r, y - 3, r * 2, 2)
    ctx.fillRect(x - 2, y - 8, 5, 6)
    ctx.fillStyle = "#fffce4"
    ctx.fillRect(x, y - 8, 2, 4)
    ctx.globalAlpha = clamp(5 - a * 5) * .55
    ctx.fillStyle = lamp
    for (let i = 1; i <= 4; i++) ctx.fillRect(x - r + round(3 * sin(t * 3 + i)), y + i * 3, 2 * r - i, 1)
    ctx.globalAlpha = 1
  }
}

function lake(ctx, world, body, night) {
  const { t, ripple } = world
  const { width, height, shore } = world.map
  const depth = height - 63 - shore
  ctx.fillStyle = body.day ? "#fff8a0" : "#d2e9ff"
  ctx.globalAlpha = .67 - .4 * world.cover
  ctx.beginPath()
  for (let i = 0; i < 34; i++) {
    const u = body.x + round((i * .72 + 2) * sin(i * 13 - t * 1.44))
    ctx.rect(u - 4, shore + 1 + round(i * depth / 36), 3 + round(6 + 6 * sin(i + t * 2)), 1)
  }
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = night > .5 ? "#81cdffab" : "#defeffc9"
  ctx.beginPath()
  for (let i = 0; i < 69; i++) {
    const y = shore + 1 + i * 23 % depth
    const reach = min(width * .36, width * .26 + (y - shore) * 1.6, width * .235 + height - 55 - y)
    const x = round(width / 2 + reach * sin(i * 43) + 6 * sin(t + i))
    const len = round(4 + 5 * cos(t * 2.6 + i * 7))
    if (len > 1) ctx.rect(x, y, len, 1)
    if (len === 9 && i % 2) ctx.rect(x + 4, y - 2, 1, 5)
  }
  ctx.fill()
  ducks(ctx, world, night)
  lanterns(ctx, world)
  const clicked = ripple && t - ripple.time < 1.6
  const jump = clicked ? t - ripple.time : (t + 2) % 12
  if (jump < 1.6 && (clicked || !world.wet && !world.frost && body.day)) {
    const x = clicked ? ripple.x : round(width * .66)
    const y = clicked ? ripple.y : height - 114
    const p = min(jump / .8, 1)
    if (p < 1) {
      ctx.drawImage(sprites, floor(t * 7) % 4 * 16, 80, 16, 16,
        x - round(25 * p), y - 7 - round(18 * sin(PI * p)), 16, 16)
    }
    rings(ctx, p < 1 ? x + 6 : x - 18, y, jump / .8 % 1)
  }
}

function rings(ctx, x, y, age) {
  ctx.strokeStyle = "#cefcff"
  ctx.globalAlpha = clamp(1 - age)
  ctx.beginPath()
  for (let i = 0; i < 3; i++) {
    const r = 2 + age * 20 + i * 4
    ctx.moveTo(x + r, y)
    ctx.ellipse(x, y, r, r / 4, 0, 0, 2 * PI)
  }
  ctx.stroke()
  ctx.globalAlpha = 1
}

function house(ctx, world, night) {
  const { family, t, period, cover } = world
  const cooking = family.route === "home" && period !== "night" && (!family.brother.distance || !family.sister.distance)
  if (family.doorTime > 0) {
    ctx.fillStyle = "#341d31"
    ctx.fillRect(185, 178, 16, 27)
    ctx.fillStyle = "#f4a44a"
    ctx.fillRect(185, 179, 3, 26)
    ctx.fillRect(186, 203, 15, 2)
  }
  if (night || cooking || cover > .5) {
    const brightness = max(night, cooking ? 1 : 0, cover * .6)
    for (const x of [135, 248]) {
      glow(ctx, x, 186, 26, world.lamp + "bb")
      ctx.fillStyle = world.lamp
      ctx.fillRect(x - 2, 183, 5, 7)
    }
    for (const x of [153, 208]) {
      glow(ctx, x + 5, 188, 28, "#ff9038c9")
      ctx.globalAlpha = brightness * (.93 + .07 * sin(t * 4 + x))
      ctx.fillStyle = world.lamp
      for (const u of [x, x + 6]) {
        ctx.fillRect(u, 182, 5, 5)
        ctx.fillRect(u, 188, 5, 6)
      }
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = world.lamp
    ctx.fillRect(196, 154, 4, 3)
    ctx.fillRect(201, 154, 4, 3)
    ctx.fillRect(196, 158, 4, 3)
    ctx.fillRect(201, 158, 4, 3)
    if (cooking) {
      // Moving silhouettes at the table.
      ctx.fillStyle = "#823833"
      for (const x of [154, 215]) {
        if ((x === 154 ? family.brother : family.sister).distance) continue
        ctx.fillRect(x, 188 + round(sin(3 * t + x)), 3, 3)
        ctx.fillRect(x - 1, 192, 5, 2)
      }
    }
  }
  if (cooking || night > .5) {
    const count = cooking ? 10 : 4
    for (let i = 0; i < count; i++) {
      const p = (t * (cooking ? .21 : .14) + i / count) % 1
      const size = round(8 + 18 * p)
      const x = 160 + round(p * p * (25 + 30 * cover) + 5 * p * sin(7 * p + t))
      ctx.globalAlpha = (1 - p) * (cooking ? .87 : .34)
      ctx.drawImage(sprites, 160, 64, 16, 16, x - floor(size / 2), 119 - round(p * 57), size, size)
    }
    ctx.globalAlpha = 1
  }
}

function owl(ctx, world, night) {
  world.owl = null
  if (night < .45 || world.wet) return
  const { t, map } = world
  const age = t - (world.flight ?? -6)
  const flying = age < 6
  const p = flying ? sin(PI * age / 6) : 0
  const x = round(map.width - 46 - p * map.width * .49)
  const y = round(map.height - 87 - p * (map.tall ? 94 : 48) + p * 7 * sin(age * 4))
  const pose = flying ? [2, 3, 4, 3][floor(t * 11) % 4] : t % 3.7 < .16 ? 1 : 0
  world.owl = { x, y }
  ctx.drawImage("assets/hearth.png", 124 + 52 * pose, 40, 52, 38, x - 18, y - 13, 36, 26)
}

function wildlife(ctx, world, night) {
  const { t } = world
  const { width, height, shore } = world.map
  if (!world.wet && !world.frost && night < .45) {
    for (let i = 0; i < 5; i++) {
      const x = round((t * 14 + width / 2) % (width + 95) + abs(i - 2) * 13) - 65
      const y = round(shore - 79 + 9 * sin(t * .53 + i * .47)) + 4 * i
      ctx.drawImage(sprites, (floor(t * 6 + i * 1.3) % 4) * 16, 64, 16, 16, x, y, 12, 12)
    }
    for (let i = 0; i < 5; i++) {
      const x = round((i < 2 ? 67 + i * 42 : width - 285 + i * 39) + 15 * sin(t * .9 + i * 5))
      const y = round(height - 76 + 11 * cos(t * .8 + i * 24) + 4 * sin(t * 2.4))
      ctx.drawImage(sprites, 64 + (floor(t * 9 + i) % 4) * 16, 80, 16, 16, x, y, 9, 9)
    }
  }
  owl(ctx, world, night)
  if (night > .1 && !world.wet && !world.frost) {
    for (let i = 0; i < 22; i++) {
      const x = round((i + .5) * width / 22 + 11 * cos(t * .87 + i * 2))
      const y = round(height - 66 + 32 * sin(i * 65) + 12 * sin(t + i))
      ctx.globalAlpha = night * (.51 + .47 * sin(t * 2 + i * 63))
      ctx.fillStyle = "#efff70"
      ctx.fillRect(x, y, 2, 2)
      ctx.fillStyle = "#fffc5444"
      ctx.fillRect(x - 2, y - 2, 6, 6)
    }
    ctx.globalAlpha = 1
  }
}

function weather(ctx, world) {
  const { width, height, shore } = world.map
  const { t, rain, snow, storm, cover, wind } = world
  if (cover > .01) {
    ctx.globalAlpha = cover * .28
    ctx.fillStyle = "#263654"
    ctx.fillRect(0, 0, width, height)
    ctx.globalAlpha = 1
  }
  if (rain > .01) {
    ctx.globalAlpha = rain * .62
    ctx.fillStyle = "#c0eafb"
    ctx.beginPath()
    for (let i = 0; i < 95; i++) {
      const x = (i * 151 + floor(wind * (16 + i % 4))) % width
      const y = (i * 59 + floor(t * (129 + 17 * (i % 6)))) % height
      ctx.rect(x, y, 1, 3)
      ctx.rect(x + 1, y + 3, 1, 2 + i % 3)
    }
    for (let i = 0; i < 22; i++) {
      const y = shore + 5 + i * 19 % (height - shore - 65)
      const x = round(width * (.5 + .28 * sin(i * 18)))
      const r = round((t * 11 + i) % 6)
      ctx.rect(x - r, y, 2 * r + 1, 1)
    }
    ctx.fill()
    ctx.globalAlpha = 1
  }
  if (snow > .01) {
    ctx.globalAlpha = snow * .87
    ctx.fillStyle = "#f7fcff"
    ctx.beginPath()
    for (let i = 0; i < 130; i++) {
      const x = round((i * 211 + wind * 8) % width + 7 * sin(t + i))
      const y = round((i * 71 + t * (12 + 4 * (i % 6))) % height)
      const z = i % 3 ? 1 : 2
      ctx.rect(x, y, z, z)
    }
    ctx.fill()
    ctx.globalAlpha = 1
  }
  const pulse = t % 14
  if (storm && pulse < .85 && !world.quiet) {
    ctx.globalAlpha = .28 * sin(PI * pulse / .85)
    ctx.fillStyle = "#e5e4ff"
    ctx.fillRect(0, 0, width, height)
    ctx.globalAlpha = 1
  }
  if (world.wet || world.frost) return
  ctx.fillStyle = "#ffe7a6"
  ctx.beginPath()
  for (let i = 0; i < 17; i++) {
    ctx.rect(floor((wind * (8 + i % 6) + i * 173) % width), round(height - 85 + 34 * sin(i * 8 + t * .64)), 2, 1)
  }
  ctx.fill()
}

export function paint(ctx, world) {
  const rows = light(world.hour)
  const night = rows[1] === 2 ? rows[2] : 0
  const { width, height, tall } = world.map
  const body = orbit(world.hour, world.map)
  ctx.imageSmoothingEnabled = false
  sky(ctx, world, rows, body, night)
  layer(ctx, tall ? "assets/valley-tall.png" : "assets/valley.png", height, rows, 0, 0, width)
  lake(ctx, world, body, night)
  layer(ctx, tall ? "assets/homestead-tall.png" : "assets/homestead.png", height, rows, 0, 0, width)
  if (world.blanket > 0) {
    ctx.globalAlpha = world.blanket * (.87 - night * .5)
    ctx.drawImage(tall ? "assets/frost-tall.png" : "assets/frost.png", 0, height - 166)
    ctx.globalAlpha = 1
  }
  ctx.save()
  ctx.translate(-104, height - 272)
  house(ctx, world, night)
  ctx.restore()
  people(ctx, world)
  wildlife(ctx, world, night)
  weather(ctx, world)
  if (world.drag) {
    // Draw the guide above mountains and rain, including at the endpoints.
    ctx.fillStyle = "#0b2039"
    ctx.fillRect(body.x - 23, body.y + 25, 46, 15)
    ctx.fillStyle = "#ffea9c"
    ctx.font = "bold 11px monospace"
    ctx.textAlign = "center"
    ctx.fillText(world.clock, body.x, body.y + 36)
  }
}
