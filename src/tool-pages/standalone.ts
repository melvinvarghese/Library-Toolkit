import "../styles.css";
import "./standalone.css";
import {clampLabelFontSize} from "./batch2-utils.mjs";
import JsBarcode from "jsbarcode";

const mode = document.body.dataset.tool || "custom";
const root = document.querySelector<HTMLElement>("#tool-app");
if (!root) throw new Error("Missing tool container");

const title =
  mode === "isbn"
    ? "ISBN barcode generator"
    : mode === "spine"
      ? "Library spine label generator"
      : "Custom barcode generator";

const SAMPLE_VALUES: Record<string, string> = {
  spine: "823.914 ORW\n025.3 RAN\n510.76 STE\n909.82 HAR\nREF 031 ENC\nJ 398.2 GRI\n813.54 LEE\n005.133 MAR\n709 GOM\n158.1 CLE\n530.12 FEY\n920 FRA",
  isbn: "9780141036144\n9780262033848\n9780596517748\n9780132350884",
  custom: "LIB-000184\nLIB-000185\nLIB-000186\nLIB-000187\nLIB-000188\nLIB-000189",
};

const BAND_COLORS: Record<string, string> = {
  none: "",
  blue: "#1a3fd0",
  red: "#c82829",
  green: "#12875a",
  gold: "#e5a000",
  purple: "#7c3aed",
};

const SPINE_PRESETS: Record<string, {width: number; height: number; cols: number; font: number}> = {
  standard: {width: 38, height: 25, cols: 4, font: 13},
  tall: {width: 25, height: 45, cols: 5, font: 12},
  wide: {width: 50, height: 25, cols: 3, font: 14},
};

root.innerHTML = `
  <section class="standalone-tool">
    <header class="standalone-heading">
      <a href="/#tools">← All tools</a>
      <h1>${title}</h1>
      <p>Free, browser-based library tool. Your data stays on this device.</p>
    </header>
    <div class="standalone-workspace">
      <form id="form" class="standalone-settings">
        <label>${mode === "spine" ? "Call numbers (one per line)" : mode === "isbn" ? "ISBN-13 numbers (one per line)" : "Values to encode (one per line)"}
          <textarea id="values" rows="8" required placeholder="${mode === "spine" ? "823.914 ORW\n025.3 RAN" : mode === "isbn" ? "9780306406157\n9780140328721" : "LIB-000184\nLIB-000185"}">${SAMPLE_VALUES[mode] ?? SAMPLE_VALUES.custom}</textarea>
        </label>
        ${mode === "spine" ? `
          <label>Library name (optional)<input id="library" placeholder="e.g. Central Library"></label>
          <div class="field-grid">
            <label>Label preset<select id="spine-preset"><option value="standard" selected>Standard (38×25 mm)</option><option value="tall">Tall (25×45 mm)</option><option value="wide">Wide (50×25 mm)</option><option value="custom">Custom</option></select></label>
            <label>Collection band<select id="band-color"><option value="none">No color band</option><option value="blue" selected>Fiction (Blue)</option><option value="red">Reference (Red)</option><option value="green">Non-fiction (Green)</option><option value="gold">Children (Gold)</option><option value="purple">Biography (Purple)</option></select></label>
          </div>
          <div class="field-grid">
            <label>Width (mm)<input id="width" type="number" min="20" max="100" value="38"></label>
            <label>Height (mm)<input id="height" type="number" min="12" max="60" value="25"></label>
          </div>
          <div class="field-grid">
            <label>Columns<input id="columns" type="number" min="1" max="6" value="4"></label>
            <label>Text size (pt)<input id="font-size" type="number" min="6" max="24" step="1" value="13"></label>
          </div>
          <label class="check"><input id="split-lines" type="checkbox" checked> Stack spaces on separate lines</label>
          <label class="check"><input id="show-library" type="checkbox" checked> Show library name</label>
          <label class="check"><input id="show-border" type="checkbox" checked> Show cut borders</label>
        ` : mode === "isbn" ? `
          <p class="standalone-hint">ISBN-13 only. Hyphens and spaces are removed; check digits are validated before generating EAN-13 barcodes.</p>
          <label class="check"><input id="show-text" type="checkbox" checked> Show ISBN below barcode</label>
          <div class="field-grid">
            <label>Barcode height (mm)<input id="bar-height" type="number" min="8" max="60" value="22"></label>
            <label>Columns<input id="columns" type="number" min="1" max="5" value="2"></label>
          </div>
        ` : `
          <label>Barcode format<select id="format"><option>CODE128</option><option>CODE39</option><option>EAN13</option><option>EAN8</option><option>UPC</option><option>UPCE</option><option>ITF14</option><option>ITF</option><option>MSI</option><option>codabar</option><option>pharmacode</option></select></label>
          <div class="field-grid">
            <label>Bar colour<input id="bar" type="color" value="#111111"></label>
            <label>Background<input id="bg" type="color" value="#ffffff"></label>
          </div>
          <div class="field-grid">
            <label>Height (mm)<input id="bar-height" type="number" min="8" max="60" value="22"></label>
            <label>Module width<input id="bar-width" type="number" min="1" max="4" step="0.2" value="2"></label>
          </div>
          <label>Columns<input id="columns" type="number" min="1" max="5" value="3"></label>
          <label class="check"><input id="show-text" type="checkbox" checked> Show encoded value</label>
        `}
        <div class="actions">
          <button class="primary" type="button" id="print">Print / Save PDF</button>
          ${mode === "spine" ? `<button type="button" id="spine-png">Download first label PNG</button>` : ""}
          ${mode === "custom" ? `<div class="field-grid"><button type="button" id="svg">Sample SVG</button><button type="button" id="png">Sample PNG</button></div>` : ""}
        </div>
        <p id="status" role="status">Live preview updates automatically.</p>
      </form>
      <section class="preview-panel">
        <div class="preview-panel-head">
          <h2>Preview</h2>
          <span id="preview-meta" class="preview-meta"></span>
        </div>
        <div id="preview" class="preview">Generating preview…</div>
      </section>
    </div>
  </section>`;

