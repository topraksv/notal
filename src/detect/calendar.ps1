# Today's calendar entries from the classic Outlook that is already open. Never starts Outlook, reads no mail and no meeting text.
$ErrorActionPreference = 'Stop'
try {
  $outlook = [Runtime.InteropServices.Marshal]::GetActiveObject('Outlook.Application')
  $items = $outlook.GetNamespace('MAPI').GetDefaultFolder(9).Items
  $items.Sort('[Start]'); $items.IncludeRecurrences = $true
  $day = (Get-Date).Date
  $found = $items.Restrict("[Start] >= '$($day.ToString('g'))' AND [Start] < '$($day.AddDays(1).ToString('g'))'")
  $list = @(); $n = 0
  foreach ($i in $found) { if (++$n -gt 60) { break }; $list += [pscustomobject]@{ subject = [string]$i.Subject; location = [string]$i.Location; start = $i.Start.ToString('o'); end = $i.End.ToString('o') } }
  $json = ConvertTo-Json -Compress -InputObject @($list)
} catch { $json = '[]' }
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); [Console]::Out.Write($json)
