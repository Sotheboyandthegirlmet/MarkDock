// A shared trail runs east from the front door. At the fork the angler
// turns onto the jetty, while his sister continues on to the apple tree.
const door = 89
const fork = 196 - door
const jetty = fork + 30
const patches = [368, 440, 330, 403, 438, 354]
const sheet = "assets/friends.png"
const { sin, round, floor, min, max, abs, PI } = Math

export function schedule(hour) {
  if (hour < 6 || hour >= 18.5) return "night"
  if (hour >= 6.75 && hour < 7.5) return "breakfast"
  if (hour >= 11.75 && hour < 12.75) return "lunch"
  if (hour >= 17.5) return "dinner"
  return "out"
}

export function family(hour) {
  // Opening a tab during the day should show the activities immediately.
  const out = schedule(hour) === "out"
  return {
    brother: { distance: out ? jetty : 0, facing: 1, work: out ? .01 : 0 },
    sister: { distance: out ? patches[0] : 0, facing: 1, work: out ? .01 : 0 },
    patch: 0, doorTime: 0, fetch: 0, purr: 0, leap: 0, pets: []
  }
}

function walk(person, target, dt, speed, family) {
  const delta = target - person.distance
  if (!delta) {
    person.work += dt
    return
  }
  person.work = 0
  person.facing = Math.sign(delta)
  const step = Math.min(Math.abs(delta), dt * speed)
  if (person.distance < 5) family.doorTime = .45
  person.distance += step * person.facing
  if (step === Math.abs(delta)) person.distance = target
  if (!person.distance) family.doorTime = .45
}

export function advance(family, period, dt) {
  const out = period === "out"
  for (const key of ["doorTime", "purr", "leap", "fetch"]) {
    family[key] = max(0, family[key] - dt)
  }
  if (!out) family.fetch = 0
  if (out && family.sister.work > 3.6 && !family.fetch) {
    family.patch = (family.patch + 1) % patches.length
  }
  walk(family.brother, out ? jetty : 0, dt, out ? 41 : 51, family)
  walk(family.sister, out ? patches[family.patch] : 0, dt, out ? 59 : 80, family)
}

// Both maps use the same trail distances so rotating a phone never
// resets a catch, a fetch or a walk home.
function position(person, girl, map) {
  const d = person.distance
  const pier = map.tall ? 166 : 196
  const x = round(d <= fork ? door + (pier - door) * d / fork :
    girl ? pier + (d - fork) * (map.width - 111 - pier) / (440 - fork) : pier)
  const path = map.height - 36 - 21 * abs(2 * x / map.width - 1) + 3 * sin(x * .023) + Math.cos(x * .041)
  const y = path + (map.height - 65 - path) * max(0, 1 - d / 25)
  return [x, round(girl ? y : y - max(0, d - fork))]
}

function sprite(ctx, x, y, girl, left, frame) {
  ctx.fillStyle = "#0c173f55"
  ctx.fillRect(x - 10, y - 2, 20, 3)
  const row = (girl ? 2 : 0) + (left ? 1 : 0)
  ctx.drawImage("assets/siblings.png", frame * 32, row * 32, 32, 32, x - 16, y - 31, 32, 32)
}

// One complete cast, bite, strike, catch and release.
function fishing(ctx, x, y, t) {
  const p = t % 10
  const lift = p < .9 ? 1 - p / .9 : Math.min(1, Math.max(0, (p - 6.8) * 2.1))
  const reach = 1 - lift
  const tipX = x + 13 + Math.round(17 * reach)
  const tipY = y - 42 + Math.round(14 * reach)
  const bob = p < 5.5 ? Math.sin(t * 3) : 3 * Math.sin(t * 13)
  const fx = x + 20 + Math.round(26 * reach)
  const fy = y - 31 + Math.round((13 + bob) * reach)
  sprite(ctx, x, y, false, false, lift > .4 ? 7 : p % 4 > 3.84 ? 8 : 4)
  ctx.strokeStyle = "#482637"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x + 4, y - 6)
  ctx.quadraticCurveTo(x + 9, y - 31, tipX, tipY)
  ctx.stroke()
  ctx.strokeStyle = "#fff7da"
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(tipX, tipY)
  ctx.quadraticCurveTo(fx, tipY + 3, fx, fy)
  ctx.stroke()
  if (p > 6.8 && p < 9.4) {
    ctx.drawImage("assets/sprites.png", Math.floor(t * 9) % 4 * 16, 80, 16, 16, fx - 6, fy - 1, 16, 16)
    if (p > 7.5) ctx.drawImage("assets/sprites.png", 144, 64, 16, 16, x - 19, y - 41, 16, 16)
  } else {
    ctx.fillStyle = "#ff4332"
    ctx.fillRect(fx - 1, fy - 2, 3, 4)
    if (reach > .9) {
      ctx.fillStyle = "#deffff"
      const r = Math.round((p * 8) % 7) + 2
      ctx.fillRect(fx - r, fy + 2, r * 2, 1)
      ctx.fillRect(fx - r + 2, fy + 4, r, 1)
    }
  }
}

