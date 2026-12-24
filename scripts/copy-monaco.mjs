// Serve the editor from our own domain. Loading it from a public CDN would let that CDN
// run code on a page that asks people to sign transactions.
import { cpSync, rmSync } from 'node:fs'
rmSync('public/monaco', { recursive: true, force: true })
cpSync('node_modules/monaco-editor/min/vs', 'public/monaco/vs', { recursive: true })
