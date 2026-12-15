#!/usr/bin/env node
/**
 * Regenerates repo.json from the latest release manifests of all tracked apps.
 * Each app entry in apps-list.json points to an app repo; this script fetches
 * the latest release manifest from each and builds the catalog.
 */
import { writeFileSync, readFileSync, existsSync } from 'fs'
import { execSync } from 'child_process'

interface AppEntry {
  id: string
  repo: string
  title: string
  shortDescription: string
  iconUri: string
}

const apps: AppEntry[] = JSON.parse(readFileSync('apps-list.json', 'utf-8'))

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
  const manifestPath = `/tmp/${app.id}.manifest.json`
  execSync(
    `gh release download latest --repo ${app.repo} --pattern "${app.id}.manifest.json" --dir /tmp --clobber 2>/dev/null || true`,
    { stdio: 'pipe' },
  )
  let manifest: Manifest
  if (existsSync(manifestPath)) {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'))
  } else {
    // Fall back to fetching via gh api
    const tag = execSync(`gh api repos/${app.repo}/releases/latest --jq '.tag_name'`).toString().trim()
    const assetId = execSync(
      `gh api repos/${app.repo}/releases/tags/${tag} --jq '.assets[] | select(.name == "${app.id}.manifest.json") | .id'`,
    ).toString().trim()
    const content = execSync(
      `gh api repos/${app.repo}/releases/assets/${assetId} -H 'Accept: application/octet-stream'`,
    ).toString()
    manifest = JSON.parse(content)
  }

  // Make ipkUrl absolute so Homebrew Channel can resolve it directly
  const tag = execSync(`gh api repos/${app.repo}/releases/latest --jq '.tag_name'`).toString().trim()
  const ipkFileName = `${app.id}_${manifest.version}_all.ipk`
  const absoluteIpkUrl = `https://github.com/${app.repo}/releases/download/${tag}/${ipkFileName}`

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
