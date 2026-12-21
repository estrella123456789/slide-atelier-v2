# Add any external .pptx template (e.g., a Canva design exported as .pptx) into the local template library.
param(
  [Parameter(Mandatory = $true)]
  [string]$InputFile,
  [string]$Name = ''
)

$ErrorActionPreference = 'Stop'

$resolved = (Resolve-Path -LiteralPath $InputFile).Path
if (-not (Test-Path -LiteralPath $resolved)) {
  throw "File not found: $resolved"
}
if ([IO.Path]::GetExtension($resolved).ToLower() -ne '.pptx') {
  throw "Only .pptx files are supported: $resolved"
}

$root = 'e:\slide-atelier'
$templatesRoot = Join-Path $root 'templates'
$rawDir = Join-Path $templatesRoot '_raw'
New-Item -ItemType Directory -Path $rawDir -Force | Out-Null

$baseName = [IO.Path]::GetFileNameWithoutExtension($resolved)
$slug = ($baseName.ToLower() -replace '[^a-z0-9]+', '-').Trim('-')
if (-not $slug) { $slug = 'custom' }
if ($slug.Length -gt 24) { $slug = $slug.Substring(0, 24).Trim('-') }
$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds().ToString('x').Substring(0)
$id = "user-$slug-$($stamp.Substring([Math]::Max(0, $stamp.Length - 4)))"

$displayName = if ($Name.Trim()) { $Name.Trim() } else { $baseName }
$destPptx = Join-Path $rawDir "$id.pptx"
Copy-Item -LiteralPath $resolved -Destination $destPptx -Force

# Record metadata in templates/_raw/sources.json
$sourcesPath = Join-Path $rawDir 'sources.json'
$sources = New-Object System.Collections.Generic.List[object]
if (Test-Path -LiteralPath $sourcesPath) {
  try {
    $existing = Get-Content -LiteralPath $sourcesPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($existing -is [System.Array]) {
      foreach ($e in $existing) { $sources.Add($e) }
    } elseif ($null -ne $existing) {
      $sources.Add($existing)
    }
  } catch {}
}

$sources.Add([ordered]@{
  id          = $id
  slug        = $slug
  downloadUrl = ''
  sourceUrl   = ''
  name        = $displayName
  source      = '使用者匯入'
  license     = '使用者匯入模板'
})

$sJson = $sources | ConvertTo-Json -Depth 5
if ($sources.Count -eq 1) { $sJson = "[$sJson]" }
[IO.File]::WriteAllText($sourcesPath, $sJson, (New-Object System.Text.UTF8Encoding($false)))

# Decompose via PowerPoint COM
$outDir = Join-Path $templatesRoot $id
& powershell -ExecutionPolicy Bypass -File (Join-Path $root 'tools\template-harvest\decompose.ps1') -InputFile $destPptx -OutDir $outDir
if ($LASTEXITCODE -ne 0) {
  throw "Failed to decompose $destPptx"
}

# Rebuild library index
Push-Location $root
try {
  node 'tools\template-harvest\build-library.mjs'
  if ($LASTEXITCODE -ne 0) { throw 'build-library.mjs failed' }
} finally {
  Pop-Location
}

Write-Host "ADDED_TEMPLATE_ID=$id"
Write-Host "ADDED_TEMPLATE_NAME=$displayName"
Write-Host "TEMPLATE_JSON=$(Join-Path $outDir 'template.json')"
