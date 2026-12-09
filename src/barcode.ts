import JsBarcode from "jsbarcode";

const PRESETS: Record<string, {columns: number; height: number; width: number; gapX: number; gapY: number}> = {
  "a4-3x10": {columns: 3, height: 18, width: 1.6, gapX: 8, gapY: 6},
  "a4-2x7": {columns: 2, height: 24, width: 2.0, gapX: 10, gapY: 10},
  "a4-4x12": {columns: 4, height: 14, width: 1.4, gapX: 5, gapY: 5},
  "thermal": {columns: 1, height: 22, width: 2.0, gapX: 0, gapY: 4},
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountContinuousBarcode(container: HTMLElement, onClose: () => void) {
  container.innerHTML = `
    <div class="barcode-tool-shell">
      <div class="barcode-tool-heading">
        <button class="barcode-back" type="button" id="barcode-back">← Back to all tools</button>
        <h1>Continuous barcode generator</h1>
        <p>Create a numbered sequence of scannable barcodes, ready to print or export for your library collection.</p>
      </div>
      <div class="barcode-workspace">
        <form class="barcode-settings" id="barcode-form">
          <h2>Sequence</h2>
          <div class="barcode-two">
            <label>Starting number<input id="barcode-start" type="text" value="000001" inputmode="numeric" required></label>
            <label>Ending number<input id="barcode-end" type="text" value="000030" inputmode="numeric" required></label>
          </div>
          <p class="barcode-hint">Keep the same digit count to preserve leading zeros (up to 500 per sheet).</p>
          <label>Text above barcode (optional)<input id="barcode-heading" type="text" maxlength="60" placeholder="e.g. Central Library"></label>
          <label>Barcode prefix (optional)<input id="barcode-prefix" type="text" maxlength="20" placeholder="e.g. LIB-"></label>
          <div class="barcode-two">
            <label>Barcode format<select id="barcode-format"><option value="CODE128">Code 128 (recommended)</option><option value="CODE39">Code 39</option></select></label>
            <label>Sheet preset<select id="barcode-preset"><option value="a4-3x10" selected>A4 3×10 standard</option><option value="a4-2x7">A4 2×7 large</option><option value="a4-4x12">A4 4-col compact</option><option value="thermal">1-col thermal roll</option><option value="custom">Custom</option></select></label>
          </div>
          <h2>Print layout</h2>
          <div class="barcode-two">
            <label>Columns<select id="barcode-columns"><option>1</option><option>2</option><option selected>3</option><option>4</option><option>5</option></select></label>
            <label>Barcode height (mm)<input id="barcode-height" type="number" min="8" max="60" value="18"></label>
          </div>
          <div class="barcode-two">
            <label>Module width<input id="barcode-width" type="number" min="1" max="4" step="0.2" value="1.6"></label>
            <label>Horizontal gap (mm)<input id="barcode-gap-x" type="number" min="0" max="30" value="8"></label>
          </div>
          <div class="barcode-two">
            <label>Vertical gap (mm)<input id="barcode-gap-y" type="number" min="0" max="30" value="6"></label>
            <label class="barcode-check" style="margin:26px 0 0!important"><input id="barcode-cutlines" type="checkbox" checked> Cut guides</label>
          </div>
          <label class="barcode-check"><input id="barcode-text" type="checkbox" checked> Show number below barcode</label>
          <div class="barcode-actions">
            <button class="barcode-primary" type="button" id="barcode-print">Print or save as PDF</button>
            <div class="barcode-export-row">
              <button class="barcode-secondary" type="button" id="barcode-dl-png">Sample PNG</button>
              <button class="barcode-secondary" type="button" id="barcode-dl-svg">Sample SVG</button>
              <button class="barcode-secondary" type="button" id="barcode-dl-csv">Export CSV</button>
            </div>
          </div>
          <p class="barcode-message" id="barcode-message" role="status">Live preview updates automatically.</p>
        </form>
        <section class="barcode-preview-panel">
          <div class="barcode-preview-top">
            <div><h2>Print preview</h2><p id="barcode-summary">A4 portrait</p></div>
            <div class="barcode-preview-controls">
              <button type="button" class="barcode-zoom-btn" id="barcode-zoom" aria-pressed="false">Fit width</button>
              <span class="barcode-live">Stays in your browser</span>
            </div>
          </div>
          <div class="barcode-paper-wrap"><div class="barcode-paper is-fit" id="barcode-paper"><div class="barcode-empty">Generating preview…</div></div></div>
          <p class="barcode-footnote">Print on A4 paper at 100% scale (no fit-to-page). Test one label with your scanner before printing a full batch.</p>
        </section>
      </div>
    </div>`;

  const byId = <T extends HTMLElement>(id: string) => container.querySelector<T>("#" + id)!;
  const form = byId<HTMLFormElement>("barcode-form");
  const paper = byId<HTMLDivElement>("barcode-paper");
  const message = byId<HTMLParagraphElement>("barcode-message");
  const presetEl = byId<HTMLSelectElement>("barcode-preset");
  const zoomBtn = byId<HTMLButtonElement>("barcode-zoom");

  let generatedValues: string[] = [];
  let firstSvg: SVGSVGElement | null = null;
  let timer = 0;

  byId<HTMLButtonElement>("barcode-back").addEventListener("click", onClose);

  zoomBtn.addEventListener("click", () => {
    const isFit = paper.classList.toggle("is-fit");
    zoomBtn.textContent = isFit ? "Fit width" : "100% scale";
    zoomBtn.setAttribute("aria-pressed", String(!isFit));
  });

  presetEl.addEventListener("change", () => {
    const preset = PRESETS[presetEl.value];
    if (!preset) return;
    byId<HTMLSelectElement>("barcode-columns").value = String(preset.columns);
    byId<HTMLInputElement>("barcode-height").value = String(preset.height);
    byId<HTMLInputElement>("barcode-width").value = String(preset.width);
    byId<HTMLInputElement>("barcode-gap-x").value = String(preset.gapX);
    byId<HTMLInputElement>("barcode-gap-y").value = String(preset.gapY);
    renderSheet();
  });

  function renderSheet() {
    generatedValues = [];
    firstSvg = null;

    const startText = byId<HTMLInputElement>("barcode-start").value.trim();
    const endText = byId<HTMLInputElement>("barcode-end").value.trim();
    const start = Number(startText), end = Number(endText);
    const format = byId<HTMLSelectElement>("barcode-format").value;
    const prefix = byId<HTMLInputElement>("barcode-prefix").value.trim();
    const heading = byId<HTMLInputElement>("barcode-heading").value.trim();

    if (!/^\d+$/.test(startText) || !/^\d+$/.test(endText) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
      message.textContent = "Use whole numbers only for the starting and ending values.";
      return;
    }
    if (start > end) {
      message.textContent = "The ending number must be greater than or equal to the starting number.";
      return;
    }
    const total = end - start + 1;
    if (total > 500) {
      message.textContent = "For a smooth preview, generate up to 500 barcodes at a time.";
      return;
    }
    if (startText.length !== endText.length) {
      message.textContent = "Use the same number of digits in both fields to preserve leading zeros.";
      return;
    }
    if (format === "CODE39" && !/^[0-9A-Z. $/+%-]*$/.test(prefix.toUpperCase())) {
      message.textContent = "This prefix contains characters that Code 39 cannot encode.";
      return;
    }

    const values = Array.from({length: total}, (_, i) =>
      (format === "CODE39" ? prefix.toUpperCase() : prefix) + String(start + i).padStart(startText.length, "0")
    );
    const columns = Number(byId<HTMLSelectElement>("barcode-columns").value);
    const height = Number(byId<HTMLInputElement>("barcode-height").value);
    const width = Number(byId<HTMLInputElement>("barcode-width").value);
    const gapX = Number(byId<HTMLInputElement>("barcode-gap-x").value);
    const gapY = Number(byId<HTMLInputElement>("barcode-gap-y").value);

    if (![height, width, gapX, gapY].every(Number.isFinite) || height < 8 || height > 60 || width < 1 || width > 4 || gapX < 0 || gapY < 0) {
      message.textContent = "Check the print dimensions. Use positive numbers within allowed ranges.";
      return;
    }

    const showText = byId<HTMLInputElement>("barcode-text").checked;
    const cutLines = byId<HTMLInputElement>("barcode-cutlines").checked;

    const sheet = document.createElement("div");
    sheet.className = "barcode-sheet" + (cutLines ? " has-cutlines" : "");
    sheet.style.setProperty("--barcode-columns", String(columns));
    const rows = Math.ceil(total / columns);
    if (total <= 30) {
      sheet.classList.add("barcode-sheet-spread");
      sheet.style.setProperty("--barcode-rows", String(rows));
    }
    sheet.style.setProperty("--barcode-gap-x", gapX + "mm");
    sheet.style.setProperty("--barcode-gap-y", gapY + "mm");

    for (const value of values) {
      const item = document.createElement("div");
      item.className = "barcode-item";
      if (heading) {
        const label = document.createElement("div");
        label.className = "barcode-item-heading";
        label.textContent = heading;
        item.append(label);
      }
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      item.append(svg);
      try {
        JsBarcode(svg, value, {
          format,
          width,
          height: height * 3.7795,
          displayValue: showText,
          font: "Arial",
          fontSize: 12,
          textMargin: 3,
          margin: 2,
          lineColor: "#111111",
          background: "#ffffff",
        });
      } catch {
        message.textContent = "A barcode could not be generated. Check the selected format and values.";
        return;
      }
      if (!firstSvg) firstSvg = svg;
      sheet.append(item);
    }

    paper.replaceChildren(sheet);
    if (heading) {
      const headings = sheet.querySelectorAll<HTMLElement>(".barcode-item-heading");
      const sample = headings[0];
      if (sample) {
        let sizePt = columns >= 5 ? 8.5 : columns === 4 ? 9.5 : 10;
        if (heading.length > 20) sizePt = Math.max(6, sizePt - (heading.length - 20) * 0.12);
        const applySize = (pt: number) => headings.forEach(el => { el.style.fontSize = pt.toFixed(1) + "pt"; });
        applySize(sizePt);
        while (sizePt > 5.5 && (sample.scrollHeight > sample.clientHeight + 1 || sample.scrollWidth > sample.clientWidth + 1)) {
          sizePt -= 0.5;
          applySize(sizePt);
        }
      }
    }
    generatedValues = values;
    byId<HTMLParagraphElement>("barcode-summary").textContent = `${total} barcodes · ${columns} cols · ${values[0]} to ${values[values.length - 1]}`;
    message.textContent = `${total} barcodes ready (${values[0]} → ${values[values.length - 1]}).`;
  }

  const scheduleRender = () => {
    clearTimeout(timer);
    timer = window.setTimeout(renderSheet, 100);
  };

  form.addEventListener("submit", event => {
    event.preventDefault();
    renderSheet();
  });
  form.addEventListener("input", event => {
    const target = event.target as HTMLElement;
    if (["barcode-columns", "barcode-height", "barcode-width", "barcode-gap-x", "barcode-gap-y"].includes(target.id)) {
      presetEl.value = "custom";
    }
    scheduleRender();
  });
  form.addEventListener("change", scheduleRender);

  byId<HTMLButtonElement>("barcode-print").addEventListener("click", () => {
    if (!generatedValues.length) {
      message.textContent = "Fix any input errors before printing.";
      return;
    }
    window.print();
  });

  byId<HTMLButtonElement>("barcode-dl-svg").addEventListener("click", () => {
    if (!firstSvg || !generatedValues.length) {
      message.textContent = "Generate valid barcodes first.";
      return;
    }
    const xml = new XMLSerializer().serializeToString(firstSvg);
    downloadBlob(new Blob([xml], {type: "image/svg+xml;charset=utf-8"}), `barcode-${generatedValues[0]}.svg`);
    message.textContent = `Downloaded sample SVG (${generatedValues[0]}).`;
  });

  byId<HTMLButtonElement>("barcode-dl-png").addEventListener("click", () => {
    if (!firstSvg || !generatedValues.length) {
      message.textContent = "Generate valid barcodes first.";
      return;
    }
    const xml = new XMLSerializer().serializeToString(firstSvg);
    const svgUrl = URL.createObjectURL(new Blob([xml], {type: "image/svg+xml;charset=utf-8"}));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(200, img.naturalWidth * 2);
      canvas.height = Math.max(80, img.naturalHeight * 2);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          if (blob) downloadBlob(blob, `barcode-${generatedValues[0]}.png`);
          URL.revokeObjectURL(svgUrl);
        });
      } else {
        URL.revokeObjectURL(svgUrl);
      }
    };
    img.src = svgUrl;
    message.textContent = `Downloaded sample PNG (${generatedValues[0]}).`;
  });

  byId<HTMLButtonElement>("barcode-dl-csv").addEventListener("click", () => {
    if (!generatedValues.length) {
      message.textContent = "Generate valid barcodes first.";
      return;
    }
    const csv = "Barcode\r\n" + generatedValues.map(v => `"${v.replace(/"/g, '""')}"`).join("\r\n");
    downloadBlob(new Blob([csv], {type: "text/csv;charset=utf-8"}), `barcodes-${generatedValues[0]}-to-${generatedValues[generatedValues.length - 1]}.csv`);
    message.textContent = `Exported ${generatedValues.length} barcode values as CSV.`;
  });

  // Render immediately on mount so the user sees a working sheet right away
  renderSheet();
}
