const EXEC_URL =
  "https://script.google.com/macros/s/AKfycby2BP4KiA4I6GVrvRgY-OoCrw9JSsEmcI45Wxh91PXGOwHmI4w5y6E0hL2JekJfz7zu4Q/exec"

const DAY_MS = 86400000
const MONTHS_REGULAR = ["תשרי", "חשוון", "כסלו", "טבת", "שבט", "אדר", "ניסן", "אייר", "סיוון", "תמוז", "אב", "אלול"]
const MONTHS_LEAP = ["תשרי", "חשוון", "כסלו", "טבת", "שבט", "אדר א׳", "אדר ב׳", "ניסן", "אייר", "סיוון", "תמוז", "אב", "אלול"]
const WEEKDAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"]
const GREG_MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"]
const DEFAULT_YEARS = { birth: 5730, bar: 5750, yahrzeit: null }

/* Bar mitzvah is a Torah portion. Each portion carries the key hebcal.com uses in its English title,
   so the portion can be placed on the right Shabbat of any year. */
const TORAH_BOOKS = [
  { name: "בראשית", parshiot: [["בראשית","bereshit"],["נח","noach"],["לך לך","lech-lecha"],["וירא","vayera"],["חיי שרה","chayei sara"],["תולדות","toldot"],["ויצא","vayetzei"],["וישלח","vayishlach"],["וישב","vayeshev"],["מקץ","miketz"],["ויגש","vayigash"],["ויחי","vayechi"]] },
  { name: "שמות", parshiot: [["שמות","shemot"],["וארא","vaera"],["בא","bo"],["בשלח","beshalach"],["יתרו","yitro"],["משפטים","mishpatim"],["תרומה","terumah"],["תצוה","tetzaveh"],["כי תשא","ki tisa"],["ויקהל","vayakhel"],["פקודי","pekudei"]] },
  { name: "ויקרא", parshiot: [["ויקרא","vayikra"],["צו","tzav"],["שמיני","shmini"],["תזריע","tazria"],["מצורע","metzora"],["אחרי מות","achrei mot"],["קדושים","kedoshim"],["אמור","emor"],["בהר","behar"],["בחוקותי","bechukotai"]] },
  { name: "במדבר", parshiot: [["במדבר","bamidbar"],["נשא","nasso"],["בהעלותך","behaalotcha"],["שלח","shlach"],["קורח","korach"],["חוקת","chukat"],["בלק","balak"],["פינחס","pinchas"],["מטות","matot"],["מסעי","masei"]] },
  { name: "דברים", parshiot: [["דברים","devarim"],["ואתחנן","vaetchanan"],["עקב","eikev"],["ראה","reeh"],["שופטים","shoftim"],["כי תצא","ki teitzei"],["כי תבוא","ki tavo"],["נצבים","nitzavim"],["וילך","vayeilech"],["האזינו","haazinu"],["וזאת הברכה","vezot haberakhah"]] },
]
const PARSHA_KEY = Object.fromEntries(TORAH_BOOKS.flatMap((book) => book.parshiot))
const PARSHA_BOOK = Object.fromEntries(TORAH_BOOKS.flatMap((book) => book.parshiot.map(([name]) => [name, book.name])))
const MAX_YAHRZEITS = 8

const $ = (id) => document.getElementById(id)
const viewEl = $("details-view")

const els = {
  form: $("det-form"),
  wrap: $("det-form-wrap"),
  tribe: $("det-tribe"),
  last: $("det-last"),
  first: $("det-first"),
  father: $("det-father"),
  mother: $("det-mother"),
  wife: $("det-wife"),
  phone: $("det-phone"),
  phoneKnown: $("det-phone-known"),
  match: $("det-match"),
  yahrzeits: $("det-yahrzeits"),
  addYahrzeit: $("det-add-yahrzeit"),
  website: $("det-website"),
  error: $("det-error"),
  submit: $("det-submit"),
  done: $("det-done"),
  doneText: $("det-done-text"),
  again: $("det-again"),
  modal: $("det-modal"),
  month: $("det-month"),
  year: $("det-year"),
  grid: $("det-grid"),
  weekdays: $("det-weekdays"),
  noYear: $("det-noyear"),
  gmonth: $("det-gmonth"),
  gyear: $("det-gyear"),
  clear: $("det-clear"),
}

/* ---------- Hebrew calendar helpers (Intl based, no external library) ---------- */

const hebFormat = new Intl.DateTimeFormat("en-u-ca-hebrew", {
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
})

function hebParts(time) {
  const parts = hebFormat.formatToParts(new Date(time))
  return {
    d: Number(parts.find((p) => p.type === "day").value),
    y: Number(parts.find((p) => p.type === "year").value),
  }
}

const yearCache = new Map()

function buildYear(year) {
  if (yearCache.has(year)) return yearCache.get(year)
  let time = Date.UTC(year - 3761, 8, 1, 12)
  for (let i = 0; i < 70 && hebParts(time).y !== year; i += 1) time += DAY_MS
  const months = []
  let current = null
  while (hebParts(time).y === year) {
    if (hebParts(time).d === 1) {
      current = { start: time, length: 0 }
      months.push(current)
    }
    current.length += 1
    time += DAY_MS
  }
  const names = months.length === 13 ? MONTHS_LEAP : MONTHS_REGULAR
  months.forEach((month, i) => {
    month.name = names[i]
    month.weekday = new Date(month.start).getUTCDay()
  })
  const built = { year, months }
  yearCache.set(year, built)
  return built
}

function currentHebrewYear() {
  return hebParts(Date.now()).y
}

function gematria(number) {
  const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"]
  const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"]
  const hundreds = ["", "ק", "ר", "ש", "ת"]
  let n = number % 1000
  let out = ""
  while (n >= 400) {
    out += "ת"
    n -= 400
  }
  out += hundreds[Math.floor(n / 100)]
  n %= 100
  if (n === 15) out += "טו"
  else if (n === 16) out += "טז"
  else out += tens[Math.floor(n / 10)] + ones[n % 10]
  return out.length === 1 ? `${out}׳` : `${out.slice(0, -1)}״${out.slice(-1)}`
}

function formatHebrewDate(date) {
  if (!date) return ""
  return `${gematria(date.d)} ב${date.m}${date.y ? ` ${gematria(date.y)}` : ""}`
}

function hebrewToGregorianTime(date) {
  if (!date || !date.y) return null
  const month = buildYear(date.y).months.find((entry) => entry.name === date.m)
  if (!month || date.d > month.length) return null
  return month.start + (date.d - 1) * DAY_MS
}

function formatGregorian(time) {
  const d = new Date(time)
  return `${d.getUTCDate()}.${d.getUTCMonth() + 1}.${d.getUTCFullYear()}`
}

function formatBoth(date) {
  const hebrew = formatHebrewDate(date)
  const time = hebrewToGregorianTime(date)
  return { hebrew, gregorian: time === null ? "" : formatGregorian(time) }
}

function dateText(date) {
  const both = formatBoth(date)
  return both.gregorian ? `${both.hebrew} (${both.gregorian})` : both.hebrew
}

function fillDateButton(button, date) {
  button.className = `det-date-button${date ? " has-value" : ""}`
  button.textContent = ""
  if (!date) {
    button.textContent = "בחירת תאריך"
    return
  }
  const both = formatBoth(date)
  const main = document.createElement("span")
  main.textContent = both.hebrew
  button.append(main)
  if (both.gregorian) {
    const sub = document.createElement("small")
    sub.textContent = both.gregorian
    button.append(sub)
  }
}

/* ---------- state ---------- */

const state = {
  tribe: "",
  birth: null,
  bar: null,
  barParsha: "",
  barBook: "",
  barEditing: false,
  yahrzeits: [],
  dismissed: new Set(),
  lookupToken: 0,
  lookupTimer: 0,
  matched: null,
  names: [],
  namesLoadedAt: 0,
  namesPromise: null,
  chosenRef: undefined,
  picker: null,
}

function init() {
  readNamesCache()
  els.weekdays.innerHTML = WEEKDAYS.map((day) => `<span>${day}</span>`).join("")
  renderDate("birth")
  renderParsha()
  renderYahrzeits()
  bindForm()
  bindPicker()
}

/* ---------- date fields ---------- */

function dateHost(kind) {
  return $(kind === "birth" ? "det-birth" : "det-bar")
}

