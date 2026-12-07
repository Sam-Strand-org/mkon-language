/**
 * Соответствие типов токенов CSS-классам и семантическим типам VS Code.
 * Цвета берутся из CSS-переменных темы (--mkon-*), а не из палитры движка.
 */

export const TOKEN_CLASS = {
    comment: 'mkon-token-comment',
    key: 'mkon-token-key',
    string: 'mkon-token-string',
    number: 'mkon-token-number',
    date: 'mkon-token-date',
    constant: 'mkon-token-constant',
    punct: 'mkon-token-punct',
    error: 'mkon-token-error'
}

/**
 * Типы семантических токенов VS Code. Это стандартные типы, поэтому их
 * раскрашивают обычные темы без дополнительных контрибуций.
 */
export const SEMANTIC_TYPE = {
    comment: 'comment',
    string: 'string',
    number: 'number',
    date: 'number',
    constant: 'keyword',
    key: 'property'
}

/** Порядок важен: индекс типа пишется в поток SemanticTokens. */
export const SEMANTIC_TOKEN_TYPES = ['comment', 'string', 'number', 'keyword', 'property']
