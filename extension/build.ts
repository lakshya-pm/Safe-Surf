/**
 * Builds the extension into dist/.
 *
 *   node extension/build.ts [--api https://your-server] [--out folder] [--zip]
 */
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { crc32, deflateRawSync } from 'node:zlib';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const here = join(root, 'extension');
const { values } = parseArgs({ options: { api: { type: 'string' }, out: { type: 'string', default: 'dist' }, zip: { type: 'boolean', default: false } } });
const api = new URL(values.api ?? process.env['SAFE_SURF_API'] ?? 'http://localhost:8787').origin;
if (values.zip && !api.startsWith('https://')) throw new Error('A store build needs the live server: npm run package -- --api https://your-server');
const out = join(root, values.out);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: { background: join(here, 'src/background.ts'), ...Object.fromEntries(['popup', 'warning', 'options', 'welcome'].map((name) => [`pages/${name}`, join(here, `src/pages/${name}.ts`)])) },
  outdir: out, bundle: true, format: 'esm', target: 'chrome123', loader: { '.txt': 'text' }, define: { DEFAULT_SERVER: JSON.stringify(api) }, legalComments: 'eof',
});
// Placed into web pages, where modules aren't available.
await build({ entryPoints: [join(here, 'src/banner.ts'), join(here, 'src/watch.ts')], outdir: out, bundle: true, format: 'iife', target: 'chrome123' });
await cp(join(here, 'static'), out, { recursive: true });
await cp(join(here, 'rules'), join(out, 'rules'), { recursive: true });
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { version: string };
const manifest = JSON.parse(await readFile(join(here, 'manifest.json'), 'utf8')) as object;
await writeFile(join(out, 'manifest.json'), JSON.stringify({ version, ...manifest }, null, 2));
console.log(`Built ${relative(process.cwd(), out) || out} for ${api}`);

if (values.zip) {
  const file = join(root, `safe-surf-${version}.zip`);
  await writeFile(file, await zip(out));
  console.log(`Packed ${relative(process.cwd(), file)}`);
}

/** A plain zip file, so packing works the same on Windows, macOS and Linux. */
async function zip(folder: string): Promise<Buffer> {
  const entries = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const path = join(entry.parentPath, entry.name);
    const name = Buffer.from(relative(folder, path).split(sep).join('/'));
    const data = await readFile(path);
    const packed = deflateRawSync(data);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x21, 8); // 1 January 1980, so equal builds give equal files
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(name.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), common, name, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, name);
    offset += 30 + name.length + packed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(entries.length, 4);
  end.writeUInt16LE(entries.length, 6);
  end.writeUInt32LE(index.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...parts, index, Buffer.from('PK\x05\x06', 'latin1'), end]);
}