function renderDate(kind) {
  const host = dateHost(kind)
  const value = state[kind]
  host.innerHTML = ""
  const button = document.createElement("button")
  button.type = "button"
  fillDateButton(button, value)
  button.addEventListener("click", () => openPicker({ kind, get: () => state[kind], set: (v) => { state[kind] = v; renderDate(kind) } }))
  host.append(button)
}

function renderParsha() {
  const host = $("det-bar")
  host.innerHTML = ""
  const choose = (name) => {
    state.barParsha = name
    state.barBook = ""
    state.barEditing = false
    renderParsha()
  }
  if (state.barParsha && !state.barEditing) {
    const chosen = document.createElement("div")
    chosen.className = "det-parsha-chosen"
    const label = document.createElement("span")
    label.innerHTML = ""
    const name = document.createElement("b")
    name.textContent = `פרשת ${state.barParsha}`
    const book = document.createElement("small")
    book.textContent = `חומש ${PARSHA_BOOK[state.barParsha] || ""}`
    label.append(name, book)
    const change = document.createElement("button")
    change.type = "button"
    change.className = "det-link"
    change.textContent = "שינוי"
    change.addEventListener("click", () => {
      state.barEditing = true
      state.barBook = PARSHA_BOOK[state.barParsha] || ""
      renderParsha()
    })
    const clear = document.createElement("button")
    clear.type = "button"
    clear.className = "det-link"
    clear.textContent = "ניקוי"
    clear.addEventListener("click", () => choose(""))
    chosen.append(label, change, clear)
    host.append(chosen)
    return
  }
  const books = document.createElement("div")
  books.className = "det-chips"
  books.setAttribute("role", "group")
  books.setAttribute("aria-label", "חומש")
  TORAH_BOOKS.forEach((book) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "det-chip" + (state.barBook === book.name ? " is-active" : "")
    button.setAttribute("aria-pressed", state.barBook === book.name ? "true" : "false")
    button.textContent = book.name
    button.addEventListener("click", () => {
      state.barBook = state.barBook === book.name ? "" : book.name
      renderParsha()
    })
    books.append(button)
  })
  host.append(books)
  const book = TORAH_BOOKS.find((item) => item.name === state.barBook)
  if (book) {
    const grid = document.createElement("div")
    grid.className = "det-parsha-grid"
    book.parshiot.forEach(([name]) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "det-parsha-btn" + (state.barParsha === name ? " is-active" : "")
      button.textContent = name
      button.addEventListener("click", () => choose(name))
      grid.append(button)
    })
    host.append(grid)
  }
}

function renderYahrzeits() {
  els.yahrzeits.innerHTML = ""
  state.yahrzeits.forEach((item, index) => {
    const row = document.createElement("div")
    row.className = "det-yz"
    const who = document.createElement("input")
    who.type = "text"
    who.placeholder = "על שם מי? למשל: אבא ר׳ יוסף"
    who.value = item.who || ""
    who.setAttribute("aria-label", "על שם מי")
    who.addEventListener("input", () => {
      item.who = who.value
    })
    const date = document.createElement("button")
    date.type = "button"
    fillDateButton(date, item.date)
    date.addEventListener("click", () =>
      openPicker({
        kind: "yahrzeit",
        get: () => item.date,
        set: (v) => {
          item.date = v
          renderYahrzeits()
        },
      }),
    )
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "det-remove"
    remove.setAttribute("aria-label", "הסרת יארצייט")
    remove.textContent = "×"
    remove.addEventListener("click", () => {
      state.yahrzeits.splice(index, 1)
      renderYahrzeits()
    })
    row.append(who, date, remove)
    els.yahrzeits.append(row)
  })
  els.addYahrzeit.hidden = state.yahrzeits.length >= MAX_YAHRZEITS
}

/* ---------- date picker modal ---------- */

function openPicker(config) {
  const selected = config.get()
  const fallbackYear = DEFAULT_YEARS[config.kind] || currentHebrewYear()
  const startYear = selected && selected.y ? selected.y : fallbackYear
  const startYearData = buildYear(startYear)
  let monthIndex = 0
  if (selected) {
    const found = startYearData.months.findIndex((month) => month.name === selected.m)
    monthIndex = found >= 0 ? found : 0
  } else if (config.kind === "yahrzeit") {
    monthIndex = currentMonthIndex(startYearData)
  }
  state.picker = { ...config, year: startYear, monthIndex, selected }
  els.noYear.checked = Boolean(selected && !selected.y)
  els.modal.classList.toggle("is-noyear", els.noYear.checked)
  fillYearOptions()
  fillGregorianOptions()
  renderPicker()
  els.modal.hidden = false
}

function currentMonthIndex(yearData) {
  const now = Date.now()
  const index = yearData.months.findIndex((month) => now >= month.start && now < month.start + month.length * DAY_MS)
  return index >= 0 ? index : 0
}

function closePicker() {
  els.modal.hidden = true
  state.picker = null
}

function fillYearOptions() {
  const latest = currentHebrewYear() + 1
  const last = Math.max(latest, state.picker.year)
  const options = []
  for (let year = last; year >= 5600; year -= 1) {
    options.push(`<option value="${year}">${gematria(year)}</option>`)
  }
  els.year.innerHTML = options.join("")
}

function fillGregorianOptions() {
  const latest = new Date().getUTCFullYear() + 1
  const years = []
  for (let year = latest; year >= 1840; year -= 1) years.push(`<option value="${year}">${year}</option>`)
  els.gyear.innerHTML = years.join("")
  els.gmonth.innerHTML = GREG_MONTHS.map((name, i) => `<option value="${i}">${name}</option>`).join("")
}

function renderPicker() {
  const picker = state.picker
  const yearData = buildYear(picker.year)
  picker.monthIndex = Math.min(picker.monthIndex, yearData.months.length - 1)
  const month = yearData.months[picker.monthIndex]

  els.year.value = String(picker.year)
  els.month.innerHTML = yearData.months
    .map((entry, i) => `<option value="${i}">${entry.name}</option>`)
    .join("")
  els.month.value = String(picker.monthIndex)

  const middle = new Date(month.start + 14 * DAY_MS)
  els.gmonth.value = String(middle.getUTCMonth())
  els.gyear.value = String(middle.getUTCFullYear())

  const cells = []
  for (let i = 0; i < month.weekday; i += 1) cells.push('<span class="det-empty"></span>')
  const selected = picker.selected
  for (let day = 1; day <= month.length; day += 1) {
    const isSelected = selected && selected.m === month.name && selected.d === day && (!selected.y || selected.y === picker.year)
    const greg = new Date(month.start + (day - 1) * DAY_MS)
    const gregLabel = greg.getUTCDate() === 1 ? `1/${greg.getUTCMonth() + 1}` : String(greg.getUTCDate())
    cells.push(
      `<button type="button" class="det-day${isSelected ? " is-selected" : ""}" data-day="${day}"><b>${gematria(day)}</b><small>${gregLabel}</small></button>`,
    )
  }
  els.grid.innerHTML = cells.join("")
}

function goToHebrewMonth(year, monthIndex) {
  if (year < 5600) return
  state.picker.year = year
  state.picker.monthIndex = monthIndex
  if (!els.year.querySelector(`option[value="${year}"]`)) fillYearOptions()
  renderPicker()
}

function stepMonth(direction) {
  const picker = state.picker
  let index = picker.monthIndex + direction
  let year = picker.year
  if (index >= buildYear(year).months.length) {
    year += 1
    index = 0
  } else if (index < 0) {
    year -= 1
    index = buildYear(year).months.length - 1
  }
  goToHebrewMonth(year, index)
}

function jumpToGregorian() {
  const time = Date.UTC(Number(els.gyear.value), Number(els.gmonth.value), 15, 12)
  const year = hebParts(time).y
  const months = buildYear(year).months
  const index = months.findIndex((month) => time >= month.start && time < month.start + month.length * DAY_MS)
  goToHebrewMonth(year, index >= 0 ? index : 0)
}

function commitPicker(date) {
  const picker = state.picker
  picker.set(date)
  closePicker()
}

