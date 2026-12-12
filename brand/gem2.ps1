param([string]$OutDir = "brand\gem2")
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $OutDir | Out-Null

$common = "Abstract logo mark of a futuristic light-cycle motorcycle in strict side view. Geometry: two large wheels with THICK double rims, one long LOW body line above the axles that dips into a shallow seat and rises at the nose, a small raised handlebar at the front, a short tail behind. No rider, no engine, no spokes, no mirrors, no text, no letters. Silhouette must be long and low, not two circles with a bridge. Minimal, geometric, professional identity design, centered, generous margins."

$jobs = @(
  @{ f = "clean-1.png"; p = "$common Style: flat vector sticker, solid black shapes on a pure white background, no glow, no gradients, sharp edges." },
  @{ f = "clean-2.png"; p = "$common Style: solid neon lime green #c6f24e shapes on a pure black background, flat, no glow, sharp edges." },
  @{ f = "clean-3.png"; p = "$common Style: thick monoline outline only, neon lime #c6f24e strokes on a pure black background, constant stroke width, no fill." },
  @{ f = "glow-1.png"; p = "$common Style: neon sign, glowing lime #c6f24e outline on near-black, soft outer glow, dark background." },
  @{ f = "hero-1.png"; p = "A stylish abstract two-wheeled light-cycle concept: huge front wheel with a glowing rim, low elongated body, tiny rear wheel tucked under the tail, sharp aerodynamic nose, no rider. Minimal flat vector poster, lime #c6f24e on black, no text." },
  @{ f = "hero-2.png"; p = "A single continuous neon lime line drawing a light-cycle: it starts as a big front wheel ring, flows back low over a seat dip, and ends in a tapering tail. One line only, constant width, on pure black, no text." }
)

foreach ($j in $jobs) {
  $out = Join-Path $OutDir $j.f
  if (Test-Path $out) { Write-Output "skip $out"; continue }
  Write-Output "== $($j.f)"
  powershell -NoProfile -File (Join-Path $PSScriptRoot "gen.ps1") -Model "google/gemini-2.5-flash-image" -Prompt $j.p -Out $out
}
