# Reports, as JSON lines, which watched apps are using a microphone right now and which windows they have open.
# It opens no audio stream. Two things on its input make it change something: "max <handle>" maximizes a window of a watched app,
# "timer on" / "timer off" asks Windows to keep exact timers for the app that started it (see KeepTimer).
# Runs in Windows PowerShell 5.1.
param(
  [string]$Watch = 'zoom=zoom;ms-teams=teams;teams=teams',  # process name prefix = app id
  [int]$IntervalMs = 1000,
  [int]$ParentPid = 0,
  [switch]$Once
)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class MeetingProbe {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator { [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection devices); }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection { [PreserveSig] int GetCount(out int n); [PreserveSig] int Item(int i, out IMMDevice d); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr a, int b, IntPtr c);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr a, int b, IntPtr c);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e);
  }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
  [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(IntPtr a); [PreserveSig] int SetDisplayName(IntPtr a, IntPtr b);
    [PreserveSig] int GetIconPath(IntPtr a); [PreserveSig] int SetIconPath(IntPtr a, IntPtr b);
    [PreserveSig] int GetGroupingParam(IntPtr a); [PreserveSig] int SetGroupingParam(IntPtr a, IntPtr b);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr a); [PreserveSig] int UnregisterAudioSessionNotification(IntPtr a);
    [PreserveSig] int GetSessionIdentifier(IntPtr a); [PreserveSig] int GetSessionInstanceIdentifier(IntPtr a);
    [PreserveSig] int GetProcessId(out uint pid);
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct PROCESSENTRY32 {
    public uint dwSize, cntUsage, th32ProcessID; public IntPtr th32DefaultHeapID; public uint th32ModuleID, cntThreads, th32ParentProcessID; public int pcPriClassBase; public uint dwFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
  }
  struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct THROTTLING { public uint Version, ControlMask, StateMask; }
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetProcessInformation(IntPtr process, int kind, ref THROTTLING value, int size);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr h, ref PROCESSENTRY32 e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr h, ref PROCESSENTRY32 e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr kind);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);

  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int cmd);

  class Proc { public string Name; public uint Parent; }

  static Dictionary<uint, Proc> Processes() {
    var map = new Dictionary<uint, Proc>();
    IntPtr h = CreateToolhelp32Snapshot(2, 0);
    if (h == new IntPtr(-1)) return map;
    try {
      var e = new PROCESSENTRY32(); e.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
      for (bool ok = Process32FirstW(h, ref e); ok; ok = Process32NextW(h, ref e)) map[e.th32ProcessID] = new Proc { Name = e.szExeFile.ToLowerInvariant(), Parent = e.th32ParentProcessID };
    } finally { CloseHandle(h); }
    return map;
  }

  // Teams runs its UI in WebView2, so for that host the owner is a parent process. Other children (a browser opened from a chat link) are not the app.
  static string AppOf(uint pid, Dictionary<uint, Proc> procs, string[][] watch) {
    for (int depth = 0; depth < 5; depth++) {
      Proc p; if (!procs.TryGetValue(pid, out p)) return null;
      foreach (var w in watch) if (p.Name.StartsWith(w[0], StringComparison.Ordinal)) return w[1];
      if (p.Name != "msedgewebview2.exe" || p.Parent == pid) return null;
      pid = p.Parent;
    }
    return null;
  }

  static string[][] Parse(string spec) {
    var list = new List<string[]>();
    foreach (var pair in spec.ToLowerInvariant().Split(';')) { var kv = pair.Split('='); if (kv.Length == 2) list.Add(kv); }
    return list.ToArray();
  }

  public static void Maximize(long handle, string watchSpec) {
    var h = new IntPtr(handle); uint pid; GetWindowThreadProcessId(h, out pid);
    if (AppOf(pid, Processes(), Parse(watchSpec)) != null && IsWindowVisible(h) && !IsIconic(h) && !IsZoomed(h)) ShowWindowAsync(h, 3);
  }

  static void ActiveCapture(Dictionary<uint, Proc> procs, string[][] watch, SortedDictionary<string, bool> apps) {
    var en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDeviceCollection devs; int n;
    if (en.EnumAudioEndpoints(1, 1, out devs) != 0 || devs.GetCount(out n) != 0) return;
    var iid = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
    for (int i = 0; i < n; i++) {
      IMMDevice d; object o; IAudioSessionEnumerator se; int c;
      if (devs.Item(i, out d) != 0 || d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) continue;
      if (((IAudioSessionManager2)o).GetSessionEnumerator(out se) == 0 && se.GetCount(out c) == 0) {
        for (int j = 0; j < c; j++) {
          object s; int state; uint pid;
          if (se.GetSession(j, out s) != 0) continue;
          var ctl = (IAudioSessionControl2)s;
          if (ctl.GetState(out state) == 0 && state == 1 && ctl.GetProcessId(out pid) >= 0) { string app = AppOf(pid, procs, watch); if (app != null) apps[app] = true; }
          Marshal.ReleaseComObject(s);
        }
        Marshal.ReleaseComObject(se);
      }
      Marshal.ReleaseComObject(o); Marshal.ReleaseComObject(d);
    }
    Marshal.ReleaseComObject(devs); Marshal.ReleaseComObject(en);
  }

  // Windows 11 gives a program coarse 15.6 ms timers once its windows are hidden or covered. Chromium times screen capture with them, so a recording behind a
  // maximized meeting fell from 60 to 32 frames a second. PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION = 4: controlled and off, or left to Windows.
  public static void KeepTimer(int pid, bool on) {
    var process = OpenProcess(0x0200, false, pid); if (process == IntPtr.Zero) return;
    var value = new THROTTLING { Version = 1, ControlMask = on ? 4u : 0u, StateMask = 0 }; SetProcessInformation(process, 4, ref value, 12); CloseHandle(process);
  }

  static string Q(string s) {
    var b = new StringBuilder("\"");
    foreach (char ch in s) { if (ch == '"' || ch == '\\') b.Append('\\').Append(ch); else if (ch < 32 || ch > 126) b.Append("\\u").Append(((int)ch).ToString("x4")); else b.Append(ch); }
    return b.Append('"').ToString();
  }

  public static string Snapshot(string watchSpec) {
    var watch = Parse(watchSpec); var procs = Processes(); var apps = new SortedDictionary<string, bool>();
    ActiveCapture(procs, watch, apps);
    var wins = new List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      string app = AppOf(pid, procs, watch); if (app == null) return true;
      int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      var t = new StringBuilder(512); GetWindowTextW(h, t, 512); if (t.Length == 0) return true;
      var k = new StringBuilder(256); GetClassNameW(h, k, 256);
      RECT r; GetWindowRect(h, out r); bool min = IsIconic(h);
      wins.Add("{\"app\":" + Q(app) + ",\"hwnd\":" + h.ToInt64() + ",\"title\":" + Q(t.ToString()) + ",\"cls\":" + Q(k.ToString()) + ",\"w\":" + (r.R - r.L) + ",\"h\":" + (r.B - r.T) + ",\"min\":" + (min ? "true" : "false") + "}");
      return true;
    }, IntPtr.Zero);
    var names = new List<string>(); foreach (var a in apps.Keys) names.Add(Q(a));
    return "{\"active\":[" + string.Join(",", names.ToArray()) + "],\"windows\":[" + string.Join(",", wins.ToArray()) + "]}";
  }
}
'@
[void][MeetingProbe]::SetProcessDpiAwarenessContext([IntPtr](-4)) # window sizes in real pixels, also on a screen that is enlarged
$last = ''
$commands = [IO.StreamReader]::new([Console]::OpenStandardInput()); $next = $null
while ($true) {
  $now = [MeetingProbe]::Snapshot($Watch)
  if ($now -ne $last) { [Console]::Out.WriteLine($now); [Console]::Out.Flush(); $last = $now }
  if ($Once) { break }
  if (-not $next) { $next = $commands.ReadLineAsync() }
  if ($next.IsCompleted) {
    if ($null -eq $next.Result) { break } # the app closed its end
    if ($next.Result -match '^max (\d{1,18})$') { [MeetingProbe]::Maximize([long]$Matches[1], $Watch) }
    elseif ($ParentPid -and $next.Result -match '^timer (on|off)$') { [MeetingProbe]::KeepTimer($ParentPid, $Matches[1] -eq 'on') }
    $next = $null
  }
  if ($ParentPid -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds $IntervalMs
}
