// detector.ps1 for a Mac: the same reports, as JSON lines, in the language macOS runs by itself (osascript -l JavaScript). It opens no audio stream, changes
// nothing and needs no permission; only the names of windows come with the one for the screen, and without them the microphone alone decides.
/* global ObjC, $, delay */
ObjC.import('CoreGraphics');
ObjC.import('AppKit');
const UINT = 'unsigned int', LIST = 'unsigned int *';
ObjC.bindFunction('AudioObjectGetPropertyData', ['int', [UINT, LIST, UINT, 'void *', LIST, LIST]]);
ObjC.bindFunction('calloc', [LIST, ['unsigned long', 'unsigned long']]);
ObjC.bindFunction('proc_pidpath', ['int', [UINT, 'void *', UINT]]);
ObjC.bindFunction('getppid', ['int', []]);
ObjC.bindFunction('CFRelease', ['void', ['void *']]);

// by the bundle a process runs from: a helper inside the app may be the one that holds the microphone
const WATCH = [['zoom', /\/zoom(\.us| workplace)?\.app\//i], ['teams', /\/Microsoft Teams[^/]*\.app\//i]];
const ROOM = 4096, what = $.calloc(3, 4), size = $.calloc(1, 4), got = $.calloc(ROOM, 4);

// A property of CoreAudio, named by four letters, as a list of numbers.
function ask(object, name) {
  what[0] = [...name].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
  what[1] = 0x676c6f62; // "glob"
  size[0] = ROOM * 4;
  if ($.AudioObjectGetPropertyData(object, what, 0, null, size, got)) return [];
  return Array.from({ length: size[0] / 4 }, (_, i) => got[i]);
}

function appOf(pid) {
  const path = $.NSMutableData.dataWithLength(ROOM), long = $.proc_pidpath(pid, path.mutableBytes, ROOM);
  if (long <= 0) return null;
  const file = $.NSString.alloc.initWithDataEncoding(path.subdataWithRange($.NSMakeRange(0, long)), $.NSUTF8StringEncoding).js;
  return WATCH.find(([, bundle]) => bundle.test(file))?.[0] ?? null;
}

function look() {
  const active = new Set(ask(1, 'prs#').filter(p => ask(p, 'piri')[0]).map(p => appOf(ask(p, 'ppid')[0])));
  const scale = $.NSScreen.mainScreen.backingScaleFactor; // sizes in real pixels, as on Windows
  const list = $.CGWindowListCopyWindowInfo($.kCGWindowListExcludeDesktopElements, 0), all = ObjC.deepUnwrap(ObjC.castRefToObject(list));
  $.CFRelease(list);
  const windows = all.filter(w => w.kCGWindowLayer === 0 && w.kCGWindowName).map(w => ({
      app: appOf(w.kCGWindowOwnerPID), hwnd: w.kCGWindowNumber, title: w.kCGWindowName, cls: '',
      w: Math.round(w.kCGWindowBounds.Width * scale), h: Math.round(w.kCGWindowBounds.Height * scale), min: !w.kCGWindowIsOnscreen,
    })).filter(w => w.app);
  return JSON.stringify({ active: [...active].filter(Boolean).sort(), windows });
}

// eslint-disable-next-line no-unused-vars -- osascript calls it
function run([once]) {
  if (once) return look();
  const out = $.NSFileHandle.fileHandleWithStandardOutput;
  for (let last = ''; $.getppid() !== 1; delay(1)) { // for as long as the app is there
    const now = look();
    if (now !== last) out.writeData($(`${last = now}\n`).dataUsingEncoding($.NSUTF8StringEncoding));
  }
}
