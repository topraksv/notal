// npm run models: fetches the models from Hugging Face, 4.7 GB in all. Every file is pinned to a version and checked, and a download that was cut off goes on where it stopped.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../models');
// publisher/model@version: [file, bytes, sha256]
export const MODELS = {
  'onnx-community/pyannote-segmentation-3.0@733a93b6473d019a773298e08cefa686894b1854': [
    ['config.json', 408, '5a4c6bb4f49f1b47c9bd398aac78b8cd4a9f30a0ff91b5c2dc68d05e13e160cf'],
    ['onnx/model.onnx', 5986908, '057ee564753071c0b09b5b611648b50ac188d50846bff5f01e9f7bbf1591ea25'],
    ['preprocessor_config.json', 158, 'dfc7d35a3895f8997eb94521e28b1921c03480a34fa9bcbb6bef1f1934f81480'],
  ],
  'onnx-community/wespeaker-voxceleb-resnet34-LM@6a61a1833ff2583aabeba044f5c8221f00b67ceb': [
    ['config.json', 38, '4a65a1544d2085d7819632f130583d83f6815f49ef6c8ba6c8eb460bd4085041'],
    ['onnx/model.onnx', 26535549, '3955447b0499dc9e0a4541a895df08b03c69098eba4e56c02b5603e9f7f4fcbb'],
    ['preprocessor_config.json', 371, 'a81bbded0530b1bf5c3d395d2c5c7c266686e348be5989171290ace960f24ec2'],
  ],
  'OpenVINO/whisper-large-v3-turbo-int8-ov@b568445dd5dc8c695bde596f8acbb4694fd6ba64': [
    ['config.json', 1192, 'bfd92c097547ab12cb42abae8008be5a59a91fdc5ab39acce24489eb8a3e8a86'],
    ['generation_config.json', 3767, '4617fcca458af3b91a103143aaac919c1ab6680b552d7abd10811b7248bd77b4'],
    ['openvino_decoder_model.bin', 172534710, 'c064991cbafc4381567d29972b7013dc24026de9c326d03eb1e6e4fc44aa959f'],
    ['openvino_decoder_model.xml', 391642, 'aeb09fafbf1c0cbf84baf30f46763436005822faf3b365359b8de0aa04f03047'],
    ['openvino_encoder_model.bin', 645332592, '0590a8f35f96d57801c55990028d917821ac721026e34b7f3f59d7561fc908e6'],
    ['openvino_encoder_model.xml', 1518660, '60713d4ed3a8ac8ee020e11c4737ec276d14cabc6a082537bddf2c00ba6ce070'],
    ['preprocessor_config.json', 357, '654cf18d3e163b948ceaf9766da56ce0b52de265d58673cf61c9376f126bd499'],
    ['tokenizer.json', 3930645, '5c1bf30c9e716e1477bedef846b01be0013daecb89e9e3ef7ab89b23c178df1b'],
    ['tokenizer_config.json', 282873, '3c75940dfce3a294fca7041a5faff011677f1b68fa85e47511bb8cf6dccaded6'],
  ],
  'OpenVINO/gemma-4-E2B-it-int4-ov@bba0f030530ecfda1afec768dad584eee2abbb55': [
    ['chat_template.jinja', 16804, '33204f1acb5bd0002713e16a593847f24ceeafe711ed88bda2a352dc996a3373'],
    ['config.json', 4983, 'c303b11bd96ddb3d54c9ba7233dc729af75da0f79ef31655bad014e5277538b7'],
    ['generation_config.json', 203, '4c2d18c072dc54cc2ee8f4a29e63525f56bc97a14a0e93c9a30755ba7b6b9014'],
    ['openvino_config.json', 1424, 'ec3b0a6ab8298a2a287cc6478b548fc7522081cc074195dedce732ccaf274d8e'],
    ['openvino_language_model.bin', 1379621905, '7d0fee33a0b161dcd84d60183836eca354d979b7b9647444d078abb505109e29'],
    ['openvino_language_model.xml', 4054588, '5dc29729e7a0c69beb9441fd9238c35a5371f5e9fcfc93f620dc2b417037bbd0'],
    ['openvino_text_embeddings_model.bin', 403177480, 'b20cc0dcc75b63fcf23004a756891545a258f8a58060391695a552f114cb9ca9'],
    ['openvino_text_embeddings_model.xml', 7118, '5f7f1c11201daaa7e7671007e03caf19ccc4fbb53fe1ff3e7f490292f8598827'],
    ['openvino_text_embeddings_per_layer_model.bin', 2349334608, 'b07a583a8f4c57d06e538015c6000818bc28ce85679d7f388317594f7771d915'],
    ['openvino_text_embeddings_per_layer_model.xml', 17926, 'c42515cb95a47614c5739da577bfe2a9d8cbffafb3077826ba0105ada0c0e3d9'],
    ['preprocessor_config.json', 403, '12476d626b89e273a9b2c6a493a6319ab02427ebfcd3635d92b29584b27c7249'],
    ['processor_config.json', 1689, '32bdf45d2ad4cc29a0822ddd157a182de76644f0419a6228d151495256e9813c'],
    ['tokenizer.json', 32169626, 'cc8d3a0ce36466ccc1278bf987df5f71db1719b9ca6b4118264f45cb627bfe0f'],
    ['tokenizer_config.json', 2712, 'a649af5e5f6c0b830dd2d65b25ef41e670ecb0431c711b0ab7bffa29756001b0'],
  ],
};

