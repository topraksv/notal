// Intel's OpenVINO runtime: every model of the app runs on it, on the processor or on Intel graphics. Works on AMD processors too.
import { addon as ov } from 'openvino-node';
import fs from 'node:fs';
import path from 'node:path';

export const core = new ov.Core();
export const hasGraphics = () => core.getAvailableDevices().some(d => d.startsWith('GPU'));
// The runtime does not hold on to an array given to a new tensor: once JavaScript clears it away, a model reads freed memory and may never return. A tensor
// with memory of its own is safe.
export function tensor(type, shape, data) { const t = new ov.Tensor(ov.element[type], shape); t.data = data; return t; }

// The runtime misreads a path with letters such as ı or ş, and a user's folder may well have them. So a file is opened by its bare name, from its own folder.
const read = (file, weights) => {
  const home = process.cwd();
  process.chdir(path.dirname(file));
  try { return weights ? core.readModelSync(path.basename(file), weights) : core.readModelSync(path.basename(file)); } finally { process.chdir(home); }
};

// file: a model on disk, or { description, weights } in memory. weights: the file with its numbers, next to it, when it has another name. cache: folder for
// compiled graphics programs; without it the first start on graphics takes ten seconds every time.
export async function load(file, { device = 'CPU', weights, shape, cache, threads, ...config } = {}) {
  if (cache) fs.mkdirSync(cache, { recursive: true });
  const model = typeof file === 'string' ? read(file, weights) : core.readModelSync(file.description, file.weights);
  if (shape) model.reshape(shape);
  return core.compileModel(model, device, {
    PERFORMANCE_HINT: 'LATENCY', ...(cache ? { CACHE_DIR: cache } : {}), ...(threads && device === 'CPU' ? { INFERENCE_NUM_THREADS: String(threads) } : {}),
    ...config,
  });
}
