"""Build sorties.ics (calendar subscription) from sorties.json. Run after each update of sorties.json."""
import json, hashlib, datetime, pathlib
racine = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((racine / 'sorties.json').read_text(encoding='utf-8'))
esc = lambda s: str(s).replace('\\', '\\\\').replace(';', '\\;').replace(',', '\\,').replace('\n', '\\n')
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SpiralGrade//Releases//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:SpiralGrade · card releases', 'REFRESH-INTERVAL;VALUE=DURATION:P1D', 'X-PUBLISHED-TTL:P1D']
for s in d['sorties']:
    j = s['date'].replace('-', ''); fin = (datetime.date.fromisoformat(s['date']) + datetime.timedelta(days=1)).strftime('%Y%m%d')
    uid = hashlib.sha1((s['nom'] + s['date']).encode()).hexdigest()[:16] + '@spiralgrade'
    L += ['BEGIN:VEVENT', f'UID:{uid}', f'DTSTAMP:{now}', f'DTSTART;VALUE=DATE:{j}', f'DTEND;VALUE=DATE:{fin}', f'SUMMARY:{esc(s["nom"])}', f'DESCRIPTION:{esc(s["editeur"] + " · " + s["categorie"] + ". " + d["note"])}', 'TRANSP:TRANSPARENT', 'END:VEVENT']
L.append('END:VCALENDAR')
(racine / 'sorties.ics').write_text('\r\n'.join(L) + '\r\n', encoding='utf-8')
print(len(d['sorties']), 'releases')
