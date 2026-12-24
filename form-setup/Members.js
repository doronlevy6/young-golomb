// Community member details: one private spreadsheet (never shared). "רשימה" is the source of truth.
// The Excel file seeds it once. A form submission for a person already on the list REPLACES a field
// with the new value (an empty field in the form never erases anything), and every change is
// appended to the "היסטוריה" tab with the old and new value, so any edit can be undone.
// "מקור" is a frozen, protected copy of the list as it was before people could edit; nothing writes to it.
// A different name in the form still goes to "לבדיקה". A person who is not on the list becomes a new row.
// The public site gets a names-only index for instant matching. Details are returned only for
// similar names after both names were typed. Phone numbers never leave the sheet.

const MEMBERS_SHEET_NAME = "פרטי קהילה (פרטי)"
const MASTER_TAB = "רשימה"
const LEGACY_ANSWERS_TAB = "תשובות"
const HISTORY_TAB = "היסטוריה"
const ORIGINAL_TAB = "מקור"
const HISTORY_HEADERS = ["זמן", "שורה", "שם", "שדה", "ערך קודם", "ערך חדש"]
const MEMBERS_PROP = "MEMBERS_SHEET_ID"

const MASTER_HEADERS = [
  "שבט",
  "שם משפחה",
  "שם פרטי",
  "שם אבא",
  "שם אמא",
  "שם אשה (בת אביה ואמה)",
  "יום הולדת עברי",
  "יום הולדת (קוד)",
  "בר מצווה עברי",
  "בר מצווה (קוד)",
  "יארצייטים",
  "יארצייטים (קוד)",
  "מקור",
  "סטטוס",
  "לבדיקה",
  "עודכן",
  "טלפון",
  "פרשת בר מצווה",
]
const COL = {
  tribe: 0,
  last: 1,
  first: 2,
  father: 3,
  mother: 4,
  wife: 5,
  birthText: 6,
  birthCode: 7,
  barText: 8,
  barCode: 9,
  yzText: 10,
  yzCode: 11,
  source: 12,
  status: 13,
  notes: 14,
  updated: 15,
  phone: 16,
  barParsha: 17,
}
const STATUS_LISTED = "ברשימה"
const STATUS_NEW = "חדש - ממתין לאישור"
const STATUS_UPDATED = "עודכן מהטופס"
const STATUS_CONFLICT = "עודכן - יש סתירות לבדיקה"

const MAX_TEXT = 120
const MAX_YAHRZEITS = 8
const CLEARABLE = ["tribe", "father", "mother", "wife", "birth", "barParsha"]
const TRIBES = ["כהן", "לוי", "ישראל"]
// Bar mitzvah is a Torah portion, not a date. These are the only values accepted (same names as the site).
const PARSHIOT = [
  "בראשית", "נח", "לך לך", "וירא", "חיי שרה", "תולדות", "ויצא", "וישלח", "וישב", "מקץ", "ויגש", "ויחי",
  "שמות", "וארא", "בא", "בשלח", "יתרו", "משפטים", "תרומה", "תצוה", "כי תשא", "ויקהל", "פקודי",
  "ויקרא", "צו", "שמיני", "תזריע", "מצורע", "אחרי מות", "קדושים", "אמור", "בהר", "בחוקותי",
  "במדבר", "נשא", "בהעלותך", "שלח", "קורח", "חוקת", "בלק", "פינחס", "מטות", "מסעי",
  "דברים", "ואתחנן", "עקב", "ראה", "שופטים", "כי תצא", "כי תבוא", "נצבים", "וילך", "האזינו", "וזאת הברכה",
]

function membersSpreadsheet() {
  const props = PropertiesService.getScriptProperties()
  const savedId = props.getProperty(MEMBERS_PROP)
  let spreadsheet
  if (savedId) {
    spreadsheet = SpreadsheetApp.openById(savedId)
  } else {
    spreadsheet = SpreadsheetApp.create(MEMBERS_SHEET_NAME)
    spreadsheet.getSheets()[0].setName(MASTER_TAB)
    props.setProperty(MEMBERS_PROP, spreadsheet.getId())
  }
  prepareMasterSheet(spreadsheet)
  return spreadsheet
}

