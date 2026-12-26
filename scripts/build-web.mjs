import { sources } from '../production/sources.mjs';
import { copyFile, mkdir, open, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('.web-build/', root);
const files = [
  'board.js',
  'timer.js',
  'assets/favicon.png',
  'assets/knolcam-icon.png',
  'assets/knolcam-ui.webp',
  '_headers',
];

await rm(output, { recursive: true, force: true });
await mkdir(new URL('assets/', output), { recursive: true });
await Promise.all(files.map((file) => copyFile(new URL(file, root), new URL(file, output))));


for (const [file, source] of sources) {
  const destination = new URL(file, output);
  await mkdir(new URL('./',destination), {recursive:true});
  await copyFile(new URL('production/'+source,root),destination);
}

if (process.argv.includes('--windows')) {
  const executable = await open(new URL('dist/놀캠.exe', root), 'r');
  try {
    const { size } = await executable.stat();
    const partSize = 20 * 1024 * 1024;
    const count = Math.ceil(size / partSize);
    if (!count || count > 30) throw new Error('Unexpected Windows download size');
    const directory = new URL('download-parts/', output);
    await mkdir(directory, { recursive: true });
    const buffer = Buffer.alloc(partSize);
    for (let index = 0; index < count; index += 1) {
      const offset = index * partSize;
      const length = Math.min(partSize, size - offset);
      const { bytesRead } = await executable.read(buffer, 0, length, offset);
      if (bytesRead !== length) throw new Error('Windows build changed while preparing the download');
      await writeFile(new URL(index + '.bin', directory), buffer.subarray(0, length));
    }
    await writeFile(new URL('manifest.json', directory), JSON.stringify({ size, count }));
  } finally {
    await executable.close();
  }
}
