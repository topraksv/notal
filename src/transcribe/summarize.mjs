// Runs the language model for the notes. notes.mjs decides what to ask it; here it is only loaded, asked and kept alive.
import path from 'node:path';
import { openGemma } from './gemma.mjs';
import { SUMMARY } from './models.mjs';
import { takeNotes } from './notes.mjs';
import { hasGraphics } from './runtime.mjs';

export const openModel = (models, device, cache) => openGemma(path.join(models, SUMMARY), { device, cache });

// step(): called with every word, so that the app knows it is alive. opened(): the model is loaded. pause(): waits while a meeting needs the computer.
export async function openSummary({
  models, cache, device, step = () => {}, pause = async () => {}, opened = () => {}, onProgress = () => {}, log = () => {}, ...meeting
}) {
  const where = device ?? (hasGraphics() ? 'GPU' : 'CPU'), began = performance.now(), model = await openModel(models, where, cache);
  opened();
  step();
  log(`notes: model on ${where} after ${Math.round(performance.now() - began)} ms`);
  const start = performance.now(),
    notes = await takeNotes((rules, questions, options) => model.ask(rules, questions, { step, pause, ...options }), meeting, { onProgress, log }),
    { questions, read, wrote } = model.count;
  log(`notes: ${questions} questions, read ${read}, wrote ${wrote} in ${Math.round(performance.now() - start)} ms`);
  return notes;
}
