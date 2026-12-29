#!/usr/bin/env node
// Builds languages/fr.textes.json (full French descriptions, by Aurora id) from a 5etools-translated data.fr folder.
// Usage: node pack-fr-5etools.mjs <elements.json> <data.fr> <out.json>
// elements.json: [{ a: aurora id, t: type, n: English name, s: source book }] as the server imported them.
// The output is private content (never in git). An element without a sure match stays in English.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const [elementsPath, dataDir, outPath] = process.argv.slice(2);
if (!outPath) {
  console.error("usage: pack-fr-5etools.mjs <elements.json> <data.fr> <out.json>");
  process.exit(1);
}

const read = (path) => JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
const norm = (s) => (s ?? "").replace(/[’‘]/g, "'").replace(/ \(2014\)$/, "").trim().toLowerCase();

const books = new Map();
for (const [file, key] of [["books.json", "book"], ["adventures.json", "adventure"]]) {
  for (const b of read(join(dataDir, file))[key]) if (!books.has(b.id)) books.set(b.id, norm(b.name));
}

// ---- 5etools markup to plain text ----

// tags whose shown text is the third part ({@item longsword|phb|longswords}), else the first
const NAMED = new Set(["item", "spell", "creature", "condition", "disease", "status", "sense", "skill", "action", "feat", "race", "background", "optfeature", "class", "deity", "language", "object", "vehicle", "hazard", "trap", "reward", "variantrule", "table", "card", "deck", "charoption", "recipe", "psionic", "boon", "cult", "itemProperty", "itemMastery"]);

function tag(name, body) {
  const parts = body.split("|");
  if (name === "dc") return `DD ${parts[0]}`;
  if (name === "hit") return /^[+-]/.test(parts[0]) ? parts[0] : `+${parts[0]}`;
  if (name === "h") return "Toucher : ";
  if (name === "atk") return "Attaque : ";
  if (name === "recharge") return `(Recharge ${parts[0] || 6}${parts[0] === "6" || !parts[0] ? "" : "-6"})`;
  if (name === "chance") return `${parts[0]} %`;
  if (name === "dice" || name === "damage" || name === "d20") return parts[1] || parts[0];
  if (name === "scaledice" || name === "scaledamage") return parts[2];
  if (name === "quickref") return parts[4] || parts[0];
  if (name === "classFeature") return parts[5] || parts[0];
  if (name === "subclassFeature") return parts[7] || parts[0];
  if (name === "subclass") return parts[4] || parts[0];
  if (NAMED.has(name)) return parts[2] || parts[0];
  return parts[0];
}

function inline(text) {
  const innermost = /\{@(\w+)(?: ([^{}]*))?\}/g;
  let out = String(text);
  while (innermost.test(out)) out = out.replace(innermost, (_, name, body) => tag(name, body ?? ""));
  return out;
}

// headings the translation left in English
const TITLES = { "At Higher Levels": "Aux niveaux supérieurs", "Skill Proficiencies": "Compétences maîtrisées", "Tool Proficiencies": "Outils maîtrisés", Languages: "Langues", Equipment: "Équipement" };

function blocks(entry, out) {
  if (entry == null) return;
  if (typeof entry === "string") return void out.push(inline(entry));
  if (typeof entry === "number") return void out.push(String(entry));
  if (Array.isArray(entry)) return entry.forEach((e) => blocks(e, out));
  // features written elsewhere are elements of their own
  if (/^ref|^statblock/.test(entry.type ?? "")) return;
  if (entry.type === "table") {
    if (entry.caption) out.push(inline(entry.caption));
    const cell = (c) => (typeof c === "object" ? (c.roll ? (c.roll.exact ?? `${c.roll.min}-${c.roll.max}`) : inner(c.entry ?? c.entries)) : inline(c));
    if (entry.colLabels) out.push(entry.colLabels.map(inline).join(" | "));
    for (const row of entry.rows ?? []) out.push((row.row ?? row).map(cell).join(" | "));
    return;
  }
  if (entry.type === "list") {
    for (const item of entry.items ?? []) out.push(`• ${inner(item)}`);
    return;
  }
  if (entry.type === "abilityDc" || entry.type === "abilityAttackMod") {
    const ability = (entry.attributes ?? []).join(", ").toUpperCase();
    out.push(entry.type === "abilityDc" ? `${inline(entry.name)} : DD de sauvegarde = 8 + bonus de maîtrise + modificateur (${ability})` : `${inline(entry.name)} : bonus d'attaque = bonus de maîtrise + modificateur (${ability})`);
    return;
  }
  const inside = [];
  blocks(entry.entries ?? entry.entry ?? entry.items, inside);
  if (entry.name) {
    const english = inline(entry.name).replace(/[.:]\s*$/, "");
    const title = TITLES[english] ?? english;
    if (inside.length) inside[0] = `${title}. ${inside[0]}`;
    else inside.push(title);
  }
  out.push(...inside);
}