const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
let ready = false;
let svgs: SVGSVGElement[] = [];
let timer = 0;

const lines = () => $<HTMLTextAreaElement>("values").value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);

const download = (blob: Blob, name: string) => {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
};

function renderPreview() {
  ready = false;
  svgs = [];
  const values = lines();
  if (!values.length || values.length > 500) {
    $("status").textContent = "Enter between 1 and 500 values.";
    $("preview-meta").textContent = "";
    return;
  }

  const cols = Math.max(1, Math.min(6, Number($<HTMLInputElement>("columns")?.value) || 2));
  const sheet = document.createElement("div");
  sheet.className = mode === "spine" ? "spine-sheet" : "barcode-sheet";
  sheet.style.setProperty("--cols", String(cols));

  const labelW = Math.max(20, Math.min(100, Number($<HTMLInputElement>("width")?.value) || 38));
  const labelH = Math.max(12, Math.min(60, Number($<HTMLInputElement>("height")?.value) || 25));
  const fontPt = clampLabelFontSize(Number($<HTMLInputElement>("font-size")?.value ?? 13));
  const splitLines = $<HTMLInputElement>("split-lines")?.checked ?? true;
  const bandKey = $<HTMLSelectElement>("band-color")?.value || "none";
  const bandHex = BAND_COLORS[bandKey] || "";
  const showBorder = $<HTMLInputElement>("show-border")?.checked ?? true;
  const showLib = $<HTMLInputElement>("show-library")?.checked ?? true;
  const libName = $<HTMLInputElement>("library")?.value.trim() || "";

  try {
    for (const raw of values) {
      const item = document.createElement("div");
      if (mode === "spine") {
        item.className = "spine-label" + (showBorder ? "" : " no-border") + (bandHex ? " has-band" : "");
        item.style.width = labelW + "mm";
        item.style.height = labelH + "mm";
        if (bandHex) {
          const band = document.createElement("div");
          band.className = "spine-band";
          band.style.backgroundColor = bandHex;
          item.append(band);
        }
        const body = document.createElement("div");
        body.className = "spine-body";
        if (showLib && libName) {
          const n = document.createElement("small");
          n.textContent = libName;
          body.append(n);
        }
        const parts = splitLines ? raw.split(/\s+/).filter(Boolean) : [raw];
        parts.forEach((part, idx) => {
          const line = document.createElement(idx === 0 ? "strong" : "span");
          line.textContent = part;
          line.style.fontSize = (idx === 0 ? fontPt : Math.max(7, Math.round(fontPt * 0.88))) + "pt";
          body.append(line);
        });
        item.append(body);
      } else {
        item.className = "barcode-item";
        const value = mode === "isbn" ? raw.replace(/[-\s]/g, "") : raw;
        const format = mode === "isbn" ? "EAN13" : $<HTMLSelectElement>("format")?.value || "CODE128";
        if (mode === "isbn") {
          if (!/^97[89]\d{10}$/.test(value) || [...value.slice(0, 12)].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0) % 10 !== (10 - Number(value[12])) % 10) {
            throw Error("Invalid ISBN-13: " + raw);
          }
        }
        if (mode === "custom" && format === "CODE39" && !/^[0-9A-Z. $/+%-]+$/i.test(raw)) {
          throw Error("Code 39 cannot encode: " + raw);
        }
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        JsBarcode(svg, value, {
          format,
          width: Math.max(1, Math.min(4, Number($<HTMLInputElement>("bar-width")?.value) || 2)),
          height: Math.max(8, Math.min(60, Number($<HTMLInputElement>("bar-height")?.value) || 22)) * 3.7795,
          displayValue: $<HTMLInputElement>("show-text")?.checked ?? true,
          margin: 4,
          lineColor: $<HTMLInputElement>("bar")?.value || "#111111",
          background: $<HTMLInputElement>("bg")?.value || "#ffffff",
        });
        item.append(svg);
        svgs.push(svg);
      }
      sheet.append(item);
    }
  } catch (err) {
    $("status").textContent = err instanceof Error ? err.message : "Invalid input or barcode format.";
    return;
  }

  $("preview").replaceChildren(sheet);
  $("status").textContent = `${values.length} ${mode === "spine" ? "labels" : "barcodes"} ready.`;
  $("preview-meta").textContent = mode === "spine" ? `${values.length} labels · ${labelW}×${labelH} mm · ${cols} cols` : `${values.length} items · ${cols} cols`;
  ready = true;
}

