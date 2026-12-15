import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'

const [ipa, downloadURL] = process.argv.slice(2)
if (!ipa || !downloadURL) {
  throw new Error('Usage: node scripts/generate-altstore.ts <ipa> <download-url>')
}

const app = JSON.parse(
  execFileSync(
    'python3',
    [
      '-c',
      `import json, plistlib, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    app = plistlib.loads(archive.read("Payload/tennaparty.app/Info.plist"))
    keys = ("CFBundleIdentifier", "CFBundleShortVersionString", "CFBundleVersion", "MinimumOSVersion")
    print(json.dumps({key: app[key] for key in keys}))`,
      ipa,
    ],
    { encoding: 'utf8' },
  ),
)

const name = 'tenna.party'
const website = 'https://tenna.party'
const iconURL = `${website}/pwa/icon-180.png`
const branch =
  process.env.GITHUB_REF_NAME ||
  execFileSync('git', ['branch', '--show-current'], {encoding: 'utf8'}).trim() || "main"
const source = {
  name,
  website,
  iconURL,
  apps: [
    {
      name,
      bundleIdentifier: app.CFBundleIdentifier,
      developerName: "Kris",
      localizedDescription:
        `A Witchsky fork by @kris.kralsei.stream with niche features. (${branch})`,
      iconURL,
      versions: [
        {
          version: app.CFBundleShortVersionString,
          buildVersion: app.CFBundleVersion,
          date: new Date().toISOString(),
          downloadURL,
          size: statSync(ipa).size,
          minOSVersion: app.MinimumOSVersion,
        },
      ],
    },
  ],
}

console.log(JSON.stringify(source, null, 2))
