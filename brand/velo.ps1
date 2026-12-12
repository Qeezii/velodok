param([string]$OutDir = "brand\velo")
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $OutDir | Out-Null

$style = "Minimal flat vector icon, single neon lime green #c6f24e on a pure black background, no other colours, no text, no letters, thick uniform shapes, geometric, centered with generous margins, professional logo, must read at 16 px."

$jobs = @(
  @{ f = "v1-bike.png";   p = "$style Subject: a bicycle in strict side view reduced to a mark: two thick rims, a simple triangular frame, one handlebar, no rider, no spokes, no details." },
  @{ f = "v2-wrench.png"; p = "$style Subject: a bicycle side view where the frame is drawn as an open-end wrench: the wrench body forms the top tube, the open jaw is the seat, still two thick wheel rims." },
  @{ f = "v3-cross.png";  p = "$style Subject: a bicycle wheel with a wrench crossed behind it, forming one compact badge, wheel rim thick, wrench simple, no text." },
  @{ f = "v4-courier.png"; p = "$style Subject: a courier on a bicycle in side view as a solid silhouette, big square delivery box on the back, two thick rims, no face details, no text." },
  @{ f = "v5-glyph.png";  p = "$style Subject: the most minimal bicycle glyph possible: two thick rings, a short stem between them, one handlebar tick and one seat tick. Only circles and straight lines." },
  @{ f = "v6-pin.png";    p = "$style Subject: a map pin whose lower point ends in a bicycle wheel rim, one wheel inside the pin head, combining nearby and bike." }
)

foreach ($j in $jobs) {
  $out = Join-Path $OutDir $j.f
  if (Test-Path $out) { Write-Output "skip $out"; continue }
  Write-Output "== $($j.f)"
  powershell -NoProfile -File (Join-Path $PSScriptRoot "gen.ps1") -Model "google/gemini-2.5-flash-image" -Prompt $j.p -Out $out
}
