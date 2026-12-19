import { glow, light } from "./scene.js"

const sheet = "assets/hearth.png"
const { PI, min, max, round, floor, sin, cos } = Math

// The cabin has a transparent window. Draw the distant view behind the
// curtains so weather, mountains and clock agree with the outdoor scene.
function windowView(ctx, world, rows) {
  const { t, hour, rain, snow, cover } = world
  const [a, b, blend] = rows
  for (const row of [a, b]) {
    if (row === b && blend === 0) break
    ctx.globalAlpha = row === a ? 1 : blend
    ctx.drawImage("assets/sky.png", 144, row * 144, 352, 144, 139, 24, 106, 43)
  }
  ctx.globalAlpha = 1 - cover * .8
  const day = hour >= 6 && hour < 18
  const u = day ? hour - 6 : (30 - hour) % 24
  const x = 144 + round(u * 8)
  const y = 48 - round(16 * sin(u * PI / 12))
  ctx.drawImage("assets/sprites.png", day ? 0 : 64, 0, 64, 64, x - 8, y - 8, 16, 16)
  for (const row of [a, b]) {
    if (row === b && blend === 0) break
    ctx.globalAlpha = row === a ? 1 : blend
    ctx.drawImage("assets/valley.png", 144, row * 360, 352, 220, 139, 24, 106, 66)
  }
  ctx.globalAlpha = cover * .53
  ctx.fillStyle = "#223152"
  ctx.fillRect(139, 24, 106, 66)
  if (rain + snow > .02) {
    ctx.globalAlpha = min(1, rain + snow) * .9
    ctx.fillStyle = "#daf6ff"
    ctx.beginPath()
    for (let i = 0; i < 43; i++) {
      const x = 139 + floor((i * 31 + world.wind * 3) % 104)
      const y = 24 + floor((i * 17 + t * (rain > snow ? 67 : 9) * (1 + i % 3 * .47)) % 61)
      ctx.rect(x, y, snow > rain && i % 3 === 1 ? 2 : 1, rain > snow ? 4 : 1)
    }
    ctx.fill()
    if (world.storm && !world.quiet && t % 14 < .85) {
      ctx.globalAlpha = .48 * sin(PI * (t % 14) / .85)
      ctx.fillRect(139, 24, 106, 66)
    }
  }
  ctx.globalAlpha = 1
}

function hearth(ctx, world) {
  const { t, lamp } = world
  const heat = min(1, max(0, world.stoked - t))
  const height = 30 + round(heat * 7 + 2 * sin(t * 5))
  ctx.drawImage(sheet, floor(t * 7) % 5 * 44, 180, 44, 32, 40, 102 - height, 42, height)
  glow(ctx, 61, 93, 56 + round(4 * sin(t * 5)) + 22 * heat, heat ? "#ffbc468c" : "#ff8c375c")
  if (heat) {
    ctx.fillStyle = "#ffdc65"
    for (let i = 0; i < 14; i++) {
      const p = (t * 1.2 + i * .36) % 1
      ctx.fillRect(61 + round(14 * sin(i + p)), 100 - round(32 * p), 1, i % 2 + 1)
    }
  }
  for (const x of [115, 267]) {
    ctx.fillStyle = lamp
    ctx.fillRect(x - 3, 40, 7, 9)
    ctx.fillStyle = "#fffce2"
    ctx.fillRect(x - 1, 42, 3, 6)
    glow(ctx, x, 43, 34 + round(sin(t * 3 + x)), lamp + "85")
  }
  for (const length of [5, 8]) {
    const angle = world.hour * 2 * PI / (length === 5 ? 12 : 1)
    ctx.strokeStyle = "#45253c"
    ctx.beginPath()
    ctx.moveTo(61, 35)
    ctx.lineTo(61 + round(length * sin(angle)), 35 - round(length * cos(angle)))
    ctx.stroke()
  }
}

function steam(ctx, x, y, t) {
  ctx.fillStyle = "#fff6ddaa"
  for (let i = 0; i < 6; i++) {
    const f = (t * .88 + i / 6) % 1
    ctx.fillRect(x + round(2 * sin(f * 7)), y - round(f * 10), 2, 2)
  }
}

