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
