// Gabbai tool: who was called to the Torah on each Shabbat and holiday, and who has not gone up yet.
// Opens from the link /#aliyot (or /aliyot/). Everything is behind the gabbai code, chosen once in the app.
// Readings come from hebcal (the same calendar the rest of the app uses); members come from the names index.

const EXEC_URL =
  "https://script.google.com/macros/s/AKfycby2BP4KiA4I6GVrvRgY-OoCrw9JSsEmcI45Wxh91PXGOwHmI4w5y6E0hL2JekJfz7zu4Q/exec"
const CODE_KEY = "golombAliyotCodeV1"
const NAMES_KEY = "golombMemberNamesV1"
const RECORDS_KEY = "golombAliyotRecordsV1"
const CAL_KEY = "golombAliyotCalV2:"
const DAY_MS = 86400000
const SLOT_ORDER = ["1", "2", "3", "4", "5", "6", "7", "8", "M"]
const SLOT_NAMES = { 1: "ראשון", 2: "שני", 3: "שלישי", 4: "רביעי", 5: "חמישי", 6: "שישי", 7: "שביעי", 8: "שמיני", M: "מפטיר" }
const BOOKS = { Genesis: "בראשית", Exodus: "שמות", Leviticus: "ויקרא", Numbers: "במדבר", Deuteronomy: "דברים" }
const DAY_LONG = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]
const KIND_ICON = { yahrzeit: "🕯", birth: "🎂", bar: "📜" }
const KIND_TEXT = { yahrzeit: "יארצייט", birth: "יום הולדת", bar: "בר מצווה" }

const view = document.getElementById("aliyot-view")
const tabButton = document.getElementById("aliyot-tab")

const S = {
  code: "",
  booted: false,
  names: [],
  records: [],
  days: [],
  selDate: "",
  selOcc: 0,
  mode: "record",
  tribe: "all",
  search: "",
  badges: new Map(),
  saving: new Set(),
  sheet: null,
  recordsAt: 0,
  queue: Promise.resolve(),
}

/* ---------- small helpers ---------- */

const esc = (value) =>
  String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
const norm = (value) =>
  String(value || "")
    .replace(/[֑-ׇ]/g, "")
    .replace(/[׳'"״`’‘“”.,\-–()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
const stripNikud = (value) => String(value || "").replace(/[֑-ׇ]/g, "").trim()
const personKey = (last, first) => `${norm(last)}|${norm(first)}`
const fullName = (p) => `${p.first || ""} ${p.last || ""}`.trim()
const isoToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })
const noon = (iso) => new Date(`${iso}T12:00:00Z`)
const addDays = (iso, n) => new Date(noon(iso).getTime() + n * DAY_MS).toISOString().slice(0, 10)
const dayDiff = (a, b) => Math.round((noon(a).getTime() - noon(b).getTime()) / DAY_MS)
const weekday = (iso) => noon(iso).getUTCDay()
const gregShort = (iso) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`
const gregFull = (iso) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.${iso.slice(0, 4)}`

function gematria(number, marks = false) {
  const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"]
  const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"]
  const hundreds = ["", "ק", "ר", "ש", "ת"]
  let rest = number
  let text = ""
  while (rest >= 400) {
    text += "ת"
    rest -= 400
  }
  if (rest >= 100) {
    text += hundreds[Math.floor(rest / 100)]
    rest %= 100
  }
  if (rest === 15) text += "טו"
  else if (rest === 16) text += "טז"
  else text += tens[Math.floor(rest / 10)] + ones[rest % 10]
  if (!marks) return text
  return text.length > 1 ? `${text.slice(0, -1)}״${text.slice(-1)}` : `${text}׳`
}

const hebMonthFormat = new Intl.DateTimeFormat("he-u-ca-hebrew", { month: "long", timeZone: "UTC" })
const hebDayFormat = new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", timeZone: "UTC" })
function hebrewDate(iso) {
  const date = noon(iso)
  const day = parseInt(hebDayFormat.format(date), 10)
  return `${gematria(day, true)} ב${hebMonthFormat.format(date)}`
}

function agoText(iso) {
  const days = dayDiff(isoToday(), iso)
  if (days <= 0) return "היום"
  if (days === 1) return "אתמול"
  if (days < 14) return `לפני ${days} ימים`
  if (days < 70) return `לפני ${Math.round(days / 7)} שבועות`
  return `לפני ${Math.max(2, Math.round(days / 30))} חודשים`
}

async function api(body) {
  const response = await fetch(EXEC_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null")
  } catch {
    return null
  }
}
function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // a full or private storage only costs the instant first paint
  }
}

/* ---------- the calendar: Shabbatot and holidays with their aliyot ---------- */

function quarterOf(iso) {
  const year = Number(iso.slice(0, 4))
  const quarter = Math.floor((Number(iso.slice(5, 7)) - 1) / 3)
  const start = `${year}-${String(quarter * 3 + 1).padStart(2, "0")}-01`
  const endDay = new Date(Date.UTC(year, quarter * 3 + 3, 0)).getUTCDate()
  const end = `${year}-${String(quarter * 3 + 3).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`
  return { key: `${year}Q${quarter + 1}`, start, end }
}

async function loadQuarter(quarter) {
  const cached = readJson(CAL_KEY + quarter.key)
  const settled = quarter.end < isoToday()
  if (cached && (settled || Date.now() - cached.at < 14 * DAY_MS)) return cached.items
  try {
    const url = `https://www.hebcal.com/leyning?cfg=json&start=${quarter.start}&end=${quarter.end}&i=on&triennial=off`
    const data = await (await fetch(url)).json()
    const items = (data.items || [])
      .filter((item) => item.type !== "weekday" && item.fullkriyah)
      .map((item) => ({ d: item.date, t: item.type, he: item.name && item.name.he, en: item.name && item.name.en, k: item.fullkriyah }))
    writeJson(CAL_KEY + quarter.key, { at: Date.now(), items })
    return items
  } catch {
    return cached ? cached.items : []
  }
}

