param([string]$OutDir = "brand\neon")
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $OutDir | Out-Null

$style = "Ultra-minimal logo mark, flat vector, single neon lime green (#c6f24e) on a pure black background with a soft glow, no other colours, no text, no letters, no gradients inside the shape, geometric and precise, centered with generous margins, professional identity design, must stay readable at 16 px."

$jobs = @(
  @{ f = "n1.png"; p = "A futuristic light-cycle motorcycle in strict side view reduced to an abstract mark: two large circle wheels drawn as thick rims, one long low body with a rider seat dip between them, no rider, no engine details, no spokes." },
  @{ f = "n2.png"; p = "An abstract two-wheeled vehicle: two thick neon rim rings, and a single long low ribbon of light connecting them that dips at the seat and rises to the front. Only three shapes, nothing else." },
  @{ f = "n3.png"; p = "A solid neon silhouette of a low futuristic two-wheeler: long flat body, two large wheels cut out as negative space, sharp low nose, tail behind. No details, no rider." },
  @{ f = "n4.png"; p = "A light-cycle seen from the side as one continuous neon line: it forms a large front wheel ring, sweeps back low over a seat dip and ends in a tail. Monoline, constant thickness, one stroke." }
)

foreach ($j in $jobs) {
  $out = Join-Path $OutDir $j.f
  if (Test-Path $out) { Write-Output "skip $out"; continue }
  Write-Output "== $($j.f)"
  powershell -NoProfile -File (Join-Path $PSScriptRoot "gen.ps1") -Model "google/gemini-2.5-flash-image" -Prompt ($style + " " + $j.p) -Out $out
}
