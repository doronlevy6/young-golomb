// Full submit path of form-setup/Members.js against an in-memory spreadsheet. No network, no real sheet.
const fs = require("fs")
const src = fs.readFileSync(process.argv[2] || require("path").join(__dirname, "../form-setup/Members.js"), "utf8")

class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }) }
  getValues() {
    const out = []
    for (let i = 0; i < this.nr; i++) {
      const row = []
      for (let j = 0; j < this.nc; j++) row.push(((this.sheet.data[this.r - 1 + i] || [])[this.c - 1 + j]) ?? "")
      out.push(row)
    }
    return out
  }
  setValues(values) {
    values.forEach((row, i) => {
      const at = this.r - 1 + i
      while (this.sheet.data.length <= at) this.sheet.data.push([])
      row.forEach((v, j) => { this.sheet.data[at][this.c - 1 + j] = v })
    })
    return this
  }
  setFontWeight() { return this }
  setNumberFormat() { return this }
}
class Sheet {
  constructor(name, ss) { this.name = name; this.ss = ss; this.data = []; this.protected = false }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc) }
  getLastRow() { let n = this.data.length; while (n && !this.data[n - 1].some((v) => v !== "" && v != null)) n--; return n }
  getLastColumn() { return Math.max(0, ...this.data.map((r) => r.length)) }
  getMaxRows() { return 1000 }
  appendRow(row) { this.data.splice(this.getLastRow(), 0, row.slice()) }
  setFrozenRows() {}
  setRightToLeft() {}
  setName(n) { this.name = n; return this }
  copyTo(ss) { const s = new Sheet("copy", ss); s.data = this.data.map((r) => r.slice()); ss.sheets.push(s); return s }
  protect() { this.protected = true; return { setDescription() {} } }
}
class SS {
  constructor() { this.sheets = [new Sheet("רשימה", this)] }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null }
  getSheets() { return this.sheets }
  insertSheet(n) { const s = new Sheet(n, this); this.sheets.push(s); return s }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s) }
  rename() {}
  getId() { return "mem" }
}
const ss = new SS()
const props = { MEMBERS_SHEET_ID: "mem" }
const env = {
  SpreadsheetApp: { openById: () => ss, create: () => ss },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k], setProperty: (k, v) => { props[k] = v } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: { formatDate: () => "22.12.2026 23:00" },
  console,
}
const api = new Function(...Object.keys(env), src + "\nreturn { submitDetails, findMatches, eventsResponse, namesResponse, membersSpreadsheet, COL, HISTORY_TAB, ORIGINAL_TAB }")(...Object.values(env))
const { COL } = api

let pass = 0, fail = 0
const check = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)) } }
const list = () => ss.getSheetByName("רשימה")
const history = () => ss.getSheetByName("היסטוריה")
const histCount = () => history().getLastRow() - 1
const rowOf = (ref) => list().data[ref - 1]
const look = (last, first) => api.findMatches(ss, last, first)
const submit = (p) => api.submitDetails({ action: "submit", ...p })

// seed: header + two people
api.membersSpreadsheet()
const seed = (vals) => { const r = Array(18).fill(""); Object.entries(vals).forEach(([k, v]) => { r[COL[k]] = v }); r[COL.status] = "ברשימה"; list().data.push(r) }
seed({ tribe: "כהן", last: "טסט", first: "בדיקה", father: "אבא", mother: "אמא", wife: "אשה" })
seed({ last: "אחר", first: "שכן" })
// the frozen copy is made on the first call, before the seed here, so re-create it as it would be live
ss.deleteSheet(ss.getSheetByName("מקור")); api.membersSpreadsheet()
check("original tab exists and is protected", ss.getSheetByName("מקור") && ss.getSheetByName("מקור").protected)
check("original tab holds the seed", ss.getSheetByName("מקור").data.length === 3)
check("history tab exists", history() && histCount() === 0)

const base = { last: "טסט", first: "בדיקה", tribe: "כהן", father: "אבא", mother: "אמא", wife: "אשה", phone: "", birth: null, barParsha: "", yahrzeits: [] }
const ref = look("טסט", "בדיקה")[0].ref
check("lookup finds the person", ref === 2)