function slugOf(english) {
  const mincha = /\(Mincha\)/i.test(english)
  const base = english
    .replace(/\(Mincha\)/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
  return (base || "x") + (mincha ? ":mincha" : "")
}

function rangeText(part) {
  if (!part || !part.b || !part.e) return ""
  const [startChapter, startVerse] = part.b.split(":").map(Number)
  const endParts = part.e.split(":").map(Number)
  const endChapter = endParts.length > 1 ? endParts[0] : startChapter
  const endVerse = endParts.length > 1 ? endParts[1] : endParts[0]
  const book = BOOKS[part.k] || part.k
  const start = `${gematria(startChapter)}:${gematria(startVerse)}`
  const end = endChapter === startChapter ? gematria(endVerse) : `${gematria(endChapter)}:${gematria(endVerse)}`
  return `${book} ${start}-${end}`
}

function buildDays(items) {
  const occasions = []
  items.forEach((item) => {
    const keys = SLOT_ORDER.filter((key) => item.k && item.k[key])
    if (!keys.length) return
    const mincha = /\(Mincha\)/i.test(item.en || "")
    const base = stripNikud(item.he).replace(/\s*\(מנחה\)\s*/, "").trim()
    const shabbat = item.t === "shabbat"
    occasions.push({
      id: slugOf(item.en || base),
      date: item.d,
      kind: shabbat ? "shabbat" : "holiday",
      service: mincha ? "mincha" : "shacharit",
      title: shabbat ? `פרשת ${base}` : base,
      short: base,
      // A Mincha reading (a fast day) is three aliyot; hebcal calls the third one "M".
      slots: keys.map((key) => ({ key: mincha && key === "M" ? "3" : key, range: rangeText(item.k[key]) })),
    })
  })
  // Every Shabbat also has a Mincha reading of three aliyot, unless the day already has its own Mincha reading.
  const shabbatot = occasions.filter((occ) => occ.kind === "shabbat")
  const dates = new Set(occasions.map((occ) => occ.date))
  dates.forEach((date) => {
    if (weekday(date) !== 6) return
    if (occasions.some((occ) => occ.date === date && occ.service === "mincha")) return
    const next = shabbatot.find((occ) => occ.date > date)
    occasions.push({
      id: "shabbat-mincha",
      date,
      kind: "shabbat",
      service: "mincha",
      title: "מנחה",
      short: "מנחה",
      note: next ? `פתיחת ${next.title}` : "",
      slots: ["1", "2", "3"].map((key) => ({ key, range: "" })),
    })
  })
  const byDate = new Map()
  occasions.forEach((occ) => {
    if (!byDate.has(occ.date)) byDate.set(occ.date, [])
    byDate.get(occ.date).push(occ)
  })
  return [...byDate.keys()]
    .sort()
    .map((date) => {
      const list = byDate.get(date).sort((a, b) => (a.service === b.service ? 0 : a.service === "shacharit" ? -1 : 1))
      return { date, occasions: list, main: list[0] }
    })
}

async function loadCalendar() {
  const today = isoToday()
  const seen = new Set()
  const quarters = []
  for (let offset = -150; offset <= 150; offset += 30) {
    const quarter = quarterOf(addDays(today, offset))
    if (!seen.has(quarter.key)) {
      seen.add(quarter.key)
      quarters.push(quarter)
    }
  }
  const lists = await Promise.all(quarters.map(loadQuarter))
  const all = lists.flat()
  const unique = new Map(all.map((item) => [`${item.d}|${item.en}`, item]))
  S.days = buildDays([...unique.values()]).filter((day) => day.date >= addDays(today, -150) && day.date <= addDays(today, 150))
}

/* ---------- members, aliyot records, and what they imply ---------- */

function loadCachedNames() {
  const cached = readJson(NAMES_KEY)
  if (cached && Array.isArray(cached.names)) S.names = cached.names
}

async function loadNames() {
  try {
    const response = await api({ action: "names" })
    if (response.ok && Array.isArray(response.names)) {
      S.names = response.names
      writeJson(NAMES_KEY, { at: Date.now(), names: response.names })
    }
  } catch {
    // the cached list keeps working
  }
}

function toRecord(row) {
  return { date: row[0], occ: row[1], slot: row[2], last: row[3], first: row[4], ref: row[5] }
}

async function loadRecords() {
  const response = await api({ action: "aliyot-list", code: S.code })
  if (!response.ok) {
    const error = new Error(response.error || "server")
    error.code = response.error
    throw error
  }
  S.records = response.rows.map(toRecord)
  S.recordsAt = Date.now()
  writeJson(RECORDS_KEY, { rows: response.rows })
}

const recordAt = (date, occ, slot) => S.records.find((r) => r.date === date && r.occ === occ && r.slot === slot)
const recordsOf = (occ) => S.records.filter((r) => r.date === occ.date && r.occ === occ.id)

function pool() {
  const people = new Map()
  S.names.forEach((n) => {
    const key = personKey(n.last, n.first)
    if (!people.has(key)) people.set(key, { key, ref: n.ref, tribe: n.tribe || "", last: n.last, first: n.first, guest: false, count: 0, lastDate: "" })
  })
  S.records.forEach((r) => {
    const key = personKey(r.last, r.first)
    let person = people.get(key)
    if (!person) {
      person = { key, ref: 0, tribe: "", last: r.last, first: r.first, guest: true, count: 0, lastDate: "" }
      people.set(key, person)
    }
    person.count += 1
    if (r.date > person.lastDate) person.lastDate = r.date
  })
  return [...people.values()]
}

function selectedDay() {
  return S.days.find((day) => day.date === S.selDate) || null
}
function selectedOcc() {
  const day = selectedDay()
  return day ? day.occasions[Math.min(S.selOcc, day.occasions.length - 1)] : null
}

function refreshBadges() {
  S.badges = new Map()
  const day = selectedDay()
  if (!day || !window.golombEvents) return
  window.golombEvents.week(day.date).forEach((item) => {
    const key = personKey(item.last, item.first)
    if (!S.badges.has(key)) S.badges.set(key, [])
    S.badges.get(key).push(item)
  })
}

// Lower is better. Fit comes first (a Kohen for the first aliyah, a Levi for the second), then people with
// an event this week, then people who never went up, then whoever went up longest ago.
function fitFor(person, slot) {
  if (slot === "1") return person.tribe === "כהן" ? 0 : 2
  if (slot === "2") return person.tribe === "לוי" ? 0 : person.tribe === "" ? 1 : 2
  return person.tribe === "" ? 0 : 1
}

function sortKey(person, slot) {
  const badges = S.badges.get(person.key) || []
  return [fitFor(person, slot), badges.length ? 0 : 1, person.count ? 1 : 0, person.lastDate]
}
function compare(a, b, slot) {
  const ka = sortKey(a, slot)
  const kb = sortKey(b, slot)
  for (let i = 0; i < ka.length; i += 1) {
    if (ka[i] < kb[i]) return -1
    if (ka[i] > kb[i]) return 1
  }
  return `${a.last} ${a.first}`.localeCompare(`${b.last} ${b.first}`, "he")
}

// Every typed word must begin one of the person's words (first or last name), in any order.
function matchLevel(person, query) {
  const words = norm(query).split(" ").filter(Boolean)
  if (!words.length) return 0
  const have = norm(`${person.first} ${person.last}`).split(" ")
  let level = 0
  for (const word of words) {
    if (have.some((h) => h === word)) level = Math.max(level, 0)
    else if (have.some((h) => h.startsWith(word))) level = Math.max(level, 1)
    else if (word.length >= 3 && have.some((h) => h.length >= 3 && closeWords(h, word))) level = Math.max(level, 2)
    else return -1
  }
  return level
}
function closeWords(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1
      j += 1
    } else {
      edits += 1
      if (edits > 1) return false
      if (a.length > b.length) i += 1
      else if (b.length > a.length) j += 1
      else {
        i += 1
        j += 1
      }
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/* ---------- saving ---------- */

function saveRecord(occ, slotKey, person) {
  const date = occ.date
  const wasThere = recordAt(date, occ.id, slotKey)
  const before = wasThere ? { ...wasThere } : null
  S.records = S.records.filter((r) => !(r.date === date && r.occ === occ.id && r.slot === slotKey))
  if (person) S.records.push({ date, occ: occ.id, slot: slotKey, last: person.last, first: person.first, ref: person.ref || 0 })
  const stamp = `${date}|${occ.id}|${slotKey}`
  S.saving.add(stamp)
  renderAll()
  const body = {
    action: "aliyot-set",
    code: S.code,
    date,
    occ: occ.id,
    title: occ.title,
    slot: slotKey,
    last: person ? person.last : "",
    first: person ? person.first : "",
    ref: person ? person.ref || 0 : 0,
  }
  const job = S.queue.then(async () => {
    try {
      const response = await api(body)
      if (!response.ok) throw Object.assign(new Error(response.error), { code: response.error })
      if (person && response.ref !== undefined) {
        const mine = recordAt(date, occ.id, slotKey)
        if (mine) {
          mine.last = response.last
          mine.first = response.first
          mine.ref = response.ref
        }
      }
      writeJson(RECORDS_KEY, { rows: S.records.map((r) => [r.date, r.occ, r.slot, r.last, r.first, r.ref]) })
    } catch (error) {
      S.records = S.records.filter((r) => !(r.date === date && r.occ === occ.id && r.slot === slotKey))
      if (before) S.records.push(before)
      if (error.code === "code" || error.code === "setup") lockApp("הקוד לא התקבל. אפשר להיכנס שוב.")
      else toast("לא נשמר. בדקו את החיבור ונסו שוב.")
    } finally {
      S.saving.delete(stamp)
      renderAll()
    }
  })
  S.queue = job.catch(() => {})
  return job
}

// Picking someone who is already in another aliyah of the same service moves them.
async function assign(occ, slotKey, person) {
  const previous = recordsOf(occ).find((r) => r.slot !== slotKey && personKey(r.last, r.first) === person.key)
  const replaced = recordAt(occ.date, occ.id, slotKey)
  if (previous) saveRecord(occ, previous.slot, null)
  saveRecord(occ, slotKey, person)
  const name = fullName(person)
  toast(`${name} נרשם: ${SLOT_NAMES[slotKey]}`, () => {
    saveRecord(occ, slotKey, replaced ? { ...replaced, key: personKey(replaced.last, replaced.first) } : null)
    if (previous) saveRecord(occ, previous.slot, { ...previous, key: personKey(previous.last, previous.first) })
  })
}

function clearSlot(occ, slotKey) {
  const old = recordAt(occ.date, occ.id, slotKey)
  if (!old) return
  saveRecord(occ, slotKey, null)
  toast(`${fullName(old)} הוסר מהעלייה`, () => saveRecord(occ, slotKey, { ...old, key: personKey(old.last, old.first) }))
}

function bestSlotFor(person, occ) {
  const taken = new Set(recordsOf(occ).map((r) => r.slot))
  const free = occ.slots.map((s) => s.key).filter((key) => !taken.has(key))
  if (!free.length) return ""
  const ranked = [...free].sort((a, b) => fitFor(person, a) - fitFor(person, b) || SLOT_ORDER.indexOf(a) - SLOT_ORDER.indexOf(b))
  return ranked[0]
}

/* ---------- toast ---------- */

let toastTimer = 0
function toast(message, undo) {
  const box = document.getElementById("al-toast")
  if (!box) return
  box.innerHTML = ""
  const text = document.createElement("span")
  text.textContent = message
  box.append(text)
  if (undo) {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = "ביטול"
    button.addEventListener("click", () => {
      box.hidden = true
      undo()
    })
    box.append(button)
  }
  box.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (box.hidden = true), undo ? 6500 : 3500)
}

/* ---------- rendering ---------- */

function container() {
  return document.getElementById("aliyot-root")
}

function renderLock(kind, message = "") {
  const setup = kind === "setup"
  container().innerHTML = `
    <div class="al-lock">
      <div class="al-lock-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.4" fill="#f5d48a" stroke="#b9822a" stroke-width="1.2"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="#b9822a" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="15.4" r="1.4" fill="#8a5a14"/></svg>
      </div>
      <h2>עליות לתורה</h2>
      <p class="al-lock-lead">
        ${
          setup
            ? "הכלי של הגבאי עדיין לא הוגדר. בוחרים קוד של 4 תווים לפחות, ורושמים אותו במקום בטוח. מי שיש לו את הקוד יכול לרשום ולראות את העליות."
            : "כלי לגבאי: רושמים מי עלה לתורה בכל שבת וחג, ורואים מי עוד לא עלה. הכניסה בקוד."
        }
      </p>
      <form id="al-lock-form" autocomplete="on">
        <input type="password" id="al-code" name="${setup ? "new-code" : "code"}" placeholder="${setup ? "בחירת קוד" : "קוד גבאי"}" autocomplete="${setup ? "new-password" : "current-password"}" required minlength="${setup ? 4 : 1}" maxlength="40" />
        ${setup ? '<input type="password" id="al-code2" placeholder="הקוד שוב" autocomplete="new-password" required minlength="4" maxlength="40" />' : ""}
        <button type="submit" class="al-btn al-btn-primary">${setup ? "שמירת הקוד וכניסה" : "כניסה"}</button>
        <p class="al-lock-msg" id="al-lock-msg" role="alert" ${message ? "" : "hidden"}>${esc(message)}</p>
      </form>
    </div>`
  document.getElementById("al-lock-form").addEventListener("submit", (event) => {
    event.preventDefault()
    submitLock(setup)
  })
  setTimeout(() => document.getElementById("al-code")?.focus(), 60)
}

function lockMessage(text) {
  const box = document.getElementById("al-lock-msg")
  if (!box) return
  box.textContent = text
  box.hidden = !text
}

async function submitLock(setup) {
  const code = document.getElementById("al-code").value.trim()
  if (setup) {
    const again = document.getElementById("al-code2").value.trim()
    if (code.length < 4) return lockMessage("הקוד קצר מדי. לפחות 4 תווים.")
    if (code !== again) return lockMessage("שני הקודים לא זהים.")
  }
  lockMessage("")
  const button = document.querySelector("#al-lock-form button")
  button.disabled = true
  try {
    if (setup) {
      const response = await api({ action: "aliyot-setup", code })
      if (!response.ok) {
        if (response.error === "configured") return renderLock("login", "כבר הוגדר קוד. מזינים אותו כאן.")
        return lockMessage("לא הצלחנו לשמור את הקוד. נסו שוב.")
      }
    }
    S.code = code
    await boot(true)
  } catch {
    lockMessage("אין חיבור כרגע. נסו שוב.")
  } finally {
    button.disabled = false
  }
}

function lockApp(message) {
  S.code = ""
  S.booted = false
  try {
    localStorage.removeItem(CODE_KEY)
    localStorage.removeItem(RECORDS_KEY)
  } catch {
    // nothing to clear
  }
  // boot() asks the server whether a code exists, so a never-configured tool shows "choose a code", not "enter the code"
  boot(false, message)
}

function renderShell() {
  container().innerHTML = `
    <div class="al-app">
      <div class="al-top">
        <h2>עליות לתורה</h2>
        <div class="al-top-actions">
          <button type="button" class="al-icon-btn" data-act="refresh" aria-label="רענון">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v4.6h-4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button type="button" class="al-icon-btn" data-act="lock" aria-label="נעילה">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
        </div>
      </div>
      <div id="al-strip" class="al-strip" role="tablist" aria-label="שבתות וחגים"></div>
      <section id="al-hero" class="al-hero"></section>
      <div class="al-seg" role="tablist">
        <button type="button" role="tab" data-mode="record" class="is-active" aria-selected="true">רישום עליות</button>
        <button type="button" role="tab" data-mode="pending" aria-selected="false">מי עוד לא עלה <span id="al-pending-count" class="al-count"></span></button>
      </div>
      <div id="al-record">
        <div id="al-slots" class="al-slots"></div>
        <div class="al-actions">
          <button type="button" class="al-btn al-btn-soft" data-act="copy">העתקת סיכום לווטסאפ</button>
        </div>
      </div>
      <div id="al-pending" hidden>
        <p class="al-hint">המספרים סופרים רק מאז שהתחלנו לרשום באפליקציה. לחיצה על הכפתור רושמת את האדם בעלייה המתאימה בשבת שמוצגת למעלה.</p>
        <div class="al-filters">
          <div class="al-chips" role="group" aria-label="סינון">
            <button type="button" data-tribe="all" class="is-active">הכל</button>
            <button type="button" data-tribe="כהן">כהנים</button>
            <button type="button" data-tribe="לוי">לוים</button>
            <button type="button" data-tribe="">ישראלים</button>
          </div>
          <input type="search" id="al-people-search" placeholder="חיפוש בשם" autocomplete="off" />
        </div>
        <div id="al-people" class="al-people"></div>
      </div>
    </div>
    <div id="al-sheet" class="al-sheet" hidden></div>
    <div id="al-toast" class="al-toast" role="status" hidden></div>`
  bindShell()
}

function renderAll() {
  if (!document.getElementById("al-strip")) return
  renderStrip()
  renderHero()
  renderSlots()
  renderPending()
  if (S.sheet) renderSheetList()
}

function dayProgress(day) {
  let filled = 0
  let total = 0
  day.occasions.forEach((occ) => {
    total += occ.slots.length
    filled += recordsOf(occ).length
  })
  return { filled, total }
}

function renderStrip() {
  const strip = document.getElementById("al-strip")
  const today = isoToday()
  strip.innerHTML = S.days
    .map((day) => {
      const { filled, total } = dayProgress(day)
      const state = filled === 0 ? (day.date > today ? "future" : "empty") : filled >= total ? "done" : "part"
      const dayName = weekday(day.date) === 6 ? "שבת" : `יום ${DAY_LONG[weekday(day.date)]}`
      const name = day.main.short
      return `<button type="button" role="tab" class="al-chip is-${state}${day.date === S.selDate ? " is-sel" : ""}${day.date === today ? " is-today" : ""}${day.main.kind === "holiday" ? " is-holiday" : ""}" data-date="${day.date}" aria-selected="${day.date === S.selDate}">
        <span class="al-chip-top">${esc(dayName)}</span>
        <b class="al-chip-name">${esc(name)}</b>
        <span class="al-chip-date">${gregShort(day.date)}</span>
        <span class="al-chip-prog">${state === "future" ? "&nbsp;" : `${filled}/${total}`}</span>
      </button>`
    })
    .join("")
}

function scrollStripToSelected() {
  const chip = document.querySelector("#al-strip .al-chip.is-sel")
  if (chip) chip.scrollIntoView({ inline: "center", block: "nearest" })
}

function ringSvg(filled, total) {
  const radius = 26
  const length = 2 * Math.PI * radius
  const share = total ? Math.min(filled / total, 1) : 0
  return `<svg viewBox="0 0 64 64" class="al-ring" aria-hidden="true">
    <circle cx="32" cy="32" r="${radius}" class="al-ring-bg"/>
    <circle cx="32" cy="32" r="${radius}" class="al-ring-fg" stroke-dasharray="${(length * share).toFixed(1)} ${length.toFixed(1)}" transform="rotate(-90 32 32)"/>
    <text x="32" y="37" text-anchor="middle" class="al-ring-text">${filled}/${total}</text>
  </svg>`
}

function renderHero() {
  const hero = document.getElementById("al-hero")
  const day = selectedDay()
  const occ = selectedOcc()
  if (!day || !occ) {
    hero.innerHTML = `<p class="al-empty">לא נמצאו שבתות וחגים בטווח התאריכים. בדקו את החיבור ורעננו.</p>`
    return
  }
  const records = recordsOf(occ)
  const total = occ.slots.length
  const missing = occ.slots.filter((s) => !records.some((r) => r.slot === s.key)).map((s) => SLOT_NAMES[s.key])
  const complete = records.length >= total
  const dayName = weekday(day.date) === 6 ? "שבת" : `יום ${DAY_LONG[weekday(day.date)]}`
  const services =
    day.occasions.length > 1
      ? `<div class="al-services" role="tablist">${day.occasions
          .map(
            (item, index) =>
              `<button type="button" role="tab" data-occ="${index}" class="${index === Math.min(S.selOcc, day.occasions.length - 1) ? "is-sel" : ""}">${item.service === "mincha" ? "מנחה" : "שחרית"}</button>`,
          )
          .join("")}</div>`
      : ""
  hero.className = `al-hero${complete ? " is-complete" : ""}`
  hero.innerHTML = `
    <div class="al-hero-main">
      <button type="button" class="al-nav-btn" data-step="-1" aria-label="הקודם">›</button>
      <div class="al-hero-text">
        <small>${esc(dayName)} · ${esc(hebrewDate(day.date))} · ${gregFull(day.date)}${occ.service === "mincha" ? " · מנחה" : ""}</small>
        <h3>${esc(occ.service === "mincha" && occ.note ? occ.note.replace(/^פתיחת /, "מנחה, פתיחת ") : occ.title)}</h3>
        <span class="al-hero-sub">${
          complete
            ? "כל העליות נרשמו ✓"
            : records.length
              ? `חסרות: ${esc(missing.join(", "))}`
              : "עדיין לא נרשם אף אחד"
        }</span>
      </div>
      ${ringSvg(records.length, total)}
      <button type="button" class="al-nav-btn" data-step="1" aria-label="הבא">‹</button>
    </div>
    ${services}`
}

function badgeChips(person) {
  const badges = S.badges.get(person.key) || []
  const seen = new Set()
  return badges
    .filter((b) => (seen.has(b.kind) ? false : seen.add(b.kind)))
    .map((b) => `<span class="al-tag al-tag-${b.kind}" title="${KIND_TEXT[b.kind]}">${KIND_ICON[b.kind]} ${KIND_TEXT[b.kind]}</span>`)
    .join("")
}

function slotRole(key) {
  if (key === "1") return "כהן"
  if (key === "2") return "לוי"
  return ""
}

function slotBadgeLetter(key) {
  if (key === "M") return "מ"
  return gematria(Number(key))
}

function renderSlots() {
  const holder = document.getElementById("al-slots")
  const occ = selectedOcc()
  if (!occ) {
    holder.innerHTML = ""
    return
  }
  const people = new Map(pool().map((p) => [p.key, p]))
  holder.innerHTML = occ.slots
    .map((slot) => {
      const record = recordAt(occ.date, occ.id, slot.key)
      const saving = S.saving.has(`${occ.date}|${occ.id}|${slot.key}`)
      const role = slotRole(slot.key)
      const person = record ? people.get(personKey(record.last, record.first)) : null
      const tribeClass = slot.key === "M" ? "maftir" : slot.key === "1" ? "kohen" : slot.key === "2" ? "levi" : "israel"
      const right = record
        ? `<button type="button" class="al-person" data-act="pick" data-slot="${slot.key}">
             <b>${esc(fullName(record))}</b>
             ${person && person.tribe ? `<span class="al-tribe al-tribe-${person.tribe === "כהן" ? "kohen" : "levi"}">${esc(person.tribe)}</span>` : ""}
             ${person && person.guest ? `<span class="al-tribe">אורח</span>` : ""}
           </button>
           <button type="button" class="al-x" data-act="clear" data-slot="${slot.key}" aria-label="הסרת ${esc(fullName(record))}">×</button>`
        : `<button type="button" class="al-add" data-act="pick" data-slot="${slot.key}"><span aria-hidden="true">+</span> בחירת עולה</button>`
      return `<div class="al-slot is-${tribeClass}${record ? " is-filled" : ""}${saving ? " is-saving" : ""}">
        <div class="al-slot-badge" aria-hidden="true">${slotBadgeLetter(slot.key)}</div>
        <div class="al-slot-main">
          <div class="al-slot-title"><b>${SLOT_NAMES[slot.key]}</b>${role ? `<span class="al-role">${role}</span>` : ""}</div>
          ${slot.range ? `<small class="al-range">${esc(slot.range)}</small>` : ""}
        </div>
        <div class="al-slot-who">${right}</div>
      </div>`
    })
    .join("")
}

function lastLine(person) {
  if (!person.count) return "עוד לא עלה"
  const times = person.count === 1 ? "פעם אחת" : `${person.count} פעמים`
  return `עלה ${agoText(person.lastDate)} · ${times}`
}

function renderPending() {
  const holder = document.getElementById("al-people")
  if (!holder) return
  const occ = selectedOcc()
  const everyone = pool().filter((p) => !p.guest)
  const never = everyone.filter((p) => !p.count)
  const count = document.getElementById("al-pending-count")
  if (count) count.textContent = never.length ? String(never.length) : ""
  const inOcc = occ ? new Map(recordsOf(occ).map((r) => [personKey(r.last, r.first), r.slot])) : new Map()
  let list = everyone
  if (S.tribe !== "all") list = list.filter((p) => p.tribe === S.tribe)
  const query = S.search
  if (query) list = list.filter((p) => matchLevel(p, query) >= 0)
  list = list.sort((a, b) => {
    if (query) return matchLevel(a, query) - matchLevel(b, query) || a.lastDate.localeCompare(b.lastDate)
    if (!!a.count !== !!b.count) return a.count ? 1 : -1
    if (a.lastDate !== b.lastDate) return a.lastDate.localeCompare(b.lastDate)
    return `${a.last} ${a.first}`.localeCompare(`${b.last} ${b.first}`, "he")
  })
  if (!list.length) {
    holder.innerHTML = `<p class="al-empty">${query ? "לא נמצאו שמות דומים." : "כולם כבר עלו. כל הכבוד!"}</p>`
    return
  }
  holder.innerHTML = list
    .map((person) => {
      const here = inOcc.get(person.key)
      const slot = here ? "" : occ ? bestSlotFor(person, occ) : ""
      const action = here
        ? `<span class="al-done-tag">${SLOT_NAMES[here]} ✓</span>`
        : slot
          ? `<button type="button" class="al-btn al-btn-add" data-act="quick" data-key="${esc(person.key)}">הוספה: ${SLOT_NAMES[slot]}</button>`
          : `<span class="al-done-tag is-muted">אין מקום פנוי</span>`
      return `<div class="al-person-row${person.count ? "" : " is-never"}">
        <div class="al-avatar al-avatar-${person.tribe === "כהן" ? "kohen" : person.tribe === "לוי" ? "levi" : "israel"}" aria-hidden="true">${esc((person.first || "?").slice(0, 1))}</div>
        <div class="al-person-text">
          <b>${esc(fullName(person))}</b>
          <small>${esc(lastLine(person))}</small>
          <span class="al-person-tags">${person.tribe ? `<span class="al-tribe al-tribe-${person.tribe === "כהן" ? "kohen" : "levi"}">${esc(person.tribe)}</span>` : ""}${badgeChips(person)}</span>
        </div>
        ${action}
      </div>`
    })
    .join("")
}

/* ---------- the picker sheet ---------- */

function openSheet(slotKey) {
  const occ = selectedOcc()
  if (!occ) return
  S.sheet = { slot: slotKey, query: "" }
  const box = document.getElementById("al-sheet")
  const record = recordAt(occ.date, occ.id, slotKey)
  const role = slotRole(slotKey)
  box.hidden = false
  box.innerHTML = `
    <div class="al-sheet-backdrop" data-act="close-sheet"></div>
    <div class="al-sheet-panel" role="dialog" aria-modal="true" aria-label="בחירת עולה">
      <div class="al-sheet-grip" aria-hidden="true"></div>
      <div class="al-sheet-head">
        <div>
          <b>${SLOT_NAMES[slotKey]}${role ? ` · ${role}` : ""}</b>
          <small>${esc(occ.service === "mincha" ? "מנחה" : occ.title)}${record ? ` · כרגע: ${esc(fullName(record))}` : ""}</small>
        </div>
        <button type="button" class="al-icon-btn" data-act="close-sheet" aria-label="סגירה">×</button>
      </div>
      <input type="search" id="al-sheet-search" class="al-sheet-search" placeholder="מתחילים להקליד שם, פרטי או משפחה" autocomplete="off" enterkeyhint="done" />
      <div id="al-sheet-list" class="al-sheet-list"></div>
    </div>`
  document.documentElement.classList.add("al-noscroll")
  fitSheetToViewport()
  document.getElementById("al-sheet-search").addEventListener("input", (event) => {
    S.sheet.query = event.target.value
    renderSheetList()
  })
  renderSheetList()
  setTimeout(() => document.getElementById("al-sheet-search")?.focus(), 80)
}

// On a phone the keyboard covers the bottom of the page. The picker follows the visible area instead.
function fitSheetToViewport() {
  const box = document.getElementById("al-sheet")
  const viewport = window.visualViewport
  if (!box || !viewport) return
  box.style.setProperty("--al-vh", `${Math.round(viewport.height)}px`)
  box.style.setProperty("--al-top", `${Math.round(viewport.offsetTop)}px`)
}
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", () => S.sheet && fitSheetToViewport())
  window.visualViewport.addEventListener("scroll", () => S.sheet && fitSheetToViewport())
}

