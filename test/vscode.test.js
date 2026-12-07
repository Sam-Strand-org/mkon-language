import test from 'node:test'
import assert from 'node:assert/strict'

import { tokenize } from '../src/tokenize.js'
import { SEMANTIC_TOKEN_TYPES } from '../src/tokens.js'
import { encodeSemanticTokens } from '../src/vscode.js'

/** Разбирает поток SemanticTokens обратно в отрезки — для проверки кодирования. */
function decode(data, text) {
    const lineStarts = [0]
    for (let index = 0; index < text.length; index++) {
        if (text.charCodeAt(index) === 10) lineStarts.push(index + 1)
    }

    const result = []
    let line = 0
    let column = 0

    for (let index = 0; index < data.length; index += 5) {
        const deltaLine = data[index]
        const deltaColumn = data[index + 1]
        const length = data[index + 2]
        const type = SEMANTIC_TOKEN_TYPES[data[index + 3]]

        line += deltaLine
        column = deltaLine === 0 ? column + deltaColumn : deltaColumn

        const start = lineStarts[line] + column
        result.push({ line, start, length, type, text: text.slice(start, start + length) })
    }

    return result
}

test('ключи и значения кодируются, пунктуация пропускается', () => {
    const text = 'a: 1'
    const decoded = decode(encodeSemanticTokens(text, tokenize(text)), text)

    assert.deepEqual(decoded.map(token => `${token.type}:${token.text}`), ['property:a', 'number:1'])
})

test('многострочный токен разрезается по строкам', () => {
    const text = "a: '''\n  hi\n'''"
    const decoded = decode(encodeSemanticTokens(text, tokenize(text)), text)

    assert.deepEqual(
        decoded.map(token => `${token.type}:${token.text}`),
        ['property:a', 'string:\'\'\'', 'string:  hi', 'string:\'\'\'']
    )
})

test('CRLF не попадает в длину токена', () => {
    const text = 'a: 1\r\nb: 2'
    const decoded = decode(encodeSemanticTokens(text, tokenize(text)), text)

    assert.deepEqual(
        decoded.map(token => `${token.line}:${token.type}:${token.text}`),
        ['0:property:a', '0:number:1', '1:property:b', '1:number:2']
    )
})

test('пустой текст — пустой поток', () => {
    assert.equal(encodeSemanticTokens('', tokenize('')).length, 0)
})
