// The living background: folds of light that flow like a sound wave. Drawn small by the graphics chip and stretched, a few frames a second,
// and not at all while nobody sees the window. It turns calm behind text to read.
const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const FRAGMENT = `precision highp float;
uniform vec2 size; uniform vec3 ring; uniform float time, dark, calm, warm;
float fold(float d, float edge, float tail) { return d > 0. ? exp(-d * tail) : exp(d * edge); }
vec3 rgb(float r, float g, float b) { return vec3(r, g, b) / 255.; }
void main() {
  vec2 from = gl_FragCoord.xy - ring.xy, bent = vec2(0.); float light = 0., away = length(from);
  if (ring.z > 0. && away < ring.z * 2.6) for (int k = 0; k < 2; k++) { // ripples from the button bend the folds like water
    float p = fract(time * .16 + float(k) * .5), wave = exp(-pow((away - ring.z * (1. + p * .75)) / (ring.z * .11), 2.)) * smoothstep(0., .18, p) * (1. - p);
    bent -= from / max(away, 1.) * wave * ring.z * .26; light += wave;
  }
  vec2 q = (gl_FragCoord.xy + bent) / size; float x = q.x * min(size.x / size.y, 2.2), y = q.y, t = time;
  vec3 c = mix(mix(rgb(226., 233., 240.), rgb(247., 244., 239.), y), mix(rgb(9., 14., 20.), rgb(20., 24., 29.), y), dark);
  float strength = mix(1., .42, calm);
  for (int i = 0; i < 6; i++) {
    float n = float(i), side = mod(n, 2.) * 2. - 1.;
    float line = .1 + n * .165 + .085 * sin(x * (1.5 + n * .17) + t * (.21 + n * .025) * side + n * 1.9) + .036 * sin(x * (3.4 + n * .4) - t * .33 + n * 4.1);
    float d = (y - line) * side, glow = fold(d, 95., 6.5 + 2. * sin(t * .17 + n)), rim = exp(-abs(d) * 150.);
    float pick = mod(n, 4.);
    vec3 day = pick < .5 ? rgb(126., 172., 190.) : pick < 1.5 ? rgb(158., 186., 148.) : pick < 2.5 ? rgb(176., 206., 214.) : rgb(240., 196., 150.);
    vec3 night = pick < .5 ? rgb(28., 84., 104.) : pick < 1.5 ? rgb(62., 88., 56.) : pick < 2.5 ? rgb(24., 58., 76.) : rgb(126., 70., 40.);
    vec3 hue = mix(mix(day, night, dark), mix(rgb(246., 178., 128.), rgb(158., 70., 34.), dark), warm * (.35 + .35 * sin(n * 2.4 + t * .1)));
    c = mix(c, hue, glow * strength * mix(.62, .7, dark));
    float ray = .55 + .45 * sin(x * 2.1 - t * .4 + n * 2.), strings = 0.;
    for (int k = 1; k < 5; k++) { float m = float(k); strings += exp(-abs(d - m * (.013 + .009 * sin(x * 1.7 + t * .23 + n))) * 420.) * (1. - m * .2); } // fine lines beside the fold, like the strings of an instrument
    c += (rim * mix(.16, .13, dark) + strings * mix(.13, .07, dark)) * strength * ray;
  }
  c += light * mix(vec3(.10), mix(rgb(255., 90., 70.) * .3, vec3(.12), .35), warm) * mix(.9, 1., dark);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  gl_FragColor = vec4(c, 1.);
}`;

export class Backdrop {
  // ring: middle and radius of the button the ripples come from, in the page's pixels, or null.
  constructor(canvas, ring) {
    this.canvas = canvas;
    this.ring = ring;
    this.time = 40;
    this.now = { dark: matchMedia('(prefers-color-scheme: dark)').matches ? 1 : 0, calm: 0, warm: 0 };
    this.goal = { ...this.now };
    this.fps = 0;
    this.last = 0;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener('webglcontextrestored', () => { this.open(); this.draw(); });
    new ResizeObserver(() => { this.fit(); this.draw(); }).observe(canvas); this.open(); this.fit();
  }

  open() {
    // the plain colour of the page stays
    const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return console.error('backdrop', gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    this.at = Object.fromEntries(['size', 'ring', 'time', 'dark', 'calm', 'warm'].map(n => [n, gl.getUniformLocation(program, n)])); this.gl = gl;
  }

  // The folds are soft, so a large window gets a stretched picture and costs no more than a small one.
  fit() {
    const { canvas } = this, k = Math.min(0.75, Math.sqrt(480000 / Math.max(1, canvas.clientWidth * canvas.clientHeight)));
    canvas.width = Math.max(2, Math.round(canvas.clientWidth * k));
    canvas.height = Math.max(2, Math.round(canvas.clientHeight * k));
  }

  draw() {
    const { gl, at, now, canvas } = this;
    if (!gl) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.size, canvas.width, canvas.height);
    gl.uniform1f(at.time, this.time);
    const r = this.ring(), k = canvas.width / canvas.clientWidth;
    gl.uniform3f(at.ring, ...(r ? [r[0] * k, canvas.height - r[1] * k, r[2] * k] : [0, 0, 0]));
    for (const n of ['dark', 'calm', 'warm']) gl.uniform1f(at[n], now[n]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // dark changes at once: the page itself animates that change.
  set({ dark, ...goal }) {
    if (dark !== undefined) this.now.dark = this.goal.dark = dark;
    Object.assign(this.goal, goal);
    if (!this.fps) { Object.assign(this.now, this.goal); this.draw(); } else if (dark !== undefined) this.draw();
  }

  run(fps) { const was = this.fps; this.fps = fps; if (fps && !was) { this.last = performance.now(); requestAnimationFrame(at => this.step(at)); } }

  step(at) {
    if (!this.fps) return;
    const spent = at - this.last;
    if (spent >= 1000 / this.fps - 4) {
      this.last = at;
      const s = Math.min(0.1, spent / 1000);
      this.time += s;
      for (const n of ['calm', 'warm']) this.now[n] += (this.goal[n] - this.now[n]) * (1 - Math.exp(-s * 2.2));
      this.draw();
    }
    requestAnimationFrame(next => this.step(next));
  }
}
