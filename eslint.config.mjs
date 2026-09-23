import { defineConfig, globalIgnores } from 'eslint/config'
import { fixupConfigRules } from '@eslint/compat'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  // eslint-config-next 16.3 bundles plugins written against the ESLint 9 rule API;
  // fixupConfigRules shims the context methods ESLint 10 removed. nextTs must come
  // after nextVitals: its TypeScript parser replaces Next's Babel parser for .js/.mjs
  // files, which fails on ESLint 10 ('scopeManager.addGlobals is not a function').
  ...fixupConfigRules([...nextVitals, ...nextTs]),
  globalIgnores(['.next/**', 'out/**', 'build/**', '.vercel/**', 'next-env.d.ts']),
])