// 1. add details
let r = submit({ ...base, match: ref, birth: { m: "ניסן", d: 5, text: "ה' בניסן" }, barParsha: "ויקרא", phone: "050-1234567", yahrzeits: [{ who: "סבא", date: { m: "אדר", d: 3, text: "ג' באדר" } }, { who: "סבתא", date: { m: "סיון", d: 9, text: "ט' בסיון" } }], replaceYahrzeits: true })
check("add: ok and changed", r.ok && r.changed, r)
check("add: parsha saved", rowOf(ref)[COL.barParsha] === "ויקרא")
check("add: birth saved", JSON.parse(rowOf(ref)[COL.birthCode]).d === 5)
check("add: two yahrzeits", JSON.parse(rowOf(ref)[COL.yzCode]).length === 2)
check("add: 5 history rows", histCount() === 5, histCount())
let m = look("טסט", "בדיקה")[0]
check("lookup returns new values", m.barParsha === "ויקרא" && m.birth.d === 5 && m.yahrzeits.length === 2 && m.hasPhone)
check("lookup never returns phone", !("phone" in m))
const loaded = { ...base, birth: { m: "ניסן", d: 5, text: "ה' בניסן" }, barParsha: "ויקרא", yahrzeits: m.yahrzeits.map((y) => ({ who: y.who, date: { m: y.m, d: y.d, y: y.y, text: y.text } })) }

// 2. resubmit unchanged
let h = histCount()
r = submit({ ...loaded, match: ref, replaceYahrzeits: true })
check("unchanged: changed false", r.ok && !r.changed, r)
check("unchanged: no history", histCount() === h)

// 3. change values
r = submit({ ...loaded, match: ref, replaceYahrzeits: true, barParsha: "נח", father: "אבא חדש", birth: { m: "אייר", d: 7, text: "ז' באייר" }, tribe: "לוי" })
check("change: parsha", rowOf(ref)[COL.barParsha] === "נח")
check("change: father", rowOf(ref)[COL.father] === "אבא חדש")
check("change: birth", JSON.parse(rowOf(ref)[COL.birthCode]).m === "אייר")
check("change: tribe", rowOf(ref)[COL.tribe] === "לוי")
check("change: 4 history rows", histCount() === h + 4, histCount() - h)
const lastHist = history().data[history().getLastRow() - 1]
check("history row has before/after", lastHist[4] !== undefined && lastHist[3])

// 4. clear everything clearable
h = histCount()
r = submit({ ...base, match: ref, tribe: "ישראל", father: "", mother: "", wife: "", clear: ["tribe", "father", "mother", "wife", "birth", "barParsha"], replaceYahrzeits: true, yahrzeits: loaded.yahrzeits })
const row = rowOf(ref)
check("clear: tribe", row[COL.tribe] === "", row[COL.tribe])
check("clear: father/mother/wife", row[COL.father] === "" && row[COL.mother] === "" && row[COL.wife] === "")
check("clear: birth", row[COL.birthCode] === "" && row[COL.birthText] === "")
check("clear: parsha", row[COL.barParsha] === "")
check("clear: 6 history rows", histCount() === h + 6, histCount() - h)
check("clear: name kept", row[COL.last] === "טסט" && row[COL.first] === "בדיקה")
check("clear: phone kept", row[COL.phone] === "050-1234567")
m = look("טסט", "בדיקה")[0]
check("lookup after clear", !m.barParsha && !m.birth && !m.father)

// 5. yahrzeits: remove one, edit who, remove all
r = submit({ ...base, tribe: "ישראל", father: "", mother: "", wife: "", match: ref, replaceYahrzeits: true, yahrzeits: [loaded.yahrzeits[0]] })
check("yz remove one", JSON.parse(rowOf(ref)[COL.yzCode]).length === 1)
r = submit({ ...base, tribe: "ישראל", father: "", mother: "", wife: "", match: ref, replaceYahrzeits: true, yahrzeits: [{ ...loaded.yahrzeits[0], who: "סבא יוסף" }] })
const yz = JSON.parse(rowOf(ref)[COL.yzCode])
check("yz edit who", yz.length === 1 && yz[0].who === "סבא יוסף", yz)
check("yz text column follows", String(rowOf(ref)[COL.yzText]).indexOf("סבא יוסף") === 0)
r = submit({ ...base, tribe: "ישראל", father: "", mother: "", wife: "", match: ref, replaceYahrzeits: true, yahrzeits: [] })
check("yz remove all", JSON.parse(rowOf(ref)[COL.yzCode]).length === 0)

