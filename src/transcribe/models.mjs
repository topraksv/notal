// The models of the app: every file is pinned to a version. `npm run models` fetches them.
import fs from 'node:fs';
import path from 'node:path';

export const FOLDER = path.resolve(import.meta.dirname, '../../models');

export const SPEECH = 'topraksv/whisper-large-v3-turbo-tr-int8-ov', SUMMARY = 'OpenVINO/gemma-4-E2B-it-int4-ov',
  CAPTIONS = 'oayk/zipformer-asr-turkish-v2';
const HUB = 'https://huggingface.co', OWN = 'https://github.com/topraksv/notal/releases/download';

// publisher/model@version: [file, bytes, sha256]
const MODELS = {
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
  // darkem0/whisperturbo-fp (Apache-2.0) as int8 for OpenVINO: Whisper large-v3-turbo that has heard more Turkish. Nobody else offers it in this form, so the release named here carries it.
  [`${SPEECH}@v0.1.1`]: [
    ['config.json', 1192, 'bfd92c097547ab12cb42abae8008be5a59a91fdc5ab39acce24489eb8a3e8a86'],
    ['generation_config.json', 3767, '4617fcca458af3b91a103143aaac919c1ab6680b552d7abd10811b7248bd77b4'],
    ['openvino_decoder_model.bin', 172537136, '7ae71e48faad53c1bab426df81363b6ac7ccfccc40ca1cba0bc8e9f611f034f1'],
    ['openvino_decoder_model.xml', 391845, '56801699f4c1cbc52a7c603dc8c08f7fb73f3a3679ff2c5575a43b8fc2a86341'],
    ['openvino_encoder_model.bin', 645341232, '35270a8631afe0f36a936960d0d4e4f8ccdf3ec9106075a41b50e0b6a6d184a6'],
    ['openvino_encoder_model.xml', 1519119, 'ace1b911d66118f659214d83596d6cb4881122095a0058946b84fcef7f84c02e'],
    ['preprocessor_config.json', 357, '654cf18d3e163b948ceaf9766da56ce0b52de265d58673cf61c9376f126bd499'],
    ['tokenizer.json', 3930645, '5c1bf30c9e716e1477bedef846b01be0013daecb89e9e3ef7ab89b23c178df1b'],
    ['tokenizer_config.json', 282873, '3c75940dfce3a294fca7041a5faff011677f1b68fa85e47511bb8cf6dccaded6'],
  ],
  [`${CAPTIONS}@555093f5506d3cb11d99f39e1bc947ea6d21a218`]: [
    ['offline-full-context/decoder.onnx', 1733911, '5c59fc4a9b0bc34d5024ddc24f5573e7be145e0ffaae875f9a6326830f640dbc'],
    ['offline-full-context/encoder.onnx', 82441570, 'ac7191fe2986774f97a613d86156e2f70036e30b6ebd2303333edce85347b624'],
    ['offline-full-context/joiner.onnx', 1315279, '022c0a27a2e613d236a3e7e1e36a052666648473be16deb185a98bdd4a228ae5'],
    ['offline-full-context/tokens.txt', 12592, 'c36bbc904e5578de3af599b0c713622205c488862be98cebe094e1c4c9906600'],
  ],
  [`${SUMMARY}@bba0f030530ecfda1afec768dad584eee2abbb55`]: [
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

export const files = () => Object.entries(MODELS).flatMap(([id, list]) => {
  const [repo, version] = id.split('@');
  return list.map(([name, size, sha]) => ({
    url: repo === SPEECH ? `${OWN}/${version}/${name}` : `${HUB}/${repo}/resolve/${version}/${name}`, file: path.join(FOLDER, repo, name), name: `${repo}/${name}`, size, sha,
  }));
});
// of one model, or of all
export const missing = (model = '') => files().filter(f => f.name.startsWith(model)).filter(f => { try { return fs.statSync(f.file).size !== f.size; } catch { return true; } });
