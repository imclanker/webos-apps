#!/usr/bin/env node
/**
 * Regenerates repo.json from the newest available manifest of every tracked app.
 *
 * Resolution order per app:
 *   1. the app repo's latest GitHub release manifest asset (<id>.manifest.json),
 *      with ipkUrl rewritten to the absolute release-download URL;
 *   2. the release's latest/download manifest URL directly (asset attached under
 *      a different name pattern);
 *   3. the fallback payload committed under release/ in the app repo (for apps
 *      published without a GitHub release).
 */
import { writeFileSync, readFileSync, existsSync, unlinkSync } from 'fs'
import { execSync } from 'child_process'
import { join } from 'path'

const apps = JSON.parse(readFileSync('apps-list.json', 'utf-8'))

const TMP = '/tmp/webos-catalog'
execSync(`mkdir -p ${TMP}`)

function resolveApp(app) {
  // 1) latest GitHub release
  try {
    const tag = execSync(`gh api repos/${app.repo}/releases/latest --jq '.tag_name'`).toString().trim()
    try {
      execSync(
        `gh release download "${tag}" --repo ${app.repo} --pattern "${app.id}.manifest.json" --dir ${TMP} --clobber`,
        { stdio: 'pipe' },
      )
      const manifestFile = join(TMP, `${app.id}.manifest.json`)
      if (!existsSync(manifestFile)) throw new Error('manifest asset missing')
      const manifest = JSON.parse(readFileSync(manifestFile, 'utf-8'))
      unlinkSync(manifestFile)
      return {
        manifest,
        ipkUrl: `https://github.com/${app.repo}/releases/download/${tag}/${app.id}_${manifest.version}_all.ipk`,
      }
    } catch {
      // 2) latest/download direct URL
      const url = `https://github.com/${app.repo}/releases/latest/download/${app.id}.manifest.json`
      const manifest = JSON.parse(execSync(`curl -fsSL "${url}"`).toString())
      return {
        manifest,
        ipkUrl: `https://github.com/${app.repo}/releases/latest/download/${app.id}_${manifest.version}_all.ipk`,
      }
    }
  } catch {
    // 3) fallback: release/ payload committed in the app repo. Fetch the manifest
    // via the GitHub API (authoritative, not CDN-cached like raw.githubusercontent.com).
    const b64 = execSync(
      `gh api repos/${app.repo}/contents/release/${app.id}.manifest.json --jq '.content'`,
    ).toString().replace(/\n/g, '')
    const manifest = JSON.parse(Buffer.from(b64, 'base64').toString('utf-8'))
    const rawBase = `https://raw.githubusercontent.com/${app.repo}/main/release`
    return {
      manifest,
      ipkUrl: `${rawBase}/${app.id}_${manifest.version}_all.ipk`,
    }
  }
}

function ipkSizeOf(url) {
  try {
    const out = execSync(`curl -sIL "${url}" | grep -i '^content-length:' | tail -1 | tr -d '\\r' | awk '{print $2}'`).toString().trim()
    const n = parseInt(out, 10)
    return Number.isFinite(n) && n > 0 ? n : undefined
  } catch {
    return undefined
  }
}

const packages = apps.map((app) => {
  const { manifest, ipkUrl } = resolveApp(app)
  const ipkSize = manifest.ipkSize || ipkSizeOf(ipkUrl)
  return {
    id: app.id,
    title: app.title,
    shortDescription: app.shortDescription,
    iconUri: app.iconUri,
    manifest: {
      ...manifest,
      ipkUrl,
      ...(ipkSize ? { ipkSize } : {}),
    },
  }
})

const repo = {
  paging: {
    page: 1,
    count: packages.length,
    maxPage: 1,
    itemsTotal: packages.length,
  },
  packages,
}

writeFileSync('repo.json', JSON.stringify(repo, null, 2) + '\n')
console.log(`Generated repo.json with ${packages.length} package(s)`)
for (const p of packages) {
  console.log(`  ${p.id} v${p.manifest.version} -> ${p.manifest.ipkUrl}`)
}