function bindPicker() {
  els.modal.addEventListener("click", (event) => {
    if (event.target.closest("[data-close]")) closePicker()
    const stepButton = event.target.closest(".det-step")
    if (stepButton) stepMonth(Number(stepButton.dataset.step))
    const dayButton = event.target.closest(".det-day")
    if (dayButton) {
      const picker = state.picker
      const month = buildYear(picker.year).months[picker.monthIndex]
      commitPicker({
        y: els.noYear.checked ? 0 : picker.year,
        m: month.name,
        d: Number(dayButton.dataset.day),
      })
    }
  })
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.modal.hidden) closePicker()
  })
  els.month.addEventListener("change", () => {
    state.picker.monthIndex = Number(els.month.value)
    renderPicker()
  })
  els.year.addEventListener("change", () => {
    state.picker.year = Number(els.year.value)
    renderPicker()
  })
  els.gmonth.addEventListener("change", jumpToGregorian)
  els.gyear.addEventListener("change", jumpToGregorian)
  els.noYear.addEventListener("change", () => {
    els.modal.classList.toggle("is-noyear", els.noYear.checked)
  })
  els.clear.addEventListener("click", () => commitPicker(null))
}

/* ---------- form ---------- */

function setTribe(value) {
  state.tribe = value
  els.tribe.querySelectorAll(".det-chip").forEach((chip) => {
    const active = chip.dataset.tribe === value
    chip.classList.toggle("is-active", active)
    chip.setAttribute("aria-pressed", active ? "true" : "false")
  })
}

function nameKey() {
  return `${els.last.value.trim()}|${els.first.value.trim()}`
}

function normalizedNameKey() {
  return `${normName(els.last.value)}|${normName(els.first.value)}`
}

/* The public index contains names only. Details still come from lookup after a choice. */
const NAMES_CACHE_KEY = "golombMemberNamesV1"
const NAMES_STALE_MS = 60 * 60 * 1000

function readNamesCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(NAMES_CACHE_KEY) || "null")
    if (!cached || !Array.isArray(cached.names)) return
    state.names = cached.names
    state.namesLoadedAt = Number(cached.at) || 0
  } catch {
    // Private browsing or a full cache should not stop the form working.
  }
}

async function loadNames({ force = false } = {}) {
  if (!force && state.namesLoadedAt && Date.now() - state.namesLoadedAt < NAMES_STALE_MS) return
  if (state.namesPromise) return state.namesPromise
  state.namesPromise = post({ action: "names" })
    .then((response) => {
      if (!response.ok || !Array.isArray(response.names)) throw new Error("names")
      state.names = response.names
      state.namesLoadedAt = Date.now()
      try {
        localStorage.setItem(NAMES_CACHE_KEY, JSON.stringify({ at: state.namesLoadedAt, names: state.names }))
      } catch {
        // The live index still works without localStorage.
      }
    })
    .catch(() => {
      // A cached index remains usable offline; lookup will still try the server.
    })
    .finally(() => {
      state.namesPromise = null
    })
  return state.namesPromise
}

