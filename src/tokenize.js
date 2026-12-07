/**
 * Токенизатор mkon для подсветки синтаксиса.
 *
 * Написан руками, чтобы не тащить в бандл TextMate-движок (oniguruma + wasm).
 * Правила повторяют `mkon` (spec/comma.md) — те же, что использует парсер,
 * поэтому подсветка в браузере и в редакторе не расходятся на обычных файлах.
 *
 * Токен: { type, start, end, text }
 * type: 'comment' | 'key' | 'string' | 'number' | 'date' | 'constant' | 'punct' | 'error'
 *
 * start/end — смещения в коде UTF-16 (как у JS-строк), end не включается.
 */

const IN_ARRAY = 1
const IN_OBJECT = 2

const NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/
const SPECIAL_NUMBER_RE = /^(?:NaN|Infinity|\+Infinity|-Infinity)$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/
// голый ISO date-time в корне не должен читаться как объект без скобок
const ROOT_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:/

/**
 * @param {string} source
 * @returns {{ type: string, start: number, end: number, text: string }[]}
 */
export function tokenize(source) {
    const text = String(source ?? '')
    const n = text.length
    const tokens = []
    const stack = []

    let i = 0
    let expect = 'any'       // 'any' | 'key' | 'value'
    let rootMode = 'unknown' // 'unknown' | 'object' | 'value'

    const inArray = () => stack[stack.length - 1] === IN_ARRAY
    const inObject = () => stack[stack.length - 1] === IN_OBJECT

    function push(type, start, end) {
        while (end > start && text[end - 1] <= ' ') end--
        if (end > start) tokens.push({ type, start, end, text: text.slice(start, end) })
    }

    // пробелы и комментарии между токенами
    function skipTrivia() {
        while (i < n) {
            const c = text[i]
            if (c <= ' ' || c === '\uFEFF') {
                i++
                continue
            }
            if (c === '/' && text[i + 1] === '/') {
                const start = i
                const eol = text.indexOf('\n', i)
                i = eol < 0 ? n : eol
                push('comment', start, i)
                continue
            }
            if (c === '/' && text[i + 1] === '*') {
                const start = i
                const end = text.indexOf('*/', i + 2)
                i = end < 0 ? n : end + 2
                push('comment', start, i)
                continue
            }
            break
        }
    }

    // кавычки "…", '…', '''…''' — вызывается, когда i стоит на кавычке
    function scanQuoted() {
        const start = i
        const q = text[i]

        if (q === "'" && text.startsWith("'''", i)) {
            const end = text.indexOf("'''", i + 3)
            if (end < 0) {
                i = n
                push('error', start, i)
                return
            }
            i = end + 3
            push('string', start, i)
            return
        }

        i++
        while (i < n) {
            const c = text[i]
            if (c === '\\') {
                i += 2
                continue
            }
            if (c === '\n' || c === '\r') break
            if (c === q) {
                i++
                push('string', start, i)
                return
            }
            i++
        }
        push('error', start, i)
    }

    // если в pos начинается ключ, возвращает индекс ':' после него, иначе -1
    function keyEnd(pos) {
        const c = text[pos]

        if (c === '"' || c === "'") {
            let j = pos
            if (c === "'" && text.startsWith("'''", pos)) {
                const end = text.indexOf("'''", pos + 3)
                if (end < 0) return -1
                j = end + 3
            } else {
                j++
                let closed = false
                while (j < n) {
                    const ch = text[j]
                    if (ch === '\\') { j += 2; continue }
                    if (ch === '\n' || ch === '\r') return -1
                    if (ch === c) { j++; closed = true; break }
                    j++
                }
                if (!closed) return -1
            }

            let k = j
            while (k < n && (text[k] === ' ' || text[k] === '\t')) k++
            if (text[k] === ':') return k
            // ':' может стоять на следующей строке
            if (k < n && (text[k] === '\n' || text[k] === '\r')) {
                let m = k
                while (m < n && text[m] <= ' ') m++
                return text[m] === ':' ? m : -1
            }
            return -1
        }

        // ключ без кавычек — любой текст до ':', без {}[],: и переводов строки
        let j = pos
        while (j < n) {
            const ch = text[j]
            if (ch === ':' || ch === '\n' || ch === '\r' ||
                ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === ',') break
            j++
        }
        if (text[j] !== ':') return -1
        if (!text.slice(pos, j).trim()) return -1
        return j
    }

    function tryKey() {
        const colon = keyEnd(i)
        if (colon < 0) return false
        push('key', i, colon)
        i = colon
        expect = 'value'
        return true
    }

    function classify(raw) {
        const s = raw.trim()
        if (s === 'true' || s === 'false' || s === 'null' || SPECIAL_NUMBER_RE.test(s)) return 'constant'
        if (NUMBER_RE.test(s)) return 'number'
        if (ISO_DATE_RE.test(s)) return 'date'
        return 'string'
    }

    // значение без кавычек; root — одиночное корневое значение (запятая не разделяет)
    function scanValue(root) {
        const c = text[i]
        if (c === '"' || c === "'") {
            scanQuoted()
            expect = inArray() ? 'value' : 'key'
            return
        }

        const start = i
        let depth = 0
        let end = -1

        while (i < n) {
            const ch = text[i]
            if (ch === '\n' || ch === '\r') { end = i; break }
            if (depth === 0) {
                if (ch === '}' || ch === ']') { end = i; break }
                if (ch === ',' && !root && (inArray() || isPairSeparator(text, i))) { end = i; break }
                if (ch === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) { end = i; break }
            }
            if (ch === '{' || ch === '[') depth++
            else if ((ch === '}' || ch === ']') && depth > 0) depth--
            i++
        }
        if (end < 0) end = i

        let type = classify(text.slice(start, end))

        if (type === 'string' && end < n && text[end] === '/') {
            // комментарий на строке quoteless-значения — часть строки (a: x // y)
            const eol = text.indexOf('\n', end)
            i = eol < 0 ? n : eol
            end = i
        } else {
            i = end
        }

        push(type, start, end)
        expect = inArray() ? 'value' : 'key'
    }

    while (i < n) {
        skipTrivia()
        if (i >= n) break

        const c = text[i]

        if (c === '{') {
            push('punct', i, i + 1)
            i++
            stack.push(IN_OBJECT)
            expect = 'key'
            if (rootMode === 'unknown') rootMode = 'object'
            continue
        }
        if (c === '[') {
            push('punct', i, i + 1)
            i++
            stack.push(IN_ARRAY)
            expect = 'value'
            if (rootMode === 'unknown') rootMode = 'object'
            continue
        }
        if (c === '}' || c === ']') {
            push('punct', i, i + 1)
            i++
            stack.pop()
            expect = inArray() ? 'value' : 'key'
            continue
        }
        if (c === ',' || c === ':') {
            push('punct', i, i + 1)
            i++
            expect = c === ',' ? (inArray() ? 'value' : 'key') : 'value'
            continue
        }

        if (rootMode === 'unknown') {
            if (ROOT_DATE_TIME_RE.test(text.slice(i, i + 14))) {
                rootMode = 'value'
                scanValue(true)
                continue
            }
            if (tryKey()) {
                rootMode = 'object'
                continue
            }
            rootMode = 'value'
            scanValue(true)
            continue
        }

        if (expect === 'key' && tryKey()) continue
        scanValue(rootMode === 'value')
    }

    return tokens
}

