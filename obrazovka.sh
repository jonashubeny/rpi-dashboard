cat > ~/obrazovka.sh <<'EOF'
#!/bin/bash
# Zapínání a vypínání monitoru nástěnky přes wlr-randr
# Použití: obrazovka.sh zapnout | vypnout | podle_casu

VYSTUP="HDMI-A-1"   # název monitoru z wlr-randr
ZAPNOUT_OD=6        # hodina zapnutí
VYPNOUT_OD=8        # hodina vypnutí

# cron běží mimo grafiku, musí vědět, kde je labwc
export XDG_RUNTIME_DIR="/run/user/$(id -u)"
export WAYLAND_DISPLAY="$(ls "$XDG_RUNTIME_DIR" | grep -m1 '^wayland-[0-9]*$')"

if [ -z "$WAYLAND_DISPLAY" ]; then
    echo "$(date '+%F %T') CHYBA: labwc neběží" >> ~/obrazovka.log
    exit 1
fi

zapnout() { wlr-randr --output "$VYSTUP" --on; }
vypnout() { wlr-randr --output "$VYSTUP" --off; }

case "$1" in
    zapnout) zapnout ;;
    vypnout) vypnout ;;
    podle_casu)
        hodina=$(date +%-H)
        if [ "$hodina" -ge "$ZAPNOUT_OD" ] && [ "$hodina" -lt "$VYPNOUT_OD" ]; then
            zapnout
        else
            vypnout
        fi
        ;;
    *)
        echo "Použití: $0 zapnout | vypnout | podle_casu"
        exit 1
        ;;
esac

echo "$(date '+%F %T') $1 – hotovo" >> ~/obrazovka.log
EOF
chmod +x ~/obrazovka.sh