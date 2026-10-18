// Ranni nastenka - backend server.js
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const app = express();

//--- pomocne funkce ---

//stahovani JSONu
async function stahniJSON(adresa, sekund = 10) {
    const odpoved = await fetch(adresa, { signal: AbortSignal.timeout(sekund * 1000) });
    if (!odpoved.ok) {
        throw new Error(`${adresa} vrítil ${odpoved.status}`);
    }
    return odpoved.json();
}

//mezipamet
//vysledek si zapamatuje a po dobu platnosti vraci ulozeny
const cache = {};

async function zCache(klic, platnostSekund, funkce){
    const ted = Date.now();
    if (cache[klic] && ted - cache[klic].cas < platnostSekund * 1000) {
        return cache[klic].hodnota;
    }
    const hodnota = await funkce();
    cache[klic] = { cas: ted, hodnota: hodnota};
    return hodnota;
}

//--- nastaveni ---
const PORT = 5000;

const LATITUDE = 49.49;
const LONGITUDE = 15.73;
const MISTO = "Polná";

const ZAKLAD = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(ZAKLAD, 'public')));

//obsluha pro jednu adresu -> kdyz neco selze nespadne cely backend
function api(nazev, funkce)  {
    return async (req, res) => {
        try {
            res.json(await funkce());
        } catch (chyba) {
            console.error(`/api/${nazev}:`, chyba.message);
            res.status(500).json({ chyba: chyba.message });
        }
    }
}

//routy
app.get("/api/autobusy", async (req, res) => {
    res.json(await nactiAutobusy());
});

app.get("/api/pocasi", async (req, res) => {
    res.json(await nactiPocasi());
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

//pocasi (generovano AI)
const POPIS_POCASI = {
    0: "Jasno", 1: "Skoro jasno", 2: "Polojasno", 3: "Zataženo",
    45: "Mlha", 48: "Mrznoucí mlha",
    51: "Slabé mrholení", 53: "Mrholení", 55: "Silné mrholení",
    61: "Slabý déšť", 63: "Déšť", 65: "Silný déšť",
    66: "Mrznoucí déšť", 67: "Silný mrznoucí déšť",
    71: "Slabé sněžení", 73: "Sněžení", 75: "Silné sněžení", 77: "Sněhová zrna",
    80: "Přeháňky", 81: "Přeháňky", 82: "Silné přeháňky",
    85: "Sněhové přeháňky", 86: "Silné sněhové přeháňky",
    95: "Bouřka", 96: "Bouřka s kroupami", 99: "Silná bouřka s kroupami",
};
async function nactiPocasi() {
    const parametry = new URLSearchParams({
        latitude: LATITUDE,
        longitude: LONGITUDE,
        current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
        daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        timezone: "Europe/Prague",
        forecast_days: 1,
    });
    const data = await stahniJSON("https://api.open-meteo.com/v1/forecast?" + parametry);
    const ted = data.current;
    const den = data.daily;
    return {
        misto: MISTO,
        teplota: Math.round(ted.temperature_2m),
        pocitova: Math.round(ted.apparent_temperature),
        vitr: Math.round(ted.wind_speed_10m),
        popis: POPIS_POCASI[ted.weather_code] ?? "?",
        max: Math.round(den.temperature_2m_max[0]),
        min: Math.round(den.temperature_2m_min[0]),
        srazky: den.precipitation_probability_max[0],
    };
}