# Знаходить або завантажує все потрібне для DotaCraft і запускає редактор.
# Права адміністратора не потрібні. Програми зберігаються в %LOCALAPPDATA%\DotaCraft\tools.
param([switch]$NoStart, [string]$SteamPath)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$system = Join-Path $env:SystemRoot 'System32'
$toolsRoot = if ($env:DOTACRAFT_TOOLS) { $env:DOTACRAFT_TOOLS } else { Join-Path $env:LOCALAPPDATA 'DotaCraft\tools' }

function Import-Settings {
  $file = Join-Path $PSScriptRoot '.env'
  if (-not (Test-Path -LiteralPath $file)) { return }
  foreach ($line in Get-Content -LiteralPath $file -Encoding UTF8) {
    if ($line -match '^\s*(\w+)\s*=\s*(.*?)\s*$') {
      $name = $Matches[1]; $value = $Matches[2].Trim('"', "'")
      if (-not [Environment]::GetEnvironmentVariable($name)) { Set-Item "env:$name" $value }
    }
  }
}

Import-Settings
$languages = 'uk', 'en', 'ru'
if ($languages -notcontains $env:DOTACRAFT_LANG) {
  $culture = (Get-UICulture).TwoLetterISOLanguageName
  $env:DOTACRAFT_LANG = if ($languages -contains $culture) { $culture } else { 'en' }
}
# Порядок: uk, en, ru.
$messages = @{
  download = 'Завантажую {0} {1}, близько {2} МБ', 'Downloading {0} {1}, about {2} MB', 'Скачиваю {0} {1}, около {2} МБ'
  done = 'Готово', 'Done', 'Готово'
  downloadFailed = 'Не вдалося завантажити {0}. Перевір інтернет і запусти DotaCraft ще раз.', 'Could not download {0}. Check your internet connection and start DotaCraft again.', 'Не удалось скачать {0}. Проверь интернет и запусти DotaCraft ещё раз.'
  badHash = 'Контрольна сума {0} не збігається. Файл не встановлено.', 'The checksum of {0} does not match. The file was not installed.', 'Контрольная сумма {0} не совпадает. Файл не установлен.'
  unpackFailed = 'Не вдалося розпакувати {0}.', 'Could not unpack {0}.', 'Не удалось распаковать {0}.'
  badGamePath = 'DOTA_GAME вказує не на папку Dota 2. Шукаю через Steam.', 'DOTA_GAME does not point to the Dota 2 folder. Searching through Steam.', 'DOTA_GAME указывает не на папку Dota 2. Ищу через Steam.'
  steamFailed = 'Не вдалося відкрити Steam. Відкрий його самостійно.', 'Could not open Steam. Please open it yourself.', 'Не удалось открыть Steam. Открой его самостоятельно.'
  noDota = 'Не знайдено Dota 2. Встанови її через Steam і запусти DotaCraft ще раз. Якщо гра вже є, вкажи DOTA_GAME у .env.', 'Dota 2 was not found. Install it through Steam and start DotaCraft again. If the game is already installed, set DOTA_GAME in .env.', 'Dota 2 не найдена. Установи её через Steam и запусти DotaCraft ещё раз. Если игра уже есть, укажи DOTA_GAME в .env.'
  noVideo = 'Фон з GIF і відео поки недоступний.', 'GIF and video backgrounds are unavailable for now.', 'Фон из GIF и видео пока недоступен.'
  tools1 = 'Залишився один крок: Dota 2 Workshop Tools. Без них редактор працює, але не збирає VPK.', 'One step left: Dota 2 Workshop Tools. The editor works without them but cannot build a VPK.', 'Остался один шаг: Dota 2 Workshop Tools. Без них редактор работает, но не собирает VPK.'
  tools2 = 'У Steam: Dota 2 > Властивості > DLC > постав галочку Dota 2 Workshop Tools DLC.', 'In Steam: Dota 2 > Properties > DLC > tick Dota 2 Workshop Tools DLC.', 'В Steam: Dota 2 > Свойства > DLC > поставь галочку Dota 2 Workshop Tools DLC.'
  tools3 = 'Коли Steam завершить завантаження, VPK можна збирати без перезапуску.', 'Once Steam finishes downloading, you can build a VPK without restarting.', 'Когда Steam закончит загрузку, VPK можно собирать без перезапуска.'
  start = 'Запускаю DotaCraft. Не закривай це вікно, поки користуєшся редактором.', 'Starting DotaCraft. Keep this window open while you use the editor.', 'Запускаю DotaCraft. Не закрывай это окно, пока пользуешься редактором.'
}
function Get-Message([string]$key) { return $messages[$key][[array]::IndexOf($languages, $env:DOTACRAFT_LANG)] -f $args }

function Test-File([string]$path) { return $path -and (Test-Path -LiteralPath $path -PathType Leaf) }

