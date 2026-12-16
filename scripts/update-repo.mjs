#!/usr/bin/env node
/**
 * Regenerates repo.json from the latest release manifests of all tracked apps.
 */
import { writeFileSync, readFileSync, existsSync, unlinkSync } from 'fs'
import { execSync } from 'child_process'
import { join } from 'path'

const apps = JSON.parse(readFileSync('apps-list.json', 'utf-8'))

const TMP = '/tmp/webos-catalog'
execSync(`mkdir -p ${TMP}`)

const packages = apps.map((app) => {
  let manifest
  let ipkFileName
  let absoluteIpkUrl
  try {
    const tag = execSync(`gh api repos/${app.repo}/releases/latest --jq '.tag_name'`).toString().trim()
    execSync(
      `gh release download "${tag}" --repo ${app.repo} --pattern "${app.id}.manifest.json" --dir ${TMP} --clobber`,
      { stdio: 'pipe' },
    )
    const manifestFile = join(TMP, `${app.id}.manifest.json`)
    if (!existsSync(manifestFile)) {
      throw new Error(`No manifest found for ${app.id} in ${app.repo} release ${tag}`)
    }
    manifest = JSON.parse(readFileSync(manifestFile, 'utf-8'))
    ipkFileName = `${app.id}_${manifest.version}_all.ipk`
    absoluteIpkUrl = `https://github.com/${app.repo}/releases/download/${tag}/${ipkFileName}`
    unlinkSync(manifestFile)
  } catch (e) {
    // No GitHub release (or no manifest asset): fall back to the payload
    // committed under release/ in the app repo.
    const rawBase = `https://raw.githubusercontent.com/${app.repo}/main/release`
    const manifestUrl = `${rawBase}/${app.id}.manifest.json`
    manifest = JSON.parse(execSync(`curl -fsSL "${manifestUrl}"`).toString())
    ipkFileName = `${app.id}_${manifest.version}_all.ipk`
    absoluteIpkUrl = `${rawBase}/${ipkFileName}`
  }

  return {
    id: app.id,
    title: app.title,
    shortDescription: app.shortDescription,
    iconUri: app.iconUri,
    manifest: {
      ...manifest,
      ipkUrl: absoluteIpkUrl,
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
  console.log(`  ${p.id} v${p.manifest.version}`)
}
