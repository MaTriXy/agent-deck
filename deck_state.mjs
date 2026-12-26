/**
 * The rules of the first layer, kept apart from the hardware so they can be tested.
 *
 * Where a key sits says which machine it is; its color says what is going on there.
 */
export const DECK_KEYS = ["next", "done", "machine.1", "machine.2", "machine.3", "machine.4"];

const SOLID = 1;
const PULSE = 3;

export const LIGHTS = {
  needs: { color: 0xff2015, brightness: 1.0, effect: PULSE, speed: 0.75 },
  working: { color: 0xffa000, brightness: 0.9, effect: SOLID, speed: 0.5 },
  done: { color: 0x18d050, brightness: 0.9, effect: SOLID, speed: 0.5 },
  quiet: { color: 0xe2e8f0, brightness: 0.2, effect: SOLID, speed: 0.5 },
  // The keyboard refuses effect 0, so dark is solid at no brightness.
  off: { color: 0x000000, brightness: 0.0, effect: SOLID, speed: 0.5 },
};

export const allOff = () =>
  Object.fromEntries(DECK_KEYS.map((key) => [key, { light: "off", count: 0 }]));

/** Accepts only a full set of known lights; anything else is null. */
export function parseReport(value) {
  if (value === null || typeof value !== "object") return null;
  const deck = {};
  for (const key of DECK_KEYS) {
    const slot = value[key];
    if (!Object.hasOwn(LIGHTS, slot?.light)) return null;
    const count = Number.isSafeInteger(slot.count) && slot.count > 0 ? slot.count : 0;
    deck[key] = { light: slot.light, count };
  }
  return deck;
}

const time = (value) => {
  const parsed = Date.parse(value ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
};

function threadLight(row) {
  const seen = row.lastVisitedAt && time(row.lastVisitedAt) >= time(row.completedAt);
  if (row.pendingRequests > 0) return "needs";
  if (["queued", "preparing", "starting", "running", "waiting"].includes(row.runStatus))
    return "working";
  if (row.runStatus === "failed") return seen ? "quiet" : "needs";
  if (row.runStatus === "completed") return row.lastVisitedAt && !seen ? "done" : "quiet";
  return "quiet";
}

/** Without the T3 window's report only this computer is known, so the other machines stay dark. */
export function localDeck(rows) {
  const counts = { needs: 0, working: 0, done: 0 };
  for (const row of rows) {
    const light = threadLight(row);
    if (light in counts) counts[light] += 1;
  }
  const worst = ["needs", "working", "done"].find((light) => counts[light] > 0);
  const slot = (light) => ({ light: counts[light] > 0 ? light : "quiet", count: counts[light] });
  return {
    ...allOff(),
    next: slot("needs"),
    done: slot("done"),
    "machine.1": worst ? { light: worst, count: counts[worst] } : { light: "quiet", count: 0 },
  };
}

/** "deck.next" for a key of this layer, once per tap, or null. */
export function pressedKey(identifier, action) {
  if (action !== "press" && action !== "click") return null;
  if (identifier === "deck.pile") return "pile";
  return DECK_KEYS.find((key) => identifier === `deck.${key}`) ?? null;
}