// Idempotent: adds the newer columns to an older sheet and retires the empty "תשובות" tab.
function prepareMasterSheet(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(MASTER_TAB)
  const current = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0]
  const upToDate = MASTER_HEADERS.every((header, i) => current[i] === header)
  if (!upToDate) {
    spreadsheet.rename(MEMBERS_SHEET_NAME)
    sheet.getRange(1, 1, 1, MASTER_HEADERS.length).setValues([MASTER_HEADERS]).setFontWeight("bold")
    sheet.setFrozenRows(1)
    sheet.setRightToLeft(true)
    sheet.getRange(1, COL.phone + 1, sheet.getMaxRows(), 1).setNumberFormat("@")
    const lastRow = sheet.getLastRow()
    if (lastRow > 1) {
      const statusRange = sheet.getRange(2, COL.status + 1, lastRow - 1, 1)
      const statuses = statusRange.getValues()
      statusRange.setValues(statuses.map((row) => [row[0] || STATUS_LISTED]))
    }
  }
  const legacy = spreadsheet.getSheetByName(LEGACY_ANSWERS_TAB)
  if (legacy && legacy.getLastRow() <= 1) spreadsheet.deleteSheet(legacy)

  // The frozen copy is made once, the first time this runs with editing enabled, and then left alone.
  if (!spreadsheet.getSheetByName(ORIGINAL_TAB)) {
    const original = sheet.copyTo(spreadsheet).setName(ORIGINAL_TAB)
    original.protect().setDescription("עותק קפוא של הרשימה לפני שאנשים יכלו לערוך. לא לשנות.")
  }
  if (!spreadsheet.getSheetByName(HISTORY_TAB)) {
    const history = spreadsheet.insertSheet(HISTORY_TAB)
    history.getRange(1, 1, 1, HISTORY_HEADERS.length).setValues([HISTORY_HEADERS]).setFontWeight("bold")
    history.setFrozenRows(1)
    history.setRightToLeft(true)
    history.getRange(1, 5, history.getMaxRows(), 2).setNumberFormat("@")
  }
}

function writeHistory(spreadsheet, rowNumber, name, changes) {
  if (!changes.length) return
  const history = spreadsheet.getSheetByName(HISTORY_TAB)
  const now = new Date()
  const rows = changes.map((change) => [now, rowNumber, name, change.label, change.before, change.after])
  history.getRange(history.getLastRow() + 1, 1, rows.length, HISTORY_HEADERS.length).setValues(rows)
}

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
      current.push(
        Math.min(
          previous[j] + 1,
          current[j - 1] + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      )
    }
    previous = current
  }
  return previous[b.length]
}

// Spelling skeleton: ignores missing/extra yod and vav (except the first letter),
// final letter forms, and look-alike letters (ע/א, ט/ת, ק/כ), so דורון, דורן and דרון all match.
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

// 3 = same name, 2 = one typo / missing yod-vav / one extra word, 1 = two typos, 0 = different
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

// Also tries the names the other way round (people often type first name in the last-name box).
function pairScore(wantLast, wantFirst, person) {
  const haveLast = normName(person.last)
  const haveFirst = normName(person.first)
  const lastScore = nameScore(wantLast, haveLast)
  const firstScore = nameScore(wantFirst, haveFirst)
  const straight = lastScore && firstScore ? lastScore + firstScore : 0
  const swappedLast = nameScore(wantLast, haveFirst)
  const swappedFirst = nameScore(wantFirst, haveLast)
  const swapped = swappedLast && swappedFirst ? swappedLast + swappedFirst - 0.5 : 0
  return Math.max(straight, swapped)
}

