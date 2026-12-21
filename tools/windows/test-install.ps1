# Use a fresh test account. Never remove or overwrite a user's existing installation.
$ErrorActionPreference = 'Stop'
$install = "$env:LOCALAPPDATA\Programs\flashERAS"
$entry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\flashERAS'
$shortcut = [Environment]::GetFolderPath('Programs') + '\flashERAS.lnk'
if ((Test-Path $install) -or (Test-Path $entry) -or (Test-Path $shortcut)) {
    throw 'Run the installer test in a clean Windows test account.'
}
$setup = (Resolve-Path 'artifacts/windows/flashERAS-1.0-RC-Setup-x64.exe').Path
$expected = (Get-Content 'artifacts/windows/SHA256.txt').Split(' ')[0]
if ((Get-FileHash $setup).Hash -ne $expected) { throw 'Unexpected installer digest' }

function Install-FlashERAS {
    $process = Start-Process -FilePath $setup -ArgumentList '/S' -PassThru -Wait
    if ($process.ExitCode -ne 0) { throw "Setup exit code $($process.ExitCode)" }
    if (!(Test-Path $shortcut) -or (Get-ItemProperty $entry).InstallLocation -ne $install) {
        throw 'Missing Start menu shortcut or uninstall registration'
    }
    foreach ($name in 'flashERAS.exe','node.exe','esbuild.exe','Java\bin\java.exe',
             'WebView2Loader.dll','Studio\.tools\royale\frameworks','Uninstall.exe') {
        if (!(Test-Path "$install\$name")) { throw "Missing $name" }
    }
}

Install-FlashERAS
$env:DESKTOP_PROOF = (New-Item -Force -ItemType Directory '.tools/windows/proof').FullName
node tests/desktop-package.js $install
if ($LASTEXITCODE) { throw 'Packaged editor tests failed' }
# An update must preserve unrelated files too. Project data resides outside this tree.
$sentinel = "$install\Preserve me.txt"
Set-Content $sentinel 'keep'
Install-FlashERAS
if ((Get-Content $sentinel) -ne 'keep') { throw 'Update discarded user data' }
$process = Start-Process -FilePath "$install\Uninstall.exe" -ArgumentList '/S' -Wait -PassThru
if ($process.ExitCode -ne 0) { throw 'Uninstall failed' }
if ((Test-Path $entry) -or (Test-Path $shortcut) -or (Test-Path "$install\flashERAS.exe")) {
    throw 'Uninstall left the application or registration behind'
}
if ((Get-Content $sentinel) -ne 'keep') { throw 'Uninstall discarded user data' }
Remove-Item $sentinel
Remove-Item $install
Write-Host 'Windows installation, update, data preservation and removal passed'