function closeSheet() {
  S.sheet = null
  const box = document.getElementById("al-sheet")
  if (box) {
    box.hidden = true
    box.innerHTML = ""
  }
  document.documentElement.classList.remove("al-noscroll")
}

function renderSheetList() {
  const holder = document.getElementById("al-sheet-list")
  const occ = selectedOcc()
  if (!holder || !occ || !S.sheet) return
  const slot = S.sheet.slot
  const query = S.sheet.query.trim()
  const inOcc = new Map(recordsOf(occ).map((r) => [personKey(r.last, r.first), r.slot]))
  let list = pool()
  if (query) list = list.filter((p) => matchLevel(p, query) >= 0)
  list.sort((a, b) => {
    if (query) {
      const diff = matchLevel(a, query) - matchLevel(b, query)
      if (diff) return diff
    }
    const aHere = inOcc.has(a.key) ? 1 : 0
    const bHere = inOcc.has(b.key) ? 1 : 0
    if (aHere !== bHere) return aHere - bHere
    return compare(a, b, slot)
  })
  const shown = list.slice(0, query ? 30 : 40)
  const rows = shown
    .map((person) => {
      const here = inOcc.get(person.key)
      const sub = here ? `כבר רשום: ${SLOT_NAMES[here]}. לחיצה תעביר אותו לכאן.` : lastLine(person)
      return `<button type="button" class="al-pick-row${here ? " is-here" : ""}" data-act="choose" data-key="${esc(person.key)}">
        <span class="al-avatar al-avatar-${person.tribe === "כהן" ? "kohen" : person.tribe === "לוי" ? "levi" : "israel"}" aria-hidden="true">${esc((person.first || "?").slice(0, 1))}</span>
        <span class="al-pick-text">
          <b>${esc(fullName(person))}</b>
          <small>${esc(sub)}</small>
          <span class="al-person-tags">${person.tribe ? `<span class="al-tribe al-tribe-${person.tribe === "כהן" ? "kohen" : "levi"}">${esc(person.tribe)}</span>` : ""}${person.guest ? '<span class="al-tribe">אורח</span>' : ""}${badgeChips(person)}</span>
        </span>
      </button>`
    })
    .join("")
  const exact = query && list.some((p) => norm(fullName(p)) === norm(query))
  const guest =
    query.length >= 2 && !exact
      ? `<button type="button" class="al-pick-row al-pick-guest" data-act="guest"><span class="al-avatar al-avatar-guest" aria-hidden="true">+</span><span class="al-pick-text"><b>הוספת "${esc(query)}" כאורח</b><small>שם שלא ברשימה. יישמר לפעם הבאה.</small></span></button>`
      : ""
  const heading = query ? "" : `<p class="al-sheet-note">מוצעים לפי התאמה לעלייה, אירועים השבוע, ומי שעוד לא עלה.</p>`
  holder.innerHTML =
    heading +
    (rows || (query ? "" : `<p class="al-empty">אין עדיין שמות. הוסיפו אורח בהקלדה.</p>`)) +
    guest +
    (rows || guest || !query ? "" : `<p class="al-empty">לא נמצאו שמות דומים.</p>`)
}

