// Ranni nastenka - backend server.js
import express from 'express';
import path from 'node:path';
import Parser from 'rss-parser';
import ical from 'node-ical';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const app = express();
const rss = new Parser({ timeout: 10000,})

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

//souradnice pro pocasi
//poloha pro pocasi (z .env, jinak Polna)
const LATITUDE = Number(process.env.LATITUDE);
const LONGITUDE = Number(process.env.LONGITUDE);
const MISTO = process.env.MISTO;

//zdroje pro zpravodajstvi
const RSS_ZDROJE = [
    { nazev: "ČT24", adresa: "https://ct24.ceskatelevize.cz/rss/tema/vyber-redakce-84313" },
    { nazev: "iDnes", adresa: "https://servis.idnes.cz/rss.aspx?c=zpravodaj" },
    { nazev: "Novinky", adresa: "https://www.novinky.cz/rss" },
]
const POCET_NOVINEK = 8;

const GLANCES_URL = process.env.GLANCES_URL ?? "http://192.168.1.44:61208";

//sdileny kalendar z Nextcloudu (adresa je v souboru .env)
//u CalDAV adresy je potreba i jmeno a heslo pro aplikaci, u verejneho odkazu ne
const KALENDAR_URL = process.env.KALENDAR_URL;
const KALENDAR_UZIVATEL = process.env.KALENDAR_UZIVATEL;
const KALENDAR_HESLO = process.env.KALENDAR_HESLO;
const POCET_NEJBLIZSICH = 5;

const ZAKLAD = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(ZAKLAD, 'public')));

//obsluha pro jednu adresu -> kdyz neco selze nespadne cely backend
function api(nazev, funkce)  {
    return async (req, res) => {
        try {
            res.json(await funkce());
        } catch (chyba) {
            console.error(`/api/${nazev}:`, chyba.message);
            res.status(503).json({ chyba: chyba.message });
        }
    }
}

//routy
app.get("/api/autobusy", async (req, res) => {
    res.json(await nactiAutobusy());
});

app.get("/api/pocasi", api("pocasi", () =>
    zCache("pocasi", 300, nactiPocasi)
));

app.get("/api/novinky", api("novinky", () => 
    zCache ("novinky", 600, nactiNovinky)
));

app.get("/api/kalendar", api("kalendar", () =>
    zCache("kalendar", 300, nactiKalendar)
));

app.get("/api/server", api("server", () =>
    zCache("server", 10, nactiServer)
));

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});


//--- nacitani dat ---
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
                    stanoviste: spoj.stanoviste,
                    za_minut: Math.max(0, Math.round(zaMinut)),
                });
            }
        }
    }

    odjezdy.sort((a, b) => a.za_minut - b.za_minut);
    return {
        zastavka: rad.zastavka,
        odjezdy: odjezdy.slice(0, 6),
    };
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

//--- server - Glances (generovano AI) ---

//zkusi API verze 4 i 3 (podle toho, jakou verzi Glances mas)
async function glances(cesta) {
    for (const verze of ["4", "3"]) {
        try {
            return await stahniJSON(`${GLANCES_URL}/api/${verze}/${cesta}`, 5);
        } catch {
            //nevyslo, zkusime dalsi verzi
        }
    }
    throw new Error(`Glances na ${GLANCES_URL} neodpovida`);
}

async function nactiServer() {
    //ctyri dotazy posleme najednou a pockame na vsechny
    const [cpu, mem, disky, uptime] = await Promise.all([
        glances("cpu"), glances("mem"), glances("fs"), glances("uptime"),
    ]);

    let teplota = null;
    try {
        const senzory = await glances("sensors");
        const jadra = senzory.filter((s) => s.type === "temperature_core").map((s) => s.value);
        if (jadra.length > 0) {
            teplota = Math.max(...jadra);
        }
    } catch {
        //teplotu server nezna, nevadi
    }

    return {
        online: true,
        cpu: Math.round(cpu.total),
        ram: Math.round(mem.percent),
        uptime: String(uptime).replace(" days,", " dní,").replace(" day,", " den,"),
        teplota: teplota,
        disky: disky
            .filter((d) => !d.mnt_point.startsWith("/boot") && !d.mnt_point.startsWith("/snap"))
            .slice(0, 4)
            .map((d) => ({ nazev: d.mnt_point, procent: Math.round(d.percent) })),
    };
}

//--- zpravodajstvi ---
function dvoumistne(cislo){
    return String(cislo).padStart(2, "0");          // 7 -> "07"
}

async function nactiZdroj(nazev, adresa) {
    const feed = await rss.parseURL(adresa);
    return feed.items.slice(0, 5).map((polozka) => ({
        zdroj: nazev,
        titulek: (polozka.title ?? "").trim(),
        datum: new Date(polozka.isoDate ?? polozka.pubDate ?? 0),
    }))
}

