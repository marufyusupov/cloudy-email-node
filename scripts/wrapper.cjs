require('node:fs').writeFileSync('dist/index.mjs',
  "import sdk from './index.js'\nexport const { Cloudy, CloudyError } = sdk\n")
