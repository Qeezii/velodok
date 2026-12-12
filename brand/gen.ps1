param(
  [string]$Model = "google/gemini-2.5-flash-image",
  [string]$Prompt,
  [string]$Out = "out.png"
)

$ErrorActionPreference = "Stop"
$h = @{ Authorization = "Bearer $env:POLZA_API_KEY"; "Content-Type" = "application/json" }
$body = @{ model = $Model; prompt = $Prompt; n = 1; size = "1024x1024"; response_format = "b64_json" } | ConvertTo-Json -Depth 4

function Save-Result($r) {
  $item = $null
  if ($r.data) { $item = $r.data[0] }
  elseif ($r.images) { $item = $r.images[0] }
  elseif ($r.result) { $item = $r.result }
  if (-not $item) { throw "no image in response: $($r | ConvertTo-Json -Depth 3 -Compress)" }
  $b64 = $item.b64_json
  if (-not $b64) { $b64 = $item.b64 }
  if ($b64) {
    [IO.File]::WriteAllBytes($Out, [Convert]::FromBase64String($b64))
    return "saved b64 -> $Out"
  }
  $url = $item.url
  if ($url) {
    Invoke-WebRequest -Uri $url -OutFile $Out -UseBasicParsing -TimeoutSec 120 | Out-Null
    return "saved url -> $Out"
  }
  throw "no b64/url: $($item | ConvertTo-Json -Depth 3 -Compress)"
}

$resp = Invoke-RestMethod -Method Post -Uri "https://api.polza.ai/v2/images/generations" -Headers $h -Body $body -TimeoutSec 180

# pending -> poll media
$id = $null
if ($resp.taskId) { $id = $resp.taskId }
elseif ($resp.id -and -not $resp.data) { $id = $resp.id }

if ($id -and -not ($resp.data -or $resp.images -or $resp.result)) {
  Write-Output "pending: $id"
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Seconds 3
    $m = Invoke-RestMethod -Uri "https://api.polza.ai/v1/media/$id" -Headers $h -TimeoutSec 60
    $st = $m.status
    if ($st -and $st -match 'completed|succeeded|done|ready') {
      Write-Output (Save-Result $m)
      exit 0
    }
    if ($st -and $st -match 'failed|error|cancel') { throw "generation $st : $($m | ConvertTo-Json -Depth 4 -Compress)" }
  }
  throw "timeout waiting for $id"
}

Write-Output (Save-Result $resp)