// Keeps digits, +, - and spaces; at least 7 digits or it is dropped. Stored as text so a leading 0 survives.
function cleanPhone(value) {
  const text = String(value == null ? "" : value).replace(/[^\d+\-\s]/g, "").replace(/\s+/g, " ").trim().slice(0, 20)
  return text.replace(/\D/g, "").length >= 7 ? text : ""
}

function cleanText(value) {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT)
}

function readRows(sheet) {
  const lastRow = sheet.getLastRow()
  if (lastRow < 2) return []
  return sheet
    .getRange(2, 1, lastRow - 1, MASTER_HEADERS.length)
    .getValues()
    .map((values, i) => ({ row: i + 2, values }))
}

function parseYahrzeits(raw) {
  try {
    const list = JSON.parse(raw || "[]")
    return Array.isArray(list) ? list : []
  } catch (error) {
    return []
  }
}

function parseDate(code, text) {
  if (!code) return null
  try {
    const date = JSON.parse(code)
    return date && date.m ? { y: date.y || 0, m: date.m, d: date.d, text: String(text || "") } : null
  } catch (error) {
    return null
  }
}

function personFromRow(entry) {
  const v = entry.values
  return {
    ref: entry.row,
    tribe: String(v[COL.tribe]),
    last: String(v[COL.last]),
    first: String(v[COL.first]),
    father: String(v[COL.father]),
    mother: String(v[COL.mother]),
    wife: String(v[COL.wife]),
    hasPhone: String(v[COL.phone] || "").trim() !== "",
    birth: parseDate(v[COL.birthCode], v[COL.birthText]),
    barParsha: PARSHIOT.indexOf(String(v[COL.barParsha] || "").trim()) >= 0 ? String(v[COL.barParsha]).trim() : "",
    yahrzeits: parseYahrzeits(v[COL.yzCode]),
  }
}

