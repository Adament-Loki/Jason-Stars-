# Race files

A race file is either plain race JSON or a locked envelope. Plain JSON is the race itself. Old files that only have `icon` still load: the portrait comes from that icon, and a missing sigil stays null so it uses the portrait's pair.

## Locked file

```json
{ "schema": "raceFile", "meta": {}, "payload": "" }
```

`meta` is public so a list can show the race without the password:

- `formatVersion` 2
- `name`, `plural`
- `portrait`
- `sigil` (the resolved index, never null)
- `handicapPoints`
- `locked` true
- `kdf`: PBKDF2-SHA-256, `iterations` 600000, a random 16-byte salt, and a password check
- `cipher`: AES-256-GCM and a random 12-byte IV

`payload` is base64 of the AES-GCM ciphertext plus the 16-byte tag. The plaintext is the UTF-8 race JSON. The additional data is the canonical JSON of `meta` (object keys sorted, no extra space). A new salt and IV are created on every save. The password is not stored in the file.

A wrong password fails the password check: "Wrong password, or the file was changed". A change to the public header or the ciphertext fails after the password check: "This race file is damaged or was changed". The payload is not read as plain text.

This header is only those fields. The full handicap meta header is a later step.

Unlocked files stay plain JSON.

## Editor

The race wizard can set, change, or remove a password. Finish encrypts in the browser when a password is set, and writes the envelope to the download and to `localStorage["jason-stars.race"]`. With no password, both stay plain JSON. Opening a locked file shows the public header and asks for the password. Five wrong tries close that dialog; it has to be opened again.

## Joining a game

Joining a game asks for the password once. The browser decrypts the file, validates the race, and submits it. The game stores its own copy. That join path is milestones M6, M8, and M9. This step does not build the game.
