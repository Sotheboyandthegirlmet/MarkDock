// A shared trail runs east from the front door. At the fork the angler
// turns onto the jetty, while his sister continues on to the apple tree.
const door = 89
const fork = 196 - door
const jetty = fork + 30
const sheet = "assets/friends.png"
const tools = "assets/hearth.png"
// Distance along the shared trail, seconds spent there and the action to draw.
const brotherRoute = [
  [jetty, 11, "垂钓"], [jetty + 5, 9, "喂鸭"], [fork - 24, 10, "写生"]
]
const sisterRoute = [
  [375, 5, "采花"], [440, 5, "摘果"], [335, 8, "浇花"], [408, 7, "抛球"]
]
const snowJobs = [[fork + 3, 0, "堆雪人"], [385, 0, "打雪仗"]]
const duskJobs = [[jetty, 0, "放灯"], [355, 0, "放灯"]]
const { sin, round, floor, min, max, abs, PI } = Math

export function schedule(hour) {
  if (hour < 6 || hour >= 20) return "night"
  if (hour >= 6.75 && hour < 7.5) return "breakfast"
  if (hour >= 11.75 && hour < 12.75) return "lunch"
  if (hour >= 18.5) return "dusk"
  if (hour >= 17.5) return "dinner"
  return "out"
}

function plan(world) {
  if (world.wet || world.called) return "home"
  if (world.period === "dusk") return "dusk"
  if (world.period !== "out") return "home"
  return world.frost ? "snow" : "trail"
}

function task(person, route) {
  if (route === "home") return [0, 0, ""]
  if (route === "snow") return snowJobs[+person.girl]
  if (route === "dusk") return duskJobs[+person.girl]
  const jobs = person.girl ? sisterRoute : brotherRoute
  return jobs[person.index % jobs.length]
}

export function family(world) {
  const route = plan(world)
  function member(girl) {
    const p = { girl, index: world.hour >= 13 ? (girl ? 2 : 1) : 0, facing: 1, work: 0 }
    const [distance, , job] = task(p, route)
    return { ...p, distance, job, work: distance ? .01 : 0 }
  }
  return {
    brother: member(false), sister: member(true), route,
    doorTime: 0, fetch: 0, purr: 0, leap: 0, pets: [], actors: [], bloom: 0, snowman: 0
  }
}

function walk(person, target, dt, speed, family) {
  const delta = target - person.distance
  if (!delta) {
    if (target) person.work += dt
    return
  }
  person.work = 0
  person.facing = Math.sign(delta)
  const step = min(abs(delta), dt * speed)
  if (person.distance < 5) family.doorTime = .45
  person.distance += step * person.facing
  if (step === abs(delta)) person.distance = target
  if (!person.distance) family.doorTime = .45
}

export function advance(world, dt) {
  const family = world.family
  for (const key of ["doorTime", "purr", "leap", "fetch", "bloom"]) {
    family[key] = max(0, family[key] - dt)
  }
  family.route = plan(world)
  const home = family.route === "home"
  if (family.route !== "trail") family.fetch = 0
  if (home) family.purr = family.leap = 0
  if (!world.frost) family.snowman = max(0, family.snowman - dt * 2)
  for (const p of [family.brother, family.sister]) {
    const [, duration, current] = task(p, family.route)
    if (duration && current === p.job && p.work >= duration && (!p.girl || !family.fetch)) p.index++
    const [target, , job] = task(p, family.route)
    if (p.job !== job) p.work = 0
    p.job = job
    const hurry = world.storm ? 1.8 : world.wet ? 1.35 : 1
    const speed = p.girl ? (home ? 82 : 65) : (home ? 52 : 43)
    walk(p, target, dt, speed * hurry, family)
    if (job === "抛球" && p.work && p.work <= dt) family.fetch = 2.8
    if (job === "浇花" && p.work > 2) family.bloom = 24
    if (job === "堆雪人" && p.work) family.snowman = min(6, family.snowman + dt)
  }
}