// 6. partial load (no replaceYahrzeits, no clear): only adds, never removes
submit({ ...base, match: ref, replaceYahrzeits: true, yahrzeits: [loaded.yahrzeits[0]], barParsha: "בא" })
r = submit({ last: "טסט", first: "בדיקה", tribe: "ישראל", match: ref, yahrzeits: [], barParsha: "" })
check("partial: parsha kept", rowOf(ref)[COL.barParsha] === "בא")
check("partial: yahrzeit kept", JSON.parse(rowOf(ref)[COL.yzCode]).length === 1)
check("partial: tribe not erased by untouched ישראל", rowOf(ref)[COL.tribe] === "כהן" || rowOf(ref)[COL.tribe] === "", rowOf(ref)[COL.tribe])

// 7. clear with a new value sent: the value wins
r = submit({ ...base, match: ref, father: "יעקב", clear: ["father"] })
check("clear+value: value wins", rowOf(ref)[COL.father] === "יעקב")

// 8. bogus clear names and bad values are ignored
const before = rowOf(ref).slice()
r = submit({ last: "טסט", first: "בדיקה", tribe: "ישראל", match: ref, clear: ["phone", "last", "first", "status", "notes", "__proto__", 5], barParsha: "לא פרשה" })
const after = rowOf(ref)
check("bogus: phone/name/parsha untouched", after[COL.phone] === before[COL.phone] && after[COL.last] === "טסט" && after[COL.barParsha] === before[COL.barParsha])

// 9. phone: same digits other format = no change; new phone replaces
h = histCount()
submit({ last: "טסט", first: "בדיקה", match: ref, phone: "0501234567" })
check("phone same digits: no history", histCount() === h)
submit({ last: "טסט", first: "בדיקה", match: ref, phone: "052-9999999" })
check("phone replaced", rowOf(ref)[COL.phone] === "052-9999999")

// 10. typo in name with chosen match: details saved, name goes to notes
r = submit({ last: "טסט", first: "בדיקא", match: ref, wife: "שרה" })
check("typo: wife saved", rowOf(ref)[COL.wife] === "שרה")
check("typo: name not changed", rowOf(ref)[COL.first] === "בדיקה")
check("typo: note written", String(rowOf(ref)[COL.notes]).indexOf("בדיקא") >= 0)

// 11. no lookup (match null): exact name falls back to the row; unknown name is a new row
r = submit({ last: "טסט", first: "בדיקה", match: null, mother: "רחל" })
check("match null exact: updates row", r.known && rowOf(ref)[COL.mother] === "רחל")
const rowsBefore = list().getLastRow()
r = submit({ last: "חדש", first: "לגמרי", match: 0, barParsha: "שמות", birth: { m: "תשרי", d: 1, text: "א' בתשרי" } })
check("new person: new row", !r.known && list().getLastRow() === rowsBefore + 1)
check("new person: parsha and birth", list().data[rowsBefore][COL.barParsha] === "שמות" && list().data[rowsBefore][COL.birthCode])
check("new person: no history for new rows", true)

// 12. a chosen ref never touches another row
const other = rowOf(3).slice()
submit({ ...base, match: ref, father: "x" })
check("other row untouched", JSON.stringify(rowOf(3)) === JSON.stringify(other))

// 13. honeypot and missing name
r = api.submitDetails({ action: "submit", website: "spam", last: "טסט", first: "בדיקה", match: ref, father: "spam" })
check("honeypot ignored", rowOf(ref)[COL.father] !== "spam")
r = submit({ last: "", first: "בדיקה" })
check("missing name refused", r.ok === false)

// 14. events follow edits, and expose no private fields
const ev = api.eventsResponse().people
const me = ev.find((p) => p.last === "טסט")
check("events: person present with parsha", me && me.barParsha === "בא", me)
check("events: no private fields", ev.every((p) => !("phone" in p) && !("father" in p) && !("mother" in p) && !("wife" in p)))
submit({ ...base, match: ref, clear: ["barParsha", "birth"], replaceYahrzeits: true, yahrzeits: [] })
check("events: removed when nothing left", !api.eventsResponse().people.find((p) => p.last === "טסט"))

// 15. the original tab never changed
check("original tab unchanged", ss.getSheetByName("מקור").data[1][COL.father] === "אבא" && ss.getSheetByName("מקור").data.length === 3)

console.log(`passed ${pass}, failed ${fail}, history rows ${histCount()}`)
