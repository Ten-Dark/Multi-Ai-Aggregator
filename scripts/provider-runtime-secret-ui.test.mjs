import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const componentPath = new URL('../src/renderer/components/RuntimeProvidersPanel.tsx', import.meta.url)
const component = await fs.readFile(fileURLToPath(componentPath), 'utf8')

test('keeps API keys out of React state and clears the uncontrolled input before IPC', () => {
  assert.match(component, /const apiKeyInputRef = useRef<HTMLInputElement \| null>\(null\)/)
  assert.match(component, /<input ref=\{apiKeyInputRef\} type="password"/)
  assert.doesNotMatch(component, /form\.apiKey/)
  assert.doesNotMatch(component, /apiKey:\s*string/)

  const saveStart = component.indexOf('const save = async () => {')
  const keyRead = component.indexOf('const apiKey = apiKeyInputRef.current?.value.trim()', saveStart)
  const inputClear = component.indexOf("apiKeyInputRef.current.value = ''", keyRead)
  const ipcCall = component.indexOf('window.aggregator.saveRuntimeProvider(config)', saveStart)

  assert.ok(saveStart >= 0, 'save handler exists')
  assert.ok(keyRead > saveStart, 'key is read only inside the save handler')
  assert.ok(inputClear > keyRead, 'password input is cleared after reading the key')
  assert.ok(ipcCall > inputClear, 'IPC is invoked only after the input has been cleared')
})