export function changeTask(family, point) {
  if (family.route !== "trail") return false
  const actor = family.actors.find(a => abs(a.x - point.x) <= 12 && abs(a.y - 16 - point.y) <= 17)
  if (!actor) return false
  const p = actor.person
  if (p.girl) family.fetch = 0
  p.index++
  p.work = 0
  return true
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
    if (family.route === "trail" && family.sister.work && !family.fetch) {
      family.fetch = 2.8
      if (family.sister.job === "抛球") family.sister.work = .2
    }
  } else {
    family.purr = 1.6
    if (family.brother.job === "垂钓" && family.brother.work) family.brother.work = 6.3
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
  if (!dog && !moving && owner.job === "垂钓") {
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

function paintStudy(ctx, x, y, t) {
  const phase = t % 3
  const dip = phase > 2.25
  ctx.drawImage(tools, 96, 244, 40, 48, x + 10, y - 39, 33, 40)
  sprite(ctx, x, y, false, false, dip ? 5 : 7)
  ctx.strokeStyle = "#573047"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x + 7, y - (dip ? 8 : 14))
  const u = x + 22 + round(4 * sin(t * 3)), v = y - (dip ? 10 : 22 + round(3 * sin(t * 6)))
  ctx.lineTo(u, v)
  ctx.stroke()
  ctx.fillStyle = ["#ffdc5a", "#4edbb9", "#ee7246"][floor(t / 3) % 3]
  ctx.fillRect(u - 1, v - 2, 3, 3)
}

function feed(ctx, x, y, t) {
  const p = t % 2.6
  sprite(ctx, x, y, false, false, p < .5 ? 7 : p > 2 ? 5 : 4)
  ctx.fillStyle = "#ffec95"
  for (let i = 0; i < 4; i++) {
    const f = min(1, max(0, (p - i * .055) / .85))
    if (p < 1.7 + i * .12) ctx.fillRect(x + 10 + round(f * (39 + 6 * i)),
      y - 16 - round(19 * sin(f * PI)) + round(f * (5 + i * 2)), 3, 2)
  }
}

function water(ctx, x, y, t) {
  const tip = t > .7 && t < 6.2
  sprite(ctx, x, y, true, false, tip ? 5 : 4)
  ctx.save()
  ctx.translate(x + 9, y - 10)
  if (tip) ctx.rotate(.57)
  ctx.drawImage(tools, 136, 244, 24, 24, -5, -13, 20, 20)
  ctx.restore()
  if (!tip) return
  ctx.fillStyle = "#c2fdff"
  for (let i = 0; i < 7; i++) {
    const p = (t * 1.7 + i * .45) % 1
    ctx.fillRect(x + 23 + round(8 * p), y - 9 + round(p * p * 10), 1, 2)
  }
}

function snowPlay(ctx, x, y, p, family) {
  const age = p.work % 4
  if (!p.girl) {
    const building = family.snowman < 5
    sprite(ctx, x, y, false, false, building ? (age % 2 < 1 ? 6 : 7) : age > 3.35 ? 6 : 4)
    return
  }
  const flight = min(1, max(0, (age - 1) / 1.4))
  sprite(ctx, x, y, true, true, age < .7 ? 6 : age < 1.4 ? 7 : 0)
  if (age > .65 && age < 2.7) {
    const end = family.actors[0]
    if (!end) return
    const u = x - 11 + round((end.x + 37 - x) * flight)
    const v = y - 16 - round(43 * sin(PI * flight) + (y - end.y) * flight)
    ctx.fillStyle = "#ebffff"
    if (flight < 1) ctx.fillRect(u - 2, v, 5, 5)
    else for (let i = 0; i < 7; i++) {
      const dist = (age - 2.4) * 45
      ctx.fillRect(u + round(dist * sin(i)), v + round(dist * Math.cos(i)), 2, 2)
    }
  }
}

function garden(ctx, family, map) {
  if (family.snowman > 0) {
    const x = map.tall ? 166 : 196
    const stage = min(2, floor(family.snowman / 2))
    ctx.drawImage(tools, 160 + stage * 40, 244, 40, 48, x + 11, map.height - 91, 34, 40)
  }
  if (!family.bloom) return
  const [x, y] = position({ distance: 335 }, true, map)
  for (let i = 0; i < 6; i++) {
    const u = x + 17 + i * 4, v = y - (i % 2 ? 1 : 5)
    const h = round(min(1, (24 - family.bloom) * 1.8, family.bloom) * (6 + i % 3 * 2))
    ctx.fillStyle = "#21684c"
    ctx.fillRect(u, v - h, 2, h)
    if (h > 4) {
      ctx.fillStyle = ["#ff6a86", "#fff1ba", "#ffbe33"][i % 3]
      ctx.fillRect(u - 2, v - h, 5, 3)
      ctx.fillRect(u, v - h - 1, 1, 5)
    }
  }
}

function carryLamp(ctx, x, y, p, world) {
  const left = p.girl && p.work || !p.work && p.facing < 0
  const phase = p.work % 5
  const lift = phase > 2 && phase < 3
  sprite(ctx, x, y, p.girl, left, !p.work ? floor(world.t * 10) % 4 : lift ? 7 : 4)
  const u = x + (left ? -14 : 12), v = y - (lift ? 22 : 15)
  ctx.fillStyle = "#8c3c36"
  ctx.fillRect(u - 1, v - 2, 9, 12)
  ctx.fillStyle = world.lamp
  ctx.fillRect(u, v, 7, 7)
  ctx.fillStyle = "#fffcd0"
  ctx.fillRect(u + 2, v + 1, 3, 4)
}

export function people(ctx, world) {
  const { family, t, map } = world
  family.pets.length = family.actors.length = 0
  garden(ctx, family, map)
  for (const p of [family.brother, family.sister]) {
    if (!p.distance) continue
    const [x, y] = position(p, p.girl, map)
    const { girl, job, work } = p
    family.actors.push({ person: p, x, y })
    if (job === "放灯") carryLamp(ctx, x, y, p, world)
    else if (!work) {
      sprite(ctx, x, y, girl, p.facing < 0, floor(t * (world.wet ? 14 : 9)) % 4)
      if (world.wet) ctx.drawImage(tools, girl ? 48 : 0, 244, 48, 48, x - 30, y - 49 + round(sin(t * 12)), 48, 48)
    } else if (girl && family.fetch) sprite(ctx, x, y, true, true, family.fetch > 2.25 ? 7 : 4)
    else if (family.route === "snow") snowPlay(ctx, x, y, p, family)
    else if (job === "写生") paintStudy(ctx, x, y, work)
    else if (job === "喂鸭") feed(ctx, x, y, work)
    else if (job === "垂钓") fishing(ctx, x, y, work)
    else if (job === "浇花") water(ctx, x, y, work)
    else if (job === "抛球") sprite(ctx, x, y, true, true, work % 2 < .9 ? 6 : 4)
    else gather(ctx, x, y, work, job === "摘果")
    if (p.distance > 8) companion(ctx, world, girl, p, x, y)
  }
}

export function activity(world) {
  const { family, period, wet, storm } = world
  const { brother, sister, route } = family
  if (route === "home") {
    if (brother.distance || sister.distance) return wet ? (storm ? "雷声响了，快回家" : "撑伞回家啦") : "兄妹正在回家"
    if (period === "night") return "兄妹已回家休息"
    if (period === "out" || period === "dusk") return storm ? "围炉喝热茶" : wet ? "听雨读书 · 画画" : "窗前读书 · 画画"
    return { breakfast: "早餐 · 烤面包", lunch: "午餐 · 鲜鱼汤", dinner: "晚餐 · 苹果派" }[period]
  }
  if (family.fetch) return "小狗去捡球啦"
  if (family.purr) return brother.job === "垂钓" ? "橘猫盯上了小鱼" : "橘猫在打呼噜"
  if (!brother.work && !sister.work) return "兄妹沿小路出门了"
  if (route === "dusk") return "暮色里放河灯"
  return [brother, sister].filter(p => p.work).map(p => p.job).join(" · ")
}
