/**
 * OISM.institute — Engraved University Diploma & ISO/IEC 18004 QR Renderer
 * Renders an 11" x 8.5" archival parchment diploma (2200 x 1700 px) with a real
 * scannable Version 4-L QR code encoding the Registrar verification URL.
 */

(function (root) {
  "use strict";

  // --------------------------------------------------------------------------
  // Self-Contained ISO/IEC 18004 QR Code Encoder (Version 4-L, 33x33, Byte Mode)
  // Supports up to 78 UTF-8 bytes in a single Reed-Solomon block (80 data + 20 EC).
  // --------------------------------------------------------------------------
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGaloisField() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(ecCount) {
    let poly = [1];
    for (let i = 0; i < ecCount; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const buf = new Uint8Array(data.length + ecCount);
    buf.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const lead = buf[i];
      if (lead !== 0) {
        for (let j = 0; j < gen.length; j++) {
          buf[i + j] ^= gfMul(gen[j], lead);
        }
      }
    }
    return Array.from(buf.slice(data.length));
  }

  function encodeUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      bytes.push(str.charCodeAt(i) & 0xff);
    }
    return bytes;
  }

  function computeFormatBits(ecLevelBits, maskId) {
    const data = (ecLevelBits << 3) | maskId;
    let d = data << 10;
    const gen = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((d >> i) & 1) {
        d ^= gen << (i - 10);
      }
    }
    return ((data << 10) | d) ^ 0x5412;
  }

  function generateQrMatrix(text) {
    const size = 33; // Version 4
    const dataCap = 80;
    const ecCount = 20;
    const rawBytes = encodeUtf8Bytes(String(text)).slice(0, 78);

    // Build bit stream: Mode 0100 (4 bits) + Length (8 bits) + Payload + Terminator
    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >> i) & 1);
      }
    }
    pushBits(0b0100, 4);
    pushBits(rawBytes.length, 8);
    for (const b of rawBytes) pushBits(b, 8);

    const maxDataBits = dataCap * 8;
    const termLen = Math.min(4, maxDataBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
      dataCodewords.push(byte);
    }
    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (dataCodewords.length < dataCap) {
      dataCodewords.push(pads[padIdx % 2]);
      padIdx++;
    }

    const ecCodewords = rsComputeRemainder(dataCodewords, ecCount);
    const allCodewords = dataCodewords.concat(ecCodewords);
    const streamBits = [];
    for (const cw of allCodewords) {
      for (let b = 7; b >= 0; b--) streamBits.push((cw >> b) & 1);
    }
    for (let i = 0; i < 7; i++) streamBits.push(0); // Version 4 has 7 remainder bits

    // Initialize 33x33 matrix: null = free data module, 0/1 = dark/light function pattern
    const grid = Array.from({ length: size }, () => new Array(size).fill(null));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

    function setFunc(r, c, val) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        grid[r][c] = val ? 1 : 0;
        isFunc[r][c] = true;
      }
    }

    function placeFinder(r0, c0) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          const isBorder = r === -1 || r === 7 || c === -1 || c === 7;
          const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
          const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          setFunc(rr, cc, !isBorder && (isOuter || isCore));
        }
      }
    }

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    // Alignment pattern for Version 4 at (26, 26)
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
        setFunc(26 + dr, 26 + dc, dark);
      }
    }

    // Timing patterns (row 6 and col 6)
    for (let i = 8; i <= size - 9; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Dark module at (4*4 + 9, 8) = (25, 8)
    setFunc(25, 8, true);

    // Reserve format info coordinates
    const fmtCoordsA = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    const fmtCoordsB = [
      [32, 8], [31, 8], [30, 8], [29, 8], [28, 8], [27, 8], [26, 8],
      [8, 25], [8, 26], [8, 27], [8, 28], [8, 29], [8, 30], [8, 31], [8, 32]
    ];
    for (const [r, c] of fmtCoordsA.concat(fmtCoordsB)) {
      isFunc[r][c] = true;
      grid[r][c] = 0;
    }

    // Place data bits in zig-zag order
    let bitIdx = 0;
    let upward = true;
    for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
      if (rightCol === 6) rightCol--; // Skip vertical timing strip
      for (let i = 0; i < size; i++) {
        const r = upward ? size - 1 - i : i;
        for (let offset = 0; offset < 2; offset++) {
          const c = rightCol - offset;
          if (!isFunc[r][c]) {
            const bit = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
            grid[r][c] = bit;
          }
        }
      }
      upward = !upward;
    }

    // Evaluate all 8 mask patterns and pick lowest penalty per ISO/IEC 18004
    function applyMask(maskId) {
      const m = grid.map((row) => row.slice());
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (isFunc[r][c]) continue;
          let inv = false;
          switch (maskId) {
            case 0: inv = (r + c) % 2 === 0; break;
            case 1: inv = r % 2 === 0; break;
            case 2: inv = c % 3 === 0; break;
            case 3: inv = (r + c) % 3 === 0; break;
            case 4: inv = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
            case 5: inv = ((r * c) % 2) + ((r * c) % 3) === 0; break;
            case 6: inv = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
            case 7: inv = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
          }
          if (inv) m[r][c] ^= 1;
        }
      }
      const fmt = computeFormatBits(0b01, maskId); // EC Level L = 01
      for (let i = 0; i < 15; i++) {
        const bit = (fmt >> (14 - i)) & 1;
        const [ra, ca] = fmtCoordsA[i];
        const [rb, cb] = fmtCoordsB[i];
        m[ra][ca] = bit;
        m[rb][cb] = bit;
      }
      return m;
    }

    function penaltyScore(m) {
      let score = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (m[r][c] === m[r][c - 1]) run++;
          else { if (run >= 5) score += 3 + (run - 5); run = 1; }
        }
        if (run >= 5) score += 3 + (run - 5);
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (m[r][c] === m[r - 1][c]) run++;
          else { if (run >= 5) score += 3 + (run - 5); run = 1; }
        }
        if (run >= 5) score += 3 + (run - 5);
      }
      return score;
    }

    let bestMatrix = null;
    let bestScore = Infinity;
    for (let maskId = 0; maskId < 8; maskId++) {
      const candidate = applyMask(maskId);
      const s = penaltyScore(candidate);
      if (s < bestScore) {
        bestScore = s;
        bestMatrix = candidate;
      }
    }
    return bestMatrix;
  }

  function drawQrOnCanvas(ctx, text, x, y, boxSize) {
    const matrix = generateQrMatrix(text);
    const n = matrix.length;
    const quiet = 4;
    const total = n + quiet * 2;
    const modSize = boxSize / total;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x, y, boxSize, boxSize);
    ctx.strokeStyle = "#C9C0AE";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, boxSize, boxSize);

    ctx.fillStyle = "#0F2537";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c] === 1) {
          ctx.fillRect(
            x + (c + quiet) * modSize,
            y + (r + quiet) * modSize,
            modSize + 0.15,
            modSize + 0.15
          );
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // Engraved Archival Diploma Renderer (11" x 8.5" Landscape @ 200 DPI)
  // --------------------------------------------------------------------------
  async function drawArchivalDiplomaCanvas(canvas, cred) {
    if (typeof document !== "undefined" && document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }

    const ctx = canvas.getContext("2d");
    canvas.width = 2200;
    canvas.height = 1700;

    const serialId = cred.serial_id || "OISM-2026-0118";
    const recipientName = cred.recipient_name || "";
    const fullTitle = cred.full_formatted_title || recipientName;
    const degreeTitle = cred.degree_title || "Doctor of Philosophy, honoris causa";
    const fieldCitation = cred.field_of_citation || "Interdisciplinary Systems Strategy, Applied Philosophy & Institutional Governance";
    const postNominals = cred.post_nominals || "Ph.D. (h.c.), D.S.M., FOI, CSA, OMP";
    const session = cred.session || "Spring Convocation 2026";
    const issuedDate = String(cred.issued_at || "").slice(0, 10);
    const verifyUrl = `https://oism.institute/verify/?id=${serialId}`;

    // 1. Warm Cotton Parchment Surface
    const bg = ctx.createRadialGradient(1100, 850, 120, 1100, 850, 1380);
    bg.addColorStop(0, "#FCFBF7");
    bg.addColorStop(0.65, "#F8F4EC");
    bg.addColorStop(1, "#EFE8D8");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 2200, 1700);

    // Subtle paper grain border frame
    ctx.strokeStyle = "#0F2537";
    ctx.lineWidth = 10;
    ctx.strokeRect(64, 64, 2072, 1572);

    ctx.strokeStyle = "#9A7D46";
    ctx.lineWidth = 3.5;
    ctx.strokeRect(86, 86, 2028, 1528);

    ctx.strokeStyle = "#0F2537";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(98, 98, 2004, 1504);

    // Classic corner ornaments
    [
      [98, 98, 1, 1],
      [2102, 98, -1, 1],
      [98, 1602, 1, -1],
      [2102, 1602, -1, -1]
    ].forEach(([cx, cy, dx, dy]) => {
      ctx.strokeStyle = "#9A7D46";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx, cy, dx * 42, dy * 42);
      ctx.fillStyle = "#0F2537";
      ctx.fillRect(cx + dx * 13, cy + dy * 13, dx * 16, dy * 16);
    });

    // 2. Engraved Latin & English Institution Header
    ctx.textAlign = "center";
    ctx.fillStyle = "#9A7D46";
    ctx.font = "700 22px 'Source Sans 3', sans-serif";
    ctx.fillText("OMEGA INSTITUTUM   \u2022   SAPIENTIA, AUTONOMIA, MAGISTERIUM", 1100, 180);

    ctx.fillStyle = "#0F2537";
    ctx.font = "700 54px 'Libre Baskerville', Georgia, serif";
    ctx.fillText("OMEGA INSTITUTE OF SOVEREIGN MASTERY", 1100, 255);

    ctx.strokeStyle = "#9A7D46";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(460, 294);
    ctx.lineTo(1740, 294);
    ctx.stroke();

    // 3. Formal Latin & Academic Proclamation
    ctx.fillStyle = "#3B444E";
    ctx.font = "italic 30px 'EB Garamond', Georgia, serif";
    ctx.fillText("Omnibus ad quos hae litterae pervenerint, Salutem.", 1100, 360);

    ctx.fillStyle = "#2B323A";
    ctx.font = "28px 'EB Garamond', Georgia, serif";
    ctx.fillText(
      "By authority of the Board of Regents and upon recommendation of the Academic Senate,",
      1100,
      422
    );
    ctx.fillText(
      "in recognition of distinguished independent scholarship, leadership, and interdisciplinary synthesis,",
      1100,
      462
    );
    ctx.fillText("the Omega Institute of Sovereign Mastery has conferred upon", 1100, 502);

    // 4. Recipient Name
    ctx.fillStyle = "#0F2537";
    ctx.font = "700 64px 'Libre Baskerville', Georgia, serif";
    ctx.fillText(recipientName, 1100, 608);

    ctx.fillStyle = "#5E6873";
    ctx.font = "600 24px 'Source Sans 3', sans-serif";
    ctx.fillText(fullTitle, 1100, 658);

    // 5. Conferred Degree & Field of Citation
    ctx.fillStyle = "#2B323A";
    ctx.font = "italic 28px 'EB Garamond', Georgia, serif";
    ctx.fillText(
      "the honorary degree and academic distinctions hereinafter recorded:",
      1100,
      718
    );

    ctx.fillStyle = "#0F2537";
    ctx.font = "700 44px 'Libre Baskerville', Georgia, serif";
    ctx.fillText(degreeTitle.toUpperCase(), 1100, 792);

    ctx.fillStyle = "#3B444E";
    ctx.font = "italic 29px 'EB Garamond', Georgia, serif";
    ctx.fillText(`in ${fieldCitation}`, 1100, 842);

    ctx.fillStyle = "#7C2529";
    ctx.font = "700 22px 'Source Sans 3', sans-serif";
    ctx.fillText(`CONFERRED CITATIONS & DESIGNATIONS:   ${postNominals}`, 1100, 898);

    ctx.fillStyle = "#3B444E";
    ctx.font = "25px 'EB Garamond', Georgia, serif";
    ctx.fillText(
      `Given at Convocation during ${session}, on the date ${issuedDate}, with all honors and privileges thereto appertaining.`,
      1100,
      956
    );

    // 6. Embossed Gold Institutional Seal (Bottom Center)
    const sealX = 1100;
    const sealY = 1215;
    const outerR = 132;
    ctx.save();
    ctx.translate(sealX, sealY);

    ctx.fillStyle = "#B89752";
    const teeth = 48;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const r = i % 2 === 0 ? outerR : outerR - 11;
      const angle = (i * Math.PI) / teeth;
      const sx = Math.cos(angle) * r;
      const sy = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();

    const sealGrad = ctx.createLinearGradient(-105, -105, 105, 105);
    sealGrad.addColorStop(0, "#DFC586");
    sealGrad.addColorStop(0.5, "#B6934C");
    sealGrad.addColorStop(1, "#8A6A2E");
    ctx.fillStyle = sealGrad;
    ctx.beginPath();
    ctx.arc(0, 0, outerR - 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#0F2537";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, outerR - 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, outerR - 52, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#0F2537";
    ctx.font = "700 64px 'Libre Baskerville', Georgia, serif";
    ctx.fillText("\u03A9", 0, 22);

    function drawArcText(str, radius, centerAngle, stepAngle, inward) {
      ctx.font = "700 12px 'Source Sans 3', sans-serif";
      const startAngle = centerAngle - ((str.length - 1) * stepAngle) / 2;
      for (let i = 0; i < str.length; i++) {
        const a = inward ? centerAngle + ((str.length - 1) / 2 - i) * stepAngle : startAngle + i * stepAngle;
        ctx.save();
        ctx.rotate(a + (inward ? -Math.PI / 2 : Math.PI / 2));
        ctx.fillText(str[i], 0, inward ? radius : -radius);
        ctx.restore();
      }
    }
    drawArcText("SIGILLUM INSTITUTI OMEGA", outerR - 39, -Math.PI / 2, 0.11, false);
    drawArcText("SAPIENTIA \u2022 AUTONOMIA \u2022 MAGISTERIUM", outerR - 39, Math.PI / 2, 0.088, true);
    ctx.restore();

    // 7. Neutral Institutional Signatures (Never Recipient's Name)
    ctx.strokeStyle = "#0F2537";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(230, 1245);
    ctx.lineTo(790, 1245);
    ctx.stroke();

    ctx.fillStyle = "#1D242B";
    ctx.font = "italic 34px 'EB Garamond', Georgia, serif";
    ctx.fillText("Pro Senatu Academico", 510, 1222);
    ctx.font = "700 19px 'Libre Baskerville', Georgia, serif";
    ctx.fillStyle = "#0F2537";
    ctx.fillText("CHAIR OF THE ACADEMIC SENATE", 510, 1282);
    ctx.fillStyle = "#5E6873";
    ctx.font = "16px 'Source Sans 3', sans-serif";
    ctx.fillText("Omega Institute of Sovereign Mastery", 510, 1309);

    ctx.strokeStyle = "#0F2537";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(1410, 1245);
    ctx.lineTo(1970, 1245);
    ctx.stroke();

    ctx.fillStyle = "#1D242B";
    ctx.font = "italic 34px 'EB Garamond', Georgia, serif";
    ctx.fillText("Registrum Archivi", 1690, 1222);
    ctx.font = "700 19px 'Libre Baskerville', Georgia, serif";
    ctx.fillStyle = "#0F2537";
    ctx.fillText("REGISTRAR OF THE INSTITUTE", 1690, 1282);
    ctx.fillStyle = "#5E6873";
    ctx.font = "16px 'Source Sans 3', sans-serif";
    ctx.fillText("Office of the Registrar & Permanent Archives", 1690, 1309);

    // 8. Real Scannable ISO QR Code & Discreet Verification Footer
    drawQrOnCanvas(ctx, verifyUrl, 170, 1372, 164);

    ctx.textAlign = "left";
    ctx.fillStyle = "#0F2537";
    ctx.font = "700 17px 'Source Sans 3', sans-serif";
    ctx.fillText(`OFFICIAL REGISTRAR RECORD: ${serialId}`, 368, 1418);

    ctx.fillStyle = "#3B444E";
    ctx.font = "16px 'Source Sans 3', sans-serif";
    ctx.fillText(`Verification Portal: ${verifyUrl}`, 368, 1450);

    ctx.fillStyle = "#5E6873";
    ctx.font = "14px 'Source Sans 3', sans-serif";
    ctx.fillText(
      "Conferred honoris causa by an independent philosophical society and learned collegium.",
      368,
      1488
    );
    ctx.fillText(
      "Honorary & philosophical citations; not a state-licensed clinical, medical, or statutory degree.",
      368,
      1512
    );
  }

  function downloadDiplomaPNG(cred) {
    const canvas = document.createElement("canvas");
    drawArchivalDiplomaCanvas(canvas, cred).then(() => {
      const link = document.createElement("a");
      const safeId = String(cred.serial_id || "OISM-Record").replace(/[^a-zA-Z0-9_-]/g, "-");
      link.download = `${safeId}-Diploma.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    });
  }

  function openPrintReadyPDFWindow(cred) {
    const canvas = document.createElement("canvas");
    drawArchivalDiplomaCanvas(canvas, cred).then(() => {
      const dataUrl = canvas.toDataURL("image/png");
      const win = window.open("", "_blank");
      if (!win) {
        downloadDiplomaPNG(cred);
        return;
      }
      win.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Archival Diploma — ${cred.recipient_name || "Fellow"} (${cred.serial_id || ""})</title>
  <style>
    @page { size: 11in 8.5in landscape; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #1c242b; display: flex; flex-direction: column; align-items: center; min-height: 100vh; font-family: system-ui, sans-serif; }
    .toolbar { width: 100%; background: #091926; color: #fff; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #9A7D46; font-size: 13px; }
    .toolbar button { background: #9A7D46; color: #fff; border: none; padding: 8px 16px; font-weight: 600; cursor: pointer; border-radius: 2px; }
    .toolbar a { color: #E2CFA8; margin-left: 14px; font-weight: 600; text-decoration: none; }
    img { width: min(94vw, 1100px); height: auto; margin: 24px auto; background: #fff; box-shadow: 0 18px 48px rgba(0,0,0,0.45); }
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      img { width: 100vw; height: 100vh; margin: 0; box-shadow: none; object-fit: contain; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>Omega Institute of Sovereign Mastery &mdash; Archival Diploma Facsimile (${cred.serial_id || ""})</span>
    <div>
      <button type="button" onclick="window.print()">Print / Save as 11&times;8.5 PDF</button>
      <a href="${dataUrl}" download="${cred.serial_id || "OISM"}-Diploma.png">Download PNG</a>
    </div>
  </div>
  <img src="${dataUrl}" alt="Archival Diploma" />
</body>
</html>`);
      win.document.close();
    });
  }

  const api = {
    generateQrMatrix,
    drawQrOnCanvas,
    drawArchivalDiplomaCanvas,
    downloadDiplomaPNG,
    openPrintReadyPDFWindow
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof root !== "undefined") {
    root.OISMDiploma = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
