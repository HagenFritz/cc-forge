#!/usr/bin/env node
// One-time backfill of the `models:` frontmatter field in workflow docs.
// Dry run unless --write is given. Git and gh are only ever read.
// Run --write with no other session, /tree or /land active: they can rewrite or copy a doc mid-run.

'use strict'

const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const USAGE = 'usage: backfill-models.cjs [--write] <repo-path>...'
const PROJECTS = path.join(os.homedir(), '.claude', 'projects')
const RECENT_MS = 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const GRAPHQL_BATCH = 20
const COMMITS_PER_PR = 100

// Per docs/ folder: the stage name used when no transcript names the skill, and the skills that contribute.
const FOLDERS = {
  brainstorms: { stage: 'brainstorm', skills: ['brainstorm', 'brainstorm-walk'] },
  plans: { stage: 'blueprint', skills: ['blueprint', 'blueprint-deepen', 'blueprint-walk', 'deprecate'] },
  work: { stage: 'work', skills: ['work'] },
  reviews: { stage: 'review', skills: ['deep-review', 'quick-review', 'review-sweep', 'review-walk'] },
  tests: { stage: 'test-plan', skills: ['test-plan', 'test-plan-walk', 'test-plan-run'] },
  reflections: { stage: 'reflect', skills: ['reflect'] },
  handoff: { stage: 'compact-prep', skills: ['compact-prep'] },
  solutions: { stage: 'compound', skills: ['compound'] },
  ideation: { stage: 'ideate', skills: ['ideate'] },
  initiatives: { stage: 'initiative', skills: ['initiative'] },
  triage: { stage: 'triage-issue', skills: ['triage-issue'] },
  'side-quests': { stage: 'side-quest', skills: ['side-quest'] },
  deprecations: { stage: 'deprecate', skills: ['deprecate'] },
}
const DOC_SKILLS = new Set(Object.values(FOLDERS).flatMap((f) => f.skills))
// The agents each skill dispatches; a skill not listed dispatches none. Any other agent in a window
// was asked for in chat and is not the skill's work.
const REVIEW_AGENTS = /^forge:(?:review:(?!second-opinion$)|research:learnings-researcher$)/
const PAIR_AGENTS = /^forge:research:(?:repo-research-analyst|git-history-analyzer)$/
const SKILL_AGENTS = {
  blueprint: /^forge:(?:research:(?:repo-research-analyst|learnings-researcher|best-practices-researcher|framework-docs-researcher)|workflow:spec-flow-analyzer)$/,
  'blueprint-deepen': /^forge:(?:research:(?:repo-research-analyst|learnings-researcher|best-practices-researcher|framework-docs-researcher|git-history-analyzer)|workflow:spec-flow-analyzer|review:(?:architecture-strategist|pattern-recognition-specialist|data-integrity-guardian|(?:performance-oracle|security-sentinel)-(?:python|typescript)))$/,
  ideate: /^(?:general-purpose|forge:research:(?:learnings-researcher|issue-intelligence-analyst))$/,
  compound: /^(?:general-purpose|forge:review:(?:data-integrity-guardian|code-simplicity-reviewer|(?:python|typescript)-reviewer|(?:performance-oracle|security-sentinel)-(?:python|typescript)))$/,
  work: /^(?:general-purpose|forge:workflow:scope-observer)$/,
  'deep-review': REVIEW_AGENTS,
  'quick-review': REVIEW_AGENTS,
  'review-sweep': /^forge:review:second-opinion$/,
  'test-plan': /^forge:test-plan:(?!test-writer$)/,
  'test-plan-run': /^forge:test-plan:test-writer$/,
  reflect: /^forge:workflow:session-/,
  'triage-issue': PAIR_AGENTS,
  deprecate: PAIR_AGENTS,
}
// These end a window without opening one. Any other command (/model, /tldr, or the /ifc that
// /review-walk runs on a defer) happens inside the surrounding skill's run and changes nothing.
const ENDING_SKILLS = new Set(['tree', 'push', 'open-pr', 'review-push', 'land', 'doc-trim', 'commit-all', 'simplify', 'stand-up'])

