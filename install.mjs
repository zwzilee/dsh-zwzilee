#!/usr/bin/env node
/**
 * dsh-F1x one-shot installer.
 *
 *   node install.mjs                 # install into the newest profile found
 *   node install.mjs --profile desktop
 *   node install.mjs --home /path/to/.dsh
 *   node install.mjs --from D:/path/to/dsh-F1x   # install from a local checkout
 *   node install.mjs --remove         # uninstall
 *
 * What it does:
 *   1. find the DSH profile directory (holds cordis.yml + package.json)
 *   2. `npm install` the bundle into that profile
 *   3. append "dsh-F1x" to package.json -> dsh.profile.bundles (idempotent)
 *   4. tell you to restart DSH
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const PKG = 'dsh-F1x'
const REPO = 'github:zwzilee/dsh-zwzilee'

const argv = process.argv.slice(2)
const flag = (name) => {
  const i = argv.indexOf(name)
  return i === -1 ? undefined : argv[i + 1]
}
const has = (name) => argv.includes(name)

const die = (msg) => {
  console.error(`\n  ✗ ${msg}\n`)
  process.exit(1)
}
const ok = (msg) => console.log(`  ✓ ${msg}`)

function dshHome() {
  const explicit = flag('--home') ?? process.env.DSH_HOME
  return resolve(explicit && explicit.length > 0 ? explicit : join(homedir(), '.dsh'))
}

function findProfile() {
  const name = flag('--profile')
  const profilesDir = join(dshHome(), 'profiles')
  if (!existsSync(profilesDir)) {
    die(`no profiles directory at ${profilesDir}\n    pass --home <path to .dsh> if DSH lives somewhere else`)
  }
  const candidates = readdirSync(profilesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(profilesDir, name, 'package.json')))
  if (candidates.length === 0) die(`no profile with a package.json under ${profilesDir}`)
  if (name !== undefined) {
    if (!candidates.includes(name)) die(`profile "${name}" not found; available: ${candidates.join(', ')}`)
    return join(profilesDir, name)
  }
  // Newest profile wins: the one modified most recently.
  const stamps = candidates.map((name) => {
    const file = join(profilesDir, name, 'package.json')
    return { name, mtime: statSafe(file) }
  })
  stamps.sort((a, b) => b.mtime - a.mtime)
  return join(profilesDir, stamps[0].name)
}

function statSafe(file) {
  try {
    return statSync(file).mtimeMs
  } catch {
    return 0
  }
}

/* A DSH profile is managed by pnpm when it carries pnpm-lock.yaml; mixing npm
   in would create a second lockfile and a conflicting node_modules tree. */
const which = (cmd) => {
  try {
    return spawnSync(cmd, ['--version'], { stdio: 'ignore', shell: true }).status === 0
  } catch {
    return false
  }
}

const chooseTool = (profileDir) => {
  const wantsPnpm = existsSync(join(profileDir, 'pnpm-lock.yaml'))
  if (wantsPnpm && which('pnpm')) return 'pnpm'
  if (which('npm')) return 'npm'
  if (which('pnpm')) return 'pnpm'
  die('neither pnpm nor npm is on PATH')
}

const SPEC_OK = /^[A-Za-z0-9@._/:\-]+$/

function run(cwd, tool, args) {
  if (!SPEC_OK.test(args.join(' '))) die(`refusing to run a package spec with unexpected characters: ${args.join(' ')}`)
  const result = spawnSync(tool, args, { cwd, stdio: 'inherit', shell: true })
  if (result.status !== 0) die(`${tool} ${args.join(' ')} exited with ${result.status}`)
}

const profile = findProfile()
ok(`profile: ${profile}`)

const pkgPath = join(profile, 'package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
pkg.dsh = pkg.dsh ?? {}
pkg.dsh.profile = pkg.dsh.profile ?? {}
pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []

if (has('--remove')) {
  pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((name) => name !== PKG)
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  const rmTool = chooseTool(profile)
  try {
    run(profile, rmTool, rmTool === 'pnpm' ? ['remove', PKG] : ['uninstall', PKG, '--no-audit', '--no-fund'])
  } catch {
    /* the dependency may never have been installed */
  }
  ok(`removed ${PKG} from ${pkgPath}`)
  console.log('\n  Restart DSH to unload it.\n')
  process.exit(0)
}

const dry = has('--dry-run')
const spec = flag('--from') ?? REPO
if (dry) {
  ok(`would use ${chooseTool(profile)}`)
  ok(`would install ${spec} into ${profile}`)
  ok(`would add ${PKG} to dsh.profile.bundles`)
  console.log(`
  dry run — nothing changed.
`)
  process.exit(0)
}
const tool = chooseTool(profile)
console.log(`  installing ${spec} with ${tool} …`)
run(profile, tool, tool === 'pnpm' ? ['add', spec] : ['install', '--no-audit', '--no-fund', spec])
ok(`package installed with ${tool}`)

if (pkg.dsh.profile.bundles.includes(PKG)) {
  ok(`bundles already lists ${PKG}`)
} else {
  pkg.dsh.profile.bundles.push(PKG)
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  ok(`added ${PKG} to dsh.profile.bundles`)
}

const diag = join(dshHome(), 'f1x-diag.json')
console.log(`
  Done. Restart DeepSeek Harness, then look under the composer for:
      [● 破甲 开]  [⚡ 2/5]  [🧠 5/5]

  State file : ${join(dshHome(), 'f1x-state.json')}
  Diagnostics: ${diag}
  Commands   : /armor  /armor status  /armor fast  /armor think

  Telegram @f8xx9
`)