/* Same spelling-tolerant matching as the server, ported for instant suggestions. */
function normName(value) {
  return String(value || "")
    .replace(/[֑-ׇ]/g, "")
    .replace(/[׳'"״`’‘“”.,\-–()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function editDistance(a, b) {
  if (a === b) return 0
  if (!a.length || !b.length) return Math.max(a.length, b.length)
  let previous = []
  for (let j = 0; j <= b.length; j += 1) previous.push(j)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current.push(Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    }
    previous = current
  }
  return previous[b.length]
}

function skeleton(value) {
  const finals = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" }
  const similar = { "ע": "א", "ט": "ת", "ק": "כ" }
  return String(value)
    .split(" ")
    .map((word) =>
      word
        .split("")
        .map((letter) => finals[letter] || similar[letter] || letter)
        .filter((letter, i) => i === 0 || (letter !== "י" && letter !== "ו"))
        .join(""),
    )
    .join(" ")
}

function nameScore(want, have) {
  if (!want || !have) return 0
  if (want === have) return 3
  if (want.indexOf(have + " ") === 0 || have.indexOf(want + " ") === 0) return 3
  const shortest = Math.min(want.length, have.length)
  const distance = editDistance(want, have)
  if (shortest >= 3 && distance <= 1) return 2
  const wantKey = skeleton(want)
  const haveKey = skeleton(have)
  if (shortest >= 3 && wantKey === haveKey) return 2
  if (shortest >= 4 && editDistance(wantKey, haveKey) <= 1) return 1
  if (shortest >= 5 && distance <= 2) return 1
  return 0
}

function pairScore(wantLast, wantFirst, person) {
  const haveLast = normName(person.last)
  const haveFirst = normName(person.first)
  const straight = nameScore(wantLast, haveLast) && nameScore(wantFirst, haveFirst)
  const straightScore = straight ? nameScore(wantLast, haveLast) + nameScore(wantFirst, haveFirst) : 0
  const swappedScore = nameScore(wantLast, haveFirst) && nameScore(wantFirst, haveLast)
    ? nameScore(wantLast, haveFirst) + nameScore(wantFirst, haveLast) - 0.5
    : 0
  let score = Math.max(straightScore, swappedScore)
  if (!score) {
    const prefix = (want, have) => (want.length >= 2 && have.indexOf(want) === 0 ? 1 : 0)
    score = Math.max(
      prefix(wantLast, haveLast) && prefix(wantFirst, haveFirst) ? 2 : 0,
      prefix(wantLast, haveFirst) && prefix(wantFirst, haveLast) ? 1.5 : 0,
    )
  }
  return score
}

function strictExact(person, last = els.last.value, first = els.first.value) {
  return normName(person.last) === normName(last) && normName(person.first) === normName(first)
}

/* How well one typed field fits one stored field. 0 = no fit, null = nothing typed.
   The start of any word counts, so "שי" finds "שי ישעיהו" and "ישע" finds it too. */
function fieldScore(want, have) {
  if (!want) return null
  if (!have) return 0
  const full = nameScore(want, have)
  if (full) return full
  if (want.length < 2) return 0
  const words = have.split(" ")
  if (have.indexOf(want) === 0 || words.some((word) => word.indexOf(want) === 0)) return 1.5
  if (want.length >= 3 && words.some((word) => nameScore(want, word))) return 1
  return 0
}

/* Suggestions from the cached names. One filled field is enough, and a person is offered
   even when only one of the two names fits. Both names fitting ranks highest. */
function localMatches() {
  const last = normName(els.last.value)
  const first = normName(els.first.value)
  if (!last && !first) return []
  const typed = [last, first].filter(Boolean)
  if (typed.every((value) => value.length < 2)) return []
  const order = (wantLast, wantFirst, person) => {
    const a = fieldScore(wantLast, normName(person.last))
    const b = fieldScore(wantFirst, normName(person.first))
    const hits = [a, b].filter((value) => value)
    if (!hits.length) return 0
    const both = a !== null && b !== null && a > 0 && b > 0
    return hits.reduce((sum, value) => sum + value, 0) + (both ? 3 : 0)
  }
  return state.names
    .map((person) => {
      const straight = order(last, first, person)
      const swapped = order(first, last, person)
      return { ...person, score: Math.max(straight, swapped ? swapped - 0.5 : 0) }
    })
    .filter((person) => person.score > 0)
    .sort((a, b) => b.score - a.score || `${a.last} ${a.first}`.localeCompare(`${b.last} ${b.first}`, "he"))
    .slice(0, 6)
}

function scheduleLookup() {
  clearTimeout(state.lookupTimer)
  state.lookupTimer = setTimeout(runLookup, 250)
  loadNames()
}

function showLocalMatches() {
  if (state.chosenRef > 0 || state.dismissed.has(nameKey())) return false
  const matches = localMatches()
  if (!matches.length) return false
  showMatches(matches, { local: true })
  return true
}

async function runLookup() {
  const last = els.last.value.trim()
  const first = els.first.value.trim()
  if (!last || !first) {
    // One field only: the instant suggestions are all we show, the server needs both names.
    if (!showLocalMatches()) els.match.hidden = true
    return
  }
  if (state.dismissed.has(nameKey())) {
    state.chosenRef = 0
    return
  }
  if (state.chosenRef > 0) return
  const token = (state.lookupToken += 1)
  if (!showLocalMatches()) {
    els.match.innerHTML = '<strong class="det-checking">בודקים אם אתם כבר ברשימה...</strong>'
    els.match.hidden = false
  }
  try {
    const response = await post({ action: "lookup", last, first })
    if (token !== state.lookupToken) return
    if (!response.ok) throw new Error("lookup")
    const exact = (response.matches || []).filter((person) => strictExact(person, last, first))
    if (exact.length === 1) acceptMatch(exact[0], { automatic: true })
    else if (response.matches && response.matches.length) showMatches(response.matches)
    else if (localMatches().length) {
      // Keep the instant cards mounted. Replacing them between mousedown and mouseup loses the click.
      if (!els.match.querySelector(".det-candidate")) showLocalMatches()
    } else {
      els.match.innerHTML = '<strong class="det-checking">לא מצאנו שם דומה ברשימה, ממשיכים כחדשים.</strong>'
      state.chosenRef = 0
    }
  } catch {
    if (token === state.lookupToken && !localMatches().length) els.match.hidden = true
  }
}

function describe(person) {
  const bits = []
  if (person.father) bits.push(`אבא: ${person.father}`)
  if (person.mother) bits.push(`אמא: ${person.mother}`)
  if (person.wife) bits.push(`אשה: ${person.wife}`)
  return bits.join(" · ") || "יש לנו רק את השם"
}

function showMatches(matches, { local = false } = {}) {
  const exactOnly = matches.length === 1 && (local ? strictExact(matches[0]) : matches[0].exact)
  els.match.innerHTML = ""
  const heading = document.createElement("strong")
  heading.textContent = local
    ? matches.length === 1
      ? "מצאנו שם אפשרי. בוחרים אותו כדי לטעון את הפרטים:"
      : "יש כמה שמות אפשריים. בוחרים אתכם:"
    : exactOnly
      ? "מצאנו אתכם ברשימה. זה אתם?"
      : "זיהינו שם דומה ברשימה. אחד מהם הוא אתם?"
  els.match.append(heading)

  const list = document.createElement("div")
  list.className = "det-candidates"
  matches.forEach((person) => {
    const card = document.createElement("button")
    card.type = "button"
    card.className = "det-candidate"
    const name = document.createElement("b")
    name.textContent = `${person.first} ${person.last}`
    const details = document.createElement("span")
    details.textContent = local ? "הפרטים הידועים ייטענו אחרי הבחירה" : describe(person)
    const action = document.createElement("em")
    action.textContent = local ? "זה אני" : "זה אני, למלא את הפרטים"
    card.append(name, details, action)
    card.addEventListener("click", () => (local ? chooseName(person) : acceptMatch(person)))
    list.append(card)
  })
  const none = document.createElement("button")
  none.type = "button"
  none.className = "det-secondary"
  none.textContent = exactOnly ? "לא, זה לא אני" : "אף אחד מהם, אני חדש/ה ברשימה"
  none.addEventListener("click", () => {
    state.dismissed.add(nameKey())
    state.chosenRef = 0
    els.match.hidden = true
  })
  els.match.append(list, none)
  els.match.hidden = false
}

async function chooseName(person) {
  const token = (state.lookupToken += 1)
  els.match.innerHTML = '<strong class="det-checking">טוענים את הפרטים הידועים...</strong>'
  try {
    const response = await post({ action: "lookup", last: person.last, first: person.first })
    if (token !== state.lookupToken) return
    const selected = (response.matches || []).find((item) => item.ref === person.ref)
    if (selected) acceptMatch(selected)
    else if (response.matches && response.matches.length) showMatches(response.matches)
    else acceptMatch(person, { partial: true })
  } catch {
    if (token === state.lookupToken) acceptMatch(person, { partial: true })
  }
}

function clearFilledDetails() {
  setTribe("")
  els.father.value = ""
  els.mother.value = ""
  els.wife.value = ""
  state.birth = null
  state.barParsha = ""
  state.barBook = ""
  state.barEditing = false
  state.yahrzeits = []
  state.loaded = null
  state.matched = null
  els.phoneKnown.hidden = true
  renderDate("birth")
  renderParsha()
  renderYahrzeits()
}

function undoMatch() {
  clearFilledDetails()
  state.dismissed.add(nameKey())
  state.chosenRef = 0
  els.match.hidden = true
  els.last.focus()
}

function acceptMatch(person, { automatic = false, partial = false } = {}) {
  state.chosenRef = person.ref || 0
  setTribe(person.tribe === "כהן" || person.tribe === "לוי" ? person.tribe : "")
  els.last.value = person.last
  els.first.value = person.first
  els.father.value = person.father || ""
  els.mother.value = person.mother || ""
  els.wife.value = person.wife || ""
  els.phoneKnown.hidden = !person.hasPhone
  state.birth = person.birth || null
  state.barParsha = person.barParsha || ""
  state.barBook = ""
  state.barEditing = false
  state.yahrzeits = (person.yahrzeits || []).map((item) => ({
    who: item.who || "",
    date: { y: item.y || 0, m: item.m, d: item.d },
  }))
  // What the list already holds, so a field the person empties is sent as a deliberate deletion.
  // A partial match (details failed to load) knows nothing, so it can never delete anything.
  state.loaded = partial
    ? null
    : {
        tribe: person.tribe === "כהן" || person.tribe === "לוי" ? person.tribe : "",
        father: person.father || "",
        mother: person.mother || "",
        wife: person.wife || "",
        birth: Boolean(person.birth),
        barParsha: person.barParsha || "",
      }
  state.matched = normalizedNameKey()
  renderDate("birth")
  renderParsha()
  renderYahrzeits()
  state.dismissed.add(nameKey())
  els.match.innerHTML = ""
  const note = document.createElement("strong")
  note.textContent = partial
    ? "לא הצלחנו לטעון את יתר הפרטים. אפשר להשלים אותם כאן ולשלוח."
    : automatic
      ? "מצאנו אותך ומילאנו את מה שכבר ידוע. נשאר להשלים את מה שחסר ולשלוח."
      : "מעולה, מילאנו את מה שכבר ידוע. נשאר להשלים את מה שחסר ולשלוח."
  const undo = document.createElement("button")
  undo.type = "button"
  undo.className = "det-link"
  undo.textContent = "לא אתה? ניקוי המילוי"
  undo.addEventListener("click", undoMatch)
  els.match.append(note, undo)
  els.match.hidden = false
  const firstEmpty = [els.father, els.mother, els.wife].find((input) => !input.value)
  if (!automatic && firstEmpty) firstEmpty.focus()
}

async function post(payload) {
  const response = await fetch(EXEC_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

function showError(message) {
  els.error.textContent = message
  els.error.hidden = !message
}

function resetForm() {
  els.form.reset()
  setTribe("")
  state.birth = null
  state.barParsha = ""
  state.barBook = ""
  state.barEditing = false
  state.yahrzeits = []
  state.loaded = null
  state.chosenRef = undefined
  state.matched = null
  state.dismissed.clear()
  els.phoneKnown.hidden = true
  els.match.hidden = true
  els.match.innerHTML = ""
  renderDate("birth")
  renderParsha()
  renderYahrzeits()
  showError("")
}

async function submitForm(event) {
  event.preventDefault()
  showError("")
  const last = els.last.value.trim()
  const first = els.first.value.trim()
  if (!last || !first) {
    showError("חסרים שם משפחה או שם פרטי.")
    ;(last ? els.first : els.last).focus()
    return
  }
  const phone = els.phone.value.trim()
  if (phone && phone.replace(/\D/g, "").length < 7) {
    showError("מספר הטלפון קצר מדי. כותבים מספר מלא, או משאירים ריק.")
    els.phone.focus()
    return
  }
  const loaded = state.chosenRef > 0 ? state.loaded : null
  const clear = []
  if (loaded) {
    if (loaded.tribe && !state.tribe) clear.push("tribe")
    if (loaded.father && !els.father.value.trim()) clear.push("father")
    if (loaded.mother && !els.mother.value.trim()) clear.push("mother")
    if (loaded.wife && !els.wife.value.trim()) clear.push("wife")
    if (loaded.birth && !state.birth) clear.push("birth")
    if (loaded.barParsha && !state.barParsha) clear.push("barParsha")
  }
  const payload = {
    action: "submit",
    clear,
    replaceYahrzeits: Boolean(loaded),
    tribe: state.tribe || "ישראל",
    last,
    first,
    father: els.father.value,
    mother: els.mother.value,
    wife: els.wife.value,
    phone,
    match: state.chosenRef === undefined ? null : state.chosenRef,
    birth: state.birth && { ...state.birth, text: dateText(state.birth) },
    barParsha: state.barParsha,
    yahrzeits: state.yahrzeits
      .filter((item) => item.date)
      .map((item) => ({ who: item.who, date: { ...item.date, text: dateText(item.date) } })),
    website: els.website.value,
  }
  els.submit.disabled = true
  els.submit.textContent = "שולח..."
  try {
    const response = await post(payload)
    if (!response.ok) throw new Error(response.error || "server")
    els.doneText.textContent =
      response.known && response.changed
        ? `${first} ${last}, הפרטים עודכנו. אם משהו ישתנה, אפשר למלא שוב.`
        : response.known
          ? `${first} ${last}, הפרטים כבר היו מעודכנים. לא היה מה לשנות.`
          : `${first} ${last}, קיבלנו את הפרטים. אם משהו ישתנה, אפשר למלא שוב.`
    els.wrap.hidden = true
    els.done.hidden = false
    state.namesLoadedAt = 0
    loadNames({ force: true })
    window.scrollTo({ top: 0, behavior: "smooth" })
  } catch {
    showError("לא הצלחנו לשלוח כרגע. בדקו את החיבור ונסו שוב. הפרטים שמילאתם נשארו בטופס.")
  } finally {
    els.submit.disabled = false
    els.submit.textContent = "שליחה"
  }
}

function bindForm() {
  els.tribe.addEventListener("click", (event) => {
    const chip = event.target.closest(".det-chip")
    if (!chip) return
    setTribe(state.tribe === chip.dataset.tribe ? "" : chip.dataset.tribe)
  })
  ;[els.last, els.first].forEach((input) => {
    input.addEventListener("input", () => {
      state.lookupToken += 1
      els.match.hidden = true
      state.chosenRef = undefined
      if (state.matched && state.matched !== normalizedNameKey()) clearFilledDetails()
      showLocalMatches()
      scheduleLookup()
    })
  })
  els.addYahrzeit.addEventListener("click", () => {
    state.yahrzeits.push({ who: "", date: null })
    renderYahrzeits()
    els.yahrzeits.querySelector(".det-yz:last-child input")?.focus()
  })
  els.form.addEventListener("submit", submitForm)
  $("det-reset").addEventListener("click", () => {
    resetForm()
    els.last.focus()
    window.scrollTo({ top: 0, behavior: "smooth" })
  })
  els.again.addEventListener("click", () => {
    resetForm()
    els.done.hidden = true
    els.wrap.hidden = false
    els.last.focus()
  })
}

/* ---------- upcoming birthdays / yahrzeits: week, month and year views ---------- */

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]
const TRIBE_LABEL = { "כהן": "כהן", "לוי": "לוי", "": "ישראל" }
const KINDS = ["yahrzeit", "birth", "bar"]
const KIND_INFO = {
  yahrzeit: { plural: "יארצייטים", single: "יארצייט" },
  birth: { plural: "ימי הולדת", single: "יום הולדת" },
  bar: { plural: "בר מצווה", single: "בר מצווה" },
}
const ICONS = {
  yahrzeit:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8c2 2.3 3.2 4 3.2 5.5a3.2 3.2 0 0 1-6.4 0c0-1.5 1.2-3.2 3.2-5.5z" fill="#f59e0b"/><path d="M12 5c.9 1.1 1.5 2 1.5 2.6a1.5 1.5 0 0 1-3 0c0-.6.6-1.5 1.5-2.6z" fill="#fff3bf"/><rect x="8.8" y="11" width="6.4" height="10" rx="1.5" fill="#fffaf0" stroke="#d7b46a" stroke-width=".9"/><path d="M10.6 13.5v5" stroke="#f3e2b8" stroke-width="1.2" stroke-linecap="round"/><rect x="6.5" y="20" width="11" height="2.4" rx="1.2" fill="#a16207"/></svg>',
  birth:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4c.8 1 1.2 1.7 1.2 2.3a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.3 1.2-2.3z" fill="#f59e0b"/><rect x="11.4" y="6" width="1.2" height="3.4" rx=".6" fill="#b45309"/><rect x="4.5" y="9.4" width="15" height="5.2" rx="2.2" fill="#fbcfe8"/><path d="M4.5 12.6c1.2 1.5 2.5 1.5 3.7 0 1.2 1.5 2.5 1.5 3.8 0 1.2 1.5 2.5 1.5 3.8 0 1.2 1.5 2.4 1.5 3.7 0v-1h-15z" fill="#fff"/><rect x="3" y="14.4" width="18" height="6.6" rx="2.4" fill="#ec4899"/><path d="M3 17.6h18" stroke="#fbcfe8" stroke-width="1.1" stroke-dasharray="1.8 1.8"/></svg>',
  bar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.2" y="4.2" width="11.6" height="15.6" rx="1" fill="#fff7e0" stroke="#c28a2c" stroke-width=".9"/><rect x="3.2" y="2.8" width="3.6" height="18.4" rx="1.8" fill="#155c99"/><rect x="17.2" y="2.8" width="3.6" height="18.4" rx="1.8" fill="#155c99"/><path d="M9 9h6M9 12h6M9 15h4" stroke="#c28a2c" stroke-width="1.2" stroke-linecap="round"/></svg>',
}

const STALE_MS = 60000

const ev = {
  people: null,
  mode: "week",
  shabbat: 0,
  month: null,
  year: 0,
  parshas: {},
  parshaKeys: {},
  parshaRanges: [],
  parshaTried: new Set(),
  loading: false,
  loadedAt: 0,
  bound: false,
}
const evEl = {
  pane: $("det-pane-events"),
  formPane: $("det-pane-form"),
  view: viewEl,
  banner: $("ev-banner"),
  status: $("ev-status"),
  weekView: $("ev-week-view"),
  monthView: $("ev-month-view"),
  yearView: $("ev-year-view"),
  kicker: $("ev-kicker"),
  title: $("ev-title"),
  date: $("ev-date"),
  today: $("ev-today"),
  strip: $("ev-strip"),
  summary: $("ev-summary"),
  list: $("ev-list"),
  upcoming: $("ev-month"),
  mTitle: $("ev-m-title"),
  mSub: $("ev-m-sub"),
  mToday: $("ev-m-today"),
  mWeekdays: $("ev-m-weekdays"),
  mGrid: $("ev-m-grid"),
  mList: $("ev-m-list"),
  yTitle: $("ev-y-title"),
  ySub: $("ev-y-sub"),
  yToday: $("ev-y-today"),
  ySummary: $("ev-y-summary"),
  yGrid: $("ev-y-grid"),
  switchIcon: $("ev-switch-icon"),
  switchSub: $("ev-switch-sub"),
}

function node(tag, className, text) {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text != null) element.textContent = text
  return element
}

function iconNode(kind) {
  const holder = node("span", `ev-icon is-${kind}`)
  holder.innerHTML = ICONS[kind]
  return holder
}

function dayTime(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12)
}

