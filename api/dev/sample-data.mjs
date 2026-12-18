// @ts-nocheck — plain Node script (not part of the app's type-checked code)
// Built-in sample data for the local API when there is no snapshot of real data (see dev/seed.mjs).
const iso = (daysFromNow, time = "20:00") => {
  const d = new Date(Date.now() + daysFromNow * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}${time ? `T${time}:00.000Z` : ""}`;
};
const day = (n) => iso(n, "").slice(0, 10);
const sampleMe = { id: "u-admin", telegramId: "1", firstName: "Mock", lastName: "Admin", username: "mock_admin", status: "approved", role: "writer", isAdmin: true, createdAt: iso(-90), approvedAt: iso(-90) };
const sampleUsers = [
  sampleMe,
  { id: "u2", telegramId: "2", firstName: "\u0418\u043B\u044C\u044F", username: "ilya", status: "approved", role: "writer", musicianName: "\u0418\u043B\u044C\u044F", defaultInstruments: ["guitar"], createdAt: iso(-80), approvedAt: iso(-79) },
  { id: "u3", telegramId: "3", firstName: "\u0410\u043D\u0434\u0440\u0435\u0439", username: "andrey", status: "approved", role: "writer", musicianName: "\u0410\u043D\u0434\u0440\u0435\u0439", defaultInstruments: ["vocals", "guitar"], createdAt: iso(-70), approvedAt: iso(-69) },
  { id: "u4", telegramId: "4", firstName: "\u0422\u043E\u043D\u044F", status: "approved", role: "reader", musicianName: "\u0422\u043E\u043D\u044F", defaultInstruments: ["keys"], createdAt: iso(-40), approvedAt: iso(-39) },
  { id: "u5", telegramId: "5", firstName: "\u041C\u0430\u0448\u0430", username: "masha", status: "pending", createdAt: iso(-2) },
  { id: "u6", telegramId: "6", firstName: "\u0418\u0433\u043E\u0440\u044C", status: "pending", createdAt: iso(-1) },
  { id: "u7", telegramId: "7", firstName: "\u0421\u043F\u0430\u043C\u0435\u0440", status: "rejected", createdAt: iso(-20) }
];
const sampleMusicians = ["\u0418\u043B\u044C\u044F", "\u0410\u043D\u0434\u0440\u0435\u0439", "iL'Ja", "\u0422\u043E\u043D\u044F", "\u041C\u0430\u0448\u0430", "\u041C\u0438\u0445"].map((name, i) => ({ id: `m${i}`, name, sortOrder: i, defaultInstruments: [["guitar", "vocals", "bass", "keys", "drums", "saxophone"][i]] }));
const song = (i, artist, title, category) => ({
  id: `s${i}`,
  artist,
  title,
  category,
  lengthMinutes: 3 + i % 4,
  musicians: { "\u0418\u043B\u044C\u044F": { instruments: ["guitar"] }, "\u0410\u043D\u0434\u0440\u0435\u0439": { instruments: ["vocals"] }, "\u0422\u043E\u043D\u044F": { instruments: ["keys"] }, ...i % 2 ? { "\u041C\u0430\u0448\u0430": { instruments: ["drums"] } } : {}, ...i % 3 === 0 ? { "\u0413\u043E\u0441\u0442\u044C \u042E\u0440\u0430": { instruments: ["saxophone"] } } : {} },
  progress: { "\u0418\u043B\u044C\u044F": "ready", "\u0410\u043D\u0434\u0440\u0435\u0439": i % 2 ? "mastering" : "ready", "\u0422\u043E\u043D\u044F": "structure", "\u041C\u0430\u0448\u0430": "queue" }
});
const sampleSongs = [
  song(1, "\u041A\u0438\u043D\u043E", "\u0413\u0440\u0443\u043F\u043F\u0430 \u043A\u0440\u043E\u0432\u0438", "top"),
  song(2, "\u0410\u0433\u0430\u0442\u0430 \u041A\u0440\u0438\u0441\u0442\u0438", "\u0427\u0435\u0440\u043D\u0430\u044F \u041B\u0443\u043D\u0430", "mid"),
  song(3, "\u0421\u043F\u043B\u0438\u043D", "\u0412\u044B\u0445\u043E\u0434\u0430 \u043D\u0435\u0442", "mid"),
  song(4, "\u041D\u0430\u0443\u0442\u0438\u043B\u0443\u0441", "\u041A\u0440\u044B\u043B\u044C\u044F", "low"),
  song(5, "\u0414\u0414\u0422", "\u041E\u0441\u0435\u043D\u044C", "top"),
  song(6, "\u0411\u0438-2", "\u041F\u043E\u043B\u043A\u043E\u0432\u043D\u0438\u043A\u0443 \u043D\u0438\u043A\u0442\u043E \u043D\u0435 \u043F\u0438\u0448\u0435\u0442", "mid")
];
const sampleSetlists = [
  {
    id: "sl1",
    name: "\u0425\u044D\u043B\u043B\u043E\u0443\u0438\u043D",
    date: day(6),
    startTime: "20:00",
    vibe: true,
    comment: "\u041F\u0440\u0438\u0432\u0435\u0437\u0442\u0438 \u043A\u0430\u0431\u0435\u043B\u0438",
    subsets: [{ id: "ss1", name: "\u041C\u0438\u043D\u0438-\u0441\u0435\u0442 1" }],
    entries: sampleSongs.slice(0, 4).map((s, i) => ({ songId: s.id, song: s, order: i, played: false, ...i < 2 ? { subsetId: "ss1" } : {} }))
  },
  { id: "sl2", name: "\u041A\u043B\u0443\u0431", date: day(-12), startTime: "21:00", vibe: false, subsets: [], entries: sampleSongs.slice(2, 6).map((s, i) => ({ songId: s.id, song: s, order: i, played: true })) },
  { id: "sl3", name: "\u0420\u0435\u043F\u0435\u0442\u0438\u0446\u0438\u043E\u043D\u043D\u044B\u0439 \u0441\u0435\u0442", subsets: [], entries: sampleSongs.slice(0, 2).map((s, i) => ({ songId: s.id, song: s, order: i, played: false })) }
];
const sampleRehearsals = [
  {
    id: "r1",
    date: day(2),
    startTime: "19:00",
    timeZone: "Europe/Berlin",
    location: "\u0421\u0442\u0443\u0434\u0438\u044F 5",
    note: "\u041F\u0440\u0438\u043D\u0435\u0441\u0442\u0438 \u043D\u043E\u0442\u044B",
    setlistId: "sl1",
    attendees: ["\u0418\u043B\u044C\u044F", "\u0410\u043D\u0434\u0440\u0435\u0439", "\u0422\u043E\u043D\u044F"],
    cancelled: false,
    version: 1,
    createdAt: iso(-3),
    createdBy: "1",
    songs: sampleSongs.slice(0, 3).map((s, i) => ({ songId: s.id, sourceSetlistId: "sl1", song: s, played: i === 0 }))
  },
  { id: "r2", date: day(-5), startTime: "19:00", timeZone: "Europe/Berlin", attendees: ["\u0418\u043B\u044C\u044F", "\u041C\u0430\u0448\u0430"], cancelled: true, version: 2, createdAt: iso(-9), createdBy: "1", songs: [] }
];
const sampleAudit = [
  ["create", "song", "\u0413\u0440\u0443\u043F\u043F\u0430 \u043A\u0440\u043E\u0432\u0438", "\u0414\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0430 \u043F\u0435\u0441\u043D\u044F"],
  ["update", "song", "\u0427\u0435\u0440\u043D\u0430\u044F \u041B\u0443\u043D\u0430", "\u0418\u0437\u043C\u0435\u043D\u0451\u043D \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439"],
  ["create", "setlist", "\u0425\u044D\u043B\u043B\u043E\u0443\u0438\u043D", "\u0421\u043E\u0437\u0434\u0430\u043D \u0441\u0435\u0442\u043B\u0438\u0441\u0442"],
  ["update", "user", "\u041C\u0430\u0448\u0430", "\u0421\u0442\u0430\u0442\u0443\u0441: pending"],
  ["create", "rehearsal", "\u0421\u0442\u0443\u0434\u0438\u044F 5", "\u0417\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u0430 \u0440\u0435\u043F\u0435\u0442\u0438\u0446\u0438\u044F"],
  ["create", "budget", "\u0410\u0440\u0435\u043D\u0434\u0430 \u0437\u0430\u043B\u0430", "\u0420\u0430\u0441\u0445\u043E\u0434 120 \u20AC"]
].map(([action, entityType, entityName, summary], i) => ({
  sk: `a${i}`,
  timestamp: iso(-i, `${String(10 + i).padStart(2, "0")}:15`),
  action,
  actorTelegramId: "1",
  actorName: "Mock Admin",
  entityType,
  entityId: `e${i}`,
  entityName,
  summary
}));
const sampleBudget = [
  { id: "b1", kind: "income", amount: 25e3, method: "cash", person: "\u041A\u043B\u0443\u0431 \xAB\u041B\u043E\u0444\u0442\xBB", date: iso(-12), comment: "\u0413\u043E\u043D\u043E\u0440\u0430\u0440", setlistId: "sl2", createdAt: iso(-12), createdBy: "1" },
  { id: "b2", kind: "expense", amount: 12e3, method: "transfer", spentBy: "\u0418\u043B\u044C\u044F", description: "\u0410\u0440\u0435\u043D\u0434\u0430 \u0441\u0442\u0443\u0434\u0438\u0438", date: iso(-10), createdAt: iso(-10), createdBy: "1" },
  { id: "b3", kind: "debt", amount: 4500, creditor: "\u0413\u043E\u0440\u043E\u0434", description: "\u041D\u0430\u043B\u043E\u0433 \u043D\u0430 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u0435", paid: false, date: iso(-4), createdAt: iso(-4), createdBy: "1" },
  { id: "b4", kind: "debt", amount: 2e3, creditor: "\u0417\u0432\u0443\u043A\u043E\u0440\u0435\u0436\u0438\u0441\u0441\u0451\u0440", paid: true, paidAt: iso(-1), date: iso(-8), createdAt: iso(-8), createdBy: "1" },
  { id: "b5", kind: "income", amount: 8e3, method: "transfer", person: "\u0414\u043E\u043D\u0430\u0442", date: iso(-2), createdAt: iso(-2), createdBy: "1" }
];
const inv = (category, prefix, number, extra = {}) => ({ id: `${prefix}-${String(number).padStart(3, "0")}`, category, number, status: "ok", createdAt: iso(-30), createdBy: "1", ...extra });
const sampleInventory = [
  inv("xlr", "XL", 1, { lengthM: 10 }),
  inv("xlr", "XL", 2, { lengthM: 10 }),
  inv("xlr", "XL", 3, { lengthM: 5, status: "faulty", note: "Трещит у разъёма" }),
  inv("xlr", "XL", 4, { lengthM: 3 }),
  inv("jack", "JK", 1, { lengthM: 6, kind: "straight" }),
  inv("jack", "JK", 2, { lengthM: 3, kind: "angled" }),
  inv("jack", "JK", 3, { lengthM: 0.3, kind: "angledBoth", name: "Патч" }),
  inv("power", "PW", 1, { lengthM: 1.5, kind: "C13" }),
  inv("power", "PW", 2, { lengthM: 1.5, kind: "C13", status: "lost" }),
  inv("extension", "EX", 1, { lengthM: 5, sockets: 3 }),
  inv("usb", "US", 1, { lengthM: 1, kind: "A–C" }),
  inv("ethernet", "LN", 1, { lengthM: 15 }),
  inv("mic", "MC", 1, { name: "Shure SM58" }),
  inv("mic", "MC", 2, { name: "Shure SM58" }),
  inv("stand", "ST", 1, { kind: "mic" }),
  inv("stand", "ST", 2, { kind: "mic" }),
  inv("stand", "ST", 3, { kind: "speaker" }),
  inv("charger", "CH", 1, { name: "Педалборд 9 V" }),
  inv("gear", "GR", 1, { name: "Behringer XR18" }),
  inv("gear", "GR", 2, { name: "Роутер микшера" }),
  inv("gear", "GR", 3, { name: "Колонка основная" }),
  inv("gear", "GR", 4, { name: "Bluetooth-передатчик, 2× джек", note: "Стерео" }),
  inv("gear", "GR", 5, { name: "Сумка перкуссии", note: "Бубен, шейкеры, кабаса" }),
]
export {
  sampleAudit,
  sampleBudget,
  sampleInventory,
  sampleMe,
  sampleMusicians,
  sampleRehearsals,
  sampleSetlists,
  sampleSongs,
  sampleUsers
};
