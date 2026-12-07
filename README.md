# mkon-language

Язык mkon как данные: один источник правды для подсветки, форматирования и настроек —
и для расширения VS Code, и для браузерного редактора во `my-ui-presets`.

Пакет ничего не знает ни про VS Code, ни про Vue. Единственная зависимость — `mkon`
(parse/stringify).

```
src/
  tokenize.js               свой токенизатор (без TextMate, oniguruma и wasm)
  tokens.js                 тип токена → CSS-класс / семантический тип VS Code
  options.schema.json       единственное объявление опций форматирования
  format.js                 formatMkon / validateMkon / resolveFormatOptions
  language-configuration.json  скобки, комментарии, auto-close (VS Code и Monaco)
  theme.css                 палитра подсветки (--mkon-*), зависимая от color-scheme
  vscode.js                 токены → SemanticTokens для расширения
```

## Почему свой токенизатор

TextMate-движок (Shiki/Monaco + oniguruma.wasm) — это ~300 КБ gzip. Для инпута
с подсветкой в браузере это не оправдано: `tokenize.js` весит единицы килобайт
и не тянет ассетов. Правила повторяют `mkon` (spec/comma.md), поэтому подсветка
совпадает с VS Code на обычных файлах.

## Форматирование

```js
import { formatMkon, validateMkon, resolveFormatOptions } from 'mkon-language'

formatMkon(text, { quotes: 'all' }, { tabSize: 2, eol: '\n' })
// options: любые ключи из options.schema.json; 'auto' → tabSize/eol редактора

validateMkon(text) // [{ reason, offset, line, column }]
```

`FORMAT_OPTIONS` и `FORMAT_DEFAULTS` строятся из `options.schema.json`, а не
объявляются отдельно: новая опция добавляется только в схему.

## Браузер (Vue)

```js
import { tokenize, TOKEN_CLASS } from 'mkon-language'
```

Готовый компонент — `MkonEditor` в `my-ui-presets`. Палитра подсветки лежит в
`mkon-language/theme.css` и подключается самим компонентом: цвета объявлены через
`light-dark()` и следуют `color-scheme` темы приложения (в `my-ui-presets.scss`
их больше нет).

## VS Code

В расширении не нужна TextMate-грамматика: те же токены отдаются через
`DocumentSemanticTokensProvider`.

```js
import * as vscode from 'vscode'
import { tokenize } from 'mkon-language'
import { SEMANTIC_TOKEN_TYPES, encodeSemanticTokens } from 'mkon-language/vscode'

const legend = new vscode.SemanticTokensLegend(SEMANTIC_TOKEN_TYPES, [])

context.subscriptions.push(
  vscode.languages.registerDocumentSemanticTokensProvider(
    { language: 'mkon' },
    {
      provideDocumentSemanticTokens(document) {
        const text = document.getText()
        return new vscode.SemanticTokens(encodeSemanticTokens(text, tokenize(text)))
      }
    },
    legend
  )
)
```

В `package.json` расширения:

```json
{
  "contributes": {
    "configurationDefaults": {
      "[mkon]": { "editor.semanticHighlighting.enabled": true }
    }
  }
}
```

Настройки: `contributes.configuration` в `package.json` генерируется из
`options.schema.json` скриптом `scripts/prepare.mjs` (запускается в `compile` и
`package`), а `getOptions()` больше не перечисляет ключи руками.

Ссылку на файл (`"configuration": "./dist/configuration.json"`) VS Code не
поддерживает — такой манифест роняет регистрацию всех настроек, поэтому блок
вшивается объектом и сверяется через `pnpm run check:manifest`.

Использование в расширении:

```js
import { FORMAT_OPTIONS, resolveFormatOptions } from 'mkon-language'

const config = vscode.workspace.getConfiguration('mkon-vsc')
const props = Object.fromEntries(FORMAT_OPTIONS.map(o => [o.key, config.get(o.key)]))
formatOptions = resolveFormatOptions(props)
```

После перехода на semantic tokens `contributes.grammars` и `syntaxes/mkon.tmLanguage`
можно удалить.

## Установка в workspace

```bash
pnpm install --no-frozen-lockfile
```

После этого `my-ui-presets` (и расширение, если оно в этом workspace) видят пакет
как `workspace:*`.
