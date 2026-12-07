/**
 * Адаптер для расширения VS Code.
 *
 * Расширению не нужна TextMate-грамматика: те же токены, что рисует Vue-компонент,
 * отдаются в vscode через DocumentSemanticTokensProvider.
 *
 *   import * as vscode from 'vscode'
 *   import { tokenize } from 'mkon-language'
 *   import { SEMANTIC_TOKEN_TYPES, encodeSemanticTokens } from 'mkon-language/vscode'
 *
 *   const legend = new vscode.SemanticTokensLegend(SEMANTIC_TOKEN_TYPES, [])
 *   vscode.languages.registerDocumentSemanticTokensProvider(
 *     { language: 'mkon' },
 *     {
 *       provideDocumentSemanticTokens(document) {
 *         const data = encodeSemanticTokens(document.getText(), tokenize(document.getText()))
 *         return new vscode.SemanticTokens(data)
 *       }
 *     },
 *     legend
 *   )
 */

import { SEMANTIC_TYPE, SEMANTIC_TOKEN_TYPES } from './tokens.js'

const TYPE_INDEX = Object.fromEntries(SEMANTIC_TOKEN_TYPES.map((type, index) => [type, index]))

/**
 * Кодирует токены в Uint32Array по контракту vscode.SemanticTokens:
 * [deltaLine, deltaStartChar, length, tokenType, tokenModifiers] на каждый отрезок.
 *
 * Токены, пересекающие перевод строки (многострочные строки и комментарии),
 * разрезаются на отрезки по строкам.
 *
 * @param {string} text
 * @param {{ type: string, start: number, end: number }[]} tokens
 * @returns {Uint32Array}
 */
export function encodeSemanticTokens(text, tokens) {
    const lineStarts = [0]
    for (let index = 0; index < text.length; index++) {
        if (text.charCodeAt(index) === 10) lineStarts.push(index + 1)
    }

    const data = []
    let lastLine = 0
    let lastChar = 0

    function emit(line, column, length, typeIndex) {
        const deltaLine = line - lastLine
        const deltaChar = deltaLine === 0 ? column - lastChar : column

        data.push(deltaLine, deltaChar, length, typeIndex, 0)

        lastLine = line
        lastChar = column
    }

    for (const token of tokens) {
        const typeIndex = TYPE_INDEX[SEMANTIC_TYPE[token.type]]
        if (typeIndex === undefined) continue

        let position = token.start
        while (position < token.end) {
            const line = lineOf(lineStarts, position)
            const lineEnd = line + 1 < lineStarts.length ? lineStarts[line + 1] - 1 : text.length
            const hardEnd = Math.min(token.end, lineEnd)

            let end = hardEnd
            if (end > position && text[end - 1] === '\r') end--

            if (end > position) emit(line, position - lineStarts[line], end - position, typeIndex)

            position = hardEnd
            if (position < token.end) position++ // перевод строки
        }
    }

    return new Uint32Array(data)
}

function lineOf(lineStarts, position) {
    let low = 0
    let high = lineStarts.length - 1

    while (low < high) {
        const middle = (low + high + 1) >> 1
        if (lineStarts[middle] <= position) low = middle
        else high = middle - 1
    }

    return low
}
