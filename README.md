# Skin Check

Counter-Strike-2-Skin-Preis-Rate-Spiel. Statische Seite ohne Build, läuft direkt über GitHub Pages.

- **Solo:** 10 zufällige Skins, Slider auf den Preis, Case-Opening-Reel zeigt den echten Preis.
- **Multiplayer:** Lobby mit 5-stelligem Code oder Einladungslink (bis 8 Spieler). Alle raten dieselben Skins, optional mit Zeitlimit. Wer am Ende die meisten Punkte hat, gewinnt.
  Die Verbindung läuft per WebRTC (PeerJS, Signalisierung über den öffentlichen PeerJS-Server), der Host verteilt die Skins und vergibt die Punkte.
- **Skins:** über 1.100 Skins (5.000+ Varianten in allen Abnutzungsgraden) aller Waffenklassen, Messer und Handschuhe; jede Partie mischt alle Seltenheitsstufen von Consumer bis Covert.

## Preise pflegen

Die Preise sind gerundete Näherungswerte in EUR, keine Live-Daten. Sie stehen in `tools/prices.tsv`.
Pro Skin reicht ein Preis in irgendeiner Abnutzung, die anderen Abnutzungsgrade werden über Faktoren je Seltenheitsstufe abgeleitet (Näherung). Nach einer Änderung `data.js` neu erzeugen:

```
python3 tools/build_data.py
```

Das Skript holt Namen, Bilder und Seltenheiten aus [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API).

## Hinweise

Fan-Projekt, nicht von Valve oder Steam. Counter-Strike 2 und die Skin-Bilder sind © Valve Corporation.
`vendor/peerjs.min.js` ist PeerJS 1.5.5 (MIT).
