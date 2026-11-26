/**
 * Omega Institute for Study and Mentorship — Client Script
 * Handles mobile menu toggle and Office of the Registrar record lookup.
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
    if (!res.ok) throw new Error("Unable to load Registrar records.");
    cachedRegistry = await res.json();
    return cachedRegistry;
  }

  function findRecord(records, query) {
    const rawTrim = String(query || "").trim();
    if (!rawTrim) return null;
    const norm = normalizeQuery(rawTrim);
    const lower = rawTrim.toLowerCase();

    return records.find((r) => {
      if (normalizeQuery(r.record_id) === norm) return true;
      if (Array.isArray(r.aliases) && r.aliases.some((a) => normalizeQuery(a) === norm)) return true;
      if (String(r.recipient_name || "").toLowerCase() === lower) return true;
      return false;
    });
  }

  function renderNotFound(container, query) {
    container.innerHTML = `
      <div class="verification-sheet" style="border-left: 4px solid var(--burgundy);">
        <h2 style="font-family: var(--font-serif); font-size: 1.2rem; color: var(--burgundy); margin-bottom: 8px;">
          No Matching Record Found
        </h2>
        <p style="font-size: 14.5px; color: var(--text-body);">
          The Office of the Registrar found no confirmed record matching <strong>${escapeHtml(query)}</strong>. Please check the Record ID or full recipient name and try again, or send a written verification request to <a href="mailto:registrar@oism.institute">registrar@oism.institute</a>.
        </p>
      </div>
    `;
  }

  function renderRecord(container, rec) {
    const awards = Array.isArray(rec.awards) ? rec.awards : [];
    const awardRows = awards
      .map(
        (a) => `
          <tr>
            <td><strong>${escapeHtml(a.designation)}</strong></td>
            <td>${escapeHtml(a.title)}</td>
            <td>${escapeHtml(a.type)}</td>
            <td>${escapeHtml(a.date)}</td>
            <td>${escapeHtml(a.status)}</td>
          </tr>
        `
      )
      .join("");

    container.innerHTML = `
      <article class="verification-sheet" aria-label="Verification of Academic Record">
        <div class="sheet-header">
          <div>
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--brass);">
              Office of the Registrar &middot; Verification of Academic Record
            </div>
            <h2>${escapeHtml(rec.formal_citation || rec.recipient_name)}</h2>
          </div>
          <div class="status-pill">${escapeHtml(rec.status || "Confirmed")}</div>
        </div>

        <div class="record-fields">
          <div class="record-field">
            <div class="field-label">Recipient</div>
            <div class="field-value">${escapeHtml(rec.recipient_name)}</div>
          </div>
          <div class="record-field">
            <div class="field-label">Record Number</div>
            <div class="field-value">${escapeHtml(rec.record_id)}</div>
          </div>
          <div class="record-field">
            <div class="field-label">Primary Honorary Degree</div>
            <div class="field-value">${escapeHtml(rec.primary_degree)}</div>
          </div>
          <div class="record-field">
            <div class="field-label">Date of Conferral</div>
            <div class="field-value">${escapeHtml(rec.date_display || rec.date_iso)} (${escapeHtml(rec.convocation)})</div>
          </div>
          <div class="record-field full">
            <div class="field-label">Conferring Authority &amp; Citation</div>
            <div class="field-value" style="font-weight: 400; color: var(--text-body);">
              <strong>${escapeHtml(rec.conferring_body)}.</strong> ${escapeHtml(rec.citation)}
            </div>
          </div>
        </div>

        <h3 style="font-family: var(--font-serif); font-size: 1.05rem; color: var(--navy); margin-bottom: 8px;">
          Conferred Degrees, Fellowships &amp; Certificates
        </h3>
        <div class="table-wrap" style="margin-bottom: 0;">
          <table class="academic-table">
            <thead>
              <tr>
                <th>Designation</th>
                <th>Official Title</th>
                <th>Category</th>
                <th>Date</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${awardRows}</tbody>
          </table>
        </div>

        <div class="sheet-actions no-print">
          <span style="font-size: 12.5px; color: var(--text-muted);">
            Honorary degrees are conferred <em>honoris causa</em> by the Board of Trustees.
          </span>
          <div style="display: flex; flex-wrap: wrap; gap: 10px;">
            <button type="button" class="btn btn-outline" id="btn-print-record">Print Verification Record</button>
            <button type="button" class="btn" id="btn-view-diploma">View Diploma Facsimile</button>
          </div>
        </div>

        <div class="diploma-preview no-print" id="diploma-preview-wrap" style="display: none;">
          <canvas id="diploma-canvas"></canvas>
          <div style="margin-top: 14px; display: flex; justify-content: center; gap: 12px; flex-wrap: wrap;">
            <button type="button" class="btn btn-outline" id="btn-download-png">Download PNG</button>
            <button type="button" class="btn" id="btn-print-pdf">Open Printable 11x8.5 PDF</button>
          </div>
        </div>
      </article>
    `;

    document.getElementById("btn-print-record").addEventListener("click", () => {
      window.print();
    });

    document.getElementById("btn-view-diploma").addEventListener("click", async () => {
      const wrap = document.getElementById("diploma-preview-wrap");
      const canvas = document.getElementById("diploma-canvas");
      wrap.style.display = "block";
      if (window.OISMDiploma) {
        await window.OISMDiploma.drawArchivalDiplomaCanvas(canvas, rec);
      }
      wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    document.getElementById("btn-download-png").addEventListener("click", () => {
      if (window.OISMDiploma) window.OISMDiploma.downloadDiplomaPNG(rec);
    });

    document.getElementById("btn-print-pdf").addEventListener("click", () => {
      if (window.OISMDiploma) window.OISMDiploma.openPrintReadyPDFWindow(rec);
    });
  }

  function initRegistrarSearch() {
    const form = document.getElementById("verify-search-form");
    const input = document.getElementById("verify-query-input");
    const container = document.getElementById("verify-result-container");
    if (!form || !input || !container) return;

    async function runSearch(query) {
      const trimmed = String(query || "").trim();
      if (!trimmed) return;

      container.innerHTML = `<div style="margin-top: 20px; font-size: 14px; color: var(--text-muted);">Checking Registrar records...</div>`;
      try {
        const reg = await fetchRegistry();
        const match = findRecord(reg.records || [], trimmed);
        if (match) {
          renderRecord(container, match);
        } else {
          renderNotFound(container, trimmed);
        }
      } catch (err) {
        container.innerHTML = `<div style="margin-top: 20px; color: var(--burgundy); font-size: 14px;">Unable to read the Registrar records right now.</div>`;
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
    initRegistrarSearch();
  });
})();