// stazeni zdroje a vraceni posledich 5 zprav
async function nactiNovinky(){
    const vysledky = await Promise.allSettled(
        RSS_ZDROJE.map(({ nazev, adresa }) => nactiZdroj(nazev, adresa)),
    );

    let vsechny = [];
    for (const v of vysledky) {
        if (v.status === "fulfilled") {
            vsechny = vsechny.concat(v.value);
        } else {
            console.error("RSS:", v.reason.message);
        }
    }
    vsechny.sort((a, b) => b.datum - a.datum); // nejnovejsi prvni

    return vsechny.slice(0, POCET_NOVINEK).map((z) => ({
        zdroj: z.zdroj,
        titulek: z.titulek,
        cas: `${dvoumistne(z.datum.getHours())}:${dvoumistne(z.datum.getMinutes())}`,
    }));
}

//--- kalendar ---
async function nactiKalendar() {
    if (!KALENDAR_URL) {
        throw new Error("chybi KALENDAR_URL v souboru .env");
    }
    const moznosti = { headers: {} };
    if (KALENDAR_UZIVATEL) {
        const prihlaseni = Buffer.from(`${KALENDAR_UZIVATEL}:${KALENDAR_HESLO}`).toString("base64");
        moznosti.headers.Authorization = `Basic ${prihlaseni}`;
    }
    let data;
    try {
        data = await ical.async.fromURL(KALENDAR_URL, moznosti);
    } catch (chyba) {
        throw new Error(`kalendar se nepodarilo stahnout: ${chyba.message}`);
    }
    // spatna adresa casto vrati HTML stranku (napr. prihlaseni) misto kalendare
    if (!data.vcalendar) {
        throw new Error("adresa nevraci kalendar - zkontroluj KALENDAR_URL (na konci ma byt ?export)");
    }

    const zacatekDne = new Date();
    zacatekDne.setHours(0, 0, 0, 0);
    const zitra = new Date(zacatekDne);
    zitra.setDate(zitra.getDate() + 1);
    // opakovane udalosti se opakuji donekonecna, takze je rozbalime jen na rok dopredu
    // (to staci, i rocni udalost se do roka zopakuje); jednorazove hledame v celem kalendari
    const zaRok = new Date(zacatekDne);
    zaRok.setFullYear(zaRok.getFullYear() + 1);
    const celyKalendar = new Date(3000, 0, 1);

    const dnes = [];
    const nejblizsi = [];
    for (const polozka of Object.values(data)) {
        if (polozka.type !== "VEVENT") continue;

        // rozbali i opakovane udalosti (kazdy tyden apod.) na jednotlive terminy
        const terminy = ical.expandRecurringEvent(polozka, {
            from: zacatekDne,
            to: polozka.rrule ? zaRok : celyKalendar,
            expandOngoing: true,
        });
        for (const t of terminy) {
            const udalost = {
                nazev: textHodnota(t.summary),
                misto: textHodnota(t.event.location),
                celodenni: t.isFullDay,
                od: t.isFullDay ? null : casText(t.start),
                do: t.isFullDay ? null : casText(t.end),
                zacatek: t.start,
            };
            // co zacalo pred zitrkem (i vicedenni akce co uz probiha) patri do dneska
            if (t.start < zitra) {
                dnes.push(udalost);
            } else {
                udalost.den = denText(t.start, zitra);
                nejblizsi.push(udalost);
            }
        }
    }

    // dnes: celodenni nahore, ostatni podle casu
    dnes.sort((a, b) => (b.celodenni - a.celodenni) || (a.zacatek - b.zacatek));
    // nejblizsi: podle data, v ramci dne celodenni prvni
    nejblizsi.sort((a, b) => (a.zacatek - b.zacatek) || (b.celodenni - a.celodenni));

    const bezZacatku = ({ zacatek, ...zbytek }) => zbytek;
    return {
        dnes: dnes.map(bezZacatku),
        nejblizsi: nejblizsi.slice(0, POCET_NEJBLIZSICH).map(bezZacatku),
    };
}

// node-ical nekdy vraci text jako { val: "...", params: {...} }
function textHodnota(hodnota) {
    if (hodnota == null) return "";
    return String(hodnota.val ?? hodnota).trim();
}

function casText(datum) {
    return `${dvoumistne(datum.getHours())}:${dvoumistne(datum.getMinutes())}`;
}

// "zítra", "út 20. 10." nebo u jineho roku "út 20. 10. 2027"
function denText(datum, zitra) {
    const den = new Date(datum);
    den.setHours(0, 0, 0, 0);
    if (den.getTime() === zitra.getTime()) return "zítra";
    const format = { weekday: "short", day: "numeric", month: "numeric" };
    if (den.getFullYear() !== zitra.getFullYear()) format.year = "numeric";
    return den.toLocaleDateString("cs-CZ", format);
}