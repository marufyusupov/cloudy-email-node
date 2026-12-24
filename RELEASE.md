# Release procedure

Use only this standalone directory for the public repository. Never push the parent app repository. No release runs automatically.

1. Confirm npm scope rights and the intended release version. Keep the MIT license and repository metadata intact.
2. Review the source and example. Run npm ci --ignore-scripts, npm test and npm run verify:pack. Verify the Node 22 and 24 matrix before publishing.
3. Check npm whoami and the target registry. Review npm pack --dry-run and npm publish --dry-run --access public. Never include credentials in configuration or artifacts.
4. After approval publish from this directory with npm publish --access public using a maintainer account with MFA. Verify npm view and a clean install. Tag the reviewed commit and publish release notes on GitHub.
5. For a faulty release, deprecate the affected version and publish a patch. Restore the previous stable dist-tag when available. For the first release, communicate the issue and avoid recommending installation until fixed.
