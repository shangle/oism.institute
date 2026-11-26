/**
 * The Omega Institute — Archival Diploma & ISO/IEC 18004 QR Code Renderer
 * Renders an 11" x 8.5" (2200 x 1700 px) parchment diploma with a real
 * scannable Version 4-L QR code pointing to https://oism.institute/registrar/.
 */

(function (root) {
  "use strict";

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
    const size = 33;
    const dataCap = 80;
    const ecCount = 20;
    const rawBytes = encodeUtf8Bytes(String(text)).slice(0, 78);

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
    for (let i = 0; i < 7; i++) streamBits.push(0);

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

    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
        setFunc(26 + dr, 26 + dc, dark);
      }
    }

    for (let i = 8; i <= size - 9; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }
    setFunc(25, 8, true);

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

    let bitIdx = 0;
    let upward = true;
    for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
      if (rightCol === 6) rightCol--;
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
      const fmt = computeFormatBits(0b01, maskId);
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
    ctx.strokeStyle = "#CFC7B6";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, boxSize, boxSize);

    ctx.fillStyle = "#182B49";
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

  async function drawArchivalDiplomaCanvas(canvas, rec) {
    if (typeof document !== "undefined" && document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }

    const ctx = canvas.getContext("2d");
    canvas.width = 2200;
    canvas.height = 1700;

    const recordId = rec.record_id || "OISM-2026-0118";
    const recipientName = rec.recipient_name || "";
    const degreeAbbr = rec.degree_abbr || "L.H.D.";
    const dateDisplay = rec.date_display || rec.date_iso || "May 16, 2026";
    const verifyUrl = `https://oism.institute/registrar/?id=${recordId}`;

    // Cotton parchment surface
    const bg = ctx.createRadialGradient(1100, 850, 120, 1100, 850, 1380);
    bg.addColorStop(0, "#FDFCF8");
    bg.addColorStop(0.7, "#F8F5EE");
    bg.addColorStop(1, "#EFEADE");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 2200, 1700);

    // Classic double border
    ctx.strokeStyle = "#182B49";
    ctx.lineWidth = 9;
    ctx.strokeRect(72, 72, 2056, 1556);

    ctx.strokeStyle = "#997B44";
    ctx.lineWidth = 3;
    ctx.strokeRect(92, 92, 2016, 1516);

    // Header
    ctx.textAlign = "center";
    ctx.fillStyle = "#182B49";
    ctx.font = "700 54px 'Libre Baskerville', Georgia, serif";
    ctx.fillText("OMEGA INSTITUTE FOR STUDY AND MENTORSHIP", 1100, 240);

    ctx.strokeStyle = "#997B44";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(520, 286);
    ctx.lineTo(1680, 286);
    ctx.stroke();

    // Formal conferral language in plain American academic English
    ctx.fillStyle = "#343B42";
    ctx.font = "30px 'Libre Baskerville', Georgia, serif";
    ctx.fillText(
      "On the recommendation of the Academic Committee and by authority of the Board of Trustees,",
      1100,
      390
    );
    ctx.fillText(
      "the Omega Institute for Study and Mentorship hereby confers upon",
      1100,
      442
    );

    ctx.fillStyle = "#182B49";
    ctx.font = "700 68px 'Libre Baskerville', Georgia, serif";
    ctx.fillText(recipientName, 1100, 566);

    ctx.fillStyle = "#343B42";
    ctx.font = "italic 30px 'Libre Baskerville', Georgia, serif";
    ctx.fillText("the honorary degree of", 1100, 646);

    ctx.fillStyle = "#182B49";
    ctx.font = "700 50px 'Libre Baskerville', Georgia, serif";
    ctx.fillText("DOCTOR OF HUMANE LETTERS", 1100, 738);

    ctx.fillStyle = "#7A1F2B";
    ctx.font = "italic 30px 'Libre Baskerville', Georgia, serif";
    ctx.fillText(`honoris causa (${degreeAbbr})`, 1100, 796);

    ctx.fillStyle = "#343B42";
    ctx.font = "27px 'Source Sans 3', sans-serif";
    ctx.fillText(
      "in recognition of leadership in independent study and public writing.",
      1100,
      878
    );

    ctx.fillStyle = "#4A525A";
    ctx.font = "25px 'Source Sans 3', sans-serif";
    ctx.fillText(`Given on ${dateDisplay}.`, 1100, 940);

    // Restrained gold circular seal
    const sealX = 1100;
    const sealY = 1210;
    const outerR = 124;
    ctx.save();
    ctx.translate(sealX, sealY);

    ctx.fillStyle = "#B49451";
    const teeth = 44;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const r = i % 2 === 0 ? outerR : outerR - 9;
      const angle = (i * Math.PI) / teeth;
      const sx = Math.cos(angle) * r;
      const sy = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();

    const sealGrad = ctx.createLinearGradient(-100, -100, 100, 100);
    sealGrad.addColorStop(0, "#DEC68C");
    sealGrad.addColorStop(0.5, "#B2914C");
    sealGrad.addColorStop(1, "#8A6C32");
    ctx.fillStyle = sealGrad;
    ctx.beginPath();
    ctx.arc(0, 0, outerR - 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#182B49";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, outerR - 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, outerR - 48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#182B49";
    ctx.font = "700 60px 'Libre Baskerville', Georgia, serif";
    ctx.fillText("\u03A9", 0, 21);

    function drawArcText(str, radius, centerAngle, stepAngle, inward) {
      ctx.font = "700 11px 'Source Sans 3', sans-serif";
      const startAngle = centerAngle - ((str.length - 1) * stepAngle) / 2;
      for (let i = 0; i < str.length; i++) {
        const a = inward ? centerAngle + ((str.length - 1) / 2 - i) * stepAngle : startAngle + i * stepAngle;
        ctx.save();
        ctx.rotate(a + (inward ? -Math.PI / 2 : Math.PI / 2));
        ctx.fillText(str[i], 0, inward ? radius : -radius);
        ctx.restore();
      }
    }
    drawArcText("OMEGA INSTITUTE FOR STUDY", outerR - 36, -Math.PI / 2, 0.11, false);
    drawArcText("& MENTORSHIP", outerR - 36, Math.PI / 2, 0.12, true);
    ctx.restore();

    // Clean blank signature lines
    ctx.strokeStyle = "#182B49";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(250, 1245);
    ctx.lineTo(790, 1245);
    ctx.stroke();

    ctx.fillStyle = "#182B49";
    ctx.font = "700 18px 'Source Sans 3', sans-serif";
    ctx.fillText("CHAIR, BOARD OF TRUSTEES", 520, 1280);

    ctx.beginPath();
    ctx.moveTo(1410, 1245);
    ctx.lineTo(1950, 1245);
    ctx.stroke();

    ctx.fillText("SECRETARY & REGISTRAR", 1680, 1280);

    // Scannable QR Code & Discreet Verification Line
    drawQrOnCanvas(ctx, verifyUrl, 170, 1380, 164);

    ctx.textAlign = "left";
    ctx.fillStyle = "#4A525A";
    ctx.font = "600 16px 'Source Sans 3', sans-serif";
    ctx.fillText(`Record No. ${recordId}`, 362, 1445);
    ctx.font = "15px 'Source Sans 3', sans-serif";
    ctx.fillText("Verify at oism.institute/registrar", 362, 1475);
  }

  function downloadDiplomaPNG(rec) {
    const canvas = document.createElement("canvas");
    drawArchivalDiplomaCanvas(canvas, rec).then(() => {
      const link = document.createElement("a");
      const safeId = String(rec.record_id || "OISM-Record").replace(/[^a-zA-Z0-9_-]/g, "-");
      link.download = `${safeId}-Diploma.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    });
  }

  function openPrintReadyPDFWindow(rec) {
    const canvas = document.createElement("canvas");
    drawArchivalDiplomaCanvas(canvas, rec).then(() => {
      const dataUrl = canvas.toDataURL("image/png");
      const win = window.open("", "_blank");
      if (!win) {
        downloadDiplomaPNG(rec);
        return;
      }
      win.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Diploma Facsimile: ${rec.recipient_name || "Recipient"} (${rec.record_id || ""})</title>
  <style>
    @page { size: 11in 8.5in landscape; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #22262a; display: flex; flex-direction: column; align-items: center; min-height: 100vh; font-family: system-ui, sans-serif; }
    .toolbar { width: 100%; background: #101E34; color: #fff; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #997B44; font-size: 13px; }
    .toolbar button { background: #997B44; color: #fff; border: none; padding: 8px 16px; font-weight: 600; cursor: pointer; border-radius: 2px; }
    .toolbar a { color: #E7D9BC; margin-left: 14px; font-weight: 600; text-decoration: none; }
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
    <span>Omega Institute for Study and Mentorship: Record ${rec.record_id || ""}</span>
    <div>
      <button type="button" onclick="window.print()">Print / Save as 11x8.5 PDF</button>
      <a href="${dataUrl}" download="${rec.record_id || "OISM"}-Diploma.png">Download PNG</a>
    </div>
  </div>
  <img src="${dataUrl}" alt="Diploma Facsimile" />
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
