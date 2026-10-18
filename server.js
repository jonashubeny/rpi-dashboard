// Ranni nastenka - backend server.js
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const app = express();
const PORT = 5000;

const ZAKLAD = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(ZAKLAD, 'public')));

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

async function nactiAutobusy(){
    const text = await readFile(path.join(ZAKLAD, "jizdni_rad.json"), "utf-8");
    const rad = JSON.parse(text);

    const ted = new Date();
    const denVTydnu = ted.getDay();
    let typDne = "pracovni_dny";
    if (denVTydnu === 0 || denVTydnu === 6) {
        typDne = "vikend";
    }

    const odjezdy = [];
    for (const linka of rad.linka)
}