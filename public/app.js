/**
 * Omega Institute of Sovereign Mastery — Client Script
 * Handles mobile navigation and Office of the Registrar credential lookup.
 */

(function () {
  "use strict";

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeQuery(raw) {
    return decodeURIComponent(String(raw || ""))
      .trim()
      .toUpperCase()
      .replace(/\u03A9/g, "OMEGA");
  }

  function initMobileNav() {
    const toggle = document.querySelector(".nav-toggle");
    const nav = document.getElementById("primary-nav");
    if (!toggle || !nav) return;

    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }

  let cachedRegistry = null;
  async function fetchRegistry() {
    if (cachedRegistry) return cachedRegistry;
    const root = document.documentElement.dataset.root || ".";
    const res = await fetch(`${root}/registry.json`, { cache: "no-store" });
    if (!res.ok) throw new Error("Unable to load Registrar ledger.");
    cachedRegistry = await res.json();
    return cachedRegistry;
  }

  function findCredential(credentials, query) {
    const rawTrim = String(query || "").trim();
    if (!rawTrim) return null;
    const norm = normalizeQuery(rawTrim);
    const lower = rawTrim.toLowerCase();

    return credentials.find((c) => {
      if (normalizeQuery(c.serial_id) === norm) return true;
      if (Array.isArray(c.aliases) && c.aliases.some((a) => normalizeQuery(a) === norm)) return true;
      if (String(c.recipient_name || "").toLowerCase() === lower) return true;
      return false;
    });
  }

  function renderNotFound(container, query) {
    container.innerHTML = `
      <div class="transcript" style="border-left: 4px solid var(--burgundy);">
        <h2 style="font-family: var(--font-serif); font-size: 1.25rem; color: var(--burgundy); margin-bottom: 8px;">
          No Matching Registry Record Found
        </h2>
        <p style="font-size: 14.5px; color: var(--text-body);">
          The Office of the Registrar found no active credential matching <strong>${escapeHtml(query)}</strong>. Please confirm the Credential Serial ID or exact recipient name and try again, or contact <a href="mailto:registrar@oism.institute">registrar@oism.institute</a> for archival assistance.
        </p>
      </div>
    `;
  }

  function renderTranscript(container, cred) {
    const honors = Array.isArray(cred.honors_and_certifications) ? cred.honors_and_certifications : [];
    const honorsRows = honors
      .map(
        (h) => `
          <tr>
            <td><span class="code-pill">${escapeHtml(h.code)}</span></td>
            <td><strong>${escapeHtml(h.title)}</strong></td>
            <td>${escapeHtml(h.category)}</td>
            <td>${escapeHtml(h.conferred)}</td>
            <td>${escapeHtml(h.standing)}</td>
          </tr>
        `
      )
      .join("");

    container.innerHTML = `
      <article class="transcript" aria-label="Official Registrar Verification Transcript">
        <div class="transcript-head">
          <div>
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: var(--gold);">
              Omega Institute of Sovereign Mastery &bull; Official Verification Record
            </div>
            <h2>${escapeHtml(cred.full_formatted_title || cred.recipient_name)}</h2>
          </div>
          <div class="verified-badge">${escapeHtml(cred.status || "Active — Verified in Good Standing")}</div>
        </div>

        <div class="meta-grid">
          <div class="meta-item">
            <div class="meta-label">Primary Conferred Degree</div>
            <div class="meta-val">${escapeHtml(cred.degree_title)}</div>
          </div>
          <div class="meta-item">
            <div class="meta-label">Archival Record ID</div>
            <div class="meta-val">${escapeHtml(cred.serial_id)}</div>
          </div>
          <div class="meta-item full">
            <div class="meta-label">Field of Citation</div>
            <div class="meta-val">${escapeHtml(cred.field_of_citation)}</div>
          </div>
          <div class="meta-item">
            <div class="meta-label">Academic Session</div>
            <div class="meta-val">${escapeHtml(cred.session)}</div>
          </div>
          <div class="meta-item">
            <div class="meta-label">Date of Conferral</div>
            <div class="meta-val">${escapeHtml(cred.issued_at)}</div>
          </div>
          <div class="meta-item full">
            <div class="meta-label">Conferring Authority &amp; Academic Citation</div>
            <div class="meta-val" style="font-weight: 400; color: var(--text-body);">
              <strong>${escapeHtml(cred.conferring_authority)}</strong> &mdash; ${escapeHtml(cred.citation_summary)}
            </div>
          </div>
          <div class="meta-item full">
            <div class="meta-label">SHA-256 Archival Verification Digest</div>
            <div class="meta-mono">${escapeHtml(cred.sha256_hash)}</div>
          </div>
        </div>

        <h3 style="font-family: var(--font-serif); font-size: 1.08rem; color: var(--navy); margin-bottom: 10px;">
          Conferred Degrees, Fellowships &amp; Certifications
        </h3>
        <div class="table-wrap" style="margin-bottom: 0;">
          <table class="academic-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Conferred Title</th>
                <th>Classification</th>
                <th>Conferred</th>
                <th>Standing</th>
              </tr>
            </thead>
            <tbody>${honorsRows}</tbody>
          </table>
        </div>

        <div class="transcript-actions no-print">
          <span style="font-size: 12.5px; color: var(--text-muted);">
            Conferred <em>honoris causa</em> by an independent philosophical society and learned collegium.
          </span>
          <div style="display: flex; flex-wrap: wrap; gap: 10px;">
            <button type="button" class="btn btn-outline" id="btn-print-transcript">Print Official Verification Record</button>
            <button type="button" class="btn" id="btn-view-diploma">View Archival Diploma Facsimile</button>
          </div>
        </div>

        <div class="diploma-preview no-print" id="diploma-preview-wrap" style="display: none;">
          <canvas id="diploma-canvas"></canvas>
          <div style="margin-top: 14px; display: flex; justify-content: center; gap: 12px; flex-wrap: wrap;">
            <button type="button" class="btn btn-outline" id="btn-download-png">Download PNG Facsimile</button>
            <button type="button" class="btn btn-gold" id="btn-print-pdf">Open Printable 11&times;8.5 PDF</button>
          </div>
        </div>
      </article>
    `;

    document.getElementById("btn-print-transcript").addEventListener("click", () => {
      window.print();
    });

    document.getElementById("btn-view-diploma").addEventListener("click", async () => {
      const wrap = document.getElementById("diploma-preview-wrap");
      const canvas = document.getElementById("diploma-canvas");
      wrap.style.display = "block";
      if (window.OISMDiploma) {
        await window.OISMDiploma.drawArchivalDiplomaCanvas(canvas, cred);
      }
      wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    document.getElementById("btn-download-png").addEventListener("click", () => {
      if (window.OISMDiploma) window.OISMDiploma.downloadDiplomaPNG(cred);
    });

    document.getElementById("btn-print-pdf").addEventListener("click", () => {
      if (window.OISMDiploma) window.OISMDiploma.openPrintReadyPDFWindow(cred);
    });
  }

  function initVerifyPage() {
    const form = document.getElementById("verify-search-form");
    const input = document.getElementById("verify-query-input");
    const container = document.getElementById("verify-result-container");
    if (!form || !input || !container) return;

    async function runSearch(query) {
      const trimmed = String(query || "").trim();
      if (!trimmed) return;

      container.innerHTML = `<div style="margin-top: 22px; font-size: 14px; color: var(--text-muted);">Consulting Office of the Registrar archives...</div>`;
      try {
        const reg = await fetchRegistry();
        const match = findCredential(reg.credentials || [], trimmed);
        if (match) {
          renderTranscript(container, match);
        } else {
          renderNotFound(container, trimmed);
        }
      } catch (err) {
        container.innerHTML = `<div style="margin-top: 22px; color: var(--burgundy); font-size: 14px;">Unable to access the Registrar archive at this moment.</div>`;
      }
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) {
        input.focus();
        return;
      }
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("id");
      nextUrl.searchParams.set("q", q);
      window.history.replaceState({}, "", nextUrl.toString());
      runSearch(q);
    });

    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get("id") || params.get("q") || "";
    if (initialQuery.trim()) {
      input.value = initialQuery.trim();
      runSearch(initialQuery);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initMobileNav();
    initVerifyPage();
  });
})();
