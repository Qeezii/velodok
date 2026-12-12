param([string]$Base = "https://raw.githubusercontent.com/")

# 1. Rename the demo service across the project.
$files = @(
  "prototype/data.json",
  "docs/case.md",
  "docs/video-script.md",
  "docs/requirements.md",
  "docs/plan.md",
  "README.md"
)
foreach ($f in $files) {
  if (-not (Test-Path $f)) { continue }
  $t = [IO.File]::ReadAllText((Resolve-Path $f), [Text.Encoding]::UTF8)
  $n = ([regex]::Matches($t, [regex]::Escape("МопедДок"))).Count
  if ($n -gt 0) {
    $t = $t.Replace("МопедДок", "МопедМастер")
    [IO.File]::WriteAllText((Resolve-Path $f), $t, (New-Object Text.UTF8Encoding($false)))
  }
  Write-Output "$f : $n"
}