function nextShabbatFrom(time) {
  return time + ((6 - new Date(time).getUTCDay() + 7) % 7) * DAY_MS
}

// An event on a weekday gets its aliyah on the Shabbat before it; an event on Shabbat, that Shabbat.
function aliyahShabbat(time) {
  return time - ((new Date(time).getUTCDay() + 1) % 7) * DAY_MS
}

function hebrewDateOf(time) {
  const parts = hebParts(time)
  const month = buildYear(parts.y).months.find((entry) => time >= entry.start && time < entry.start + entry.length * DAY_MS)
  return { d: parts.d, m: month ? month.name : "", y: parts.y }
}

function monthInYear(name, year) {
  const data = buildYear(year)
  const leap = data.months.length === 13
  let target = name
  if (leap && name === "אדר") target = "אדר ב׳"
  if (!leap && (name === "אדר א׳" || name === "אדר ב׳")) target = "אדר"
  return data.months.find((entry) => entry.name === target) || null
}

function occurrenceTime(date, year) {
  const month = monthInYear(date.m, year)
  if (!month) return null
  return month.start + (Math.min(date.d, month.length) - 1) * DAY_MS
}

// The Shabbat on which a bar mitzvah's portion is read, in every year inside the range.
function barShabbatot(person, start, end, found) {
  const key = PARSHA_KEY[person.barParsha]
  if (!key) return
  Object.keys(ev.parshaKeys).forEach((iso) => {
    const time = Date.parse(`${iso}T12:00:00Z`) // same noon-UTC convention as dayTime()
    if (time < start || time > end || !ev.parshaKeys[iso].includes(key)) return
    found.push({ time, kind: "bar", person, who: "", years: 0 })
  })
}

