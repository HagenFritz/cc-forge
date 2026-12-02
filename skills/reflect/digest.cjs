#!/usr/bin/env node
// cc-forge /reflect transcript digest. Stops at the session's first /reflect
// invocation so a re-run never reflects on its own earlier turns.

'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')

const USAGE = 'usage: digest.cjs --out-dir <path> [--session <id>]'
const CHUNK_CHARS = 200000
const CAPS = { U: 2000, T: 200, R: 150, ERR: 400 }
const REFLECT_COMMAND = /<command-name>\/(?:forge:)?reflect<\/command-name>|^\s*\/(?:forge:)?reflect\b/
const REFLECT_SKILL = /^(?:forge:)?reflect$/
const INTERRUPT = /^\[Request interrupted by user/
const PERSISTED = /<persisted-output>[\s\S]*?tool-results\/([^\s/]+)/
const HARNESS_PREFIXES = ['<task-notification>', '<local-command']

function usageError(msg) {
  process.stderr.write(`reflect: ${msg}; ${USAGE}\n`)
  process.exit(2)
}

function fail(msg) {
  process.stderr.write(`reflect: ${msg}\n`)
  process.exit(1)
}

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]
    const value = argv[i + 1]
    if (flag !== '--out-dir' && flag !== '--session') usageError(`unknown argument "${flag}"`)
    if (!value) usageError(`${flag} needs a value`)
    args[flag.slice(2)] = value
  }
  if (!args['out-dir']) usageError('missing --out-dir')
  const session = args.session || process.env.CLAUDE_CODE_SESSION_ID
  if (!session) usageError('no --session and CLAUDE_CODE_SESSION_ID is unset')
  if (!/^[0-9a-f-]+$/i.test(session)) usageError(`not a session id: "${session}"`)
  return { outDir: path.resolve(args['out-dir']), session }
}

function findTranscript(session) {
  const root = path.join(os.homedir(), '.claude', 'projects')
  const hits = fs.readdirSync(root)
    .map((dir) => path.join(root, dir, `${session}.jsonl`))
    .filter((p) => fs.existsSync(p))
  if (hits.length !== 1) fail(`expected one transcript for session ${session}, found ${hits.length}`)
  return hits[0]
}

function readEntries(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line, i) => {
    try {
      return JSON.parse(line)
    } catch {
      fail(`${file}:${i + 1} is not valid JSON`)
    }
  })
}

function flat(text) {
  return String(text).replace(/\s+/g, ' ').trim()
}

function cap(tag, text) {
  const t = flat(text)
  const max = CAPS[tag]
  return max && t.length > max ? `${t.slice(0, max)}…` : t
}

function resultText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.filter((b) => b.type === 'text').map((b) => b.text).join(' ')
}

function isReflect(entry) {
  if (entry.type === 'user' && !entry.isMeta && typeof entry.message?.content === 'string') {
    return REFLECT_COMMAND.test(entry.message.content)
  }
  if (entry.type === 'assistant' && Array.isArray(entry.message?.content)) {
    return entry.message.content.some((b) => b.type === 'tool_use' && b.name === 'Skill' && REFLECT_SKILL.test(b.input?.skill || ''))
  }
  return false
}

function userString(text) {
  if (HARNESS_PREFIXES.some((p) => text.startsWith(p))) return []
  const name = /<command-name>([^<]*)<\/command-name>/.exec(text)
  if (name) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)
    return [`U: ${cap('U', `${name[1]} ${args ? args[1] : ''}`)}`]
  }
  return [`U: ${cap('U', text)}`]
}

function toolResult(block) {
  const text = resultText(block.content)
  const stub = PERSISTED.exec(text)
  if (stub) return `${block.is_error ? 'ERR' : 'R'}: [large output: tool-results/${stub[1]}]`
  if (block.is_error) return `ERR: ${cap('ERR', text)}`
  return `R: ${cap('R', text)}`
}

