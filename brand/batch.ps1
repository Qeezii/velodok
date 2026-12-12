param([string]$OutDir = "brand\gen")
$ErrorActionPreference = "Stop"

$base = "Minimal flat vector logo icon, pure black on a plain white background, thick uniform geometric strokes, no gradients, no text, no shadows, no 3D, centered with generous margins, professional logo design, must stay readable at 16 px. Subject: "

$jobs = @(
  @{ f = "tron.png";  p = "a Tron light-cycle motorcycle in strict side view, riderless: one large front wheel, low swept body, thin light trail behind, sharp and aerodynamic, abstract enough to be a mark." },
  @{ f = "scoot.png"; p = "an electric kick scooter in side view, bold simplified silhouette, two wheels, deck and single steering column, brutalist and confident." },
  @{ f = "beam.png";  p = "an abstract two-wheeled mark: two equal circles as wheels, joined by one bold diagonal streak of light crossing between them, motion to the right." },
  @{ f = "vee.png";   p = "a geometric monogram of the Cyrillic letter V where the two bowls are wheel rims with hubs, standing on a stem, letterform logo." },
  @{ f = "cycle.png"; p = "a low futuristic two-wheeled racer seen from the side, single continuous outline, huge wheel, canopy, speed lines carved as negative space." }
)

foreach ($j in $jobs) {
  $out = Join-Path $OutDir $j.f
  if (Test-Path $out) { Write-Output "skip $out"; continue }
  Write-Output "== $($j.f)"
  powershell -NoProfile -File (Join-Path $PSScriptRoot "gen.ps1") -Model "google/gemini-2.5-flash-image" -Prompt ($base + $j.p) -Out $out
}