# Повертає шлях до програми. Папка з остаточною назвою з'являється лише після перевірки та повного розпакування.
function Install-Tool($tool, [string]$id) {
  $target = Join-Path $toolsRoot "$id-$($tool.version)"
  $exe = Join-Path $target $tool.exe
  if (Test-File $exe) { return $exe }
  Write-Host (Get-Message download $tool.title $tool.version $tool.megabytes)
  Write-Host "  $($tool.url)"
  $work = Join-Path $toolsRoot ('tmp-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path (Join-Path $work 'files') | Out-Null
  Push-Location -LiteralPath $work
  try {
    # Відносні назви, щоб кирилиця в імені користувача не заважала curl і tar.
    & (Join-Path $system 'curl.exe') --location --fail --retry 3 --connect-timeout 20 --ssl-revoke-best-effort --progress-bar --output tool.zip $tool.url | Out-Host
    if ($LASTEXITCODE) { throw (Get-Message downloadFailed $tool.title) }
    if ((Get-FileHash -LiteralPath (Join-Path $work 'tool.zip') -Algorithm SHA256).Hash -ne $tool.sha256) {
      throw (Get-Message badHash $tool.title)
    }
    & (Join-Path $system 'tar.exe') -xf tool.zip -C files | Out-Host
    if ($LASTEXITCODE -or -not (Test-File (Join-Path $work "files\$($tool.exe)"))) { throw (Get-Message unpackFailed $tool.title) }
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
    Move-Item -LiteralPath (Join-Path $work 'files') -Destination $target
  } finally {
    Pop-Location
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
  }
  Write-Host "  $(Get-Message done)"
  return $exe
}

function Find-Node {
  $found = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $found) { return }
  $version = & $found.Source -p 'process.versions.node'
  if ($LASTEXITCODE -eq 0 -and [int]($version -split '\.')[0] -ge 24) { return $found.Source }
}

function Find-Vrf {
  if (Test-File $env:VRF_CLI) { return $env:VRF_CLI }
  $manager = Join-Path $env:APPDATA 'Dota 2 Mod Manager\toolchain\vrf'
  if (-not (Test-Path -LiteralPath $manager)) { return }
  Get-ChildItem -LiteralPath $manager -Directory |
    Sort-Object { $v = $null; if ([version]::TryParse($_.Name, [ref]$v)) { $v } else { [version]'0.0' } } -Descending |
    ForEach-Object { Join-Path $_.FullName 'Source2Viewer-CLI.exe' } | Where-Object { Test-File $_ } | Select-Object -First 1
}

function Find-Ffmpeg {
  if (Test-File $env:FFMPEG) { return $env:FFMPEG }
  $found = Get-Command ffmpeg.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { return $found.Source }
}

function Find-Dota {
  $pak = 'dota\pak01_dir.vpk'
  if ($env:DOTA_GAME) {
    if (Test-File (Join-Path $env:DOTA_GAME $pak)) { return $env:DOTA_GAME }
    Write-Host (Get-Message badGamePath)
  }
  if (-not $SteamPath) {
    $SteamPath = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
  }
  if (-not $SteamPath) { return }
  $libraries = @($SteamPath)
  $list = Join-Path $SteamPath 'steamapps\libraryfolders.vdf'
  if (Test-File $list) {
    $text = Get-Content -LiteralPath $list -Raw -Encoding UTF8
    $libraries += [regex]::Matches($text, '"path"\s+"([^"]+)"') | ForEach-Object { $_.Groups[1].Value.Replace('\\', '\') }
  }
  foreach ($library in $libraries) {
    # Диск бібліотеки може бути від'єднаний, тому без Join-Path.
    $game = "$library\steamapps\common\dota 2 beta\game"
    if (Test-File "$game\$pak") { return $game }
  }
}

function Open-Steam([string]$link) {
  if ($NoStart) { return }
  try { Start-Process $link } catch { Write-Host (Get-Message steamFailed) }
}

try {
  $tools = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'tools.json') -Raw -Encoding UTF8 | ConvertFrom-Json

  $game = Find-Dota
  if (-not $game) {
    Open-Steam 'steam://install/570'
    throw (Get-Message noDota)
  }
  $env:DOTA_GAME = $game

  $node = Find-Node
  if (-not $node) { $node = Install-Tool $tools.node 'node' }
  $vrf = Find-Vrf
  if (-not $vrf) { $vrf = Install-Tool $tools.vrf 'vrf' }
  $env:VRF_CLI = $vrf
  $ffmpeg = Find-Ffmpeg
  if (-not $ffmpeg) {
    # Потрібен лише для GIF і відео, тому решта редактора має працювати й без нього.
    try { $ffmpeg = Install-Tool $tools.ffmpeg 'ffmpeg' }
    catch { Write-Host "$($_.Exception.Message) $(Get-Message noVideo)" }
  }
  if ($ffmpeg) { $env:FFMPEG = $ffmpeg }

  if (-not (Test-File (Join-Path $game 'bin\win64\resourcecompiler.exe'))) {
    Write-Host ''
    Write-Host (Get-Message tools1)
    Write-Host (Get-Message tools2)
    Write-Host (Get-Message tools3)
    Write-Host ''
    Open-Steam 'steam://gameproperties/570'
  }

  if ($NoStart) {
    Write-Host "NODE=$node"
    foreach ($name in 'DOTA_GAME', 'VRF_CLI', 'FFMPEG') { Write-Host "$name=$([Environment]::GetEnvironmentVariable($name))" }
    exit 0
  }
  Write-Host (Get-Message start)
  Set-Location -LiteralPath $PSScriptRoot
  & $node server.mjs
  exit $LASTEXITCODE
} catch {
  Write-Host ''
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}
