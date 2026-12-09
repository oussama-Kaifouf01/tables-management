import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(join(root, 'web/frontend/package.json'))
const i18next = require('i18next')
const ts = require('typescript')
for (const [source, locale] of [['web/frontend/src', 'web/frontend/src/locales'], ['web/marketplace/components', 'web/marketplace/locales']]) {
  const en = JSON.parse(readFileSync(join(root, locale, 'en.json')))
  const it = JSON.parse(readFileSync(join(root, locale, 'it.json')))
  const ui = JSON.parse(readFileSync(join(root, locale, 'ui-it.json')))
  function compare(a, b, prefix = '') {
    for (const [key, value] of Object.entries(a)) {
      assert.ok(b && key in b, `Missing Italian key ${prefix}${key}`)
      if (value && typeof value === 'object') compare(value, b[key], `${prefix}${key}.`)
    }
  }
  compare(en, it)
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (/\.[jt]sx?$/.test(file)) {
        const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
        function visit(node) {
          if (ts.isCallExpression(node) && node.expression.getText(ast) === 'translateUi' && ts.isStringLiteral(node.arguments[0])) {
            const key = node.arguments[0].text
            assert.ok(Object.hasOwn(ui, key), `${file}: missing UI translation ${key}`)
            const placeholders = [...String(ui[key]).matchAll(/{{(\w+)}}/g)].map(m => m[1])
            for (const name of placeholders) assert.ok(key.includes(`{{${name}}}`), `${key}: unknown placeholder ${name}`)
          }
          ts.forEachChild(node, visit)
        }
        visit(ast)
      }
    }
  }
  walk(join(root, source))
  const instance = i18next.createInstance()
  await instance.init({ lng: 'it', fallbackLng: 'en', resources: { it: { ui } }, interpolation: { escapeValue: false } })
  const t = text => instance.t(text, { ns: 'ui', keySeparator: false, nsSeparator: false, defaultValue: text })
  assert.equal(t('Your order'), source.includes('marketplace') ? 'Il tuo ordine' : ui['Your order'] ?? 'Your order')
  assert.equal(t('A new untranslated phrase'), 'A new untranslated phrase')
  await instance.changeLanguage('en')
  assert.equal(t('Your order'), 'Your order')
}
console.log('Italian dictionary coverage, UI keys, interpolation and English fallback checks passed.')