function findMatches(spreadsheet, last, first) {
  const wantLast = normName(last)
  const wantFirst = normName(first)
  if (!wantLast || !wantFirst) return []
  return readRows(spreadsheet.getSheetByName(MASTER_TAB))
    .map(personFromRow)
    .map((person) => {
      person.score = pairScore(wantLast, wantFirst, person)
      return person
    })
    .filter((person) => person.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((person) => ({
      ref: person.ref,
      exact: person.score === 6,
      tribe: person.tribe,
      last: person.last,
      first: person.first,
      father: person.father,
      mother: person.mother,
      wife: person.wife,
      hasPhone: person.hasPhone,
      birth: person.birth,
      barParsha: person.barParsha,
      yahrzeits: person.yahrzeits,
    }))
}

function cleanDate(raw) {
  if (!raw || typeof raw !== "object") return null
  const month = cleanText(raw.m)
  const day = parseInt(raw.d, 10)
  const year = parseInt(raw.y, 10) || 0
  if (!month || !(day >= 1 && day <= 30)) return null
  return { y: year >= 5000 && year <= 6000 ? year : 0, m: month, d: day, text: cleanText(raw.text) }
}

function dateCode(date) {
  return date ? JSON.stringify({ y: date.y, m: date.m, d: date.d }) : ""
}

function cleanSubmission(payload) {
  const tribe = TRIBES.indexOf(payload.tribe) >= 0 ? payload.tribe : ""
  const person = {
    tribe: tribe === "ישראל" ? "" : tribe,
    last: cleanText(payload.last),
    first: cleanText(payload.first),
    father: cleanText(payload.father),
    mother: cleanText(payload.mother),
    wife: cleanText(payload.wife),
    phone: cleanPhone(payload.phone),
    birth: cleanDate(payload.birth),
    barParsha: PARSHIOT.indexOf(cleanText(payload.barParsha)) >= 0 ? cleanText(payload.barParsha) : "",
    // Fields the person emptied on purpose. Only these names are accepted; phone cannot be cleared from the site.
    clear: (Array.isArray(payload.clear) ? payload.clear : []).filter((name) => CLEARABLE.indexOf(name) >= 0),
    replaceYahrzeits: payload.replaceYahrzeits === true,
    yahrzeits: [],
  }
  ;(Array.isArray(payload.yahrzeits) ? payload.yahrzeits : [])
    .slice(0, MAX_YAHRZEITS)
    .forEach((item) => {
      const date = cleanDate(item && item.date)
      const who = cleanText(item && item.who)
      if (date) person.yahrzeits.push({ who, y: date.y, m: date.m, d: date.d, text: date.text })
    })
  return person
}

function yahrzeitText(list) {
  return list.map((item) => (item.who ? item.who + ": " : "") + item.text).join("\n")
}

function exactMatchRow(sheet, person) {
  const wantLast = normName(person.last)
  const wantFirst = normName(person.first)
  const found = readRows(sheet).filter(
    (entry) =>
      nameScore(wantLast, normName(entry.values[COL.last])) === 3 &&
      nameScore(wantFirst, normName(entry.values[COL.first])) === 3,
  )[0]
  return found ? found.row : 0
}

function resolveMatchRow(sheet, payload, person) {
  // The person's own choice wins. null means the lookup never ran, so fall back to an exact name.
  if (payload.match === null || payload.match === undefined) return exactMatchRow(sheet, person)
  const chosen = parseInt(payload.match, 10)
  return chosen >= 2 && chosen <= sheet.getLastRow() ? chosen : 0
}

// A value from the form replaces the one in the list; an empty value in the form changes nothing.
// Every replaced or added value is returned in `changes` for the history tab.
function mergeIntoRow(row, person) {
  const notes = []
  const changes = []

  const setText = (index, value, label, same) => {
    if (!value) return
    const current = String(row[index] == null ? "" : row[index]).trim()
    if (current && (same ? same(current, value) : normName(current) === normName(value))) return
    row[index] = value
    changes.push({ label, before: current, after: value })
  }
  const setDate = (textIndex, codeIndex, date, label) => {
    if (!date) return
    const code = dateCode(date)
    const currentCode = String(row[codeIndex]).trim()
    if (currentCode === code) return
    const before = currentCode ? String(row[textIndex]) : ""
    row[textIndex] = date.text
    row[codeIndex] = code
    changes.push({ label, before, after: date.text })
  }
  const digits = (value) => String(value).replace(/\D/g, "")

  // Only כהן or לוי replaces the tribe: an untouched tribe button is sent as ישראל and must not erase one.
  setText(COL.tribe, person.tribe, "שבט")
  setText(COL.father, person.father, "שם אבא")
  setText(COL.mother, person.mother, "שם אמא")
  setText(COL.wife, person.wife, "שם אשה")
  setText(COL.phone, person.phone, "טלפון", (a, b) => digits(a) === digits(b))
  setDate(COL.birthText, COL.birthCode, person.birth, "יום הולדת")
  setText(COL.barParsha, person.barParsha, "פרשת בר מצווה", (a, b) => a === b)

  // A deliberate deletion, only for a field the form did not fill with a new value.
  const clearText = (name, key, index, label) => {
    if (person.clear.indexOf(name) < 0 || person[key]) return
    const current = String(row[index] == null ? "" : row[index]).trim()
    if (!current) return
    row[index] = ""
    changes.push({ label, before: current, after: "" })
  }
  clearText("tribe", "tribe", COL.tribe, "שבט")
  clearText("father", "father", COL.father, "שם אבא")
  clearText("mother", "mother", COL.mother, "שם אמא")
  clearText("wife", "wife", COL.wife, "שם אשה")
  clearText("barParsha", "barParsha", COL.barParsha, "פרשת בר מצווה")
  if (person.clear.indexOf("birth") >= 0 && !person.birth && String(row[COL.birthCode]).trim()) {
    changes.push({ label: "יום הולדת", before: String(row[COL.birthText]), after: "" })
    row[COL.birthText] = ""
    row[COL.birthCode] = ""
  }

  if (
    normName(person.first) !== normName(row[COL.first]) ||
    normName(person.last) !== normName(row[COL.last])
  ) {
    notes.push('השם בטופס: "' + person.first + " " + person.last + '"')
  }

  let existing = parseYahrzeits(row[COL.yzCode])
  if (person.replaceYahrzeits) {
    // The form loaded the whole list, so its list is the new list. Removed and added items go to the history.
    const same = (a, b) => (a.who || "") === (b.who || "") && a.m === b.m && a.d === b.d && (a.y || 0) === (b.y || 0)
    const label = (item) => (item.who ? item.who + ": " : "") + (item.text || item.m + " " + item.d)
    const kept = existing.filter((old) => person.yahrzeits.some((item) => same(old, item)))
    existing.filter((old) => kept.indexOf(old) < 0).forEach((old) => changes.push({ label: "יארצייט", before: label(old), after: "" }))
    person.yahrzeits.filter((item) => !existing.some((old) => same(old, item))).forEach((item) => changes.push({ label: "יארצייט", before: "", after: label(item) }))
    existing = person.yahrzeits.slice()
  } else person.yahrzeits.forEach((item) => {
    const known = existing.some((old) => old.m === item.m && old.d === item.d && (old.y || 0) === (item.y || 0))
    if (!known) {
      existing.push(item)
      changes.push({ label: "יארצייט", before: "", after: (item.who ? item.who + ": " : "") + item.text })
    }
  })
  row[COL.yzText] = yahrzeitText(existing)
  row[COL.yzCode] = JSON.stringify(existing)

  return { changes, notes }
}

function submitDetails(payload) {
  if (payload.website) return { ok: true } // honeypot, silently ignored
  const person = cleanSubmission(payload)
  if (!person.last || !person.first) return { ok: false, error: "name" }

  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const spreadsheet = membersSpreadsheet()
    const sheet = spreadsheet.getSheetByName(MASTER_TAB)
    const matchRow = resolveMatchRow(sheet, payload, person)

    if (matchRow) {
      const range = sheet.getRange(matchRow, 1, 1, MASTER_HEADERS.length)
      const row = range.getValues()[0]
      const { changes, notes } = mergeIntoRow(row, person)
      if (notes.length) {
        const stamp = Utilities.formatDate(new Date(), "Asia/Jerusalem", "d.M.yyyy HH:mm")
        const text = stamp + " - " + notes.join("; ")
        row[COL.notes] = row[COL.notes] ? row[COL.notes] + "\n" + text : text
        row[COL.status] = STATUS_CONFLICT
      } else if (changes.length) {
        row[COL.status] = STATUS_UPDATED
      }
      row[COL.updated] = new Date()
      range.setValues([row])
      writeHistory(spreadsheet, matchRow, row[COL.first] + " " + row[COL.last], changes)
      return { ok: true, known: true, changed: changes.length > 0, updated: changes.length, conflicts: notes.length }
    }

    const row = MASTER_HEADERS.map(() => "")
    row[COL.tribe] = person.tribe
    row[COL.last] = person.last
    row[COL.first] = person.first
    row[COL.father] = person.father
    row[COL.mother] = person.mother
    row[COL.wife] = person.wife
    row[COL.phone] = person.phone
    row[COL.birthText] = person.birth ? person.birth.text : ""
    row[COL.birthCode] = dateCode(person.birth)
    row[COL.barParsha] = person.barParsha
    row[COL.yzText] = yahrzeitText(person.yahrzeits)
    row[COL.yzCode] = JSON.stringify(person.yahrzeits)
    row[COL.source] = "טופס"
    row[COL.status] = STATUS_NEW
    row[COL.updated] = new Date()
    sheet.appendRow(row)
    return { ok: true, known: false }
  } finally {
    lock.releaseLock()
  }
}

