# rpi-dashboard
Lightweight dashboard for a Debian kiosk.

Ranní nástěnka: čas, počasí, kalendář, odjezdy autobusů, novinky a stav serveru. Backend v Node.js (`server.js`), stránka v `public/`. Běží na portu **5000**.

## Spuštění na svém počítači

```bash
npm install
cp .env.example .env   # a vyplň hodnoty
npm run dev            # restartuje se po každém uložení
```

Pak otevři http://localhost:5000.

## Zprovoznění na počítači s Debianem s automatickými aktualizacemi

Návod je pro čistý **Debian 13 (trixie)** na libovolném počítači (mini PC, starý notebook, mikropočítač).

Nástěnka běží přímo z git repozitáře. Každých 5 minut se kontroluje, jestli je na GitHubu nová verze. Když ano, počítač ji sám stáhne a restartuje backend. Stačí tedy pushnout a do pár minut je změna na monitoru.

Návod počítá s uživatelem `dashboard`, hostname `nastenka` a repem v `~/rpi-dashboard`.

### 1. Systém

1. Stáhni **Debian netinst** z [debian.org](https://www.debian.org/distrib/netinst), nahraj ho na flashku (`dd`, Balena Etcher, Ventoy…) a nainstaluj:
   - hostname `nastenka`, uživatel `dashboard`, časové pásmo Praha
   - **heslo pro roota nech prázdné**. Uživatel `dashboard` pak automaticky dostane `sudo`.
   - ve výběru softwaru **odškrtni** *Debian desktop environment* i *GNOME*, nech jen **SSH server** a **standardní systémové nástroje**. Grafiku si doinstalujeme minimální.

   > Pokud jsi heslo pro roota zadal, `sudo` nebude fungovat. Oprav to: `su -`, pak `apt install sudo && usermod -aG sudo dashboard`, odhlas se a přihlas znovu.

2. Připoj se a aktualizuj:
   ```bash
   ssh dashboard@nastenka.local      # nebo ssh dashboard@<IP adresa>
   sudo apt update && sudo apt full-upgrade -y
   ```
   Aby fungovala adresa `nastenka.local`, nainstaluj `sudo apt install -y avahi-daemon`. Do té doby použij IP adresu (zjistíš ji na počítači příkazem `ip a`).

3. Zkontroluj, že uživatel má jako shell bash (jinak se nenačte `~/.bash_profile` a nespustí se grafika):
   ```bash
   getent passwd dashboard          # musí končit na /bin/bash
   sudo chsh -s /bin/bash dashboard # jen pokud tam je /bin/sh
   ```

4. Zkontroluj časové pásmo (musí být `Europe/Prague`, jinak se špatně zapíná obrazovka a ukazují odjezdy):
   ```bash
   timedatectl
   sudo timedatectl set-timezone Europe/Prague   # jen pokud tam je něco jiného
   ```

5. Nainstaluj git a Node.js. Node musí být **aspoň 22.9** kvůli `--env-file-if-exists`, který čte `.env`. Verze z `apt` v Debianu (v20) je starší, proto Node instaluj z NodeSource:
   ```bash
   sudo apt install -y git curl
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
   sudo apt install -y nodejs
   node --version   # musí být v22.9 nebo novější
   ```
   Pokud už máš Node z `apt`, příkazy výše ho nahradí novější verzí. Pak restartuj backend: `systemctl --user restart rpi-dashboard`.

### 2. Grafika pro kiosk

Nainstaluj minimální Wayland kompozitor **labwc**, prohlížeč a nástroj na ovládání obrazovek:

```bash
sudo apt install -y labwc chromium wlr-randr
```

**Automatické přihlášení na tty1.** Soubor zapiš přímo (`systemctl edit` při špatném vložení textu nic neuloží):

```bash
sudo mkdir -p /etc/systemd/system/getty@tty1.service.d
sudo tee /etc/systemd/system/getty@tty1.service.d/override.conf > /dev/null <<'EOF'
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin dashboard --noclear %I $TERM
EOF
sudo systemctl daemon-reload
```

Kontrola: `systemctl cat getty@tty1` musí na konci vypsat sekci s `override.conf`.

**Automatické spuštění grafiky po přihlášení** – na konec `~/.bash_profile` (když neexistuje, vytvoř ho) přidej:

```bash
if [ -z "$WAYLAND_DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ]; then
    exec labwc
fi
```

Přes SSH se tím nic nezmění, labwc se spustí jen na monitoru.

Obrazovka se nebude sama uspávat, protože na čistém Debianu není nainstalovaný žádný správce nečinnosti (`swayidle` apod.). Neinstaluj ho.

### 3. Spojení se serverem (kvůli stavu serveru přes Glances)

Pokud je nástěnka ve stejné domácí síti jako `jonas-server`, nic dalšího nepotřebuješ. Jen v `.env` nastav `GLANCES_URL` na IP adresu serveru v síti. Test:

```bash
curl http://<IP serveru>:61208/api/4/cpu
```

Pokud nástěnka stojí jinde, připoj ji přes Tailscale:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
curl http://jonas-server:61208/api/4/cpu   # test spojení
```

### 4. Stažení nástěnky

Místo kopírování přes `scp` si repo naklonuj, aby šlo automaticky aktualizovat.

**Veřejné repo:**

```bash
cd ~
git clone https://github.com/jonashubeny/rpi-dashboard.git
```

**Soukromé repo:** přes HTTPS by se automatická aktualizace zasekla na přihlášení (`fatal: could not read Username for 'https://github.com'`). Použij deploy key:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/rpi-dashboard -N "" -C "nastenka"
cat ~/.ssh/rpi-dashboard.pub
```

Vypsaný veřejný klíč vlož na GitHubu do *Settings → Deploy keys → Add deploy key* (stačí jen čtení, „Allow write access“ nezaškrtávej). Pak:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
    IdentityFile ~/.ssh/rpi-dashboard
    IdentitiesOnly yes
EOF
cd ~
git clone git@github.com:jonashubeny/rpi-dashboard.git
```

Pokud už máš repo naklonované přes HTTPS, stačí přepnout adresu:

```bash
cd ~/rpi-dashboard
git remote set-url origin git@github.com:jonashubeny/rpi-dashboard.git
git fetch   # při prvním spojení potvrď otisk GitHubu slovem yes
```

**Pak v obou případech:**

```bash
cd ~/rpi-dashboard
npm ci --omit=dev
cp .env.example .env
nano .env             # souřadnice, kalendář, GLANCES_URL
```

Soubor `.env` se necommituje, takže ho aktualizace nikdy nepřepíše.

### 5. Automatické spuštění + autoupdate

```bash
deploy/install.sh
```

Skript nastaví dvě věci (uživatelské systemd služby, bez sudo):

| Služba | Co dělá |
| --- | --- |
| `rpi-dashboard` | spouští backend po startu počítače a po pádu ho nahodí znovu |
| `rpi-dashboard-update.timer` | každých 5 minut spustí `deploy/auto-update.sh` (`git fetch` → `git merge --ff-only` → případně `npm ci` → restart backendu) |

Aby uživatelské služby běžely hned po startu (i bez přihlášení), zapni linger:

```bash
sudo loginctl enable-linger dashboard
```

Zkontroluj, že běží:

```bash
systemctl --user status rpi-dashboard
systemctl --user list-timers rpi-dashboard-update.timer
curl localhost:5000/api/pocasi
```

Odinstalace: `deploy/install.sh --uninstall`.

> **Pozor:** Ve složce s nástěnkou nic needituj ručně. Když tam budou lokální změny v souborech z gitu, aktualizace se nepovede (`git merge --ff-only` selže) a v logu bude `CHYBA: nejde fast-forward`. Vrátíš to příkazem `git checkout -- .`.

### 6. Kiosk (prohlížeč přes celou obrazovku)

Nejdřív zjisti, jaké výstupy (obrazovky) labwc vidí. Na monitoru musí běžet labwc, příkaz spusť přes SSH:

```bash
XDG_RUNTIME_DIR=/run/user/$(id -u) WAYLAND_DISPLAY=wayland-0 wlr-randr
```

Pokud má počítač vestavěný displej (notebook, některá mini PC), uvidíš dva výstupy, třeba `eDP-1` (vestavěný panel) a `HDMI-A-1` (monitor). Kiosk se otevře na prvním z nich, takže vestavěný displej je potřeba vypnout, jinak na monitoru zůstane černá plocha.

Vytvoř autostart:

```bash
mkdir -p ~/.config/labwc
nano ~/.config/labwc/autostart
```

```bash
# vypnout vestavěný displej (eDP), jinak se kiosk otevře tam a HDMI zůstane černé
# řádek smaž, pokud počítač vestavěný displej nemá
wlr-randr --output eDP-1 --off

sleep 5 && chromium --ozone-platform=wayland --kiosk --noerrdialogs --disable-infobars --disable-session-crashed-bubble --password-store=basic http://localhost:5000 > /tmp/chromium.log 2>&1 &
```

- `--ozone-platform=wayland` je nutný. Bez něj se Chromium snaží připojit k X serveru, který tu není, a hned skončí (`Missing X server or $DISPLAY`).
- Příkaz Chromia je schválně na jednom řádku. Víceřádkový zápis s `\` se rozbije, když za zpětným lomítkem zůstane mezera.
- Výstup Chromia jde do `/tmp/chromium.log`, kde najdeš chyby, když se nespustí.

Pak `sudo reboot`. Z kiosku se dostaneš přes **Alt+F4**. Stránka se sama obnovuje každých 6 hodin, po aktualizaci ji můžeš obnovit hned klávesou F5.

### 7. Zapínání v 6:00 a uspání v 8:00 (volitelné)

Obrazovku vypíná a zapíná skript `obrazovka.sh` přes `wlr-randr` (kapitola 29 v PDF návodu). V něm použij název výstupu monitoru, který ti vypsal `wlr-randr` v kapitole 6 (např. `HDMI-A-1`). Vestavěný displej (`eDP-1`) nech vypnutý.

Cron běží mimo grafickou relaci, proto skript musí na začátku nastavit:

```bash
export XDG_RUNTIME_DIR=/run/user/$(id -u)
export WAYLAND_DISPLAY=wayland-0
```

Skript dej mimo repo, třeba do `~/obrazovka.sh`, ať nepřekáží aktualizacím. Nainstaluj cron (`sudo apt install -y cron`) a do `crontab -e` přidej:

```
0 6 * * *  /home/dashboard/obrazovka.sh zapnout
0 8 * * *  /home/dashboard/obrazovka.sh vypnout
@reboot sleep 60 && /home/dashboard/obrazovka.sh podle_casu
```

## Když něco nefunguje

```bash
systemctl --user status rpi-dashboard        # stav backendu
journalctl --user -u rpi-dashboard -n 50     # log backendu
journalctl --user -u rpi-dashboard-update    # log aktualizací
deploy/auto-update.sh                        # ruční kontrola aktualizace
systemctl --user restart rpi-dashboard       # ruční restart
cat /tmp/chromium.log                        # log prohlížeče
XDG_RUNTIME_DIR=/run/user/$(id -u) WAYLAND_DISPLAY=wayland-0 wlr-randr   # výstupy labwc
```

Rychlá diagnostika, co z řetězce autologin → labwc → Chromium neběží:

```bash
loginctl list-sessions     # musí tam být session na tty1
pgrep -a labwc
pgrep -a chromium | head -3
```

- **Černá obrazovka, Chromium běží:** kiosk se otevřel na jiném výstupu, nejčastěji na vestavěném displeji. Vypiš výstupy přes `wlr-randr` a nepotřebný vypni v autostartu (kapitola 6). Pokud je výstup jen jeden, zkus do příkazu Chromia přidat `--disable-gpu`.
- **Černá obrazovka, Chromium neběží:** podívej se do `/tmp/chromium.log`. `Missing X server or $DISPLAY` znamená, že chybí `--ozone-platform=wayland`.
- **Černá konzole, labwc neběží:** zkontroluj shell uživatele (`getent passwd dashboard` musí končit `/bin/bash`) a podmínku v `~/.bash_profile`.
- **Automaticky se nepřihlásí:** `systemctl cat getty@tty1` musí obsahovat `--autologin dashboard`. Override zapiš podle kapitoly 2.
- **Backend po rebootu neběží:** `loginctl show-user dashboard | grep Linger` musí vypsat `Linger=yes`. Jinak spusť `sudo loginctl enable-linger dashboard`.
- **Aktualizace se nestahují:** spusť `deploy/auto-update.sh` ručně a přečti si chybu.
  - `fatal: could not read Username for 'https://github.com'`: repo je soukromé nebo přejmenované. Nastav deploy key podle kapitoly 4.
  - `CHYBA: nejde fast-forward`: lokální změny v repu (`git status`), vrátíš je `git checkout -- .`.
- **Neprojevují se hodnoty z `.env`:** nejspíš staré Node.js. `node --version` musí být aspoň v22.9, jinak nainstaluj Node 22 z NodeSource podle kapitoly 1.
- **Karta hlásí „Nepodařilo se načíst“:** vyzkoušej `curl localhost:5000/api/pocasi` (případně `/api/server`, `/api/novinky`, `/api/autobusy`) a podívej se, co vrací.
