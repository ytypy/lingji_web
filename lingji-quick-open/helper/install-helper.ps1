param([string]$ExtensionId = '')

$ErrorActionPreference = 'Stop'

$helperDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$extDir = Split-Path -Parent $helperDir
$exe = Join-Path $helperDir 'LingjiQuickOpenHelper.exe'
$src = Join-Path $helperDir 'LingjiQuickOpenHelper.cs'
$manifest = Join-Path $helperDir 'com.lingji.quickopen.helper.json'

if (-not (Test-Path $exe)) {
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (-not (Test-Path $csc)) {
        throw "Missing helper executable ($exe) and csc.exe was not found ($csc)."
    }
    if (-not (Test-Path $src)) {
        throw "Missing helper source: $src"
    }
    & $csc /nologo /target:exe "/out:$exe" $src
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $exe)) {
        throw "Failed to compile helper: $exe"
    }
}

if (-not $ExtensionId) {
    $extDirNorm = [System.IO.Path]::GetFullPath($extDir).TrimEnd('\').ToLowerInvariant()
    $userDataRoot = Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\User Data'
    $profiles = @()
    if (Test-Path $userDataRoot) {
        $profiles = Get-ChildItem -LiteralPath $userDataRoot -Directory -ErrorAction SilentlyContinue |
            ForEach-Object { Join-Path $_.FullName 'Secure Preferences' }
    }

    foreach ($pref in $profiles) {
        if (-not (Test-Path -LiteralPath $pref)) { continue }
        try {
            $jsonText = Get-Content -LiteralPath $pref -Raw -Encoding UTF8
            $json = $jsonText | ConvertFrom-Json
            $settings = $json.extensions.settings
            if ($null -eq $settings) { continue }
            foreach ($prop in $settings.PSObject.Properties) {
                $value = $prop.Value
                if ($null -eq $value -or $value.location -ne 4 -or -not $value.path) { continue }
                $storedPath = [string]$value.path
                try {
                    $storedNorm = [System.IO.Path]::GetFullPath($storedPath).TrimEnd('\').ToLowerInvariant()
                } catch {
                    continue
                }
                if ($storedNorm -eq $extDirNorm) {
                    $ExtensionId = [string]$prop.Name
                    break
                }
            }
        } catch {
            # ignore unreadable/invalid profile files and keep searching
        }
        if ($ExtensionId) { break }
    }
}

if (-not $ExtensionId) {
    throw "Could not auto-detect the unpacked extension ID. Load the extension in Edge first (edge://extensions), or pass -ExtensionId <32-char-id>."
}
if ($ExtensionId -notmatch '^[a-p]{32}$') {
    throw "Invalid Edge extension ID: $ExtensionId"
}

$config = [ordered]@{
    name = 'com.lingji.quickopen.helper'
    description = 'Lingji Quick Open SIMguard SSO helper'
    path = $exe
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
}
$config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifest -Encoding ASCII

$reg = 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.lingji.quickopen.helper'
New-Item -Path $reg -Force | Out-Null
Set-ItemProperty -LiteralPath $reg -Name '(default)' -Value $manifest

Write-Output "Native messaging host installed for extension: $ExtensionId"
Write-Output "Manifest: $manifest"
Write-Output "Registry: $reg"