function rangeEvents(start, end) {
  if ((ev.people || []).some((person) => person.barParsha)) ensureParshas(start, end)
  const fromYear = hebParts(start).y
  const toYear = hebParts(end).y
  const found = []
  const consider = (person, kind, date, who) => {
    for (let year = fromYear; year <= toYear; year += 1) {
      if (date.y && year <= date.y) continue
      const time = occurrenceTime(date, year)
      if (time === null || time < start || time > end) continue
      found.push({ time, kind, person, who: who || "", years: date.y ? year - date.y : 0 })
    }
  }
  ;(ev.people || []).forEach((person) => {
    if (person.birth) consider(person, "birth", person.birth)
    if (person.barParsha) barShabbatot(person, start, end, found)
    person.yahrzeits.forEach((item) => consider(person, "yahrzeit", item, item.who))
  })
  const tribeRank = (person) => (person.tribe === "כהן" ? 0 : person.tribe === "לוי" ? 1 : 2)
  return found.sort(
    (a, b) =>
      a.time - b.time ||
      tribeRank(a.person) - tribeRank(b.person) ||
      `${a.person.last} ${a.person.first}`.localeCompare(`${b.person.last} ${b.person.first}`, "he"),
  )
}

// One Shabbat covers Shabbat itself and the six days after it.
function weekEvents(shabbat) {
  return rangeEvents(shabbat, shabbat + 6 * DAY_MS)
}

function eventLabel(item) {
  if (item.kind === "yahrzeit") return item.who ? `יארצייט של ${item.who}` : "יארצייט"
  if (item.kind === "birth") return item.years ? `יום הולדת ${item.years}` : "יום הולדת"
  return "פרשת בר מצווה"
}

function countKinds(events) {
  const counts = { yahrzeit: 0, birth: 0, bar: 0 }
  events.forEach((item) => (counts[item.kind] += 1))
  return counts
}

function totalOf(counts) {
  return counts.yahrzeit + counts.birth + counts.bar
}

function shabbatTitle(shabbat) {
  const name = ev.parshas[new Date(shabbat).toISOString().slice(0, 10)]
  return name ? `שבת ${name}` : "שבת"
}

function shortHebrew(time) {
  const parts = hebrewDateOf(time)
  return formatHebrewDate({ d: parts.d, m: parts.m, y: 0 })
}

function personKey(person) {
  return `${person.last}|${person.first}`
}

function kindChips(counts) {
  const chips = node("div", "ev-chips")
  KINDS.forEach((kind) => {
    if (!counts[kind]) return
    const chip = node("span", `ev-chip is-${kind}`)
    chip.append(iconNode(kind), node("span", "", `${counts[kind]} ${counts[kind] === 1 ? KIND_INFO[kind].single : KIND_INFO[kind].plural}`))
    chips.append(chip)
  })
  return chips
}

function tribeLine(events) {
  const people = new Map()
  events.forEach((item) => people.set(personKey(item.person), item.person))
  const tribes = { כהן: 0, לוי: 0, "": 0 }
  people.forEach((person) => (tribes[person.tribe] = (tribes[person.tribe] || 0) + 1))
  return { size: people.size, text: `כהנים ${tribes.כהן} · לוים ${tribes.לוי} · ישראלים ${tribes[""]}` }
}

/* a day-by-day list of events; used by the week and month views */
function renderGroups(target, events, { showAliyah }) {
  target.innerHTML = ""
  const byDay = new Map()
  events.forEach((item) => {
    if (!byDay.has(item.time)) byDay.set(item.time, [])
    byDay.get(item.time).push(item)
  })
  byDay.forEach((dayEvents, time) => {
    const group = node("section", "panel ev-group")
    group.id = `ev-day-${time}`
    const dow = new Date(time).getUTCDay()
    const head = node("header", "ev-group-head")
    head.append(node("b", "", dow === 6 ? "שבת" : `יום ${DAY_NAMES[dow]}`))
    head.append(node("span", "", `${shortHebrew(time)} · ${formatGregorian(time)}`))
    group.append(head)
    if (showAliyah && dow !== 6) {
      group.append(node("p", "ev-aliyah-note", `עולים לתורה ב${shabbatTitle(aliyahShabbat(time))} (${shortHebrew(aliyahShabbat(time))})`))
    }
    dayEvents.forEach((item) => {
      const row = node("div", `ev-row is-${item.kind}`)
      row.append(iconNode(item.kind))
      const body = node("div", "ev-row-body")
      body.append(node("b", "", `${item.person.first} ${item.person.last}`))
      body.append(node("span", "", eventLabel(item)))
      row.append(body)
      row.append(node("span", `ev-tribe${item.person.tribe ? ` is-${item.person.tribe === "כהן" ? "cohen" : "levi"}` : ""}`, TRIBE_LABEL[item.person.tribe] || "ישראל"))
      group.append(row)
    })
    target.append(group)
  })
}

function emptyCard(mark, title, text) {
  const card = node("div", "panel ev-empty")
  card.append(node("div", "ev-empty-mark", mark), node("h3", "", title), node("p", "", text))
  return card
}

function scrollToDay(time) {
  const target = document.getElementById(`ev-day-${time}`)
  if (target) target.scrollIntoView({ behavior: "smooth", block: "center" })
}

/* ---------- banner: the coming Shabbat, highlighted when somebody has something ---------- */

function renderBanner() {
  const first = nextShabbatFrom(dayTime(new Date()))
  const events = weekEvents(first)
  evEl.banner.hidden = !events.length
  evEl.banner.innerHTML = ""
  if (!events.length) return
  const counts = countKinds(events)
  const line = tribeLine(events)
  const glow = node("span", "ev-banner-glow")
  glow.innerHTML = ICONS.yahrzeit
  const body = node("span", "ev-banner-body")
  body.append(node("small", "", `${shabbatTitle(first)} · ${shortHebrew(first)}`))
  body.append(node("b", "", line.size === 1 ? "מישהו עולה לתורה בשבת הקרובה" : `${line.size} עולים לתורה בשבת הקרובה`))
  const names = []
  const seen = new Set()
  events.forEach((item) => {
    if (seen.has(personKey(item.person))) return
    seen.add(personKey(item.person))
    names.push(`${item.person.first} ${item.person.last}`)
  })
  body.append(node("span", "ev-banner-names", names.length > 4 ? `${names.slice(0, 4).join(" · ")} ועוד ${names.length - 4}` : names.join(" · ")))
  const chips = kindChips(counts)
  body.append(chips)
  evEl.banner.append(glow, body, node("span", "ev-banner-go", "‹"))
}

/* ---------- week view ---------- */