export const files = () => Object.entries(MODELS).flatMap(([id, list]) => { const [repo, version] = id.split('@'); return list.map(([name, size, sha]) => ({ url: `https://huggingface.co/${repo}/resolve/${version}/${name}`, file: path.join(HOME, repo, name), name: `${repo}/${name}`, size, sha })); });
export const missing = () => files().filter(f => { try { return fs.statSync(f.file).size !== f.size; } catch { return true; } });

const hashOf = async file => { const h = createHash('sha256'); for await (const part of fs.createReadStream(file)) h.update(part); return h.digest('hex'); };
const mb = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0);

async function fetchOne({ url, file, name, size, sha }) {
  const part = `${file}.part`; fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let tries = 0; ; tries++) {
    let have = fs.existsSync(part) ? fs.statSync(part).size : 0; if (have > size) { fs.rmSync(part); have = 0; }
    try {
      if (have < size) {
        const answer = await fetch(url, { headers: have ? { range: `bytes=${have}-` } : {} }); if (!answer.ok) throw new Error(`HTTP ${answer.status}`); if (have && answer.status !== 206) { fs.rmSync(part); have = 0; }
        const out = fs.openSync(part, 'a'); let told = 0;
        try { for await (const bytes of answer.body) { for (let at = 0; at < bytes.length;) at += fs.writeSync(out, bytes, at); have += bytes.length; if (process.stdout.isTTY && Date.now() - told > 500) { told = Date.now(); process.stdout.write(`\r${name}  ${mb(have)} / ${mb(size)} MB   `); } } } finally { fs.closeSync(out); }
      }
      if (await hashOf(part) !== sha) { fs.rmSync(part); throw new Error('file is damaged'); }
      fs.renameSync(part, file); console.log(`${process.stdout.isTTY ? '\r' : ''}${name}  ${mb(size)} MB   `); return;
    } catch (e) { if (tries === 4) throw new Error(`${name}: ${e.message}`); await new Promise(r => setTimeout(r, 2000 * (tries + 1))); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) { let bad = 0; for (const f of files()) { const ok = fs.existsSync(f.file) && await hashOf(f.file) === f.sha; if (!ok) { bad++; console.log(`eksik ya da bozuk: ${f.name}`); } } console.log(bad ? `${bad} dosya eksik ya da bozuk.` : 'Bütün modeller tamam.'); process.exit(bad ? 1 : 0); }
  const list = missing(); if (!list.length) console.log('Bütün modeller yerinde.'); else { console.log(`${list.length} dosya inecek, ${(list.reduce((n, f) => n + f.size, 0) / 1e9).toFixed(1)} GB.`); for (const f of list) await fetchOne(f); console.log('Tamam. Uygulamayı npm start ile aç.'); }
}
