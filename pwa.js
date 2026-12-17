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
  // The buttons and pinch multiply a responsive base (the html rule in styles.css).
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

// The browser's own zoom (iOS keeps it after a tap on a field, or after a native pinch) cannot be
// undone from script. The known way is to pin the viewport to scale 1 for a moment and then free it.
function resetBrowserZoom() {
  const meta = document.querySelector('meta[name="viewport"]')
  if (!meta) return
  const original = meta.getAttribute("content")
  meta.setAttribute("content", `${original}, maximum-scale=1`)
  setTimeout(() => {
    meta.setAttribute("content", original)
    updateZoomReset()
  }, 350)
}

function updateZoomReset() {
  if (!zoomReset) return
  const browserZoom = window.visualViewport ? window.visualViewport.scale : 1
  zoomReset.hidden = !(browserZoom > 1.03 || Math.abs(scale - 1) > 0.005)
}

zoomReset?.addEventListener("click", () => {
  setScale(1)
  resetBrowserZoom()
})
window.visualViewport?.addEventListener("resize", updateZoomReset)

applyScale()
updateZoomReset()
sizeDown?.addEventListener("click", () => setScale(SIZE_STEPS[Math.max(0, nearestStep(scale) - 1)]))
sizeUp?.addEventListener("click", () =>
  setScale(SIZE_STEPS[Math.min(SIZE_STEPS.length - 1, nearestStep(scale) + 1)]),
)
sizeReset?.addEventListener("click", () => setScale(1))

/* ---------- pinch: reflow the layout, not just the browser's magnifying glass ----------
   Safari's own pinch zoom only changes the visual viewport, so the page keeps its old line
   breaks and its old gutters. Here two fingers change --ui-scale itself, so text, margins
   and panels all reflow while you pinch. The photo viewer keeps its own pinch behaviour. */

let pinch = null

function touchDistance(touches) {
  return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
}

document.addEventListener(
  "touchstart",
  (event) => {
    if (event.touches.length !== 2 || event.target.closest?.(".viewer-modal")) {
      pinch = null
      return
    }
    pinch = { distance: touchDistance(event.touches), scale }
  },
  { passive: true },
)

document.addEventListener(
  "touchmove",
  (event) => {
    if (!pinch || event.touches.length !== 2) return
    event.preventDefault() // stop the browser zoom; we reflow instead
    const ratio = touchDistance(event.touches) / pinch.distance
    setScale(pinch.scale * ratio)
  },
  { passive: false },
)

document.addEventListener("touchend", (event) => {
  if (event.touches.length >= 2) return
  // Letting go lands on a tidy step, so the page never stays at an odd in-between size.
  if (pinch) setScale(SIZE_STEPS[nearestStep(scale)])
  pinch = null
})

document.addEventListener("gesturestart", (event) => {
  if (pinch) event.preventDefault()
})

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
