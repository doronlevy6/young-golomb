const installButton = document.getElementById("install-app")
const installHelp = document.getElementById("install-help")
let deferredPrompt = null

const isStandalone =
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.error("sw", error))
  })
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault()
  deferredPrompt = event
  if (installButton && !isStandalone) installButton.hidden = false
})

window.addEventListener("appinstalled", () => {
  deferredPrompt = null
  if (installButton) installButton.hidden = true
  if (installHelp) installHelp.hidden = true
})

if (installButton && !isStandalone) {
  // iOS Safari never fires beforeinstallprompt, so it gets a short how-to instead.
  if (isIos) installButton.hidden = false

  installButton.addEventListener("click", async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      await deferredPrompt.userChoice
      deferredPrompt = null
      installButton.hidden = true
      return
    }
    if (installHelp) installHelp.hidden = !installHelp.hidden
  })
}


/* ---------- text size: works inside the home-screen app, where pinch zoom is unreliable ---------- */

const SIZE_KEY = "uiTextScale"
const SIZE_STEPS = [0.85, 0.92, 1, 1.12, 1.25, 1.4]
const SIZE_MIN = SIZE_STEPS[0]
const SIZE_MAX = SIZE_STEPS[SIZE_STEPS.length - 1]
const sizeDown = document.getElementById("size-down")
const sizeUp = document.getElementById("size-up")
const sizeReset = document.getElementById("size-reset")

const savedScale = Number(localStorage.getItem(SIZE_KEY))
let scale = Number.isFinite(savedScale) && savedScale >= SIZE_MIN && savedScale <= SIZE_MAX ? savedScale : 1

function nearestStep(value) {
  return SIZE_STEPS.reduce(
    (best, step, i) => (Math.abs(step - value) < Math.abs(SIZE_STEPS[best] - value) ? i : best),
    SIZE_STEPS.indexOf(1),
  )
}

function applyScale() {
  const root = document.documentElement.style
  // The buttons multiply a responsive base (the html rule in styles.css).
  root.setProperty("--ui-scale", String(scale))
  // The bigger the text, the less room we waste on gutters and panel padding.
  const grow = (scale - 1) / (SIZE_MAX - 1) // 0 at 100% (or less), 1 at 140%
  const tight = Math.max(0, Math.min(1, grow))
  root.setProperty("--page-gutter", `${1.2 - 1.1 * tight}rem`)
  root.setProperty("--panel-pad", String(1 - 0.45 * tight))
  localStorage.setItem(SIZE_KEY, String(scale))
  if (sizeDown) sizeDown.disabled = scale <= SIZE_MIN + 0.001
  if (sizeUp) sizeUp.disabled = scale >= SIZE_MAX - 0.001
  if (sizeReset) {
    sizeReset.hidden = Math.abs(scale - 1) < 0.005
    sizeReset.textContent = `${Math.round(scale * 100)}%`
  }
}

const zoomReset = document.getElementById("zoom-reset")

function setScale(value) {
  scale = Math.max(SIZE_MIN, Math.min(SIZE_MAX, value))
  applyScale()
  updateZoomReset()
}

// Safety net only: the viewport already forbids browser zoom (see index.html), so this button
// should almost never show. If the browser is zoomed anyway, one tap pins the viewport to scale 1.
function resetBrowserZoom() {
  const meta = document.querySelector('meta[name="viewport"]')
  if (!meta) return
  const original = meta.getAttribute("content")
  meta.setAttribute("content", "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1")
  setTimeout(() => {
    meta.setAttribute("content", original)
    updateZoomReset()
  }, 350)
}

function updateZoomReset() {
  if (!zoomReset) return
  const browserZoom = window.visualViewport ? window.visualViewport.scale : 1
  zoomReset.hidden = !(browserZoom > 1.03)
}

zoomReset?.addEventListener("click", resetBrowserZoom)
window.visualViewport?.addEventListener("resize", updateZoomReset)

applyScale()
updateZoomReset()
sizeDown?.addEventListener("click", () => setScale(SIZE_STEPS[Math.max(0, nearestStep(scale) - 1)]))
sizeUp?.addEventListener("click", () =>
  setScale(SIZE_STEPS[Math.min(SIZE_STEPS.length - 1, nearestStep(scale) + 1)]),
)
sizeReset?.addEventListener("click", () => setScale(1))

/* ---------- no browser zoom: one predictable way to change size ----------
   Safari's pinch and its zoom-on-focus fight with the text-size buttons and leave the page
   stuck at an odd size. The viewport forbids zoom (index.html), and here the native pinch and
   double-tap gestures are blocked too. Text size has exactly one control: the buttons above.
   The photo viewer keeps its own pinch. */

for (const type of ["gesturestart", "gesturechange"]) {
  document.addEventListener(type, (event) => {
    if (event.target.closest?.(".viewer-modal")) return
    event.preventDefault()
  })
}

/* ---------- version line: the deploy script stamps ?v=YYYYMMDDHHMMSS on every script ---------- */

{
  const stamp = new URL(import.meta.url).searchParams.get("v") || ""
  const parts = stamp.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/)
  const line = document.getElementById("app-version")
  if (line && parts) {
    const [, y, mo, d, h, mi] = parts
    line.textContent = `גרסה ${Number(d)}.${Number(mo)}.${y} בשעה ${h}:${mi}`
    line.title = stamp
  }
}

/* ---------- refresh: an installed iPhone app has no pull-to-refresh and no reload button ---------- */

async function refreshApp() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    await registration?.update()
  } catch {
    // offline: reload still falls back to the cache
  }
  location.reload()
}

document.getElementById("app-refresh")?.addEventListener("click", (event) => {
  event.currentTarget.textContent = "מרענן..."
  refreshApp()
})

// Coming back to the app after a while (the home-screen app stays alive in the background):
// load the newest version, unless somebody is in the middle of filling the form.
let hiddenAt = 0
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now()
    return
  }
  if (!hiddenAt || Date.now() - hiddenAt < 10 * 60 * 1000) return
  const typing = [...document.querySelectorAll("#det-form input[type=text]")].some((input) => input.value)
  if (!typing) refreshApp()
})