function chooseFromSheet(key) {
  const occ = selectedOcc()
  const person = pool().find((p) => p.key === key)
  if (!occ || !person || !S.sheet) return
  const slot = S.sheet.slot
  closeSheet()
  assign(occ, slot, person)
}

function addGuest() {
  const occ = selectedOcc()
  if (!occ || !S.sheet) return
  const text = S.sheet.query.trim().replace(/\s+/g, " ").slice(0, 120)
  if (text.length < 2) return
  const slot = S.sheet.slot
  closeSheet()
  assign(occ, slot, { key: personKey("", text), last: "", first: text, ref: 0 })
}

/* ---------- events ---------- */

function selectDay(date, occIndex = 0) {
  S.selDate = date
  S.selOcc = occIndex
  refreshBadges()
  renderAll()
  scrollStripToSelected()
}

function stepDay(delta) {
  const index = S.days.findIndex((day) => day.date === S.selDate)
  const next = S.days[index + delta]
  if (next) selectDay(next.date)
}

function setMode(mode) {
  S.mode = mode
  document.getElementById("al-record").hidden = mode !== "record"
  document.getElementById("al-pending").hidden = mode !== "pending"
  document.querySelectorAll(".al-seg button").forEach((button) => {
    const active = button.dataset.mode === mode
    button.classList.toggle("is-active", active)
    button.setAttribute("aria-selected", String(active))
  })
}

