const { spawn } = require('node:child_process')
const { createReadStream, createWriteStream } = require('node:fs')
const { once } = require('node:events')

const newline = String.fromCharCode(10)

async function childMode() {
  const input = createReadStream(null, { fd: 3, autoClose: false })
  const output = createWriteStream(null, { fd: 3, autoClose: false })
  let buffer = ''
  input.on('data', chunk => {
    buffer += chunk.toString()
    const index = buffer.indexOf(newline)
    if (index < 0) return
    const message = JSON.parse(buffer.slice(0, index))
    output.write(JSON.stringify({ type: 'pong', requestId: message.requestId }) + newline)
  })
}

async function parentMode() {
  const child = spawn(process.execPath, [__filename, '--child'], {
    stdio: ['ignore', 'ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  })
  const pipe = child.stdio[3]
  if (!pipe) throw new Error('fd3 pipe was not created')
  let childStderr = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', chunk => { childStderr += chunk })

  const responsePromise = new Promise((resolve, reject) => {
    let buffer = ''
    const timeout = setTimeout(() => reject(new Error('fd3 pipe response timed out: ' + childStderr)), 5_000)
    pipe.on('data', chunk => {
      buffer += chunk.toString()
      const index = buffer.indexOf(newline)
      if (index < 0) return
      clearTimeout(timeout)
      resolve(JSON.parse(buffer.slice(0, index)))
    })
  })

  pipe.write(JSON.stringify({ type: 'ping', requestId: 'probe-1' }) + newline)
  const response = await responsePromise
  if (response.type !== 'pong' || response.requestId !== 'probe-1') {
    throw new Error('fd3 pipe round-trip returned an invalid response')
  }
  pipe.end()
  await once(child, 'close')
  process.stdout.write('Inherited fd3 duplex pipe round-trip passed.' + newline)
}

if (process.argv[2] === '--child') void childMode()
else void parentMode().catch(error => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + newline)
  process.exitCode = 1
})
