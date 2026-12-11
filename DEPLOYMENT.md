# Deployment Guide

STEF.FM is deployed to an Azure Web App by GitHub Actions when changes are pushed to `main`.

## GitHub Secret Required

The deploy job needs a single repository secret:

- **STEFFM_PUBLISH_PROFILE** - the Azure Web App publish profile

The app needs no runtime environment variables or other secrets.

## Retrieving the Publish Profile

### Method 1: Via Azure Portal

1. Go to **App Services** in Azure Portal
2. Click on your **"steffm"** web app
3. In the top toolbar, click **"Download publish profile"** or **"Get publish profile"**
4. This downloads a `.PublishSettings` XML file (e.g. `steffm.PublishSettings`)
5. Open the file with a text editor
6. **Copy the entire XML content** - this is your secret value

### Method 2: Via Azure CLI

```bash
az webapp deployment list-publishing-profiles \
  --name steffm \
  --resource-group Stef.FM \
  --xml
```

Copy the entire XML output.

## Adding the Secret to GitHub

1. Navigate to: <https://github.com/rymix/steffm5/settings/secrets/actions>
2. Click **"New repository secret"**
3. **Name**: `STEFFM_PUBLISH_PROFILE`
4. **Value**: The complete XML content from the publish profile

## Azure Resources

- **Resource group**: `Stef.FM`
- **Web App**: `steffm` (<https://steffm.azurewebsites.net>), running Node.js 22.13 or later (Node 24 LTS recommended)

### Leftovers from the old setup

Earlier versions of the workflow read `NEXTPUBLICDISCOGSAPITOKEN`, `JWTSECRET` and `NEXTPUBLICAPIURL` from the
`stef-fm-secrets` Key Vault and copied them into the Web App's application settings. No code uses them, so that was
removed. If nothing else depends on them, these can be cleaned up in Azure and GitHub:

- The `NEXT_PUBLIC_DISCOGS_API_TOKEN`, `JWT_SECRET` and `NEXT_PUBLIC_API_URL` application settings on the Web App
- The three secrets in the `stef-fm-secrets` Key Vault (or the vault itself)
- The `AZURE_CREDENTIALS` GitHub secret and its service principal (`steffm-github-actions`)

## Deployment Workflow

### Develop branch and pull requests

`.github/workflows/develop.yml` runs: Install (`npm ci`) → Type check → Lint → Format check → Test → Build.
No deployment.

### Main branch (production)

`.github/workflows/main.yml` runs the same checks and build, then:

1. Packages `.next/standalone` (which `post-build.js` fills with `.next/static` and `public/`) as `wwwroot.zip`
2. Deploys it to the `steffm` Web App with the publish profile

The Web App starts the app with `node server.js`.

## Troubleshooting

### Deployment failures

- Verify the publish profile is current and valid (re-download it if the app's credentials were reset)
- Check the Web App is running
- Review deployment logs in Azure Portal under **Deployment Center**

## Security Notes

- **Never commit secrets to the repository**
- Publish profiles contain passwords - keep them secure
- Use GitHub's secret scanning to detect accidental commits

## Useful Links

- Azure Portal: <https://portal.azure.com>
- GitHub Actions: <https://github.com/rymix/steffm5/actions>
- GitHub Secrets: <https://github.com/rymix/steffm5/settings/secrets/actions>
- App Service: <https://steffm.azurewebsites.net>