function summaryText() {
  const day = selectedDay()
  const occ = selectedOcc()
  if (!day || !occ) return ""
  const heading = occ.service === "mincha" ? `${day.main.title}, מנחה` : occ.title
  const lines = [`עולים לתורה, ${heading}`, `${hebrewDate(day.date)} (${gregFull(day.date)})`, ""]
  const people = new Map(pool().map((p) => [p.key, p]))
  occ.slots.forEach((slot) => {
    const record = recordAt(occ.date, occ.id, slot.key)
    const person = record ? people.get(personKey(record.last, record.first)) : null
    const role = slotRole(slot.key)
    lines.push(`${SLOT_NAMES[slot.key]}${role ? ` (${role})` : ""}: ${record ? fullName(record) : "-"}${person && person.guest ? " (אורח)" : ""}`)
  })
  return lines.join("\n")
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement("textarea")
    area.value = text
    area.style.position = "fixed"
    area.style.opacity = "0"
    document.body.append(area)
    area.select()
    let ok = false
    try {
      ok = document.execCommand("copy")
    } catch {
      ok = false
    }
    area.remove()
    return ok
  }
}

let rootBound = false
function bindShell() {
  document.getElementById("al-people-search").addEventListener("input", (event) => {
    S.search = event.target.value
    renderPending()
  })
  if (rootBound) return
  rootBound = true
  const root = container()
  root.addEventListener("click", async (event) => {
    const target = event.target.closest("[data-act],[data-date],[data-step],[data-occ],[data-mode],[data-tribe]")
    if (!target) return
    if (target.dataset.date) return selectDay(target.dataset.date)
    if (target.dataset.step) return stepDay(Number(target.dataset.step))
    if (target.dataset.occ !== undefined) return selectDay(S.selDate, Number(target.dataset.occ))
    if (target.dataset.mode) return setMode(target.dataset.mode)
    if (target.dataset.tribe !== undefined && target.closest(".al-chips")) {
      S.tribe = target.dataset.tribe
      document.querySelectorAll(".al-chips button").forEach((b) => b.classList.toggle("is-active", b === target))
      return renderPending()
    }
    const occ = selectedOcc()
    switch (target.dataset.act) {
      case "refresh":
        return refresh(true)
      case "lock":
        return lockApp("")
      case "pick":
        return openSheet(target.dataset.slot)
      case "clear":
        return occ && clearSlot(occ, target.dataset.slot)
      case "close-sheet":
        return closeSheet()
      case "choose":
        return chooseFromSheet(target.dataset.key)
      case "guest":
        return addGuest()
      case "quick": {
        const person = pool().find((p) => p.key === target.dataset.key)
        const slot = person && occ ? bestSlotFor(person, occ) : ""
        if (person && slot) assign(occ, slot, person)
        return
      }
      case "copy": {
        const ok = await copyText(summaryText())
        return toast(ok ? "הסיכום הועתק. אפשר להדביק בווטסאפ." : "לא הצלחנו להעתיק.")
      }
      default:
    }
  })
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && S.sheet) closeSheet()
})

