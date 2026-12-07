/**
 * Форматирование и валидация mkon — один источник правды для VS Code и браузера.
 *
 * Опции объявлены только в options.schema.json: и настройки VS Code,
 * и панель настроек в Vue строятся из него.
 */

import mkon from 'mkon'
import schema from './options.schema.json' with { type: 'json' }

export const SETTINGS_PREFIX = 'mkon-vsc.'

export const FORMAT_SCHEMA = schema

/**
 * Плоский список опций: { id: 'mkon-vsc.condense', key: 'condense', ...схема }.
 */
export const FORMAT_OPTIONS = Object.entries(schema.properties).map(([id, property]) => ({
    ...property,
    id,
    key: id.startsWith(SETTINGS_PREFIX) ? id.slice(SETTINGS_PREFIX.length) : id
}))

/** Значения по умолчанию по коротким ключам (condense, quotes, ...). */
export const FORMAT_DEFAULTS = Object.freeze(
    Object.fromEntries(FORMAT_OPTIONS.map(option => [option.key, option.default]))
)

/**
 * Приводит опции к виду, который понимает mkon.stringify.
 * 'auto' для space/eol заменяется на параметры текущего редактора.
 *
 * @param {Record<string, unknown>} props Опции по коротким ключам.
 * @param {{ tabSize?: number|string, eol?: string }} [context]
 */
export function resolveFormatOptions(props = {}, { tabSize = 2, eol = '\n' } = {}) {
    const options = { ...FORMAT_DEFAULTS }

    for (const [key, value] of Object.entries(props)) {
        if (value !== undefined) options[key] = value
    }

    options.space = !options.space || options.space === 'auto' ? tabSize : options.space
    options.eol = !options.eol || options.eol === 'auto' ? eol : options.eol

    return options
}

/**
 * Форматирует текст mkon, сохраняя комментарии.
 *
 * @param {string} source
 * @param {Record<string, unknown>} [options] Опции (могут содержать 'auto').
 * @param {{ tabSize?: number|string, eol?: string }} [context]
 * @returns {string}
 */
export function formatMkon(source, options = {}, context = {}) {
    const resolved = resolveFormatOptions(options, context)

    mkon.setEndOfLine(resolved.eol)
    const parsed = mkon.rt.parse(source)

    return mkon.rt.stringify(parsed, resolved)
}

/**
 * Возвращает ошибки разбора (в режиме восстановления — все, что удалось собрать).
 *
 * @param {string} source
 * @returns {{ message: string, reason?: string, offset?: number, line?: number, column?: number, hint?: string }[]}
 */
export function validateMkon(source) {
    const errors = []

    try {
        mkon.rt.parse(source, { errors })
    } catch (error) {
        if (error && typeof error.offset === 'number') errors.push(error)
    }

    return errors
}

/**
 * Смещение в тексте → позиция (line с 1, column с 0), как в vscode.Position.
 *
 * @param {string} text
 * @param {number} offset
 */
export function offsetToPosition(text, offset) {
    const safeOffset = Math.max(0, Math.min(offset, text.length))
    const before = text.slice(0, safeOffset)

    return {
        line: before.split('\n').length,
        column: safeOffset - (before.lastIndexOf('\n') + 1)
    }
}
