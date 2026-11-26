import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

// Precompress once at build time instead of spending CPU on every field request.
async function compress(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await compress(path);
    else if (/\.(js|css|html|svg|webmanifest)$/.test(entry.name)) {
      const content = await readFile(path);
      await writeFile(`${path}.gz`, gzipSync(content));
      await writeFile(`${path}.br`, brotliCompressSync(content));
    }
  }
}
await compress("dist");
