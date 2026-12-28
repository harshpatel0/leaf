# Privacy

Leaf has no accounts, no ads and no tracking. The people who make it never see what's on your phone, as there's no server of Leaf's for it to go to.

## What stays on your phone

Your layout, cards, notes, lists, app usage and settings are kept on your phone. So is what Leaf reads to do its job: notifications, calendar, photos and files. Each permission is for a feature you can leave off, and Android can take any of them back.

Leaf also notes when it was first opened, there and in your backups. If it ever has paid features, that's how it knows you were here before them.

Android may include Leaf's data in your phone's own backup, as it does for most apps. Keys for cards from servers are left out of it.

Leaf Assistant works out what you mean on your phone. Asking by voice uses the phone's own speech recognition, and only where that works without the internet.

## What goes out

Cards ask outside services for what they show, and each service sees your internet address and what was asked for. A card that's switched off asks for nothing.

| For | Asked | What it's told |
|---|---|---|
| Weather and air quality | Open-Meteo | The place |
| Maps, places and routes | OpenStreetMap, Photon, OSRM, Overpass and Esri, and TomTom or Google Maps with your key | What you search for, and where the map or route is |
| Planes | adsb.lol and adsb.fi | The flight, or where you are if you ask for planes nearby |
| Shares, sport and exchange rates | Yahoo Finance, ESPN and Frankfurter | Which ones |
| Films and shows | TMDB, with your key | The title |
| Lyrics and songs | LRCLIB, lyrics.ovh and Genius | The song |
| News | The site each feed is from, starting with The Verge | Which feed |
| Answers and web search | DuckDuckGo, and Tavily with your key | The question |
| Videos | YouTube, with your key | What you search for |
| Articles and dictionaries | Wikipedia and kaikki.org | What you look up, or the language |
| Backgrounds | Unsplash | What you search for |
| The No card | naas.isalman.dev | Nothing |

A card pack is a file you add, and works on your phone. If you let its code use the internet, it can send what you type or set on its cards to the sites it lists, and to no others.

These have privacy policies of their own. Keys you add go only to the service they're for, and to a paired computer if you let it use them. Cards from servers and other apps are off until you add them, and their makers see what those cards send.

Settings → Backup & advanced → Connection log shows what Leaf has asked for. It stays on your phone, and is off until you want it.

## Updates

Leaf and LeafDesk ask GitHub once a day which version is newest. GitHub sees your internet address, and nothing about you or your phone is sent. You can switch it off in each: Settings → About Leaf → Updates, and LeafDesk settings → Updates. Leaf Installer asks when you open it.

Leaf Installer downloads Leaf from GitHub, and the Linux repos are there too.

## LeafDesk

Your phone and computer talk straight to each other, over WiFi, WiFi Direct, a cable or Bluetooth. It's encrypted, and nothing goes through a server. You choose on the phone what each computer may see. What LeafDesk keeps from your phone is encrypted on your computer, except files you copy to it. Nobody independent has reviewed how it's encrypted.

Cards you use in LeafDesk ask the same services from your computer.

## The website

Leaf's website is on GitHub Pages, so GitHub sees who visits, as [its policy](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) says. The site has no cookies or tracking. It asks GitHub which version is newest.
