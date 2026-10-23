# Oprava černé obrazovky – rpi-dashboard na Debianu

Datum: 23. 10. 2026

## Problém

Po startu se na monitoru ukázala jen černá obrazovka, nástěnka nebyla vidět.

## Co jsem zjistil

- Backend (`rpi-dashboard.service`) běžel v pořádku, `curl localhost:5000` vracel 200.
- labwc se po přihlášení na tty1 spustil a autostart opravdu spustil Chromium. Chromium běželo bez chyb a GPU proces (Intel HD Graphics 500) fungoval.
- **Příčina:** labwc vidí dva výstupy:
  - `eDP-1`: vestavěný panel 1024×768 na pozici 0,0
  - `HDMI-A-1`: monitor Lenovo L220xwC 1920×1200 na pozici 1024,0

  Kiosk s Chromiem se otevřel na prvním výstupu (eDP-1), takže na HDMI monitoru zůstala prázdná černá plocha labwc.
- Na Raspberry Pi tohle nenastane, protože nemá vestavěný panel. Proto o tom README nic neříká.

## Co jsem změnil

1. Za běhu jsem vestavěný displej vypnul:
   ```bash
   wlr-randr --output eDP-1 --off
   ```
2. Aby to platilo trvale, přidal jsem stejný příkaz na začátek `~/.config/labwc/autostart`. Teď soubor vypadá takhle:
   ```bash
   # vypnout vestavěný displej (eDP), jinak se kiosk otevře tam a HDMI zůstane černé
   wlr-randr --output eDP-1 --off

   sleep 5 && chromium --ozone-platform=wayland \
       --kiosk --noerrdialogs --disable-infobars \
       --disable-session-crashed-bubble --password-store=basic \
       http://localhost:5000 &
   ```
   Původní verze je uložená jako `~/.config/labwc/autostart.bak`.

Vrácení změny: `mv ~/.config/labwc/autostart.bak ~/.config/labwc/autostart`

## Další věci, na které jsem narazil (zatím neřešené)

- **Automatické aktualizace selhávají.** V logu `journalctl --user -u rpi-dashboard-update` je:
  `fatal: could not read Username for 'https://github.com'`.
  Git chce přihlášení, což většinou znamená, že repo je soukromé nebo se přejmenovalo. U soukromého repa bude potřeba deploy key nebo token.
- **Verze Node.js:** je nainstalovaná v20.19.2 z `apt`, README chce aspoň 22.9 (kvůli `--env-file-if-exists`). Backend teď běží, ale pokud by se neprojevovaly hodnoty z `.env`, nainstaluj Node 22 z NodeSource podle bodu 4 v README.

## Užitečné příkazy

```bash
# výpis výstupů labwc (spouštět mimo grafickou relaci, např. přes SSH)
XDG_RUNTIME_DIR=/run/user/1000 WAYLAND_DISPLAY=wayland-0 wlr-randr

systemctl --user status rpi-dashboard        # stav backendu
journalctl --user -u rpi-dashboard -n 50     # log backendu
journalctl --user -u rpi-dashboard-update    # log aktualizací
```