// One-time seeding from the Excel file. Refused as soon as the list has any data.
function importMaster(payload) {
  const lock = LockService.getScriptLock()
  lock.waitLock(20000)
  try {
    const sheet = membersSpreadsheet().getSheetByName(MASTER_TAB)
    if (sheet.getLastRow() > 1) return { ok: false, error: "not-empty" }
    const rows = (Array.isArray(payload.rows) ? payload.rows : [])
      .map((row) => ({
        tribe: cleanText(row.tribe),
        last: cleanText(row.last),
        first: cleanText(row.first),
        father: cleanText(row.father),
        mother: cleanText(row.mother),
        wife: cleanText(row.wife),
      }))
      .filter((row) => row.last && row.first)
      .map((row) => {
        const values = MASTER_HEADERS.map(() => "")
        values[COL.tribe] = row.tribe === "ישראל" ? "" : row.tribe
        values[COL.last] = row.last
        values[COL.first] = row.first
        values[COL.father] = row.father
        values[COL.mother] = row.mother
        values[COL.wife] = row.wife
        values[COL.source] = "ייבוא ראשוני"
        values[COL.status] = STATUS_LISTED
        return values
      })
    if (!rows.length) return { ok: false, error: "empty" }
    sheet.getRange(2, 1, rows.length, MASTER_HEADERS.length).setValues(rows)
    return { ok: true, imported: rows.length }
  } finally {
    lock.releaseLock()
  }
}

