import test from 'node:test'
import assert from 'node:assert/strict'

import { tokenize } from '../src/tokenize.js'

/** @param {string} source */
function kinds(source) {
    return tokenize(source).map(token => `${token.type}:${token.text}`)
}

/** Проверяет, что токены не теряют и не дублируют текст. */
function assertCoverage(source) {
    const tokens = tokenize(source)
    let position = 0
    let restored = ''

    for (const token of tokens) {
        assert.ok(token.start >= position, `перекрытие токенов на ${token.start}`)
        restored += source.slice(position, token.start) + token.text
        position = token.end
    }
    restored += source.slice(position)

    assert.equal(restored, source)
}

test('ключи, комментарии и значения', () => {
    assert.deepEqual(
        kinds('// c\nname: mkon\n'),
        ['comment:// c', 'key:name', 'punct::', 'string:mkon']
    )
})

test('числа, константы и даты', () => {
    assert.deepEqual(
        kinds('a: 12\nb: -3.5e2\nc: true\nd: null\ne: NaN\nf: 2024-01-15\ng: 2024-01-15T10:30Z'),
        [
            'key:a', 'punct::', 'number:12',
            'key:b', 'punct::', 'number:-3.5e2',
            'key:c', 'punct::', 'constant:true',
            'key:d', 'punct::', 'constant:null',
            'key:e', 'punct::', 'constant:NaN',
            'key:f', 'punct::', 'date:2024-01-15',
            'key:g', 'punct::', 'date:2024-01-15T10:30Z'
        ]
    )
})

test('кавычки, экранирование и многострочные строки', () => {
    assert.deepEqual(
        kinds('a: "x\\"y"\nb: \'z\'\nc: \'\'\'\n  hi\n  \'\'\''),
        [
            'key:a', 'punct::', 'string:"x\\"y"',
            'key:b', 'punct::', 'string:\'z\'',
            'key:c', 'punct::', 'string:\'\'\'\n  hi\n  \'\'\''
        ]
    )
})

test('цепочка из 4+ кавычек: разделитель забирает последние три', () => {
    assert.deepEqual(
        kinds("a: ''''hello''''"),
        ['key:a', 'punct::', "string:''''hello''''"]
    )
    assert.deepEqual(
        kinds("a: '''''hello'''''"),
        ['key:a', 'punct::', "string:'''''hello'''''"]
    )
    assertCoverage("a: ''''hello''''")
})

test('массивы', () => {
    assert.deepEqual(
        kinds('list: [a, 1, "q"]'),
        [
            'key:list', 'punct::', 'punct:[',
            'string:a', 'punct:,', 'number:1', 'punct:,', 'string:"q"',
            'punct:]'
        ]
    )
})

test('запятая внутри quoteless-строки объекта — часть текста', () => {
    assert.deepEqual(
        kinds('header: ЭК-6. P пара, кг/см2'),
        ['key:header', 'punct::', 'string:ЭК-6. P пара, кг/см2']
    )
})

test('запятая-разделитель перед следующим ключом', () => {
    assert.deepEqual(
        kinds('a: x, y, b: 1'),
        [
            'key:a', 'punct::', 'string:x, y',
            'punct:,', 'key:b', 'punct::', 'number:1'
        ]
    )
})

test('корневое значение и комментарий внутри него', () => {
    assert.deepEqual(kinds('Hello, world'), ['string:Hello, world'])
    assert.deepEqual(kinds('url: http://x'), ['key:url', 'punct::', 'string:http://x'])
})

test('объект в скобках и CRLF', () => {
    assert.deepEqual(
        kinds('{\r\n  a: 1\r\n  b: 2\r\n}\r\n'),
        [
            'punct:{',
            'key:a', 'punct::', 'number:1',
            'key:b', 'punct::', 'number:2',
            'punct:}'
        ]
    )
})

test('незакрытая multiline-строка — токен error', () => {
    const tokens = tokenize("a: '''\n  x")
    assert.equal(tokens.at(-1).type, 'error')
})

test('токены покрывают текст без потерь', () => {
    assertCoverage([
        '// header',
        'name: mkon',
        'header: ЭК-6. P пара, кг/см2',
        'list: [a, 1, "q", { b: 2 }]',
        'text: \'\'\'',
        '  hi',
        '  \'\'\'',
        'date: 2024-01-15T10:30Z',
        'url: http://x',
        'a: x, y, b: 1',
        ''
    ].join('\r\n'))

    assertCoverage('')
    assertCoverage('Hello, world')
})
