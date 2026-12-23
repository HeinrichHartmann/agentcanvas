// Runs the whole suite on a RAM disk: the test projects, the Beads databases, server logs and every temp file the
// children write. Nothing touches the SSD except the published gallery output. macOS: an hdiutil RAM disk (no admin
// rights needed); Linux: /dev/shm. Elsewhere it falls back to the normal temp dir.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export default async function globalSetup() {
  let dir = null, device = null
  if (process.platform === 'darwin') {
    try {
      const out = execFileSync('hdiutil', ['attach', '-nomount', 'ram://1048576'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })   // 512 MB
      device = out.match(/\/dev\/disk\d+/)[0]
      const name = `acramdisk${process.pid}`
      execFileSync('diskutil', ['erasevolume', 'HFS+', name, device], { stdio: 'ignore' })
      dir = `/Volumes/${name}`
    } catch (e) { console.warn('(e2e) RAM disk unavailable, using the normal temp dir:', e.message); if (device) try { execFileSync('diskutil', ['eject', device], { stdio: 'ignore' }) } catch {} ; device = null }
  } else if (fs.existsSync('/dev/shm')) {
    dir = fs.mkdtempSync(path.join('/dev/shm', 'ac-e2e-'))
  }
  if (dir) { fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true }); process.env.TMPDIR = path.join(dir, 'tmp') }   // os.tmpdir() and every child follow it
  console.log(`(e2e) temp files on ${dir ? `RAM (${dir})` : 'disk (no RAM disk available)'}`)
  return async () => {
    if (device) { try { execFileSync('diskutil', ['eject', device], { stdio: 'ignore' }) } catch { try { execFileSync('diskutil', ['unmount', 'force', device], { stdio: 'ignore' }); execFileSync('diskutil', ['eject', device], { stdio: 'ignore' }) } catch {} } }
    else if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
}