/**
 * Разделяет ли запятая в text[i] пары объекта.
 * Повторяет isPairSeparator из mkon/src/common.js (spec/comma.md §3).
 */
function isPairSeparator(text, i) {
    let j = i + 1
    const n = text.length

    while (j < n && text[j] <= ' ' && text[j] !== '\n' && text[j] !== '\r') j++

    const c = text[j]
    if (j >= n || c === '\n' || c === '\r' || c === '}' || c === ']') return true
    if (c === '/' && (text[j + 1] === '/' || text[j + 1] === '*')) return true
    if (c === '"' || c === "'") return quotedKeyFollows(text, j)

    for (; j < n; j++) {
        const ch = text[j]
        if (ch === ':') return true
        if (ch === ',' || ch === '{' || ch === '}' || ch === '[' || ch === ']' ||
            ch === '\n' || ch === '\r') return false
    }
    return false
}

function quotedKeyFollows(text, j) {
    const q = text[j]
    const n = text.length

    if (q === "'" && text.startsWith("'''", j)) {
        const end = text.indexOf("'''", j + 3)
        if (end < 0) return false
        j = end + 3
    } else {
        for (j++; ; j++) {
            if (j >= n || text[j] === '\n' || text[j] === '\r') return false
            if (text[j] === '\\') { j++; continue }
            if (text[j] === q) { j++; break }
        }
    }

    while (j < n && text[j] <= ' ' && text[j] !== '\n') j++
    return text[j] === ':'
}