const schedule = () => {
  clearTimeout(timer);
  timer = window.setTimeout(renderPreview, 100);
};

$("form").addEventListener("submit", e => {
  e.preventDefault();
  renderPreview();
});

$("form").addEventListener("input", e => {
  const target = e.target as HTMLElement;
  if (mode === "spine" && ["width", "height", "columns", "font-size"].includes(target.id)) {
    $<HTMLSelectElement>("spine-preset").value = "custom";
  }
  schedule();
});

$("form").addEventListener("change", e => {
  const target = e.target as HTMLElement;
  if (target.id === "spine-preset") {
    const preset = SPINE_PRESETS[$<HTMLSelectElement>("spine-preset").value];
    if (preset) {
      $<HTMLInputElement>("width").value = String(preset.width);
      $<HTMLInputElement>("height").value = String(preset.height);
      $<HTMLInputElement>("columns").value = String(preset.cols);
      $<HTMLInputElement>("font-size").value = String(preset.font);
    }
  }
  schedule();
});

$("print").addEventListener("click", () => {
  if (!ready) {
    $("status").textContent = "Fix any errors before printing.";
    return;
  }
  window.print();
});

$("spine-png")?.addEventListener("click", () => {
  if (!ready) return;
  const firstValues = lines()[0]?.split(/\s+/).filter(Boolean) ?? [];
  if (!firstValues.length) return;
  const labelW = Math.max(20, Math.min(100, Number($<HTMLInputElement>("width").value) || 38));
  const labelH = Math.max(12, Math.min(60, Number($<HTMLInputElement>("height").value) || 25));
  const bandHex = BAND_COLORS[$<HTMLSelectElement>("band-color").value] || "";
  const libName = $<HTMLInputElement>("show-library").checked ? $<HTMLInputElement>("library").value.trim() : "";
  const fontPt = clampLabelFontSize(Number($<HTMLInputElement>("font-size").value ?? 13));
  const scale = 8;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(labelW * scale);
  canvas.height = Math.round(labelH * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (bandHex) {
    ctx.fillStyle = bandHex;
    ctx.fillRect(0, 0, canvas.width, Math.round(canvas.height * 0.16));
  }
  ctx.strokeStyle = "#0c1535";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  ctx.fillStyle = "#0c1535";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const allLines = libName ? [libName, ...firstValues] : firstValues;
  const startY = bandHex ? canvas.height * 0.56 : canvas.height * 0.5;
  const lineH = fontPt * 2.2;
  const topY = startY - ((allLines.length - 1) * lineH) / 2;
  allLines.forEach((text, i) => {
    const isLib = Boolean(libName) && i === 0;
    const isMain = (!libName && i === 0) || (Boolean(libName) && i === 1);
    ctx.font = `${isMain ? "800" : "600"} ${Math.round((isLib ? fontPt * 0.7 : fontPt) * 2)}px Archivo, Arial, sans-serif`;
    ctx.fillText(text, canvas.width / 2, topY + i * lineH, canvas.width - 24);
  });
  canvas.toBlob(blob => {
    if (blob) download(blob, `spine-label-${firstValues.join("-")}.png`);
  });
  $("status").textContent = "Downloaded first spine label as PNG.";
});

$("svg")?.addEventListener("click", () => {
  if (!ready || !svgs.length) return;
  download(new Blob([new XMLSerializer().serializeToString(svgs[0])], {type: "image/svg+xml"}), "barcode.svg");
});

$("png")?.addEventListener("click", () => {
  if (!ready || !svgs.length) return;
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svgs[0])], {type: "image/svg+xml"}));
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth * 2;
    c.height = img.naturalHeight * 2;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => {
        if (b) download(b, "barcode.png");
        URL.revokeObjectURL(url);
      });
    }
  };
  img.src = url;
});

renderPreview();
