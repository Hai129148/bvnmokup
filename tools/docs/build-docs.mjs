/**
 * Build the BVN Online Checklist documentation set into PDFs.
 *
 *   node tools/docs/build-docs.mjs           # all documents + combined PDF
 *   node tools/docs/build-docs.mjs --html    # stop after HTML (no browser needed)
 *   node tools/docs/build-docs.mjs --measure # report diagram widths, no PDFs
 *
 * Pipeline: docs/**\/*.md --(marked)--> HTML in docs/.build --(Chrome/Edge via
 * puppeteer-core)--> docs/pdf/**\/*.pdf. Mermaid is inlined from node_modules,
 * so the build never touches the network.
 */
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const toolDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(toolDir, "..", "..");
const docsDir = path.join(repoRoot, "docs");
const buildDir = path.join(docsDir, ".build");
const pdfDir = path.join(docsDir, "pdf");
const cssPath = path.join(toolDir, "doc.css");
const mermaidPath = path.join(
  repoRoot,
  "node_modules",
  "mermaid",
  "dist",
  "mermaid.min.js",
);

const htmlOnly = process.argv.includes("--html");
const measureOnly = process.argv.includes("--measure");

/* ------------------------------------------------------------------ *
 * Browser discovery
 * ------------------------------------------------------------------ */