function linesFor(entry, state) {
  if (entry.type === 'system') {
    if (entry.subtype !== 'compact_boundary') return []
    state.compacted = true
    const meta = entry.compactMetadata || {}
    return [`SYS: compaction boundary (${meta.trigger || 'unknown'} trigger, ${meta.preTokens ?? '?'} tokens before)`]
  }
  if (entry.type === 'user') {
    if (entry.isMeta || entry.isCompactSummary) return []
    const content = entry.message?.content
    if (typeof content === 'string') return userString(content)
    if (!Array.isArray(content)) return []
    const out = []
    for (const block of content) {
      if (block.type === 'tool_result') out.push(toolResult(block))
      else if (block.type === 'text' && INTERRUPT.test(block.text)) out.push(`SYS: ${flat(block.text)}`)
      else if (block.type === 'text') out.push(`U: ${cap('U', block.text)}`)
    }
    return out
  }
  if (entry.type === 'assistant') {
    const out = []
    for (const block of entry.message?.content || []) {
      if (block.type === 'text' && block.text.trim()) out.push(`A: ${flat(block.text)}`)
      else if (block.type === 'tool_use') {
        state.toolUseIds.add(block.id)
        out.push(`T: ${cap('T', `${block.name} ${JSON.stringify(block.input)}`)}`)
      }
    }
    return out
  }
  return []
}

function digestEntries(entries, state, stopAtReflect) {
  const groups = []
  for (const entry of entries) {
    if (stopAtReflect && isReflect(entry)) {
      state.stoppedAtReflect = true
      break
    }
    const lines = linesFor(entry, state).map((l) => `L${++state.n} ${l}`)
    if (lines.length) groups.push({ text: `${lines.join('\n')}\n`, first: state.n - lines.length + 1, last: state.n })
  }
  return groups
}

function writeChunks(groups, outDir) {
  const chunks = []
  let current = null
  for (const g of groups) {
    if (!current || (current.text.length + g.text.length > CHUNK_CHARS && current.text.length > 0)) {
      current = { text: '', first: g.first, last: g.last }
      chunks.push(current)
    }
    current.text += g.text
    current.last = g.last
  }
  return chunks.map((c, i) => {
    const file = path.join(outDir, `chunk-${String(i + 1).padStart(2, '0')}.txt`)
    fs.writeFileSync(file, c.text)
    return { file, lines: [c.first, c.last], chars: c.text.length }
  })
}

function writeSubagents(sessionDir, state, outDir) {
  const dir = path.join(sessionDir, 'subagents')
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^agent-.*\.jsonl$/.test(f)).sort() : []
  const runs = files.map((run) => {
    const metaPath = path.join(dir, run.replace(/\.jsonl$/, '.meta.json'))
    if (!fs.existsSync(metaPath)) fail(`subagent run ${run} has no ${path.basename(metaPath)}`)
    return { run, meta: JSON.parse(fs.readFileSync(metaPath, 'utf8')) }
  }).filter(({ meta }) => state.toolUseIds.has(meta.toolUseId))
  if (runs.length === 0) return { file: null, count: 0 }
  const first = state.n + 1
  let text = ''
  for (const { run, meta } of runs) {
    text += `## ${run.replace(/\.jsonl$/, '')} — ${meta.agentType}: ${flat(meta.description || '')}\n`
    text += digestEntries(readEntries(path.join(dir, run)), state, false).map((g) => g.text).join('')
    text += '\n'
  }
  const file = path.join(outDir, 'subagents.txt')
  fs.writeFileSync(file, text)
  return { file, count: runs.length, lines: [first, state.n], chars: text.length }
}

function main() {
  const { outDir, session } = parseArgs(process.argv.slice(2))
  const transcript = findTranscript(session)
  const entries = readEntries(transcript)
  fs.mkdirSync(outDir, { recursive: true })

  const state = { n: 0, compacted: false, stoppedAtReflect: false, toolUseIds: new Set() }
  const chunks = writeChunks(digestEntries(entries, state, true), outDir)
  const subagents = writeSubagents(transcript.replace(/\.jsonl$/, ''), state, outDir)

  const manifest = {
    session_id: session,
    transcript,
    cwd: entries.find((e) => e.cwd)?.cwd ?? null,
    stopped_at_reflect: state.stoppedAtReflect,
    compaction_seen: state.compacted,
    chunks,
    subagents,
  }
  const manifestPath = path.join(outDir, 'manifest.json')
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  process.stdout.write(`${manifestPath}\n`)
}

main()
