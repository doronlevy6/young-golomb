// Aliyot backend (form-setup/Aliyot.js + Members.js) against an in-memory spreadsheet. No network, no real sheet.
const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const dir = path.join(__dirname, "../form-setup")
const src = fs.readFileSync(path.join(dir, "Members.js"), "utf8") + "\n" + fs.readFileSync(path.join(dir, "Aliyot.js"), "utf8")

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
  deleteRow(n) { this.data.splice(n - 1, 1) }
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
const cache = {}
const env = {
  ContentService: { MimeType: { JSON: "json" }, createTextOutput: (text) => ({ setMimeType() { return { getContent: () => text } } }) },
  SpreadsheetApp: { openById: () => ss, create: () => ss },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v } }) },
  CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v }, remove: (k) => { delete cache[k] } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: {
    formatDate: () => "x",
    getUuid: () => crypto.randomUUID(),
    computeDigest: (_alg, text) => Array.from(crypto.createHash("sha256").update(text).digest()),
    base64Encode: (bytes) => Buffer.from(bytes).toString("base64"),
    DigestAlgorithm: { SHA_256: "SHA_256" },
  },
  console,
}
const codeSrc = fs.readFileSync(path.join(dir, "Code.js"), "utf8")
const jsonHelper = codeSrc.slice(codeSrc.indexOf("function textOutput"), codeSrc.indexOf("const CACHE_KEY"))
const api = new Function(...Object.keys(env), jsonHelper + "\n" + src + "\nreturn { doPost, COL, MASTER_HEADERS, membersSpreadsheet }")(...Object.values(env))
const { COL } = api
const call = (body) => JSON.parse(api.doPost({ postData: { contents: JSON.stringify(body) } }).getContent())

let pass = 0, fail = 0
const check = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)) } }

api.membersSpreadsheet()
const list = ss.getSheetByName("רשימה")
const seed = (vals) => { const r = Array(18).fill(""); Object.entries(vals).forEach(([k, v]) => { r[COL[k]] = v }); r[COL.status] = "ברשימה"; list.data.push(r) }
seed({ tribe: "כהן", last: "כהנא", first: "שי" })
seed({ tribe: "לוי", last: "לוי", first: "דוד" })
seed({ last: "ישראלי", first: "יוסי" })
const history = () => ss.getSheetByName("היסטוריה")
const sheet = () => ss.getSheetByName("עליות")
const set = (extra) => call({ action: "aliyot-set", code: "gabbai1", date: "2026-12-26", occ: "vayechi", title: "פרשת ויחי", slot: "1", ...extra })

// 1. before setup
check("status: not configured", call({ action: "aliyot-status" }).configured === false)
check("list before setup refused", call({ action: "aliyot-list", code: "x" }).error === "setup")
check("set before setup refused", set({ last: "כהנא", first: "שי", ref: 2 }).error === "setup")
check("no aliyot tab yet", sheet() === null)

// 2. setup
check("short code refused", call({ action: "aliyot-setup", code: "123" }).error === "short")
check("long code refused", call({ action: "aliyot-setup", code: "x".repeat(41) }).error === "short")
check("setup ok", call({ action: "aliyot-setup", code: "gabbai1" }).ok === true)
check("second setup refused", call({ action: "aliyot-setup", code: "other-code" }).error === "configured")
check("status: configured", call({ action: "aliyot-status" }).configured === true)
check("tab created with headers", sheet() && sheet().data[0][0] === "מפתח")
check("hash only in properties, not the code", !JSON.stringify(props).includes("gabbai1") && props.ALIYOT_CODE_HASH.length > 20)

// 3. wrong code, lockout, recovery
check("wrong code refused", call({ action: "aliyot-list", code: "nope" }).error === "code")
check("empty code refused", call({ action: "aliyot-list" }).error === "code")
check("wrong code cannot write", set({ code: "nope", last: "כהנא", first: "שי", ref: 2 }).error === "code")
check("nothing written by wrong code", sheet().getLastRow() === 1)
check("right code works after failures", call({ action: "aliyot-list", code: "gabbai1" }).ok === true)
for (let i = 0; i < 8; i++) call({ action: "aliyot-list", code: "bad" + i })
check("locked after repeated failures", call({ action: "aliyot-list", code: "gabbai1" }).error === "locked")
delete cache["aliyot-failures"] // the lock expires after ten minutes
check("unlocked again", call({ action: "aliyot-list", code: "gabbai1" }).ok === true)

