// Ranni nastenka - backend server.js
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const app = express();

//pomocne funkce
async function stahniJSON(adresa, sekund = 10) {
    const odpoved = await fetch(adresa, { signal: AbortSignal.timeout(sekund * 1000) });
    if (!odpoved.ok) {
        throw new Error(`${adresa} vrítil ${odpoved.status}`);
    }
    return odpoved.json();
}

// nastaveni
const PORT = 5000;

const LATTITUDE = 49.49;
const LONGITUDE = 15.73;
const MISTO = "Polná";

const ZAKLAD = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(ZAKLAD, 'public')));

app.get("/api/autobusy", async (req, res) => {
    res.json(await nactiAutobusy());
});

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
    for (const linka of rad.linky){
        for (const spoj of linka[typDne]){
            const casText = spoj.cas;
            const casti = casText.split(":");
            const odjezd = new Date();
            odjezd.setHours(casti[0], casti[1], 0, 0);
            const zaMinut = (odjezd - ted) / 60000;
            if (zaMinut >= -1) {
                odjezdy.push({
                    linka: linka.linka,
                    smer: linka.smer,
                    cas: casText,
                    za_minut: Math.max(0, Math.round(zaMinut)),
                });
            }
        }
    }

    odjezdy.sort((a, b) => a.za_minut - b.za_minut);
    return odjezdy.slice(0, 6);
}
