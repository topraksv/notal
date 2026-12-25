# Reads the chat of a Zoom meeting while it is on the screen, through what Windows offers to screen readers (UI Automation).
# Read-only: it presses nothing and types nothing. Zoom keeps its chat encrypted, so what is not shown during the meeting cannot be read afterwards.
# Writes one JSON line per message that is new or changed: { "id": ..., "name": "...", "texts": ["...", ...] }. zoom.mjs makes sense of them.
param([int]$ParentPid = 0, [int]$Every = 5, [string[]]$Process = @('Zoom.exe', 'zWebview2Agent.exe'), [int]$Rounds = 0)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Automation;

public class ChatReader {
  const int MaxNodes = 5000, MaxMs = 4000, MaxDepth = 60;
  static readonly Regex Time = new Regex(@"\b\d{1,2}[:.]\d{2}\b"), Chat = new Regex("chat|sohbet|message|mesaj", RegexOptions.IgnoreCase), Other = new Regex("participant|kat.l.mc|contact|ki.i|channel|kanal", RegexOptions.IgnoreCase);
  readonly CacheRequest request = new CacheRequest { TreeScope = TreeScope.Element | TreeScope.Children, AutomationElementMode = AutomationElementMode.Full };
  readonly CacheRequest raw = new CacheRequest { TreeScope = TreeScope.Element | TreeScope.Children, AutomationElementMode = AutomationElementMode.Full, TreeFilter = Automation.RawViewCondition }; // web content hides plain words from the shorter view
  readonly Dictionary<string, string> said = new Dictionary<string, string>(); // what was handed over already
  AutomationElement list; Stopwatch clock; int nodes; int number;

  public ChatReader() { foreach (var p in new[] { AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.AutomationIdProperty, AutomationElement.RuntimeIdProperty }) { request.Add(p); raw.Add(p); } }

  // Zoom's own window holds private chats that are not part of the meeting.
  static bool Home(AutomationElement w) { try { return w.Current.ClassName.StartsWith("ZPPTMain") || Regex.IsMatch(w.Current.Name.Trim(), "^zoom( workplace)?$", RegexOptions.IgnoreCase); } catch (Exception x) { if (Gone(x)) return true; throw; } }

  static string Name(AutomationElement e) { return (e.Cached.Name ?? "").Trim(); }
  static bool Is(AutomationElement e, ControlType t) { return e.Cached.ControlType == t; }
  static bool Gone(Exception e) { return e is ElementNotAvailableException || e is System.Runtime.InteropServices.COMException || e is InvalidOperationException || e is TimeoutException; }

  // The list with messages: named like one, or holding items that carry a time. The list of participants is neither.
  void Find(AutomationElement e, int depth, bool inChat, ref AutomationElement best, ref int score) {
    if (depth > MaxDepth || ++nodes > MaxNodes || clock.ElapsedMilliseconds > MaxMs) return;
    AutomationElementCollection kids; string label;
    try { e = e.GetUpdatedCache(request); kids = e.CachedChildren; label = Name(e) + " " + e.Cached.AutomationId; } catch (Exception x) { if (Gone(x)) return; throw; }
    if (Other.IsMatch(label) && !Chat.IsMatch(label)) return;
    bool chat = inChat || Chat.IsMatch(label); int items = 0, timed = 0;
    foreach (AutomationElement k in kids) if (Is(k, ControlType.ListItem) || Is(k, ControlType.DataItem)) { items++; if (Time.IsMatch(Name(k))) timed++; }
    int s = items == 0 ? 0 : (chat ? 1000 : 0) + timed * 10 + items; if (items > 0 && (chat || timed > 0) && s > score) { score = s; best = e; }
    foreach (AutomationElement k in kids) Find(k, depth + 1, chat, ref best, ref score);
  }

