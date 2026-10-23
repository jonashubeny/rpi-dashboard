# rpi-dashboard
Lightweight dashboard for rpi.

Ranní nástěnka: čas, počasí, kalendář, odjezdy autobusů, novinky a stav serveru. Backend v Node.js (`server.js`), stránka v `public/`. Běží na portu **5000**.

## Spuštění na svém počítači

```bash
npm install
cp .env.example .env   # a vyplň hodnoty
npm run dev            # restartuje se po každém uložení
```

Pak otevři http://localhost:5000.

## Zprovoznění na Raspberry Pi s automatickými aktualizacemi

Nástěnka na Pi běží přímo z git repozitáře. Každých 5 minut se kontroluje, jestli je na GitHubu nová verze. Když ano, Pi ji samo stáhne a restartuje backend. Stačí tedy pushnout a do pár minut je změna na monitoru.

Návod počítá s uživatelem `jonas`, hostname `nastenka` a repem v `~/rpi-dashboard`.

### 1. Systém

1. V **Raspberry Pi Imageru** nahraj na kartu *Raspberry Pi OS (64-bit)* s grafickým prostředím. V nastavení zadej hostname `nastenka`, uživatele `jonas`, Wi-Fi, časové pásmo `Europe/Prague` a zapni SSH.
2. Připoj se a aktualizuj:
   ```bash
   ssh jonas@nastenka.local
   sudo apt update && sudo apt full-upgrade -y && sudo reboot
   ```
3. `sudo raspi-config`:
   - *System Options → Boot / Auto Login → Desktop Autologin*
   - *Display Options → Screen Blanking → No*
4. Nainstaluj git a Node.js. Node musí být **aspoň 22.9** kvůli `--env-file-if-exists`, který čte `.env`. Verze z `apt` je na Raspberry Pi OS starší, proto Node instaluj z NodeSource:
   ```bash
   sudo apt install -y git curl
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
   sudo apt install -y nodejs
   node --version   # musí být v22.9 nebo novější
   ```

### 2. Tailscale (kvůli stavu serveru přes Glances)

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
curl http://jonas-server:61208/api/4/cpu   # test spojení
```

### 3. Stažení nástěnky

Místo kopírování přes `scp` si repo naklonuj, aby šlo automaticky aktualizovat:

```bash
cd ~
git clone https://github.com/jonashubeny/rpi-dashboard.git
cd rpi-dashboard
npm ci --omit=dev
cp .env.example .env
nano .env             # souřadnice, kalendář, GLANCES_URL
```

Soubor `.env` se necommituje, takže ho aktualizace nikdy nepřepíše.

### 4. Automatické spuštění + autoupdate

```bash
deploy/install.sh
```

Skript nastaví dvě věci (uživatelské systemd služby, bez sudo):

| Služba | Co dělá |
| --- | --- |
| `rpi-dashboard` | spouští backend po startu Pi a po pádu ho nahodí znovu |
| `rpi-dashboard-update.timer` | každých 5 minut spustí `deploy/auto-update.sh` (`git fetch` → `git merge --ff-only` → případně `npm ci` → restart backendu) |

Zkontroluj, že běží:

```bash
systemctl --user status rpi-dashboard
systemctl --user list-timers rpi-dashboard-update.timer
curl localhost:5000/api/pocasi
```

Na systému bez systemd (třeba macOS) použije `install.sh` místo služeb cron. Odinstalace: `deploy/install.sh --uninstall`.

> **Pozor:** Ve složce na Pi nic needituj ručně. Když tam budou lokální změny v souborech z gitu, aktualizace se nepovede (`git merge --ff-only` selže) a v logu bude `CHYBA: nejde fast-forward`. Vrátíš to příkazem `git checkout -- .`.

### 5. Kiosk (prohlížeč přes celou obrazovku)

```bash
mkdir -p ~/.config/labwc
nano ~/.config/labwc/autostart
```

Na konec přidej:

```bash
sleep 5 && $(command -v chromium || command -v chromium-browser) \
    --kiosk --noerrdialogs --disable-infobars \
    --disable-session-crashed-bubble --password-store=basic \
    http://localhost:5000 &
```

Pak `sudo reboot`. Z kiosku se dostaneš přes **Alt+F4**. Stránka se sama obnovuje každých 6 hodin, po aktualizaci ji můžeš obnovit hned klávesou F5.

### 6. Zapínání v 6:00 a uspání v 8:00 (volitelné)

Obrazovku vypíná a zapíná skript `obrazovka.sh` přes `wlr-randr` (kapitola 29 v PDF návodu). Skript dej mimo repo, třeba do `~/obrazovka.sh`, ať nepřekáží aktualizacím. Pak do `crontab -e` přidej:

```
0 6 * * *  /home/jonas/obrazovka.sh zapnout
0 8 * * *  /home/jonas/obrazovka.sh vypnout
@reboot sleep 60 && /home/jonas/obrazovka.sh podle_casu
```

## Když něco nefunguje

```bash
journalctl --user -u rpi-dashboard -n 50     # log backendu
journalctl --user -u rpi-dashboard-update    # log aktualizací
deploy/auto-update.sh                        # ruční kontrola aktualizace
systemctl --user restart rpi-dashboard       # ruční restart
```

- **Backend po rebootu neběží:** zkontroluj, že je zapnutý linger: `loginctl show-user jonas | grep Linger` musí vypsat `Linger=yes`. Jinak spusť `sudo loginctl enable-linger jonas`.
- **Aktualizace se nestahují:** spusť `deploy/auto-update.sh` ručně a přečti si chybu. Nejčastěji jde o lokální změny (`git status`) nebo o výpadek internetu.
- **Karta hlásí „Nepodařilo se načíst“:** vyzkoušej `curl localhost:5000/api/pocasi` (případně `/api/server`, `/api/novinky`, `/api/autobusy`) a podívej se, co vrací.
