// Builds the signed release APK into release/daftar-<version>.apk.
// With --publish it also creates GitHub release v<version> with the APK attached; installed
// apps find it through the update check (src/lib/update.ts).
//
//   npm run apk       build only
//   npm run release   build and publish (bump "version" in package.json first)
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const version = pkg.version
const repo = pkg.repository.replace(/^github:/, '')
const owner = repo.split('/')[0]
const publish = process.argv.includes('--publish')
const win = process.platform === 'win32'

// On Windows npm, npx and .bat files only start through a shell. git and gh are real
// executables, so they run without one and their arguments (like "Daftar 1.0.0") stay intact.
const shell = (cmd) => win && /^(npm|npx)$|\.bat$/.test(cmd)
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', shell: shell(cmd), ...opts })
const out = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', shell: shell(cmd) }).trim()

if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`package.json version must be x.y.z, got "${version}"`)

if (publish) {
  if (out('git', ['status', '--porcelain'])) throw new Error('Commit your changes before publishing a release.')
  const token = out('gh', ['auth', 'token', '--user', owner])
  process.env.GH_TOKEN = token
  const exists = (() => {
    try { out('gh', ['release', 'view', `v${version}`, '--repo', repo]); return true } catch { return false }
  })()
  if (exists) throw new Error(`Release v${version} already exists. Bump "version" in package.json.`)
}

run('npm', ['run', 'build'])
run('npx', ['cap', 'sync', 'android'])
run(resolve('android', win ? 'gradlew.bat' : 'gradlew'), ['assembleRelease', '--console=plain'], { cwd: 'android' })

mkdirSync('release', { recursive: true })
const apk = `release/daftar-${version}.apk`
copyFileSync('android/app/build/outputs/apk/release/app-release.apk', apk)
console.log(`\nBuilt ${apk}`)

if (publish) {
  run('git', ['push', 'origin', 'HEAD'])
  run('gh', ['release', 'create', `v${version}`, apk, '--repo', repo, '--title', `Daftar ${version}`, '--notes', `Daftar ${version}`])
  console.log(`Published v${version}. Installed apps will offer the update on their next check.`)
}