/* ---------- start ---------- */

function chooseDefaultDay() {
  const today = isoToday()
  const past = S.days.filter((day) => day.date <= today)
  const day = past.length ? past[past.length - 1] : S.days[0]
  S.selDate = day ? day.date : ""
  S.selOcc = 0
}

async function refresh(manual = false) {
  try {
    await Promise.all([loadRecords(), loadNames()])
    renderAll()
    if (manual) toast("הנתונים התעדכנו.")
  } catch (error) {
    if (error.code === "code" || error.code === "setup") lockApp("הקוד לא התקבל. אפשר להיכנס שוב.")
    else if (manual) toast("לא הצלחנו לרענן. בדקו את החיבור.")
  }
}

async function boot(fresh = false, message = "") {
  const root = container()
  if (!S.code) {
    try {
      const status = await api({ action: "aliyot-status" })
      return renderLock(status.configured ? "login" : "setup", message)
    } catch {
      root.innerHTML = `<p class="al-empty">אין חיבור כרגע. <button type="button" class="det-link" id="al-retry">לנסות שוב</button></p>`
      document.getElementById("al-retry").addEventListener("click", () => boot())
      return
    }
  }
  const cachedRecords = readJson(RECORDS_KEY)
  if (cachedRecords && Array.isArray(cachedRecords.rows) && !fresh) S.records = cachedRecords.rows.map(toRecord)
  loadCachedNames()
  root.innerHTML = `<p class="al-empty al-loading">טוענים את הקריאות והרשימה...</p>`
  try {
    await Promise.all([loadCalendar(), loadRecords(), loadNames()])
  } catch (error) {
    if (error.code === "code" || error.code === "setup") return lockApp(error.code === "code" ? "הקוד לא נכון." : "")
    if (error.code === "locked") return lockApp("יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.")
    root.innerHTML = `<p class="al-empty">לא הצלחנו לטעון. <button type="button" class="det-link" id="al-retry">לנסות שוב</button></p>`
    document.getElementById("al-retry").addEventListener("click", () => boot())
    return
  }
  try {
    localStorage.setItem(CODE_KEY, S.code)
  } catch {
    // the code only has to be typed again next time
  }
  showTab()
  S.booted = true
  renderShell()
  chooseDefaultDay()
  refreshBadges()
  renderAll()
  scrollStripToSelected()
  if (window.golombEvents) {
    window.golombEvents.ready().then((ok) => {
      if (ok) {
        refreshBadges()
        renderAll()
      }
    })
  }
}

function showTab() {
  if (tabButton) tabButton.hidden = false
}

function onShow() {
  if (!S.booted) boot()
  else if (Date.now() - S.recordsAt > 60000) refresh(false)
}

function start() {
  if (!view) return
  try {
    S.code = localStorage.getItem(CODE_KEY) || ""
  } catch {
    S.code = ""
  }
  if (S.code) showTab()
  new MutationObserver(() => {
    if (!view.hidden) onShow()
  }).observe(view, { attributes: true, attributeFilter: ["hidden"] })
  document.addEventListener("golomb-events-updated", () => {
    if (!S.booted) return
    refreshBadges()
    renderAll()
  })
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !view.hidden && S.booted && Date.now() - S.recordsAt > 60000) refresh(false)
  })
  if (!view.hidden) onShow()
}

start()
