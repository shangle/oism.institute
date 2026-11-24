/**
 * Omega Institute of Sovereign Mastery — Local Registrar CLI
 * Usage:
 *   node scripts/registry-cli.js list
 *   node scripts/registry-cli.js add --name "..." --degree "..." --field "..." [--prefixes "Dr."] [--post-nominals "Ph.D. (h.c.)"] [--date YYYY-MM-DD] [--id OISM-YYYY-NNNN]
 *   node scripts/registry-cli.js diploma <serial_id>
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { build } = require("../build-static");

const ROOT_DIR = path.join(__dirname, "..");
const REGISTRY_PATH = path.join(ROOT_DIR, "public", "registry.json");
const DIPLOMA_JS_PATH = path.join(ROOT_DIR, "public", "diploma.js");
const OUT_DIR = path.join(ROOT_DIR, "local-diplomas");

const KNOWN_TITLES = {
  "Ph.D. (h.c.)": { title: "Doctor of Philosophy, honoris causa", category: "Honorary Doctoral Degree", standing: "Conferred — Permanent" },
  "D.S.M.": { title: "Doctor of Sovereign Mastery (honoris causa)", category: "Senior Doctoral Citation", standing: "Conferred — Permanent" },
  "FOI": { title: "Fellow of the Omega Institute", category: "Elected Collegial Fellowship", standing: "Active Life Fellow" },
  "CSA": { title: "Chartered Sovereign Allocator", category: "Executive Governance Certification", standing: "Active in Good Standing" },
  "OMP": { title: "Omega Mastery Practitioner", category: "Applied Systems Certification", standing: "Active in Good Standing" }
};

function loadRegistry() {
  return JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
}

function saveRegistry(data) {
  data.updated_at = new Date().toISOString();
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

function cmdList() {
  const reg = loadRegistry();
  console.log(`\n${reg.institution} — Registered Credentials (${reg.credentials.length})\n`);
  for (const c of reg.credentials) {
    console.log(`  ${c.serial_id}  |  ${c.full_formatted_title}  |  ${c.degree_title}  |  ${c.issued_at}`);
  }
  console.log("");
}

function cmdAdd(argv) {
  const flags = parseFlags(argv);
  const name = flags.name;
  const degree = flags.degree;
  const field = flags.field;

  if (!name || !degree || !field) {
    console.error('Usage: node scripts/registry-cli.js add --name "Full Name" --degree "Degree Title" --field "Field of Citation"');
    process.exit(1);
  }

  const reg = loadRegistry();
  const issuedAt = flags.date || new Date().toISOString().slice(0, 10);
  const year = issuedAt.slice(0, 4);
  const prefixes = flags.prefixes !== undefined ? flags.prefixes : "Dr.";
  const postNominals = flags["post-nominals"] || "Ph.D. (h.c.)";
  const nextNum = String(100 + reg.credentials.length + 1).padStart(4, "0");
  const serialId = (flags.id || `OISM-${year}-${nextNum}`).toUpperCase();
  const session = flags.session || `Convocation ${year}`;

  const fullTitle = `${prefixes ? prefixes + " " : ""}${name}${postNominals ? ", " + postNominals : ""}`;
  const hashInput = `${serialId}|${name}|${prefixes}|${postNominals}|${degree}|${issuedAt}`;
  const sha256Hash = crypto.createHash("sha256").update(hashInput).digest("hex");

  const honors = postNominals
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((code) => {
      const known = KNOWN_TITLES[code];
      return {
        code,
        title: known ? known.title : code,
        category: known ? known.category : "Conferred Distinction",
        conferred: issuedAt,
        standing: known ? known.standing : "Active in Good Standing"
      };
    });

  const record = {
    serial_id: serialId,
    aliases: [],
    recipient_name: name,
    prefixes,
    post_nominals: postNominals,
    full_formatted_title: fullTitle,
    degree_title: degree,
    field_of_citation: field,
    citation_summary: flags.citation || `Conferred by vote of the Academic Senate in recognition of distinguished scholarship and leadership in ${field}.`,
    session,
    issued_at: issuedAt,
    status: "Active — Verified in Good Standing",
    conferring_authority: "The Academic Senate & Board of Regents",
    honors_and_certifications: honors,
    sha256_hash: sha256Hash
  };

  const existingIdx = reg.credentials.findIndex((c) => c.serial_id === serialId);
  if (existingIdx >= 0) reg.credentials[existingIdx] = record;
  else reg.credentials.push(record);

  saveRegistry(reg);
  build();
  console.log(`\nAdded ${serialId} (${fullTitle}) to public/registry.json and rebuilt ./dist.`);
}

function cmdDiploma(serialQuery) {
  if (!serialQuery) {
    console.error("Usage: node scripts/registry-cli.js diploma <serial_id>");
    process.exit(1);
  }
  const reg = loadRegistry();
  const norm = serialQuery.trim().toUpperCase().replace(/\u03A9/g, "OMEGA");
  const cred = reg.credentials.find(
    (c) =>
      c.serial_id.toUpperCase() === norm ||
      (Array.isArray(c.aliases) && c.aliases.some((a) => a.toUpperCase().replace(/\u03A9/g, "OMEGA") === norm))
  );
  if (!cred) {
    console.error(`Credential not found: ${serialQuery}`);
    process.exit(1);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const diplomaLib = fs.readFileSync(DIPLOMA_JS_PATH, "utf8");
  const outPath = path.join(OUT_DIR, `${cred.serial_id}.html`);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Archival Diploma — ${cred.recipient_name} (${cred.serial_id})</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,500;0,600;1,400&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Source+Sans+3:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: 11in 8.5in landscape; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #1c242b; display: flex; flex-direction: column; align-items: center; min-height: 100vh; font-family: 'Source Sans 3', sans-serif; }
    .toolbar { width: 100%; background: #091926; color: #fff; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #9A7D46; font-size: 13px; }
    .toolbar button { background: #9A7D46; color: #fff; border: none; padding: 8px 16px; font-weight: 600; cursor: pointer; border-radius: 2px; margin-left: 8px; }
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
    <span>Omega Institute of Sovereign Mastery &mdash; Local Archival Diploma (${cred.serial_id})</span>
    <div>
      <button type="button" onclick="window.print()">Print / Save as 11&times;8.5 PDF</button>
      <button type="button" onclick="window.OISMDiploma.downloadDiplomaPNG(window.__CRED)">Download PNG</button>
    </div>
  </div>
  <canvas id="diploma"></canvas>
  <script>${diplomaLib}</script>
  <script>
    window.__CRED = ${JSON.stringify(cred)};
    window.OISMDiploma.drawArchivalDiplomaCanvas(document.getElementById("diploma"), window.__CRED);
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
  console.log("Commands: list | add | diploma <serial_id>");
}
