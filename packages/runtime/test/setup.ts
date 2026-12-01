import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentis-home-'))
process.env.AGENTIS_HOME = home
process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }))
