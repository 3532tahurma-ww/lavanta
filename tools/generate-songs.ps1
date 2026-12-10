# Scans ../Musics and writes ../songs.json (run after adding new songs).
$root = Split-Path $PSScriptRoot -Parent
$dir = Join-Path $root 'Musics'
$shell = New-Object -ComObject Shell.Application
$folder = $shell.Namespace($dir)

$songs = foreach ($f in Get-ChildItem $dir -File | Where-Object { $_.Extension -match '^\.(mp3|m4a|ogg|wav|flac|aac|opus)$' } | Sort-Object Name) {
  $item = $folder.ParseName($f.Name)
  $title = $folder.GetDetailsOf($item, 21)
  $artist = $folder.GetDetailsOf($item, 13)
  $len = $folder.GetDetailsOf($item, 27)
  $seconds = 0
  if ($len -match '^(\d+):(\d+):(\d+)$') { $seconds = [int]$matches[1] * 3600 + [int]$matches[2] * 60 + [int]$matches[3] }
  if (-not $title) { $title = ($f.BaseName -replace '_s_', "'s " -replace '_', ' ').Trim() }
  [ordered]@{
    id       = $f.Name
    file     = "Musics/$($f.Name)"
    title    = $title
    artist   = $(if ($artist) { $artist } else { '' })
    duration = $seconds
  }
}

$json = ConvertTo-Json @($songs) -Depth 3
[IO.File]::WriteAllText((Join-Path $root 'songs.json'), $json, (New-Object Text.UTF8Encoding $false))
Write-Host "songs.json: $(@($songs).Count) songs"
