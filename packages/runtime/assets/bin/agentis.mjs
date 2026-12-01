const major = Number(process.versions.node.split('.')[0])

if (major < 18) {
  process.stderr.write('O runtime do Agentis precisa do Node 18 ou mais novo.\n')
  process.exitCode = 2
} else {
  const { main } = await import('../lib/cli.mjs')
  process.exitCode = await main(process.argv.slice(2))
}
