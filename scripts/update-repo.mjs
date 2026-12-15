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
  const tag = execSync(`gh api repos/${app.repo}/releases/latest --jq '.tag_name'`).toString().trim()
  execSync(
    `gh release download "${tag}" --repo ${app.repo} --pattern "${app.id}.manifest.json" --dir ${TMP} --clobber`,
    { stdio: 'pipe' },
  )
  const manifestFile = join(TMP, `${app.id}.manifest.json`)
  if (!existsSync(manifestFile)) {
    throw new Error(`No manifest found for ${app.id} in ${app.repo} release ${tag}`)
  }
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf-8'))

  const ipkFileName = `${app.id}_${manifest.version}_all.ipk`
  const absoluteIpkUrl = `https://github.com/${app.repo}/releases/download/${tag}/${ipkFileName}`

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