function renderWeek() {
  const today = dayTime(new Date())
  const firstShabbat = nextShabbatFrom(today)
  const weeks = Math.round((ev.shabbat - firstShabbat) / (7 * DAY_MS))
  const events = weekEvents(ev.shabbat)
  const hebrew = hebrewDateOf(ev.shabbat)

  evEl.kicker.textContent =
    weeks === 0 ? "השבת הקרובה" : weeks === 1 ? "השבת שאחריה" : weeks === -1 ? "השבת שעברה" : weeks > 1 ? `בעוד ${weeks} שבתות` : `לפני ${-weeks} שבתות`
  evEl.kicker.classList.toggle("is-now", weeks === 0 && events.length > 0)
  evEl.title.textContent = shabbatTitle(ev.shabbat)
  evEl.date.textContent = `${formatHebrewDate(hebrew)} · ${formatGregorian(ev.shabbat)}`
  evEl.today.hidden = weeks === 0

  evEl.strip.innerHTML = ""
  for (let i = 0; i < 7; i += 1) {
    const time = ev.shabbat + i * DAY_MS
    const dayEvents = events.filter((item) => item.time === time)
    const parts = hebrewDateOf(time)
    const cell = node("a", "ev-day")
    cell.href = `#ev-day-${time}`
    if (dayEvents.length) cell.classList.add("has-events")
    if (i === 0) cell.classList.add("is-shabbat")
    if (time === today) cell.classList.add("is-today")
    cell.append(node("span", "ev-day-name", i === 0 ? "שבת" : WEEKDAYS[(6 + i) % 7]))
    cell.append(node("b", "ev-day-heb", gematria(parts.d)))
    const greg = new Date(time)
    cell.append(node("small", "ev-day-greg", `${greg.getUTCDate()}.${greg.getUTCMonth() + 1}`))
    const dots = node("span", "ev-day-dots")
    KINDS.forEach((kind) => {
      if (dayEvents.some((item) => item.kind === kind)) dots.append(iconNode(kind))
    })
    cell.append(dots)
    cell.addEventListener("click", (event) => {
      event.preventDefault()
      scrollToDay(time)
    })
    evEl.strip.append(cell)
  }

  evEl.summary.innerHTML = ""
  if (events.length) {
    const line = tribeLine(events)
    evEl.summary.append(node("p", "ev-summary-lead", line.size === 1 ? "עולה לתורה בשבת הזו" : `${line.size} עולים לתורה בשבת הזו`))
    evEl.summary.append(kindChips(countKinds(events)))
    evEl.summary.append(node("p", "ev-tribes", line.text))
  }

  evEl.list.innerHTML = ""
  if (!ev.people.length) {
    evEl.list.append(emptyCard("🗓️", "עדיין אין תאריכים ברשימה", "ברגע שמשפחות ימלאו תאריכי יום הולדת ויארצייט בטופס, הם יופיעו כאן."))
  } else if (!events.length) {
    evEl.list.append(emptyCard("🌿", "אין אירועים בשבוע הזה", "אפשר לדפדף לשבת הבאה, או לעבור לתצוגת חודש או שנה."))
  } else renderGroups(evEl.list, events, { showAliyah: false })

  evEl.upcoming.innerHTML = ""
  for (let k = 0; k < 6; k += 1) {
    const shabbat = firstShabbat + k * 7 * DAY_MS
    const weekCounts = countKinds(weekEvents(shabbat))
    const total = totalOf(weekCounts)
    const button = node("button", `ev-week${shabbat === ev.shabbat ? " is-current" : ""}${total ? " has-events" : ""}`)
    button.type = "button"
    const label = node("span", "ev-week-label")
    label.append(node("b", "", shabbatTitle(shabbat)), node("small", "", `${shortHebrew(shabbat)} · ${formatGregorian(shabbat)}`))
    button.append(label)
    const marks = node("span", "ev-week-marks")
    if (total) {
      KINDS.forEach((kind) => {
        if (!weekCounts[kind]) return
        const mark = node("span", `ev-mark is-${kind}`)
        mark.append(iconNode(kind), node("b", "", String(weekCounts[kind])))
        marks.append(mark)
      })
    } else marks.append(node("small", "", "שקט"))
    button.append(marks)
    button.addEventListener("click", () => {
      ev.shabbat = shabbat
      renderEvents()
      window.scrollTo({ top: 0, behavior: "smooth" })
    })
    evEl.upcoming.append(button)
  }
}

/* ---------- month view (a Hebrew month, each cell also shows the Gregorian day) ---------- */

function currentMonthRef() {
  const now = hebrewDateOf(dayTime(new Date()))
  const index = buildYear(now.y).months.findIndex((entry) => entry.name === now.m)
  return { year: now.y, index: Math.max(0, index) }
}

function renderMonth() {
  const today = dayTime(new Date())
  const { year, index } = ev.month
  const month = buildYear(year).months[index]
  const end = month.start + (month.length - 1) * DAY_MS
  const events = rangeEvents(month.start, end)
  const now = currentMonthRef()

  evEl.mTitle.textContent = `${month.name} ${gematria(year)}`
  const first = new Date(month.start)
  const last = new Date(end)
  evEl.mSub.textContent =
    first.getUTCMonth() === last.getUTCMonth()
      ? `${GREG_MONTHS[first.getUTCMonth()]} ${first.getUTCFullYear()}`
      : `${GREG_MONTHS[first.getUTCMonth()]} - ${GREG_MONTHS[last.getUTCMonth()]} ${last.getUTCFullYear()}`
  evEl.mToday.hidden = now.year === year && now.index === index

  evEl.mWeekdays.innerHTML = WEEKDAYS.map((day, i) => `<span${i === 6 ? ' class="is-shabbat"' : ""}>${i === 6 ? "שבת" : day}</span>`).join("")
  evEl.mGrid.innerHTML = ""
  for (let blank = 0; blank < month.weekday; blank += 1) evEl.mGrid.append(node("span", "ev-cell is-blank"))
  for (let day = 1; day <= month.length; day += 1) {
    const time = month.start + (day - 1) * DAY_MS
    const dayEvents = events.filter((item) => item.time === time)
    const dow = new Date(time).getUTCDay()
    const cell = node(dayEvents.length ? "button" : "span", "ev-cell")
    if (dayEvents.length) cell.type = "button"
    if (dayEvents.length) cell.classList.add("has-events")
    if (dow === 6) cell.classList.add("is-shabbat")
    if (time === today) cell.classList.add("is-today")
    cell.append(node("b", "ev-cell-heb", gematria(day)))
    const greg = new Date(time)
    cell.append(node("small", "ev-cell-greg", greg.getUTCDate() === 1 ? `1.${greg.getUTCMonth() + 1}` : String(greg.getUTCDate())))
    const dots = node("span", "ev-day-dots")
    KINDS.forEach((kind) => {
      if (dayEvents.some((item) => item.kind === kind)) dots.append(iconNode(kind))
    })
    cell.append(dots)
    if (dow === 6 && weekEvents(time).length) {
      cell.classList.add("has-aliyah")
      cell.append(node("span", "ev-star", "✦"))
    }
    if (dayEvents.length) cell.addEventListener("click", () => scrollToDay(time))
    evEl.mGrid.append(cell)
  }

  if (!ev.people.length) {
    evEl.mList.innerHTML = ""
    evEl.mList.append(emptyCard("🗓️", "עדיין אין תאריכים ברשימה", "ברגע שמשפחות ימלאו תאריכים בטופס, הם יופיעו כאן."))
  } else if (!events.length) {
    evEl.mList.innerHTML = ""
    evEl.mList.append(emptyCard("🌿", "אין אירועים בחודש הזה", "אפשר לדפדף לחודש אחר."))
  } else renderGroups(evEl.mList, events, { showAliyah: true })
}

function stepEvMonth(direction) {
  let { year, index } = ev.month
  index += direction
  if (index < 0) {
    year -= 1
    index = buildYear(year).months.length - 1
  } else if (index >= buildYear(year).months.length) {
    year += 1
    index = 0
  }
  ev.month = { year, index }
  renderEvents()
}

/* ---------- year view ---------- */

function renderYear() {
  const data = buildYear(ev.year)
  const start = data.months[0].start
  const lastMonth = data.months[data.months.length - 1]
  const end = lastMonth.start + (lastMonth.length - 1) * DAY_MS
  const events = rangeEvents(start, end)
  const nowYear = hebParts(dayTime(new Date())).y
  const nowMonth = currentMonthRef()

  evEl.yTitle.textContent = `שנת ${gematria(ev.year)}`
  evEl.ySub.textContent = `${new Date(start).getUTCFullYear()} - ${new Date(end).getUTCFullYear()}${data.months.length === 13 ? " · שנה מעוברת" : ""}`
  evEl.yToday.hidden = nowYear === ev.year

  evEl.ySummary.innerHTML = ""
  if (events.length) {
    const line = tribeLine(events)
    evEl.ySummary.append(node("p", "ev-summary-lead", `${events.length} אירועים בשנה הזו · ${line.size} אנשים`))
    evEl.ySummary.append(kindChips(countKinds(events)))
  } else if (ev.people.length) evEl.ySummary.append(node("p", "ev-tribes", "אין אירועים בשנה הזו"))
  else evEl.ySummary.append(node("p", "ev-tribes", "עדיין אין תאריכים ברשימה. הם יופיעו כאן אחרי שימלאו את הטופס."))

  evEl.yGrid.innerHTML = ""
  data.months.forEach((month, i) => {
    const monthEnd = month.start + (month.length - 1) * DAY_MS
    const inMonth = events.filter((item) => item.time >= month.start && item.time <= monthEnd)
    const counts = countKinds(inMonth)
    const total = totalOf(counts)
    const card = node("button", `ev-ymonth${total ? " has-events" : ""}${nowYear === ev.year && nowMonth.index === i ? " is-now" : ""}`)
    card.type = "button"
    const first = new Date(month.start)
    const last = new Date(monthEnd)
    card.append(node("b", "ev-ymonth-name", month.name))
    card.append(
      node(
        "small",
        "",
        first.getUTCMonth() === last.getUTCMonth()
          ? GREG_MONTHS[first.getUTCMonth()]
          : `${GREG_MONTHS[first.getUTCMonth()]} - ${GREG_MONTHS[last.getUTCMonth()]}`,
      ),
    )
    const marks = node("span", "ev-week-marks")
    if (total) {
      KINDS.forEach((kind) => {
        if (!counts[kind]) return
        const mark = node("span", `ev-mark is-${kind}`)
        mark.append(iconNode(kind), node("b", "", String(counts[kind])))
        marks.append(mark)
      })
    } else marks.append(node("small", "ev-quiet", "שקט"))
    card.append(marks)
    card.addEventListener("click", () => {
      ev.month = { year: ev.year, index: i }
      setMode("month")
    })
    evEl.yGrid.append(card)
  })
}

