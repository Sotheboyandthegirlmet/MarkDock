const { canvas, settings, storage, ui, on } = MarkDock
const land = canvas.get("land")
if (!land) throw new Error("Missing land")
const pen = land.getContext("2d")
const saved = storage.get("scene")
let scene = typeof saved === "number" ? saved : 0

function paint() {
  const sky = pen.createLinearGradient(0, 0, 0, 240)
  sky.addColorStop(0, "#bbd8d6")
  sky.addColorStop(1, "#ffe2b6")
  pen.fillStyle = sky
  pen.fillRect(0, 0, 1200, 240)
  pen.fillStyle = settings.get("sun")
  pen.beginPath()
  pen.arc(806, 76, 36, 0, Math.PI * 2)
  pen.fill()
  const colors = ["#92b2a4", "#53817a", "#204d4e"]
  colors.forEach((color, i) => {
    pen.fillStyle = color
    pen.beginPath()
    pen.moveTo(0, 240)
    for (let x = 0; x <= 1200; x += 10) {
      const t = x / 78 + scene * 1.7 + i * 2
      pen.lineTo(x, 122 + i * 39 + 26 * Math.sin(t) + 7 * Math.sin(3.7 * t))
    }
    pen.lineTo(1200, 240)
    pen.closePath()
    pen.fill()
  })
  ui.setText("plate", "远山　/　" + String(scene + 1).padStart(2, "0"))
}

on("ready", paint)
settings.onChange("sun", paint)
let nextAt = 0
on("action:next", () => {
  const now = Date.now()
  if (now < nextAt) return
  nextAt = now + 150
  scene = (scene + 1) % 12
  storage.set("scene", scene)
  paint()
})