function findBrowser() {
  const programFiles = process.env["ProgramFiles"] ?? "C:\\Program Files";
  const programFilesX86 =
    process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const localAppData =
    process.env["LOCALAPPDATA"] ?? path.join(process.env["USERPROFILE"] ?? "", "AppData", "Local");
  const candidates = [
    process.env.CHROME_PATH,
    path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
    path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

/* ------------------------------------------------------------------ *
 * Markdown -> HTML
 * ------------------------------------------------------------------ */

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Mermaid blocks must survive as plain text for the browser to render; every
// other fenced block stays a normal <pre><code>.
marked.use({
  renderer: {
    code({ text, lang }) {
      if ((lang ?? "").trim().toLowerCase() === "mermaid")
        return `<pre class="mermaid">${escapeHtml(text)}</pre>\n`;
      const language = (lang ?? "").trim().split(/\s+/)[0];
      const attr = language ? ` class="language-${escapeHtml(language)}"` : "";
      return `<pre><code${attr}>${escapeHtml(text)}</code></pre>\n`;
    },
  },
});

/** A4 content box in CSS px at 96dpi, after the margins in PDF_OPTIONS. */
const PAGE_CONTENT_W = 673;
const PAGE_CONTENT_H = 880;

/** Below this scale a 13px diagram label drops under ~8px on paper. */
const MIN_DIAGRAM_SCALE = 0.6;

const MERMAID_BOOTSTRAP = `
const PAGE_CONTENT_W = ${PAGE_CONTENT_W};
const PAGE_CONTENT_H = ${PAGE_CONTENT_H};
mermaid.initialize({
  startOnLoad: false,
  theme: "base",
  securityLevel: "loose",
  fontFamily: "Segoe UI, Noto Sans, Arial, sans-serif",
  themeVariables: {
    primaryColor: "#eaf1fa",
    primaryBorderColor: "#1c3f6e",
    primaryTextColor: "#16202c",
    lineColor: "#4a5b70",
    secondaryColor: "#f4f7fb",
    tertiaryColor: "#ffffff",
    clusterBkg: "#f7f9fc",
    clusterBorder: "#9fb2c8",
    fontSize: "13px",
  },
  // Spacing is tuned for the A4 text column: a diagram wider than about
  // 1100px is scaled below readable label size on paper.
  flowchart: {
    useMaxWidth: true,
    htmlLabels: true,
    curve: "basis",
    nodeSpacing: 26,
    rankSpacing: 38,
    padding: 8,
  },
  sequence: {
    useMaxWidth: true,
    wrap: true,
    width: 118,
    actorMargin: 18,
    boxMargin: 6,
    messageFontSize: 12,
    noteFontSize: 11,
  },
  er: { useMaxWidth: true },
  state: { useMaxWidth: true },
});
window.__mermaidFailures = [];
window.__diagramWidths = [];
(async () => {
  const blocks = Array.from(document.querySelectorAll("pre.mermaid"));
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    const source = block.textContent ?? "";
    try {
      const { svg } = await mermaid.render("mmd-" + index, source);
      block.innerHTML = svg;
      block.removeAttribute("class");
      block.className = "mermaid";
      // A diagram far wider than the portrait text column gets scaled down
      // until its labels are unreadable. Report the natural width so the build
      // can flag diagrams that need to be restructured, not silently shrunk.
      const rendered = block.querySelector("svg");
      const viewBox = rendered && rendered.viewBox && rendered.viewBox.baseVal;
      const naturalWidth = viewBox && viewBox.width ? Math.round(viewBox.width) : 0;
      const naturalHeight = viewBox && viewBox.height ? Math.round(viewBox.height) : 0;
      // Mermaid's useMaxWidth only fits the width. A tall diagram would then
      // run past the bottom of the page and be cut in half, so fit both
      // dimensions here and let the label size fall out of the smaller scale.
      let scale = 1;
      if (rendered && naturalWidth && naturalHeight) {
        scale = Math.min(
          1,
          PAGE_CONTENT_W / naturalWidth,
          PAGE_CONTENT_H / naturalHeight,
        );
        rendered.style.width = Math.floor(naturalWidth * scale) + "px";
        rendered.style.height = "auto";
        rendered.style.maxWidth = "none";
      }
      window.__diagramWidths.push({
        width: naturalWidth,
        height: naturalHeight,
        scale: Math.round(scale * 100) / 100,
        kind: source.trim().split(String.fromCharCode(10))[0].trim(),
      });
    } catch (error) {
      // A silently blank diagram is worse than a loud one: mark it and report
      // it back to the build so the run cannot "succeed" with broken output.
      block.className = "mermaid mermaid-error";
      block.textContent =
        "DIAGRAM FAILED TO RENDER: " + (error && error.message ? error.message : error) +
        "\\n\\n" + source;
      window.__mermaidFailures.push(String(error && error.message ? error.message : error));
    }
  }
  window.__mermaidDone = true;
})();
`;

function pageHtml({ title, body, depth }) {
  const up = "../".repeat(depth);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${up}doc.css">
</head>
<body>
${body}
<script src="${up}mermaid.min.js"></script>
<script>${MERMAID_BOOTSTRAP}</script>
</body>
</html>
`;
}

function documentTitle(markdown, fallback) {
  const heading = markdown.match(/^#\s+(.+)$/m);
  return heading ? heading[1].trim() : fallback;
}

/* ------------------------------------------------------------------ *
 * File discovery
 * ------------------------------------------------------------------ */

async function collectMarkdown(dir, base = docsDir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".") || entry.name === "pdf") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await collectMarkdown(full, base)));
    else if (entry.name.endsWith(".md"))
      files.push(path.relative(base, full).split(path.sep).join("/"));
  }
  // Root-level files first (README, conventions), then the numbered folders.
  return files.sort((a, b) => {
    const depthA = a.includes("/") ? 1 : 0;
    const depthB = b.includes("/") ? 1 : 0;
    return depthA - depthB || a.localeCompare(b);
  });
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

const PDF_OPTIONS = {
  format: "A4",
  printBackground: true,
  margin: { top: "20mm", bottom: "18mm", left: "16mm", right: "16mm" },
  displayHeaderFooter: true,
};

function headerTemplate(title) {
  return `<div style="width:100%;font-size:7.5pt;color:#5a6672;font-family:Segoe UI,Arial,sans-serif;padding:0 16mm;display:flex;justify-content:space-between;">
    <span>BVN Online Checklist 16 Point</span><span>${escapeHtml(title)}</span></div>`;
}

const FOOTER_TEMPLATE = `<div style="width:100%;font-size:7.5pt;color:#5a6672;font-family:Segoe UI,Arial,sans-serif;padding:0 16mm;display:flex;justify-content:space-between;">
  <span>Generated from the mockup source — do not edit the PDF</span>
  <span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

async function measureDiagrams(browser, htmlFile) {
  const page = await browser.newPage();
  try {
    await page.emulateMediaType("print");
    await page.goto(`file://${htmlFile.split(path.sep).join("/")}`, {
      waitUntil: "load",
      timeout: 120_000,
    });
    await page.waitForFunction("window.__mermaidDone === true", { timeout: 180_000 });
    return await page.evaluate("window.__diagramWidths ?? []");
  } finally {
    await page.close();
  }
}

async function renderPdf(browser, htmlFile, outFile, title) {
  const page = await browser.newPage();
  try {
    await page.goto(`file://${htmlFile.split(path.sep).join("/")}`, {
      waitUntil: "load",
      timeout: 120_000,
    });
    await page.waitForFunction("window.__mermaidDone === true", {
      timeout: 180_000,
    });
    const failures = await page.evaluate("window.__mermaidFailures ?? []");
    const wide = await page.evaluate("window.__diagramWidths ?? []");
    await mkdir(path.dirname(outFile), { recursive: true });
    await page.pdf({
      ...PDF_OPTIONS,
      path: outFile,
      headerTemplate: headerTemplate(title),
      footerTemplate: FOOTER_TEMPLATE,
    });
    return { failures, wide };
  } finally {
    await page.close();
  }
}

/* ------------------------------------------------------------------ *
 * Main
 * ------------------------------------------------------------------ */

async function main() {
  if (!existsSync(docsDir)) {
    console.error(`No docs/ folder at ${docsDir}`);
    process.exit(1);
  }
  if (!existsSync(mermaidPath)) {
    console.error(
      "node_modules/mermaid is missing. Run: npm install -D marked mermaid",
    );
    process.exit(1);
  }

  const relativeFiles = await collectMarkdown(docsDir);
  if (!relativeFiles.length) {
    console.error("No Markdown files found under docs/.");
    process.exit(1);
  }

  await rm(buildDir, { recursive: true, force: true });
  await mkdir(buildDir, { recursive: true });
  await copyFile(cssPath, path.join(buildDir, "doc.css"));
  await copyFile(mermaidPath, path.join(buildDir, "mermaid.min.js"));

  const documents = [];
  for (const relative of relativeFiles) {
    const markdown = await readFile(path.join(docsDir, relative), "utf8");
    const title = documentTitle(markdown, path.basename(relative, ".md"));
    const body = marked.parse(markdown);
    const depth = relative.split("/").length - 1;
    const htmlFile = path.join(buildDir, relative.replace(/\.md$/, ".html"));
    await mkdir(path.dirname(htmlFile), { recursive: true });
    await writeFile(htmlFile, pageHtml({ title, body, depth }), "utf8");
    documents.push({ relative, title, body, htmlFile });
  }

  // Combined document: cover + table of contents + every section.
  const groupLabel = (relative) => {
    const folder = relative.includes("/") ? relative.split("/")[0] : "";
    return (
      {
        "": "Overview",
        "01-technical": "1. Technical documentation",
        "02-business-processes": "2. Business process logic (per persona)",
        "03-app-logic": "3. Application logic",
        "04-design-system": "4. Design system",
        "05-power-platform": "5. Power Platform build",
        "06-brd-alignment": "6. BRD alignment",
      }[folder] ?? folder
    );
  };
  const groups = [];
  for (const doc of documents) {
    const label = groupLabel(doc.relative);
    const group = groups.find((item) => item.label === label);
    if (group) group.items.push(doc);
    else groups.push({ label, items: [doc] });
  }
  const toc = groups
    .map(
      (group) =>
        `<div class="toc-group">${escapeHtml(group.label)}</div>\n<ul class="toc-list">` +
        group.items
          .map(
            (doc) =>
              `<li>${escapeHtml(doc.title)} <code>${escapeHtml(doc.relative)}</code></li>`,
          )
          .join("\n") +
        `</ul>`,
    )
    .join("\n");
  const combinedBody =
    `<div class="toc-page">\n<div class="title-block"><h1>BVN Online Checklist 16 Point</h1>` +
    `<div class="subtitle">Complete documentation set — technical, business process and application logic.<br>` +
    `Generated ${new Date().toISOString().slice(0, 10)} from the mockup source.</div></div>\n${toc}\n</div>\n` +
    documents
      .map((doc) => `<section class="doc-section">\n${doc.body}\n</section>`)
      .join("\n");
  const combinedHtml = path.join(buildDir, "BVN-Documentation-Full.html");
  await writeFile(
    combinedHtml,
    pageHtml({
      title: "BVN Online Checklist 16 Point — Full documentation",
      body: combinedBody,
      depth: 0,
    }),
    "utf8",
  );

  console.log(`Prepared ${documents.length} HTML documents in docs/.build`);
  if (htmlOnly) {
    console.log("--html given: stopping before PDF rendering.");
    return;
  }

  const executablePath = findBrowser();
  if (!executablePath) {
    console.error(
      "No Chrome or Edge found. Set CHROME_PATH, or re-run with --html to keep just the HTML output.",
    );
    process.exit(1);
  }

  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--allow-file-access-from-files", "--no-sandbox"],
  });

  if (measureOnly) {
    try {
      for (const doc of documents) {
        for (const entry of await measureDiagrams(browser, doc.htmlFile)) {
          const flag = entry.scale < MIN_DIAGRAM_SCALE ? "SMALL" : "ok   ";
          console.log(
            `  ${flag} ${String(entry.width).padStart(5)}x${String(entry.height).padEnd(5)} scale ${entry.scale}  ${doc.relative}  ${entry.kind}`,
          );
        }
      }
    } finally {
      await browser.close();
    }
    console.log(
      `
A4 content box is ${PAGE_CONTENT_W}x${PAGE_CONTENT_H}px. Diagrams below scale ${MIN_DIAGRAM_SCALE} are flagged SMALL.`,
    );
    return;
  }

  const failures = [];
  const oversized = [];
  let count = 0;
  try {
    for (const doc of documents) {
      const outFile = path.join(pdfDir, doc.relative.replace(/\.md$/, ".pdf"));
      const report = await renderPdf(browser, doc.htmlFile, outFile, doc.title);
      count += 1;
      if (report.failures.length)
        failures.push(`${doc.relative}: ${report.failures.join(" | ")}`);
      for (const entry of report.wide)
        if (entry.scale < MIN_DIAGRAM_SCALE)
          oversized.push(
            `${doc.relative}: ${entry.kind} ${entry.width}x${entry.height} scaled to ${entry.scale}`,
          );
      console.log(
        `  ${String(count).padStart(2, " ")}. docs/pdf/${doc.relative.replace(/\.md$/, ".pdf")}`,
      );
    }
    const combinedReport = await renderPdf(
      browser,
      combinedHtml,
      path.join(pdfDir, "BVN-Documentation-Full.pdf"),
      "Full documentation set",
    );
    count += 1;
    if (combinedReport.failures.length)
      failures.push(`BVN-Documentation-Full: ${combinedReport.failures.join(" | ")}`);
    console.log(`  ${count}. docs/pdf/BVN-Documentation-Full.pdf`);
  } finally {
    await browser.close();
  }

  console.log(`\nWrote ${count} PDFs to docs/pdf using ${executablePath}`);
  if (oversized.length) {
    // Not fatal: the diagram renders, but it is scaled down far enough that its
    // labels stop being readable on paper. Restructure it — shorter labels,
    // fewer sequential steps, or split into two diagrams.
    console.warn(
      `\n${oversized.length} diagram(s) scaled below ${MIN_DIAGRAM_SCALE} to fit the page, so their labels are hard to read:`,
    );
    for (const entry of oversized) console.warn(`  - ${entry}`);
  }
  if (failures.length) {
    console.error(`\n${failures.length} diagram(s) failed to render:`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
