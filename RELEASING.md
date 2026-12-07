# Releasing NovaCirrus

NovaCirrus copies NovaProxy's release pipeline (`.github/workflows/release.yml`). A version tag builds, signs and publishes macOS (Apple silicon and Intel) and Windows x64 installers, mirrors them to NovaCirrus's R2 bucket and writes the update feed the app checks.

## Secrets

Put these in the repo's **Production** environment (Settings › Environments › Production), or as org secrets the repo can read. The names match NovaProxy's, so the org's Apple and Azure secrets work as they are. Only the R2 bucket and the updater keys belong to NovaCirrus.

**Apple** (signing and notarisation):

- `CSC_LINK`: the Developer ID .p12, base64
- `CSC_KEY_PASSWORD`: its password
- `APPLE_SIGNING_IDENTITY`: e.g. `Developer ID Application: Acme Inc (TEAMID)`
- `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`
- `KEYCHAIN_PASSWORD`: optional, the run id stands in

**Azure Trusted Signing** (Windows). Without all four of the first group, Windows builds unsigned.

- `AZURE_TRUSTED_SIGNING_ENDPOINT`, `AZURE_CODE_SIGNING_ACCOUNT_NAME`, `AZURE_CERT_PROFILE_NAME`, `AZURE_CLIENT_ID`
- `AZURE_TENANT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_SUBSCRIPTION_ID`

**Updater:**

- `TAURI_SIGNING_PRIVATE_KEY`: the contents of `~/.tauri/novacirrus.key`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: leave it unset; the key has no password
- `TAURI_UPDATER_PUBKEY`: the contents of `~/.tauri/novacirrus.key.pub`

**R2** (NovaCirrus's own bucket):

- `R2_RELEASES_ACCOUNT_ID`, `R2_RELEASES_BUCKET`
- `R2_RELEASES_ACCESS_KEY_ID`, `R2_RELEASES_SECRET_ACCESS_KEY`: an R2 API token with write access to that bucket
- `R2_PUBLIC_BASE_URL`: the bucket's public URL, no trailing slash. The app reads `<R2_PUBLIC_BASE_URL>/latest.json`.

With the GitHub CLI:

```sh
gh secret set TAURI_SIGNING_PRIVATE_KEY --env Production < ~/.tauri/novacirrus.key
gh secret set TAURI_UPDATER_PUBKEY --env Production < ~/.tauri/novacirrus.key.pub
gh secret set R2_PUBLIC_BASE_URL --env Production --body "https://…"
```

## The updater key

The keypair lives in `~/.tauri/` on Jasper's Mac:

- `~/.tauri/novacirrus.key`: the private key. Never commit it or paste it anywhere but the secret. Keep a copy in the password manager: if you lose it, installed copies can't take another update.
- `~/.tauri/novacirrus.key.pub`: the public key, safe to share.

The workflow writes the feed URL and the public key into `src-tauri/tauri.updater.conf.json` at build time. A dev build has neither, skips the updater plugin, and Settings › About reads "Updates come with installed releases".

## Cut a release

1. Bump the version in all three files to the same number:
   - `src-tauri/tauri.conf.json` (`version`)
   - `package.json` (`version`)
   - `src-tauri/Cargo.toml` (`version` under `[package]`), then run `cargo check` in `src-tauri` so `Cargo.lock` follows
2. Commit and push to `main`.
3. Tag and push the tag:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

The preflight job stops the run if the tag and the three versions disagree. The release stays a draft until every platform has uploaded and R2 holds the files, then the workflow publishes it. R2 keeps the newest two versions.

## Dry run

Actions › Release › Run workflow (or `gh workflow run release.yml`). It builds and signs every target and keeps the installers as run artifacts for 7 days. It doesn't touch GitHub Releases or R2.

To read what the pruner would delete, set `DRY_RUN: '1'` on its step in `release.yml` for one release.

## Rust version

The workflows pin Rust 1.99.1. On Rust 1.100, tauri-build put bundled resources on the wrong path and NovaProxy's macOS bundle failed with "Is a directory". `pnpm tauri dev` runs fine on 1.100; bundling is what broke. Move back to `stable` once a release build on 1.100 or later works.