function inner(entry) {
  const out = [];
  blocks(entry, out);
  return out.join(" ");
}

// the translation is automatic and leaves some passages in English: an element with one of them stays all English
const ENGLISH = /\b(the|you|your|and|of|with|when|can|that|this|creature)\b/gi;
const FRENCH = /(?<![\p{L}])(le|la|les|vous|votre|de|des|du|une|un|et|à|d'|l')(?![\p{L}])/giu;
const looksEnglish = (p) => p.length > 30 && (p.match(ENGLISH)?.length ?? 0) > (p.match(FRENCH)?.length ?? 0);

// ---- the 5etools entries ----

const index = new Map(); // family|name|book -> [{ text, className }]
let english = 0;

function add(family, entry) {
  const book = books.get(entry.source) ?? norm(entry.source);
  if (!entry.name) return;
  const out = [];
  blocks(entry.entries, out);
  blocks(entry.entriesHigherLevel, out);
  if (!out.length) return;
  const key = `${family}|${norm(entry.name)}|${book}`;
  const list = index.get(key) ?? [];
  if (out.some(looksEnglish)) english++;
  list.push({ text: out.some(looksEnglish) ? null : out.join("\n\n"), className: entry.className ?? "" });
  index.set(key, list);
}

function load(file, key, family) {
  const path = join(dataDir, file);
  if (existsSync(path)) for (const entry of read(path)[key] ?? []) add(family, entry);
}

for (const file of readdirSync(join(dataDir, "spells"))) if (/^spells-.*\.json$/.test(file)) load(`spells/${file}`, "spell", "spell");
for (const file of readdirSync(join(dataDir, "class"))) {
  if (!/^class-.*\.json$/.test(file)) continue;
  load(`class/${file}`, "classFeature", "feature");
  load(`class/${file}`, "subclassFeature", "feature");
}
load("optionalfeatures.json", "optionalfeature", "feature");
load("feats.json", "feat", "feat");
load("backgrounds.json", "background", "background");
load("races.json", "race", "species");
load("deities.json", "deity", "deity");
load("languages.json", "language", "language");
load("conditionsdiseases.json", "condition", "condition");
load("items.json", "item", "item");
load("items-base.json", "baseitem", "item");

const FAMILY = {
  Spell: "spell",
  "Class Feature": "feature",
  "Archetype Feature": "feature",
  Feat: "feat",
  Background: "background",
  Species: "species",
  Deity: "deity",
  Language: "language",
  Condition: "condition",
  Item: "item",
  "Magic Item": "item",
  Weapon: "item",
  Armor: "item",
};

const elements = {};
const counts = {};
for (const e of read(elementsPath)) {
  const family = FAMILY[e.t];
  if (!family) continue;
  counts[e.t] ??= [0, 0];
  counts[e.t][1]++;
  let found = index.get(`${family}|${norm(e.n)}|${norm(e.s)}`) ?? [];
  if (found.length > 1 && family === "feature") {
    // "Extra Attack" is in several classes: the Aurora id names the class
    const ofClass = found.filter((f) => f.className && e.a.includes(`_${f.className.toUpperCase()}_`));
    if (ofClass.length) found = ofClass;
  }
  // several different texts under one name: no sure match, the English stays
  const texts = [...new Set(found.map((f) => f.text))];
  if (texts.length !== 1 || !texts[0]) continue;
  elements[e.a] = texts[0];
  counts[e.t][0]++;
}

writeFileSync(outPath, JSON.stringify({ language: "fr", attribution: "Traduction automatique de 5etools-translated. Fichier privé, hors git.", elements }));
console.log(Object.entries(counts).map(([type, [done, all]]) => `${type}: ${done}/${all}`).join("\n"));
console.log(`${Object.keys(elements).length} descriptions, ${english} entrées 5etools écartées (restées en anglais)`);