const FOLDER_RE = Object.keys(FOLDERS).join('|')
const DOC_PATH = new RegExp(`^(?:(.*)/)?(docs/(${FOLDER_RE})/.+\\.md)$`)
const DOC_IN_COMMAND = new RegExp(`[^\\s'"\`=:;|&<>()*{}]*docs/(?:${FOLDER_RE})/[^\\s'"\`;|&<>()*{}]+\\.md`, 'g')
const BASH_COPY = /\b(?:cp|mv)\s/
const BASH_WRITE = /\bsed\s+(?:-\w+\s+)*-i|\bperl\s+-\w*i|\b(?:python3?|node|tee)\s|>>?\s*["']?(?:\$|[^\s"']*docs\/)/
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n(?=---[ \t]*(?:\r?\n|$))/
const MODELS_BLOCK = /^models:.*\r?\n(?:[ \t]+.*\r?\n|- .*\r?\n)*/m
const TRAILER = /^co-authored-by:\s*claude (opus|sonnet|haiku|fable) (\d+(?:\.\d+)?)(?:\s*\([^)]*\))?\s*</gim
// Between these dates /ship told every session to sign as Opus 4.6, whichever model was running.
const TEMPLATE_CREDIT = { model: 'claude-opus-4-6', from: '2026-04-02', to: '2026-11-25' }

const CHILD_ENV ={ ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GH_PROMPT_DISABLED: '1' }

function fail(msg) {
  process.stderr.write(`backfill-models: ${msg}\n`)
  process.exit(1)
}

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, {
    cwd, env: CHILD_ENV, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: cmd === 'gh' ? 90000 : 20000, killSignal: 'SIGKILL',
  })
}

function errText(err) {
  return String(err.stderr || err.message).trim().split('\n')[0]
}

// --- Repos and docs

function loadRepo(arg) {
  const roots = run('git', ['worktree', 'list', '--porcelain'], path.resolve(arg)).split('\n')
    .filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).filter((p) => fs.existsSync(p))
  const main = roots[0]
  const url = run('git', ['remote', 'get-url', 'origin'], main).trim()
  const gh = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url)
  return { main, roots, owner: gh?.[1], name: gh?.[2], docs: new Map(), touches: new Map(), dropped: new Map() }
}

function walkDocs(root, rel, out) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const child = `${rel}/${e.name}`
    if (e.isDirectory()) {
      if (e.name !== '.raw' && !e.name.endsWith('.evidence') && child !== 'docs/tests/inbox') walkDocs(root, child, out)
    } else if (e.isFile() && e.name.endsWith('.md')) out.push(child)
  }
}

