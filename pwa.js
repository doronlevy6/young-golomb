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
const sizeDown = document.getElementById("size-down")
const sizeUp = document.getElementById("size-up")
const sizeReset = document.getElementById("size-reset")

function readStep() {
  const saved = Number(localStorage.getItem(SIZE_KEY))
  const found = SIZE_STEPS.indexOf(saved)
  return found >= 0 ? found : SIZE_STEPS.indexOf(1)
}

let sizeStep = readStep()

function applySize() {
  const scale = SIZE_STEPS[sizeStep]
  // The buttons multiply a responsive base (see the html rule in styles.css), so the text
  // fits the screen: a small phone gets a slightly smaller base, a wide screen a bigger one.
  document.documentElement.style.setProperty("--ui-scale", String(scale))
  localStorage.setItem(SIZE_KEY, String(scale))
  if (sizeDown) sizeDown.disabled = sizeStep === 0
  if (sizeUp) sizeUp.disabled = sizeStep === SIZE_STEPS.length - 1
  if (sizeReset) {
    sizeReset.hidden = scale === 1
    sizeReset.textContent = `${Math.round(scale * 100)}%`
  }
}

applySize()
sizeDown?.addEventListener("click", () => {
  sizeStep = Math.max(0, sizeStep - 1)
  applySize()
})
sizeUp?.addEventListener("click", () => {
  sizeStep = Math.min(SIZE_STEPS.length - 1, sizeStep + 1)
  applySize()
})
sizeReset?.addEventListener("click", () => {
  sizeStep = SIZE_STEPS.indexOf(1)
  applySize()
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