/* ---------- plumbing ---------- */

function renderEvents() {
  if (!ev.people) return
  renderBanner()
  const coming = weekEvents(nextShabbatFrom(dayTime(new Date())))
  const comingTotal = coming.length
  evEl.switchSub.textContent = comingTotal
    ? `בשבת הקרובה: ${comingTotal} ${comingTotal === 1 ? "אירוע" : "אירועים"}`
    : "אין אירועים בשבת הקרובה"
  evEl.switchIcon.parentElement.classList.toggle("has-events", comingTotal > 0)
  if (ev.mode === "week") renderWeek()
  else if (ev.mode === "month") renderMonth()
  else renderYear()
}

function setMode(mode) {
  ev.mode = mode
  evEl.weekView.hidden = mode !== "week"
  evEl.monthView.hidden = mode !== "month"
  evEl.yearView.hidden = mode !== "year"
  document.querySelectorAll(".ev-mode").forEach((button) => {
    const active = button.dataset.mode === mode
    button.classList.toggle("is-active", active)
    button.setAttribute("aria-selected", String(active))
  })
  renderEvents()
}

// Weekly Torah portions from hebcal (Israel schedule), kept for the dates we have already asked about.
async function ensureParshas(start, end) {
  if (ev.parshaRanges.some((range) => range.from <= start && range.to >= end)) return
  const from = start - 21 * DAY_MS
  const to = end + 21 * DAY_MS
  const iso = (time) => new Date(time).toISOString().slice(0, 10)
  const tryKey = `${iso(from)}|${iso(to)}`
  if (ev.parshaTried.has(tryKey)) return
  ev.parshaTried.add(tryKey)
  try {
    const response = await fetch(`https://www.hebcal.com/hebcal?v=1&cfg=json&s=on&i=on&start=${iso(from)}&end=${iso(to)}`)
    const data = await response.json()
    ;(data.items || []).forEach((item) => {
      if (item.category !== "parashat") return
      if (item.hebrew) ev.parshas[item.date] = item.hebrew.replace(/[֑-ׇ]/g, "")
      const title = String(item.title || "").replace(/^Parashat\s+/i, "").toLowerCase().replace(/[’']/g, "")
      ev.parshaKeys[item.date] = title === "lech-lecha" ? [title] : title.split("-")
    })
    ev.parshaRanges.push({ from, to })
    renderEvents()
    document.dispatchEvent(new CustomEvent("golomb-events-updated"))
  } catch {
    // names and bar mitzvah placement are decoration; the other dates stay correct without them
  }
}

function setStatus(message, retry) {
  evEl.status.hidden = !message
  evEl.status.textContent = message || ""
  if (retry) {
    const button = node("button", "det-link", "לנסות שוב")
    button.type = "button"
    button.addEventListener("click", () => loadEvents({ force: true }))
    evEl.status.append(" ", button)
  }
}

async function loadEvents({ force = false } = {}) {
  if (ev.loading) return
  if (!force && ev.people && Date.now() - ev.loadedAt < STALE_MS) return
  ev.loading = true
  if (!ev.people) setStatus("טוענים את הרשימה...")
  try {
    const response = await post({ action: "events" })
    if (!response.ok) throw new Error(response.error || "server")
    ev.people = response.people
    ev.loadedAt = Date.now()
    if (!ev.shabbat) ev.shabbat = nextShabbatFrom(dayTime(new Date()))
    if (!ev.month) ev.month = currentMonthRef()
    if (!ev.year) ev.year = hebParts(dayTime(new Date())).y
    setStatus("")
    renderEvents()
    ensureParshas(dayTime(new Date()), dayTime(new Date()) + 200 * DAY_MS)
  } catch {
    if (!ev.people) setStatus("לא הצלחנו לטעון את הרשימה כרגע.", true)
  } finally {
    ev.loading = false
  }
}

function showPane(name) {
  const events = name === "events"
  evEl.formPane.hidden = events
  evEl.pane.hidden = !events
  evEl.view.classList.toggle("is-wide", events)
  document.querySelectorAll(".det-switch-btn").forEach((button) => {
    const active = button.dataset.pane === name
    button.classList.toggle("is-active", active)
    button.setAttribute("aria-selected", String(active))
  })
  if (events) {
    loadEvents()
    if (ev.people) renderEvents()
  }
  window.scrollTo({ top: 0 })
}

function bindEvents() {
  if (ev.bound) return
  ev.bound = true
  evEl.switchIcon.innerHTML = ICONS.yahrzeit
  document.querySelectorAll(".det-switch-btn").forEach((button) => {
    button.addEventListener("click", () => showPane(button.dataset.pane))
  })
  document.querySelectorAll(".ev-mode").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.mode))
  })
  const stepWeek = (weeks) => {
    ev.shabbat += weeks * 7 * DAY_MS
    renderEvents()
  }
  $("ev-prev").addEventListener("click", () => stepWeek(-1))
  $("ev-next").addEventListener("click", () => stepWeek(1))
  evEl.today.addEventListener("click", () => {
    ev.shabbat = nextShabbatFrom(dayTime(new Date()))
    renderEvents()
  })
  $("ev-m-prev").addEventListener("click", () => stepEvMonth(-1))
  $("ev-m-next").addEventListener("click", () => stepEvMonth(1))
  evEl.mToday.addEventListener("click", () => {
    ev.month = currentMonthRef()
    renderEvents()
  })
  const stepYear = (years) => {
    ev.year += years
    renderEvents()
  }
  $("ev-y-prev").addEventListener("click", () => stepYear(-1))
  $("ev-y-next").addEventListener("click", () => stepYear(1))
  evEl.yToday.addEventListener("click", () => {
    ev.year = hebParts(dayTime(new Date())).y
    renderEvents()
  })
  evEl.banner.addEventListener("click", () => {
    ev.shabbat = nextShabbatFrom(dayTime(new Date()))
    setMode("week")
    window.scrollTo({ top: 0, behavior: "smooth" })
  })
  $("ev-refresh").addEventListener("click", () => loadEvents({ force: true }))
}

// Apps Script needs a few seconds to wake up. Wake it as soon as the tab opens, so the
// name lookup is quick by the time both names are typed.
let warmedUp = false
function warmUp() {
  if (warmedUp || viewEl.hidden) return
  warmedUp = true
  loadNames()
  post({ action: "ping" })
    .then(() => loadEvents())
    .catch(() => {
      warmedUp = false
    })
}

// A small read-only bridge for the gabbai's aliyot tab (aliyot.js): who has a yahrzeit, birthday or
// bar mitzvah portion in the week of a given Shabbat or holiday. Names, kind and years only.
const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
window.golombEvents = {
  async ready() {
    await loadEvents()
    for (let i = 0; i < 40 && ev.loading; i += 1) await sleepMs(150)
    return Boolean(ev.people)
  },
  week(iso) {
    if (!ev.people) return []
    const time = Date.parse(`${iso}T12:00:00Z`)
    if (Number.isNaN(time)) return []
    return weekEvents(aliyahShabbat(time)).map((item) => ({
      last: item.person.last,
      first: item.person.first,
      kind: item.kind,
      who: item.who || "",
      years: item.years || 0,
    }))
  },
}

if (viewEl && els.form) {
  init()
  bindEvents()
  warmUp()
  new MutationObserver(warmUp).observe(viewEl, { attributes: true, attributeFilter: ["hidden"] })
}