function frontmatter(text) {
  const fm = {}
  for (const line of (FRONTMATTER.exec(text)?.[0] ?? '').split(/\r?\n/)) {
    const kv = /^([A-Za-z_]+):\s*(.*?)\s*$/.exec(line)
    if (kv) fm[kv[1]] = kv[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return fm
}

function readCopy(file) {
  const bytes = fs.readFileSync(file)
  const text = bytes.toString('utf8')
  const head = FRONTMATTER.exec(text)?.[0] ?? null
  return {
    file, text, head, mtimeMs: fs.statSync(file).mtimeMs, block: head && (MODELS_BLOCK.exec(head)?.[0] ?? null), utf8: Buffer.from(text).equals(bytes),
  }
}

function loadDocs(repo) {
  const tracked = new Set()
  for (const root of repo.roots) {
    for (const rel of run('git', ['ls-files', '-z', '--', 'docs'], root).split('\0')) tracked.add(rel)
    for (const folder of Object.keys(FOLDERS)) {
      if (!fs.existsSync(path.join(root, 'docs', folder))) continue
      const rels = []
      walkDocs(root, `docs/${folder}`, rels)
      for (const rel of rels) {
        if (!repo.docs.has(rel)) repo.docs.set(rel, { rel, folder, copies: [] })
        repo.docs.get(rel).copies.push(readCopy(path.join(root, rel)))
      }
    }
  }
  for (const doc of repo.docs.values()) {
    doc.fm = frontmatter(doc.copies[0].text)
    doc.skip = skipReason(doc, tracked.has(doc.rel))
  }
}

function skipReason(doc, tracked) {
  if (tracked) return 'tracked by git'
  if (doc.copies.some((c) => c.head === null)) return 'no frontmatter'
  if (doc.copies.some((c) => !c.utf8)) return 'not valid UTF-8'
  const blocks = new Set(doc.copies.map((c) => c.block))
  if (!blocks.has(null)) return 'already has models'
  if (blocks.size > 2) return 'copies already carry different models'
  // /tree copies docs without their times, so a copy only counts as changed when no older copy has the same text.
  const oldest = new Map()
  for (const c of doc.copies) {
    const text = c.block ? c.text.replace(c.block, () => '') : c.text
    oldest.set(text, Math.min(c.mtimeMs, oldest.get(text) ?? Infinity))
  }
  return Math.max(...oldest.values()) > Date.now() - RECENT_MS ? 'changed in the last hour' : null
}

// --- Transcripts

// Splits on \n bytes only: transcripts hold raw U+2028, which readline treats as a line break.
function* entries(file) {
  const buf = fs.readFileSync(file)
  let n = 0
  for (let start = 0; start < buf.length;) {
    let end = buf.indexOf(10, start)
    if (end === -1) end = buf.length
    n++
    if (end > start) {
      let entry
      try {
        entry = JSON.parse(buf.toString('utf8', start, end))
      } catch {
        if (end === buf.length) return
        fail(`${file}:${n} is not valid JSON`)
      }
      yield entry
    }
    start = end + 1
  }
}

function under(dir, parent) {
  return dir === parent || dir.startsWith(`${parent}/`)
}

function repoOf(base, repos, inside) {
  return repos.find((r) => base.startsWith(`${r.main}-worktrees/`) || r.roots.some((root) => (inside ? under(base, root) : base === root)))
}

// Sessions moved here from another Mac keep that machine's home directory in their paths.
function localHome(p) {
  return p.replace(/^\/Users\/[^/]+(?=\/|$)/, () => os.homedir())
}

function resolveDoc(p, cwd, repos) {
  const m = DOC_PATH.exec(p)
  if (!m) return null
  const [, base = '', rel] = m
  const repo = base.startsWith('/') ? repoOf(localHome(base), repos, false) : /^(?:\.|\$.*)?$/.test(base) ? repoOf(localHome(cwd || ''), repos, true) : null
  return repo && { repo, rel }
}

function docWrites(block, cwd, repos) {
  const { name, input = {} } = block
  if (name === 'Write' || name === 'Edit') {
    const doc = resolveDoc(input.file_path || '', cwd, repos)
    return doc ? [{ ...doc, kind: name }] : []
  }
  const command = name === 'Bash' ? input.command || '' : ''
  const kind = BASH_WRITE.test(command) ? 'Bash' : BASH_COPY.test(command) ? 'Copy' : null
  if (!kind) return []
  return [...new Set(command.match(DOC_IN_COMMAND) || [])]
    .map((p) => resolveDoc(p, cwd, repos)).filter(Boolean).map((doc) => ({ ...doc, kind }))
}

function failedCalls(entry, into) {
  const content = entry.message?.content
  if (!Array.isArray(content)) return
  for (const b of content) if (b.type === 'tool_result' && b.is_error) into.add(b.tool_use_id)
}

function readRun(file, repos) {
  const events = []
  const failed = new Set()
  for (const entry of entries(file)) {
    const ts = Date.parse(entry.timestamp)
    if (entry.type === 'user') {
      failedCalls(entry, failed)
      const text = entry.message?.content
      const command = typeof text === 'string' && !entry.isMeta && /^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>\/([^<]+)<\/command-name>/.exec(text)
      if (command) events.push({ ts, skill: command[1] })
    } else if (entry.type === 'assistant') {
      if (entry.message.model !== '<synthetic>') events.push({ ts, model: entry.message.model, effort: entry.effort })
      for (const b of entry.message.content || []) {
        if (b.type !== 'tool_use') continue
        events.push({ ts, id: b.id, skill: b.name === 'Skill' ? b.input?.skill || '' : undefined, writes: docWrites(b, entry.cwd, repos) })
      }
    }
  }
  return events.filter((e) => !failed.has(e.id))
}

function readSession(file, subagentDir, repos) {
  const windows = []
  const calls = new Map()
  const open = (skill) => windows.push({ skill, messages: [], agents: [], writes: [] })
  open(null)
  for (const e of readRun(file, repos)) {
    const window = windows[windows.length - 1]
    if (e.id) {
      calls.set(e.id, { ts: e.ts, window })
      for (const w of e.writes) window.writes.push({ ...w, ts: e.ts })
    } else if (e.model) window.messages.push(e)
    if (e.skill !== undefined) {
      const skill = e.skill.replace(/^forge:/, '')
      if (DOC_SKILLS.has(skill)) open(skill)
      else if (ENDING_SKILLS.has(skill)) open(null)
    }
  }
  const files = subagentDir ? fs.readdirSync(subagentDir).filter((f) => /^agent-.*\.jsonl$/.test(f)).sort() : []
  for (const f of files) {
    const metaPath = path.join(subagentDir, f.replace(/\.jsonl$/, '.meta.json'))
    if (!fs.existsSync(metaPath)) fail(`subagent run ${path.join(subagentDir, f)} has no ${path.basename(metaPath)}`)
    let meta
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
    } catch (err) {
      fail(`${metaPath}: ${errText(err)}`)
    }
    const events = readRun(path.join(subagentDir, f), repos)
    const call = calls.get(meta.toolUseId)
    const first = events.find((e) => e.model)
    if (!call || !first) continue
    const agent = { type: meta.agentType, model: first.model, effort: first.effort, ts: call.ts }
    call.window.agents.push(agent)
    for (const e of events) for (const w of e.writes || []) call.window.writes.push({ ...w, ts: e.ts, agent })
  }
  for (const window of windows) {
    window.agents.sort((a, b) => a.ts - b.ts)
    recordTouches(window)
  }
}

function recordTouches(window) {
  const byDoc = new Map()
  for (const w of window.writes.sort((a, b) => a.ts - b.ts)) {
    const touch = byDoc.get(w.repo)?.get(w.rel)
    if (touch) {
      touch.writes.push(w)
      continue
    }
    if (!byDoc.has(w.repo)) byDoc.set(w.repo, new Map())
    byDoc.get(w.repo).set(w.rel, { window, first: w.ts, writes: [w] })
  }
  for (const [repo, touches] of byDoc) {
    for (const [rel, touch] of touches) {
      if (!repo.touches.has(rel)) repo.touches.set(rel, [])
      repo.touches.get(rel).push(touch)
    }
  }
}

// A session that moves into a worktree can leave its subagents under a different project directory.
function readTranscripts(repos) {
  const sessions = []
  const subagentDirs = new Map()
  for (const project of fs.readdirSync(PROJECTS, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    const dir = path.join(PROJECTS, project.name)
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.jsonl')) sessions.push(path.join(dir, e.name))
      const sub = path.join(dir, e.name, 'subagents')
      if (e.isDirectory() && fs.existsSync(sub)) subagentDirs.set(e.name, sub)
    }
  }
  for (const file of sessions) readSession(file, subagentDirs.get(path.basename(file, '.jsonl')), repos)
}

// --- Entries

function nearFileDate(rel, ts) {
  const m = /^(\d{4})-(\d{2})-(\d{2})-/.exec(path.basename(rel))
  if (!m) return true
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
  return ts >= day - DAY_MS && ts < day + 2 * DAY_MS
}

function transcriptEntries(doc, touches, dropped) {
  const { stage, skills } = FOLDERS[doc.folder]
  const known = (t) => skills.includes(t.window.skill)
  const sorted = [...touches].sort((a, b) => a.first - b.first)
  const creator = sorted.find((t) => {
    const kinds = t.writes.map((w) => w.kind)
    return nearFileDate(doc.rel, t.first) && (kinds.includes('Write') || (known(t) && (kinds.includes('Bash') || kinds.includes('Copy'))))
  })
  const merged = new Map()
  const add = (skill, role, { model, effort }) => {
    const key = [skill, role, model, effort].join('|')
    const entry = merged.get(key) || merged.set(key, { skill, role, model, effort, runs: 0 }).get(key)
    entry.runs++
  }
  for (const touch of sorted) {
    if (touch !== creator && !known(touch)) continue
    const skill = known(touch) ? touch.window.skill : stage
    // A /model switch after the window's last write to the doc is not a contribution. Agents get no such
    // cut-off: a judge's or second opinion's verdicts can reach the doc through a script that never names it.
    const last = touch.writes[touch.writes.length - 1].ts
    for (const m of touch.window.messages) if (m.ts <= last) add(skill, 'main', m)
    // A Bash call naming the doc may only read it, as a report renderer's does, so it does not make an agent a writer.
    const writers = new Set(touch.writes.filter((w) => w.kind === 'Write' || w.kind === 'Edit').map((w) => w.agent))
    for (const a of touch.window.agents) {
      const role = skill === 'work' && a.type === 'general-purpose' ? 'worker' : a.type.split(':').pop()
      if (writers.has(a) || (known(touch) && SKILL_AGENTS[skill]?.test(a.type))) add(skill, role, a)
      else if (known(touch)) {
        const key = `${skill}, ${role}`
        if (!dropped.has(key)) dropped.set(key, new Set())
        dropped.get(key).add(a)
      }
    }
  }
  // A skill named <artifact>-<action> only edits a doc that already exists.
  return { found: [...merged.values()], hasCreator: Boolean(creator) && !/-(?:walk|deepen|sweep|run)$/.test(creator.window.skill) }
}

function modelsBlock(list) {
  const lines = list.map((e) => {
    if (!/^claude-[a-z0-9.-]+$/.test(e.model)) fail(`unexpected model "${e.model}"`)
    if (!/^[a-z0-9-]+$/.test(e.role)) fail(`unexpected role "${e.role}"`)
    if (e.effort && !/^(?:[a-z]+|\d+(?:\.\d+)?)$/.test(e.effort)) fail(`unexpected effort "${e.effort}"`)
    const parts = [`skill: ${e.skill}`, `role: ${e.role}`, `model: ${e.model}`]
    if (e.effort) parts.push(`effort: ${e.effort}`)
    if (e.role !== 'main' && e.runs > 1) parts.push(`runs: ${e.runs}`)
    return `  - {${parts.join(', ')}}`
  })
  return ['models:', ...lines, ''].join('\n')
}

// --- Commits

function branchRef(value) {
  const pr = /\bPR #(\d+)/.exec(value || '')
  if (pr) return `#${pr[1]}`
  return /(?:^|\s)([A-Za-z0-9_-]+\/[A-Za-z0-9_./-]+)/.exec(value || '')?.[1] ?? null
}

// Plans and brainstorms name no branch: go through the earliest doc that cites them.
function docBranch(repo, doc) {
  const own = branchRef(doc.fm.target) || branchRef(doc.fm.branch) || (/^\d+$/.test(doc.fm.pr || '') ? `#${doc.fm.pr}` : null)
  if (own) return own
  const via = { plans: ['work', 'plan'], brainstorms: ['plans', 'origin'] }[doc.folder]
  if (!via) return null
  const citing = [...repo.docs.values()]
    .filter((d) => d.folder === via[0] && d.fm[via[1]] && path.basename(d.fm[via[1]]) === path.basename(doc.rel))
    .sort((a, b) => a.rel.localeCompare(b.rel))
  for (const d of citing) {
    const ref = docBranch(repo, d)
    if (ref) return ref
  }
  return null
}

function creditedModels(commits) {
  const counts = new Map()
  for (const { message, date } of commits) {
    const models = new Set([...message.matchAll(TRAILER)].map((m) => `claude-${m[1].toLowerCase()}-${m[2].replace('.', '-')}`))
    if (date >= TEMPLATE_CREDIT.from && date <= TEMPLATE_CREDIT.to) models.delete(TEMPLATE_CREDIT.model)
    for (const model of models) counts.set(model, (counts.get(model) || 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])
}

function localCommits(repo, branch) {
  const head = `refs/heads/${branch}`
  if (!run('git', ['for-each-ref', '--format=%(refname)', head], repo.main).split('\n').includes(head)) return []
  return run('git', ['log', '--format=%cs%n%B%x00', `refs/remotes/origin/main..${head}`], repo.main).split('\0')
    .map((c) => c.trim()).filter(Boolean).map((c) => ({ date: c.slice(0, 10), message: c.slice(11) }))
}

// gh exits non-zero when one alias names no PR; the rest of the data is still on stdout.
function graphql(repo, fields) {
  let out
  try {
    out = run('gh', ['api', 'graphql', '-f', `query={repository(owner:${JSON.stringify(repo.owner)},name:${JSON.stringify(repo.name)}){${fields}}}`], repo.main)
  } catch (err) {
    if (!err.stdout) throw err
    out = err.stdout
  }
  const parsed = JSON.parse(out)
  const failure = parsed.errors?.find((e) => e.type !== 'NOT_FOUND')
  if (failure || !parsed.data?.repository) throw new Error((failure || parsed.errors?.[0])?.message || 'no data')
  return parsed.data.repository
}

function readBranches(repo, refs) {
  const branches = new Map()
  const commitFields = `commits(first:${COMMITS_PER_PR}){totalCount nodes{commit{message committedDate}}}`
  for (let i = 0; i < refs.length; i += GRAPHQL_BATCH) {
    const batch = refs.slice(i, i + GRAPHQL_BATCH)
    let data = {}
    let error = null
    try {
      data = graphql(repo, batch.map((ref, n) => (ref.startsWith('#')
        ? `r${n}:pullRequest(number:${ref.slice(1)}){${commitFields}}`
        : `r${n}:pullRequests(headRefName:${JSON.stringify(ref)},first:5){nodes{${commitFields}}}`)).join(' '))
    } catch (err) {
      error = errText(err)
    }
    batch.forEach((ref, n) => {
      const prs = (data[`r${n}`]?.nodes ?? [data[`r${n}`]]).filter(Boolean)
      let commits = prs.flatMap((pr) => pr.commits.nodes.map(({ commit }) => ({ date: commit.committedDate.slice(0, 10), message: commit.message })))
      if (!error && !commits.length && !ref.startsWith('#')) commits = localCommits(repo, ref)
      branches.set(ref, {
        failed: error,
        credits: creditedModels(commits),
        truncated: prs.some((pr) => pr.commits.totalCount > COMMITS_PER_PR),
        unread: commits.length ? null : error || 'no PR and no local commits',
      })
    })
  }
  return branches
}

// --- Plan, report, write

function planRepo(repo) {
  const pending = []
  for (const doc of repo.docs.values()) {
    if (doc.skip) continue
    const { found, hasCreator } = transcriptEntries(doc, repo.touches.get(doc.rel) || [], repo.dropped)
    if (found.length) {
      doc.source = 'transcripts'
      doc.hasCreator = hasCreator
      doc.block = modelsBlock(found)
    } else pending.push(doc)
  }
  for (const doc of pending) doc.branch = docBranch(repo, doc)
  repo.branches = readBranches(repo, [...new Set(pending.map((d) => d.branch).filter(Boolean))])
  for (const doc of pending) {
    const branch = repo.branches.get(doc.branch)
    if (!branch) doc.skip = 'no evidence: names no branch'
    else if (branch.unread) doc.skip = 'no evidence: branch not read'
    else if (!branch.credits.length) doc.skip = 'no evidence: commits credit no model version'
    else if (branch.credits[1]?.[1] === branch.credits[0][1]) doc.skip = 'no evidence: commit credits tie'
    else {
      doc.source = 'commits'
      doc.credits = branch.credits
      doc.block = modelsBlock([{ skill: FOLDERS[doc.folder].stage, role: 'main', model: branch.credits[0][0] }])
    }
  }
  // A block this script did not write came from a live skill, which stamps only the checkout it ran in.
  for (const doc of repo.docs.values()) {
    const stamped = doc.copies.find((c) => c.block)
    if (!stamped || (doc.skip && !doc.skip.startsWith('no evidence'))) continue
    if (!doc.skip && doc.block === stamped.block.replace(/\r\n/g, '\n')) doc.source = 'unfinished'
    else doc.skip = 'one copy carries a live stamp'
  }
}

function otherHomes(doc) {
  const homes = doc.copies.flatMap((c) => c.text.match(/\/Users\/\w[\w.-]*(?=\/)/g) || [])
  return [...new Set(homes)].filter((home) => home !== os.homedir())
}

function report(repo) {
  const out = []
  const docs = [...repo.docs.values()].sort((a, b) => a.rel.localeCompare(b.rel))
  const section = (title, list, line) => {
    out.push('', `## ${title} (${list.length})`, '')
    for (const item of list) out.push(line(item))
  }
  const proposed = (d) => `${d.rel} (${d.copies.length} ${d.copies.length === 1 ? 'copy' : 'copies'})\n${d.block}`
  const planned = docs.filter((d) => !d.skip)
  const from = (source) => planned.filter((d) => d.source === source)
  const mixed = from('commits').filter((d) => d.credits.length > 1)

  out.push(`# ${repo.main} (${repo.roots.length} checkouts)`)
  section('From transcripts', from('transcripts'), proposed)
  section('From commits', from('commits'), (d) => `${proposed(d)}  via ${d.branch}\n`)
  section('Copies an interrupted run left without the field', from('unfinished'), proposed)
  section('Flag: creator not found in transcripts', from('transcripts').filter((d) => !d.hasCreator), (d) => d.rel)
  section('Flag: branch credits more than one model', mixed, (d) => `${d.rel}: ${d.credits.map(([m, n]) => `${m} x${n}`).join(', ')}`)
  section('Flag: doc holds paths under another home directory', docs.filter((d) => otherHomes(d).length), (d) => `${d.rel} (${otherHomes(d).join(', ')}) [${d.skip ? `skipped: ${d.skip}` : d.source}]`)
  section('Agents left out because the skill does not dispatch them', [...repo.dropped].sort(), ([key, agents]) => `${key}: ${agents.size}`)
  section('Branches not read', [...repo.branches].filter(([, b]) => b.unread), ([ref, b]) => `${ref}: ${b.unread}`)
  section(`PRs with more than ${COMMITS_PER_PR} commits, only the first ${COMMITS_PER_PR} counted`, [...repo.branches].filter(([, b]) => b.truncated), ([ref]) => ref)

  const reasons = new Map()
  for (const d of docs.filter((x) => x.skip)) reasons.set(d.skip, [...(reasons.get(d.skip) || []), d])
  for (const [reason, list] of [...reasons].sort()) section(`Skipped, ${reason}`, list, (d) => d.rel)

  out.push('', '## Totals', '', `docs in scope: ${docs.length}`, `from transcripts: ${from('transcripts').length}`,
    `from commits: ${from('commits').length} (${mixed.length} credit more than one model)`, `unfinished copies: ${from('unfinished').length}`)
  for (const [reason, list] of [...reasons].sort()) out.push(`skipped, ${reason}: ${list.length}`)
  process.stdout.write(`${out.join('\n')}\n\n`)
}

function writeCopy(copy, block) {
  const newline = copy.head.includes('\r\n') ? '\r\n' : '\n'
  const text = copy.head + block.replace(/\n/g, newline) + copy.text.slice(copy.head.length)
  const { atimeMs, mtimeMs, mode } = fs.statSync(copy.file)
  const tmp = `${copy.file}.models-tmp`
  try {
    fs.writeFileSync(tmp, text, { mode })
    fs.utimesSync(tmp, atimeMs / 1000, mtimeMs / 1000)
    fs.renameSync(tmp, copy.file)
  } catch (err) {
    fs.rmSync(tmp, { force: true })
    throw err
  }
}

// All copies are checked before the first is written, and the main copy goes last: /land replaces a main
// copy that differs from a newer worktree copy, so an interruption must never leave only main stamped.
function writeRepo(repo) {
  let written = 0
  const failures = []
  const skipped = []
  for (const doc of repo.docs.values()) {
    if (doc.skip) continue
    const changed = doc.copies.find((c) => !fs.existsSync(c.file) || fs.statSync(c.file).mtimeMs !== c.mtimeMs)
    if (changed) {
      skipped.push(changed.file)
      continue
    }
    for (const copy of doc.copies.filter((c) => !c.block).reverse()) {
      try {
        writeCopy(copy, doc.block)
      } catch (err) {
        failures.push(`${copy.file}: ${errText(err)}`)
        break
      }
      process.stdout.write(`wrote ${copy.file}\n`)
      written++
    }
  }
  process.stdout.write(`${repo.main}: wrote ${written} files, ${failures.length} failed, ${skipped.length} docs not written because they changed during the run\n`)
  for (const failure of failures) process.stdout.write(`failed: ${failure}\n`)
  for (const file of skipped) process.stdout.write(`changed during the run: ${file}\n`)
  if (failures.length || skipped.length) process.exitCode = 1
}

function main() {
  const args = process.argv.slice(2)
  const write = args.includes('--write')
  const paths = args.filter((a) => a !== '--write')
  if (!paths.length || paths.some((p) => p.startsWith('-'))) fail(USAGE)
  const started = Date.now()
  const repos = paths.map(loadRepo)
  for (const repo of repos) loadDocs(repo)
  readTranscripts(repos)
  for (const repo of repos) {
    planRepo(repo)
    report(repo)
  }
  // The docs have no history and a stamped doc is never revisited, so a write needs complete GitHub data.
  const failed = repos.flatMap((r) => [...r.branches].filter(([, b]) => b.failed).map(([ref, b]) => `${r.main} ${ref}: ${b.failed}`))
  if (write && failed.length) fail(`nothing written, GitHub reads failed:\n${failed.join('\n')}`)
  if (write) for (const repo of repos) writeRepo(repo)
  process.stdout.write(`${write ? 'write run' : 'dry run, nothing written'}, ${Math.round((Date.now() - started) / 1000)}s\n`)
}

try {
  main()
} catch (err) {
  fail(errText(err))
}
