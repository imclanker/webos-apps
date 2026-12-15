#!/usr/bin/env node
/**
 * Regenerates repo.json from the latest release manifests of all tracked apps.
 */
import { writeFileSync, readFileSync, existsSync, readdirSync, unlinkSync } from 'fs'
import { execSync } from 'child_process'
import { join } from 'path'

interface AppEntry {
  id: string
  repo: string
  title: string
  shortDescription: string
  iconUri: string
}

const apps: AppEntry[] = JSON.parse(readFileSync('apps-list.json', 'utf-8'))

const TMP = '/tmp/webos-catalog'
execSync(`mkdir -p ${TMP}`)

interface Manifest {
  id: string
  version: string
  type: string
  title: string
  appDescription: string
  iconUri: string
  sourceUrl: string
  rootRequired: boolean
  ipkUrl: string
  ipkHash: { sha256: string }
  ipkSize: number
}

const packages = apps.map((app) => {
  // Download the manifest from the latest release
  execSync(
    `gh release download latest --repo ${app.repo} --pattern "${app.id}.manifest.json" --dir ${TMP} --clobber`,
    { stdio: 'pipe' },
  )
  const manifestFile = join(TMP, `${app.id}.manifest.json`)
  if (!existsSync(manifestFile)) {
    throw new Error(`No manifest found for ${app.id} in ${app.repo} latest release`)
  }
  const manifest: Manifest = JSON.parse(readFileSync(manifestFile, 'utf-8'))

  // Get the release tag to build an absolute ipkUrl
  const tag = execSync(`gh api repos/${app.repo}/releases/latest --jq '.tag_name'`).toString().trim()
  const ipkFileName = `${app.id}_${manifest.version}_all.ipk`
  const absoluteIpkUrl = `https://github.com/${app.repo}/releases/download/${tag}/${ipkFileName}`

  // Clean up
  unlinkSync(manifestFile)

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