// 4. write, read, replace, clear
let r = set({ last: "כהנא", first: "שי", ref: 2 })
check("set member", r.ok && r.ref === 2 && r.first === "שי", r)
let rows = call({ action: "aliyot-list", code: "gabbai1" }).rows
check("list returns the row", rows.length === 1 && rows[0][0] === "2026-12-26" && rows[0][1] === "vayechi" && rows[0][2] === "1" && rows[0][4] === "שי" && rows[0][5] === 2, rows)
check("date and slot stay text in the sheet", sheet().data[1][1] === "2026-12-26" && sheet().data[1][4] === "1")
r = set({ last: "כהנא", first: "שי", ref: 2 })
check("same again is unchanged", r.ok && r.unchanged)
check("still one row", sheet().getLastRow() === 2)
r = set({ last: "לוי", first: "דוד", ref: 3 })
rows = call({ action: "aliyot-list", code: "gabbai1" }).rows
check("replace keeps one row", rows.length === 1 && rows[0][4] === "דוד", rows)
check("history has both changes", history().getLastRow() === 3, history().data)
r = set({ last: "", first: "", ref: 0 })
check("clear removes the row", r.ok && r.cleared && sheet().getLastRow() === 1)
check("clear logged", history().getLastRow() === 4 && history().data[3][5] === "")
r = set({ last: "", first: "" })
check("clear of nothing is harmless", r.ok && !r.cleared)

// 5. identity comes from the sheet, not the client
r = set({ slot: "2", last: "מתחזה", first: "מישהו", ref: 4 })
rows = call({ action: "aliyot-list", code: "gabbai1" }).rows
check("name taken from the sheet row", rows[0][3] === "ישראלי" && rows[0][4] === "יוסי", rows)
r = set({ slot: "3", last: "", first: "אורח מהצד", ref: 0 })
rows = call({ action: "aliyot-list", code: "gabbai1" }).rows
check("guest keeps typed name, ref 0", rows.find((x) => x[2] === "3" && x[4] === "אורח מהצד" && x[5] === 0), rows)
r = set({ slot: "4", last: "כהנא", first: "שי", ref: 999 })
rows = call({ action: "aliyot-list", code: "gabbai1" }).rows
check("bad ref becomes a guest, never another member", rows.find((x) => x[2] === "4" && x[5] === 0), rows)
r = set({ slot: "5", last: "x", first: "y", ref: 1 })
check("header row ref 1 is refused as a member", call({ action: "aliyot-list", code: "gabbai1" }).rows.find((x) => x[2] === "5").slice(5)[0] === 0)

// 6. input validation
for (const bad of [{ date: "26-12-2026" }, { date: "2026-13-45" }, { date: "1999-01-01" }, { occ: "Vayechi" }, { occ: "a b" }, { occ: "x".repeat(61) }, { slot: "9" }, { slot: "0" }, { slot: "" }, { slot: "m" }]) {
  const before = sheet().getLastRow()
  r = set({ last: "כהנא", first: "שי", ref: 2, ...bad })
  check("rejected " + JSON.stringify(bad), r.error === "input" && sheet().getLastRow() === before, r)
}
check("maftir slot accepted", set({ slot: "M", last: "כהנא", first: "שי", ref: 2 }).ok)
check("eighth slot accepted", set({ slot: "8", last: "כהנא", first: "שי", ref: 2 }).ok)

// 7. several occasions on the same day do not collide
set({ slot: "1", last: "כהנא", first: "שי", ref: 2 })
set({ occ: "vayechi:mincha", slot: "1", last: "כהנא", first: "שי", ref: 2 })
rows = call({ action: "aliyot-list", code: "gabbai1" }).rows
check("same slot, two services, two rows", rows.filter((x) => x[2] === "1" && x[0] === "2026-12-26").length === 2, rows.length)

// 8. long text is cut, formula-looking names are kept as text
r = set({ slot: "6", last: "", first: "=HYPERLINK(\"http://x\")".repeat(10), ref: 0 })
check("long guest name cut to 120", sheet().data.find((row) => row[4] === "6")[6].length <= 120)

// 9. nothing private leaks
const raw = JSON.stringify(call({ action: "aliyot-list", code: "gabbai1" }))
check("list has no phone or family fields", !/phone|father|mother|wife|טלפון/.test(raw))
check("other actions still work", call({ action: "names" }).names.length === 3)
check("events untouched by aliyot", Array.isArray(call({ action: "events" }).people))

console.log(`passed ${pass}, failed ${fail}`)
process.exit(fail ? 1 : 0)
