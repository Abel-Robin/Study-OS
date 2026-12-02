$ErrorActionPreference = 'Stop'
$pat = "sbp_211b7a5af00fb435f6f86807f367035ca1f263b7"
$projectRef = "blwbuxraqrkcwoasjcwp"
$headers = @{ Authorization = "Bearer $pat" }

# Ask Management API for all available relationship identifiers
$url = "https://api.supabase.com/v1/projects/$projectRef/relationships"
try {
  $rels = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
  Write-Output "relationships:"
  $rels | ForEach-Object { Write-Output "$($_.identifier) -> $($_.connection_URI_type)" }
} catch {
  Write-Output "relationships endpoint returned: $($_.Exception.Message)"
  Write-Output "ErrorDetails: $($_.ErrorDetails | ConvertTo-Json -Depth 3)"
}
