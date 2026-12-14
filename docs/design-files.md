# Design files

A design file wraps one battle-setup design:

```json
{
  "kind": "ship-design",
  "version": 1,
  "owner": 1,
  "design": {
    "id": "scout-1",
    "owner": 1,
    "name": "Scout",
    "hullId": "scout",
    "slots": [{ "slotIndex": 0, "componentId": "cinder-drive", "count": 1 }]
  }
}
```

`toShipDesignFile` / `fromShipDesignFile` in `engine/src/battle/design-file.ts` are the readers. The owner is always 1. Empty slots are left out. Only a valid design should be written.

Check a file from the repo root:

```bash
npm run design:balance -- path/to/design.json
```

The command loads the scale42 library, validates the design, and prints the spec. It exits 1 when the design is invalid.