function gather(ctx, x, y, t, fruit) {
  let frame = 0
  if (fruit) {
    // Reach, shake loose an apple, then put it into the basket.
    const jump = Math.sin(Math.PI * Math.min(1, t / .9))
    y -= Math.round(jump * 8)
    frame = t < 1 ? 7 : t < 1.6 ? 5 : t < 2.1 ? 6 : 0
    if (t < 2.1) {
      const drop = Math.min(1, Math.max(0, (t - .5) / .9))
      ctx.drawImage("assets/sprites.png", 64, 64, 16, 16, x + 4, y - 50 + Math.round(37 * drop * drop), 16, 16)
    }
  } else {
    frame = t < .35 ? 0 : t < .6 ? 5 : t < 1.4 ? 6 : t < 1.7 ? 5 : t < 2.9 ? 7 : 8
    if (t < 1.35) {
      ctx.fillStyle = "#20693b"
      ctx.fillRect(x + 12, y - 8, 1, 9)
      ctx.fillStyle = "#fffbca"
      ctx.fillRect(x + 10, y - 9, 5, 3)
      ctx.fillStyle = "#ff982d"
      ctx.fillRect(x + 12, y - 8, 1, 1)
    }
  }
  sprite(ctx, x, y, true, false, frame)
  if (t > 2 && t < 2.9) ctx.drawImage("assets/sprites.png", 144, 64, 16, 16, x - 8, y - 41, 16, 16)
}

function heart(ctx, x, y, age) {
  ctx.globalAlpha = min(1, 3 * age)
  ctx.drawImage(sheet, 0, 96, 14, 12, x - 7, y - 42 + round(age * 9), 14, 12)
  ctx.globalAlpha = 1
}

// Cache hit areas at their drawn locations, including the dog's run.
export function petAt(family, point) {
  return family.pets.find(pet => abs(pet.x - point.x) <= 17 && abs(pet.y - 10 - point.y) <= 17)
}

export function play(family, pet) {
  if (pet.dog) {
    family.leap = 1.5
    if (family.sister.work && !family.fetch) family.fetch = 2.8
  } else {
    family.purr = 1.6
    if (family.brother.work) family.brother.work = 6.3
  }
}

function companion(ctx, world, dog, owner, x, y) {
  const { t, family } = world
  const moving = !owner.work
  const spacing = dog ? 30 : 17
  let px = x - min(spacing, round(owner.distance * .55)) * (moving ? owner.facing : 1)
  let py = y + (dog ? 4 : 8)
  let facing = moving ? owner.facing : 1
  let pose = floor(t * (moving ? 10 : 3)) % 4
  const affection = dog ? family.leap : family.purr
  let jump = 0
  if (affection) {
    pose = 5
    jump = abs(sin(affection * PI * 2)) * 6
  } else if (!moving && t % 4 < .25) pose = 4
  if (!dog && !moving) {
    // The tabby crouches at the bite and springs for the rising fish.
    const cast = owner.work % 10
    const chase = sin(PI * min(1, max(0, (cast - 6.55) / 2.8)))
    px += round(33 * chase)
    jump = max(jump, max(0, sin(PI * min(1, max(0, (cast - 7.25) / 1.25)))) * 26)
    if (cast > 7.98) facing = -1
    if (cast > 6 && cast < 6.5) pose = 4
    if (cast > 8.6 && cast < 9.4) heart(ctx, px, py, 9.4 - cast)
  }
  let ball
  if (dog && family.fetch) {
    const age = 2.8 - family.fetch
    const run = min(1, age / 1.3, family.fetch / 1.35)
    px -= round(49 * run)
    facing = age < 1.34 ? -1 : 1
    pose = floor(t * 11) % 4
    jump = abs(sin(age * 11)) * 3
    const flight = min(1, age / 1.1)
    ball = age < 1.35
      ? [x - 9 - round(73 * flight), y - 12 - round(28 * sin(PI * flight)) + round(10 * flight)]
      : [px + 11, py - 9 - round(jump)]
    if (age > 2.3) heart(ctx, px, py, family.fetch * 2)
  }
  if (dog && !moving && !family.fetch && owner.distance > 422 && owner.work < 1) {
    jump += sin(owner.work * PI) * 8
  }
  ctx.fillStyle = "#13234161"
  ctx.fillRect(px - 11, py - 1, 22, 3)
  py -= round(jump)
  ctx.drawImage(sheet, pose * 32, (dog ? 48 : 0) + (facing < 0 ? 24 : 0),
    32, 24, px - 16, py - 23, 32, 24)
  if (ball) ctx.drawImage(sheet, 2, 113, 14, 14, ball[0] - 7, ball[1] - 7, 14, 14)
  if (affection) heart(ctx, px, py, affection)
  family.pets.push({ dog, x: px, y: py })
}

export function people(ctx, world) {
  const { family, t, map } = world
  family.pets.length = 0
  for (const girl of [false, true]) {
    const p = girl ? family.sister : family.brother
    if (p.distance === 0) continue
    const [x, y] = position(p, girl, map)
    if (!p.work) sprite(ctx, x, y, girl, p.facing < 0, floor(t * 9) % 4)
    else if (!girl) fishing(ctx, x, y, p.work)
    else if (family.fetch) sprite(ctx, x, y, true, true, family.fetch > 2.25 ? 7 : 4)
    else gather(ctx, x, y, p.work, p.distance > 422)
    if (p.distance > 8) companion(ctx, world, girl, p, x, y)
  }
}

export function activity(family, period) {
  if (period === "out") {
    if (family.fetch) return "小狗去捡球啦"
    if (family.purr) return "橘猫盯上了小鱼"
    if (!family.brother.work) return "兄妹沿小路出门了"
    return family.sister.distance > 422 ? "湖边垂钓 · 林间摘果" : "湖边垂钓 · 花田采花"
  }
  if (family.brother.distance || family.sister.distance) return "兄妹正在回家"
  return { breakfast: "早餐 · 烤面包", lunch: "午餐 · 鲜鱼汤", dinner: "晚餐 · 苹果派", night: "兄妹已回家休息" }[period]
}
