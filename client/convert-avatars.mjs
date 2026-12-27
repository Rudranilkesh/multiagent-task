import { fileURLToPath } from "node:url";
import sharp from "sharp";

for (let i = 1; i <= 9; i++) {
    const file = new URL(`./public/character_${i}.`, import.meta.url);
    await sharp(fileURLToPath(file) + "png")
        .resize(256, 256, {fit: "inside", withoutEnlargement: true})
        .webp({quality: 85}).toFile(fileURLToPath(file) + "webp");
}
