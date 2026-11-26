/**
 * Omega Institute for Study and Mentorship — Local Registrar CLI
 * Usage:
 *   node scripts/registry-cli.js list
 *   node scripts/registry-cli.js add --name "..." --degree "..." [--abbr "L.H.D."] [--date YYYY-MM-DD] [--id OISM-YYYY-NNNN]
 *   node scripts/registry-cli.js diploma <record_id>
 */

const fs = require("fs");
const path = require("path");
const { build } = require("../build-static");

const ROOT_DIR = path.join(__dirname, "..");
const REGISTRY_PATH = path.join(ROOT_DIR, "public", "registry.json");
const DIPLOMA_JS_PATH = path.join(ROOT_DIR, "public", "diploma.js");
const OUT_DIR = path.join(ROOT_DIR, "local-diplomas");

function loadRegistry() {
  return JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
}

function saveRegistry(data) {
  data.updated_at = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function parseFlags(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const key = argv[i].slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      args[key] = val;
    }
  }
  return args;
}

function formatDateDisplay(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  if (!y || !m || !d) return isoDate;
  return `${months[m - 1]} ${d}, ${y}`;
}

function cmdList() {
  const reg = loadRegistry();
  const list = reg.records || [];
  console.log(`\n${reg.institution} — Registrar Records (${list.length})\n`);
  for (const r of list) {
    console.log(`  ${r.record_id}  |  ${r.formal_citation || r.recipient_name}  |  ${r.primary_degree}  |  ${r.date_display || r.date_iso}`);
  }
  console.log("");
}

function cmdAdd(argv) {
  const flags = parseFlags(argv);
  const name = flags.name;
  const degree = flags.degree || "Doctor of Humane Letters, honoris causa";

  if (!name) {
    console.error('Usage: node scripts/registry-cli.js add --name "Full Name" [--degree "Doctor of Humane Letters, honoris causa"] [--abbr "L.H.D."] [--date YYYY-MM-DD]');
    process.exit(1);
  }

  const reg = loadRegistry();
  if (!Array.isArray(reg.records)) reg.records = [];

  const dateIso = flags.date || new Date().toISOString().slice(0, 10);
  const year = dateIso.slice(0, 4);
  const abbr = flags.abbr || "L.H.D.";
  const nextNum = String(118 + reg.records.length).padStart(4, "0");
  const recordId = (flags.id || `OISM-${year}-${nextNum}`).toUpperCase();
  const dateDisplay = formatDateDisplay(dateIso);

  const record = {
    record_id: recordId,
    aliases: [],
    recipient_name: name,
    formal_citation: `${name}, ${abbr}`,
    primary_degree: degree,
    degree_abbr: abbr,
    convocation: flags.convocation || `Spring Convocation ${year}`,
    date_iso: dateIso,
    date_display: dateDisplay,
    status: "Confirmed",
    conferring_body: "Board of Trustees, upon recommendation of the Academic Committee",
    citation: flags.citation || "Awarded in recognition of leadership in independent study and public writing.",
    awards: [
      {
        designation: abbr,
        title: degree,
        type: "Honorary Degree",
        date: dateDisplay,
        status: "Conferred"
      }
    ]
  };

  const idx = reg.records.findIndex((r) => r.record_id === recordId);
  if (idx >= 0) reg.records[idx] = record;
  else reg.records.push(record);

  saveRegistry(reg);
  build();
  console.log(`\nAdded ${recordId} (${record.formal_citation}) to public/registry.json and rebuilt ./dist.`);
}

function cmdDiploma(idQuery) {
  if (!idQuery) {
    console.error("Usage: node scripts/registry-cli.js diploma <record_id>");
    process.exit(1);
  }
  const reg = loadRegistry();
  const norm = idQuery.trim().toUpperCase().replace(/\u03A9/g, "OMEGA");
  const rec = (reg.records || []).find(
    (r) =>
      r.record_id.toUpperCase() === norm ||
      (Array.isArray(r.aliases) && r.aliases.some((a) => a.toUpperCase().replace(/\u03A9/g, "OMEGA") === norm))
  );
  if (!rec) {
    console.error(`Record not found: ${idQuery}`);
    process.exit(1);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const diplomaLib = fs.readFileSync(DIPLOMA_JS_PATH, "utf8");
  const outPath = path.join(OUT_DIR, `${rec.record_id}.html`);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Diploma Facsimile: ${rec.recipient_name} (${rec.record_id})</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Source+Sans+3:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: 11in 8.5in landscape; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #22262a; display: flex; flex-direction: column; align-items: center; min-height: 100vh; font-family: 'Source Sans 3', sans-serif; }
    .toolbar { width: 100%; background: #101E34; color: #fff; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #997B44; font-size: 13px; }
    .toolbar button { background: #997B44; color: #fff; border: none; padding: 8px 16px; font-weight: 600; cursor: pointer; border-radius: 2px; margin-left: 8px; }
    canvas { width: min(94vw, 1100px); height: auto; margin: 24px auto; background: #fff; box-shadow: 0 18px 48px rgba(0,0,0,0.45); }
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      canvas { width: 100vw; height: 100vh; margin: 0; box-shadow: none; object-fit: contain; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>Omega Institute for Study and Mentorship: Local Diploma (${rec.record_id})</span>
    <div>
      <button type="button" onclick="window.print()">Print / Save as 11x8.5 PDF</button>
      <button type="button" onclick="window.OISMDiploma.downloadDiplomaPNG(window.__REC)">Download PNG</button>
    </div>
  </div>
  <canvas id="diploma"></canvas>
  <script>${diplomaLib}</script>
  <script>
    window.__REC = ${JSON.stringify(rec)};
    window.OISMDiploma.drawArchivalDiplomaCanvas(document.getElementById("diploma"), window.__REC);
  </script>
</body>
</html>`;

  fs.writeFileSync(outPath, html, "utf8");
  console.log(`Generated local printable diploma: ${outPath}`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "list") cmdList();
else if (cmd === "add") cmdAdd(rest);
else if (cmd === "diploma") cmdDiploma(rest[0]);
else {
  console.log("Commands: list | add | diploma <record_id>");
}
