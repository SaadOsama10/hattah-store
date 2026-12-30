// First-pass product mask with the project's own background remover (automation/node_modules, local model).
// Usage: node pipeline/mask.mjs id8/n[:x0,y0,x1,y1] ...
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import path from "node:path";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(path.join(root, "../automation/package.json"));
process.chdir(path.join(root, "../automation")); // the remover resolves its model files from the cwd
const sharp = req("sharp");
const { removeBackground } = await import(req.resolve("@imgly/background-removal-node"));
for (const arg of process.argv.slice(2)) {
  const [key, box] = arg.split(":");
  const [id, n] = key.split("/");
  const dir = path.join(root, "source", id);
  const file = path.join(dir, readdirSync(dir).find((f) => f.split(".")[0] === n));
  let buf = await sharp(file).rotate().flatten({ background: "#fff" }).png().toBuffer();
  if (box) {
    const { width: w, height: h } = await sharp(buf).metadata();
    const [a, b, c, d] = box.split(",").map(Number);
    buf = await sharp(buf).extract({ left: Math.round(a * w), top: Math.round(b * h), width: Math.round((c - a) * w), height: Math.round((d - b) * h) }).png().toBuffer();
  }
  const out = Buffer.from(await (await removeBackground(new Blob([buf], { type: "image/png" }), { model: "medium", output: { format: "image/png" } })).arrayBuffer());
  await sharp(buf).toFile(path.join(root, ".cache/crop", `${id}-${n}.png`));
  await sharp(out).extractChannel("alpha").toFile(path.join(root, ".cache/mask", `${id}-${n}.png`));
  console.log(key);
}