  // Everything readable inside one message, in reading order. Buttons (reply, react) are not part of it.
  void Texts(AutomationElement e, int depth, List<string> into) {
    if (depth > 12 || into.Count > 40) return; AutomationElementCollection kids; string name;
    try { e = e.GetUpdatedCache(raw); kids = e.CachedChildren; name = Name(e); } catch (Exception x) { if (Gone(x)) return; throw; }
    if (Is(e, ControlType.Button) || Is(e, ControlType.MenuItem) || Is(e, ControlType.ToolBar)) return;
    if (kids.Count == 0) { if (name.Length > 0 && (into.Count == 0 || into[into.Count - 1] != name)) into.Add(name); return; }
    foreach (AutomationElement k in kids) Texts(k, depth + 1, into);
  }

  static string Json(string s) {
    var b = new StringBuilder("\"");
    foreach (char c in s) { if (c == '"' || c == '\\') b.Append('\\').Append(c); else if (c < 32 || c > 126) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); }
    return b.Append('"').ToString();
  }

  public int Read(int[] pids) {
    clock = Stopwatch.StartNew(); nodes = 0; AutomationElementCollection items = null;
    if (list != null) try { list = list.GetUpdatedCache(request); items = list.CachedChildren; } catch (Exception x) { if (!Gone(x)) throw; list = null; }
    if (list == null) {
      var ids = new List<Condition>(); foreach (int p in pids) ids.Add(new PropertyCondition(AutomationElement.ProcessIdProperty, p)); if (ids.Count == 0) return -1;
      AutomationElement best = null; int score = 0;
      foreach (AutomationElement w in AutomationElement.RootElement.FindAll(TreeScope.Children, ids.Count == 1 ? ids[0] : new OrCondition(ids.ToArray()))) if (!Home(w)) Find(w, 0, false, ref best, ref score);
      if (best == null) return -1; list = best; try { items = list.GetUpdatedCache(request).CachedChildren; } catch (Exception x) { if (!Gone(x)) throw; list = null; return -1; }
    }
    int fresh = 0;
    foreach (AutomationElement item in items) {
      string id, name; var texts = new List<string>();
      try { if (!Is(item, ControlType.ListItem) && !Is(item, ControlType.DataItem)) continue; name = Name(item); id = string.Join(".", Array.ConvertAll((int[])item.GetCachedPropertyValue(AutomationElement.RuntimeIdProperty), x => x.ToString())); } catch (Exception x) { if (Gone(x)) continue; throw; }
      Texts(item, 0, texts); string all = name + "\u0001" + string.Join("\u0001", texts.ToArray()), old; if (all.Length < 2 || (said.TryGetValue(id, out old) && old == all)) continue;
      said[id] = all; fresh++; Console.Out.WriteLine("{\"id\":" + Json(id) + ",\"n\":" + (number++) + ",\"name\":" + Json(name) + ",\"texts\":[" + string.Join(",", texts.ConvertAll(Json).ToArray()) + "]}");
    }
    Console.Out.Flush(); return fresh;
  }
}
'@

# Zoom shows web content through its own WebView2 host, so those processes belong to it too.
function Get-ChatPid {
  $all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name)
  $ids = @($all | Where-Object { $_.Name -in $Process } | ForEach-Object { [int]$_.ProcessId })
  $ids + @($all | Where-Object { $_.Name -eq 'msedgewebview2.exe' -and [int]$_.ParentProcessId -in $ids } | ForEach-Object { [int]$_.ProcessId })
}

$reader = [ChatReader]::new(); [int[]]$ids = @(); $round = 0; $missing = 0
while (-not $Rounds -or $round -lt $Rounds) {
  if ($ParentPid -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
  if ($round % 12 -eq 0 -or -not $ids.Count) { $ids = @(Get-ChatPid) }
  try { $n = $reader.Read($ids) } catch { [Console]::Error.WriteLine($_.Exception.Message); $n = -1 }
  # Without a chat on the screen it looks again now and then; walking through all of Zoom's windows is not free.
  if ($n -lt 0) { $missing++ } else { $missing = 0 }
  $round++; Start-Sleep -Seconds $(if ($missing -gt 6) { 3 * $Every } else { $Every })
}