// For the upcoming-events view (open to everyone, by the owner's decision):
// names, tribe and dates only. Parents' and wife's names never leave the sheet.
function eventsResponse() {
  const people = readRows(membersSpreadsheet().getSheetByName(MASTER_TAB))
    .map(personFromRow)
    .filter((person) => person.birth || person.barParsha || person.yahrzeits.length)
    .map((person) => ({
      tribe: person.tribe,
      last: person.last,
      first: person.first,
      birth: person.birth && { y: person.birth.y, m: person.birth.m, d: person.birth.d },
      barParsha: person.barParsha,
      yahrzeits: person.yahrzeits
        .filter((item) => item && item.m && item.d)
        .map((item) => ({ who: String(item.who || ""), y: item.y || 0, m: item.m, d: item.d })),
    }))
  return { ok: true, people }
}

// A light index for the form, so similar names can be found on the phone without waiting for the server.
function namesResponse() {
  const list = readRows(membersSpreadsheet().getSheetByName(MASTER_TAB)).map((entry) => ({
    ref: entry.row,
    tribe: String(entry.values[COL.tribe]),
    last: String(entry.values[COL.last]),
    first: String(entry.values[COL.first]),
  }))
  return { ok: true, names: list }
}

function doPost(event) {
  let payload = {}
  try {
    payload = JSON.parse((event && event.postData && event.postData.contents) || "{}")
  } catch (error) {
    return jsonOutput({ ok: false, error: "json" }, {})
  }

  try {
    if (payload.action === "ping") return jsonOutput({ ok: true }, {})
    if (payload.action === "lookup") {
      const matches = findMatches(membersSpreadsheet(), payload.last, payload.first)
      return jsonOutput({ ok: true, matches }, {})
    }
    if (payload.action === "events") return jsonOutput(eventsResponse(), {})
    if (payload.action === "names") return jsonOutput(namesResponse(), {})
    if (payload.action === "submit") return jsonOutput(submitDetails(payload), {})
    if (payload.action === "aliyot-status") return jsonOutput(aliyotStatus(), {})
    if (payload.action === "aliyot-setup") return jsonOutput(aliyotSetup(payload), {})
    if (payload.action === "aliyot-list") return jsonOutput(aliyotList(payload), {})
    if (payload.action === "aliyot-set") return jsonOutput(aliyotSet(payload), {})
    if (payload.action === "import") return jsonOutput(importMaster(payload), {})
    return jsonOutput({ ok: false, error: "action" }, {})
  } catch (error) {
    console.error("doPost: " + error)
    return jsonOutput({ ok: false, error: "server" }, {})
  }
}