function table(ctx, world, residents) {
  const { t, period, storm } = world
  const meal = ["breakfast", "lunch", "dinner"].indexOf(period)
  const seated = period !== "night"
  for (const p of residents) {
    const x = p.girl ? 225 : 159
    const phase = (t + (p.girl ? 1.6 : 0)) % 5
    if (!seated) {
      // Tuck heads just behind the top quilt seam.
      ctx.drawImage(sheet, p.girl ? 168 : 128, 0, 40, 32, p.girl ? 324 : 275, 71 + round(sin(phase * 1.26)), 40, 30)
      continue
    }
    const frame = phase < .3 ? 8 : phase < 1.4 ? 4 : phase < 2 || phase > 4.6 ? 5 : 0
    ctx.drawImage("assets/siblings.png", frame * 32, p.girl ? 96 : 0, 32, 32,
      x - 24, 90 + round(sin(phase * 2.51)), 48, 48)
  }
  ctx.drawImage(sheet, 0, 0, 124, 81, 130, 103, 124, 81)
  if (!seated) return
  for (const p of residents) {
    const phase = (t + (p.girl ? 1.6 : 0)) % 5
    const x = p.girl ? 225 : 159
    const item = meal >= 0 ? meal : storm ? 5 : p.girl ? 4 : 3
    const lift = item === 5 ? round(21 * sin(PI * min(phase / 2, 1))) : 0
    ctx.drawImage(sheet, item * 36, 215, 36, 24, x - 18, 124 - lift, 36, 24)
    if (item === 5 || item === 1) steam(ctx, x, 130 - lift, t + x)
    if (item === 4) {
      ctx.strokeStyle = "#603046"
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 125)
      ctx.lineTo(x - 5 + round(6 * sin(t * 5)), 135)
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (item === 3 && phase > 3) {
      const w = round(12 * cos((phase - 3) * PI / 2))
      ctx.fillStyle = "#fff9d6"
      ctx.fillRect(x + min(0, w), 129, Math.abs(w), 14)
    } else if (meal >= 0 && phase < 1.5) {
      const u = sin(phase * PI / 1.5)
      ctx.fillStyle = "#ffe89a"
      ctx.fillRect(x + (p.girl ? -7 : 7), 132 - round(u * 18), 5, 4)
    }
  }
}

function companion(ctx, world, dog) {
  const { t } = world
  const x = dog ? 248 : 50
  const age = world[dog ? "wag" : "purr"] - t
  const phase = t + (dog ? 1.4 : 0)
  const pose = age > 0 ? 2 + floor(age * 5) % 2 : floor(phase * 1.2) % 2
  ctx.drawImage(sheet, pose * 80, dog ? 132 : 84, 80, 48, x, 143, 80, 48)
  if (age > 0) {
    ctx.drawImage("assets/friends.png", 0, 96, 14, 12, x + 33, 123 + round(age * 9), 14, 12)
  } else if (world.period === "night") {
    const h = phase % 3
    ctx.globalAlpha = sin(PI * h / 3)
    ctx.fillStyle = "#fff1c6"
    ctx.font = "bold 10px monospace"
    ctx.fillText("z", x + (dog ? 54 : 24), 162 - round(h * 6))
    ctx.globalAlpha = 1
  }
}

function garland(ctx, world) {
  const n = world.stars
  if (!n) return
  ctx.strokeStyle = "#4a2332"
  ctx.beginPath()
  ctx.moveTo(129, 14)
  ctx.quadraticCurveTo(192, 35, 255, 14)
  ctx.stroke()
  for (let i = 0; i < n; i++) {
    const u = (i + 1) / (n + 1)
    const x = round(129 + u * 126)
    const y = round(14 + 42 * u * (1 - u)) + 4
    const pulse = round(2 * sin(world.t * 2 + i))
    glow(ctx, x, y, 10 + pulse, world.lamp + "88")
    ctx.drawImage(sheet, 222, 0, 14, 14, x - 5, y - 5, 10, 10)
  }
}

export function cabin(ctx, world) {
  const { family, t, hour } = world
  const rows = light(hour)
  const residents = [family.brother, family.sister].filter(p => !p.distance)
  ctx.imageSmoothingEnabled = false
  windowView(ctx, world, rows)
  ctx.drawImage("assets/cabin.png", 0, 0)
  table(ctx, world, residents)
  for (const p of residents) companion(ctx, world, p.girl)
  const night = rows[1] === 2 ? rows[2] : 0
  ctx.fillStyle = "#160f36"
  ctx.globalAlpha = night * .35 + .13 * world.cover
  ctx.fillRect(0, 0, 384, 216)
  ctx.globalAlpha = 1
  hearth(ctx, world)
  garland(ctx, world)
  glow(ctx, 193, 104, 96, night ? "#ffbd4830" : "#ffdc7b33")
  if (world.music) {
    ctx.fillStyle = "#ffe29a"
    for (let i = 0; i < 3; i++) {
      const k = (t + i * .7) % 2.1
      const x = 324 - round(11 * k + sin(k * 5) * 3), y = 152 - round(k * 11)
      ctx.fillRect(x, y, 4, 3)
      ctx.fillRect(x + 3, y - 6, 1, 7)
      ctx.fillRect(x + 4, y - 6, 3, 2)
    }
  }
}
