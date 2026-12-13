# Race files

A saved race file has a public header. An older file that is only the race JSON still loads. The next save writes the header. Old files that only have `icon` still load: the portrait comes from that icon, and a missing sigil stays null so it uses the portrait's pair.

## Public header

Every save is an envelope:

```json
{ "schema": "raceFile", "meta": {}, "race": {} }
```

A locked save uses `payload` instead of `race`. `meta` is public either way:

- `formatVersion` 2
- `name`, `plural`
- `portrait`
- `sigil` (the resolved index, never null)
- `handicapPoints`
- `locked`

`handicapPoints` is `max(0, balance(race))`. It is not capped at 50. Fifty is still the most that can be spent on the handicap use inside the race. The rest is carried with the race. `handicap_use` stays on the race, not in the header.

Do not trust the stored number. Loading recomputes it with `balance()` and ignores the stored value. If an unlocked file's stored value differs, the recomputed value is kept and the editor marks "handicap points did not match; recomputed". `racePublicSummary(race)` returns the name, plural, PRT, portrait, sigil, and that recomputed total. Later screens must use that function.

## Locked file

`meta.locked` is true, and `meta` also has:

- `kdf`: PBKDF2-SHA-256, `iterations` 600000, a random 16-byte salt, and a password check
- `cipher`: AES-256-GCM and a random 12-byte IV

`payload` is base64 of the AES-GCM ciphertext plus the 16-byte tag. The plaintext is the UTF-8 race JSON. The additional data is the canonical JSON of `meta` (object keys sorted, no extra space). A new salt and IV are created on every save. The password is not stored in the file.

A wrong password fails the password check: "Wrong password, or the file was changed". A change to the public header, including `handicapPoints`, or a change to the ciphertext fails after the password check: "This race file is damaged or was changed". The payload is not read as plain text. The points in the header can be shown before the password is entered. After a successful unlock they are recomputed from the race.

## Unlocked file

`meta.locked` is false. There is no `kdf` or `cipher`. `race` is the race JSON, including `handicap_use`. A file with no `meta` loads as the race itself.

## Editor

The race wizard can set, change, or remove a password. Finish writes the envelope to the download and to `localStorage["jason-stars.race"]`. With a password the body is encrypted. Without one, `race` is plain JSON next to the public header. Opening a locked file shows the public header, including the stored points, and asks for the password. Five wrong tries close that dialog; it has to be opened again.

The wizard shows "Handicap N" next to the race name and, on the Review page, "Handicap points: N (bragging rights: leftover advantage points carried with this race)".

## Later screens

Joining a game asks for the password once. The browser decrypts the file, validates the race, and submits it. The game stores its own copy. Milestones M6, M8, M9, and M10 are the later screens that show this race. They must show `handicapPoints` from `racePublicSummary`, recomputed with `balance()`, not the number stored in the file. This step does not build those screens.
