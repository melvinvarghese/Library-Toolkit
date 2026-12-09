import "../styles.css";
import "./batch2.css";
import "./data-tools.css";
import {esc} from "./html";
import {parseCsv} from "./batch2-utils.mjs";
import {cleanCsvTable,formatCsvTable,formatTextLines,mapCsvColumns,serializeCsv} from "./data-tools-utils.mjs";

type Table={headers:string[];rows:string[][]};
type CaseMode="none"|"upper"|"lower"|"title";
type SortMode="none"|"ascending"|"descending";
const appRoot=document.querySelector<HTMLElement>("#tool-app");
if(!appRoot)throw new Error("Tool page container was not found.");
const root:HTMLElement=appRoot;
const kind=root.dataset.tool||"csv-viewer";
const config:Record<string,{title:string;intro:string}>={
  "csv-viewer":{title:"CSV Viewer",intro:"Open a CSV, search its rows, and check the headings before using the data."},
  "csv-mapper":{title:"CSV Column Mapper",intro:"Choose source columns, rename them, and arrange them in a consistent output order."},
  "csv-cleaner":{title:"CSV Cleaner",intro:"Trim extra spaces, remove blank rows, and optionally remove exact duplicate records."},
  "csv-formatter":{title:"CSV Column Formatter",intro:"Choose column order and apply a consistent text case before downloading."},
  "text-formatter":{title:"Bulk Text Formatter",intro:"Clean, sort, deduplicate, and change the case of one value per line."},
};
const {title,intro}=config[kind]||config["csv-viewer"];
const isText=kind==="text-formatter";
const SAMPLE_MESSY_CSV=`Accession , Title , Author , ISBN
000184,  Introduction to   Library Science , Riya Nair , 9780141036144
 , , , 
000185 , Cataloging & Classification  , A. Ranganathan , 9780262033848
000184,  Introduction to   Library Science , Riya Nair , 9780141036144
000186 ,   Digital Archives Handbook , Meera Thomas , 9780596517748
   ,   ,   ,   
000187 , Library Management   Systems , David Joseph , 9780132350884`;
root.innerHTML=`<section class="batch-tool data-tool"><header class="batch-tool-heading"><p class="batch-eyebrow">Library Toolkit</p><h1>${title}</h1><p>${intro}</p></header><div class="batch-layout"><form class="batch-panel batch-input-panel" id="data-form"><p class="batch-intro">Files are processed in this browser and are not uploaded.</p>${isText?'<label class="batch-field">Text, one value per line<textarea id="text-input" rows="12" placeholder="000184&#10;000185"></textarea></label><div class="batch-field-grid"><label class="batch-field">Text case<select id="case-mode"><option value="none">Keep as entered</option><option value="upper">UPPERCASE</option><option value="lower">lowercase</option><option value="title">Title Case</option></select></label><label class="batch-field">Sort order<select id="sort-mode"><option value="none">Keep current order</option><option value="ascending">A to Z / 0 to 9</option><option value="descending">Z to A / 9 to 0</option></select></label></div><label class="batch-check"><input id="unique-lines" type="checkbox"> Remove duplicate lines</label>':'<label class="batch-field">Choose a CSV file (up to 5 MB)<input id="csv-file" type="file" accept=".csv,text/csv"></label><label class="batch-field">Or paste CSV data<textarea id="csv-input" rows="8" spellcheck="false" placeholder="Accession,Title,Author&#10;000184,Library systems,Riya Nair">'+(kind==="csv-cleaner"?SAMPLE_MESSY_CSV:"")+'</textarea></label><div id="csv-options"></div>'}<p class="batch-status" id="data-status" role="status" aria-live="polite">Add data to begin.</p><div class="batch-actions"><button class="batch-primary" type="submit">${kind==="csv-viewer"?"Show preview":"Preview changes"}</button>${kind==="csv-viewer"?"":`<div class="batch-field-grid"><button class="batch-secondary" id="csv-download" type="button">Download ${isText?"text":"CSV"}</button><button class="batch-secondary" id="csv-copy" type="button">Copy ${isText?"text":"CSV"}</button></div>`}${kind==="csv-cleaner"?'<button class="batch-secondary" id="load-sample-csv" type="button">Reset sample messy CSV</button>':""}</div></form><section class="batch-panel batch-preview-panel" aria-labelledby="data-preview-title"><div class="batch-preview-heading"><div><h2 id="data-preview-title">${kind==="csv-viewer"?"Table preview":"Output preview"}</h2><p id="data-summary">No data loaded yet.</p></div><span class="batch-local-note">Processed locally</span></div><div id="clean-stats" class="clean-stats" hidden></div><label class="batch-field" id="search-field" ${kind==="csv-viewer"?"":"hidden"}>Search rows<input id="row-search" type="search" placeholder="Search visible values"></label><div id="data-preview" class="data-table-preview"><p class="batch-empty">Your preview will appear here.</p></div></section></div></section>`;
const $=<T extends HTMLElement>(id:string)=>root.querySelector<T>("#"+id)!;
const status=$<HTMLParagraphElement>("data-status"),preview=$<HTMLDivElement>("data-preview"),summary=$<HTMLParagraphElement>("data-summary");
let table:Table|null=null,output:Table|null=null,ready=false;
const setStatus=(value:string)=>status.textContent=value;
const haystacks=new WeakMap<Table,string[]>();
const searchText=(data:Table)=>{let cached=haystacks.get(data);if(!cached){cached=data.rows.map(row=>row.join(" ").toLocaleLowerCase());haystacks.set(data,cached);}return cached;};
function renderTable(data:Table,filter=""){
  const q=filter.toLocaleLowerCase();const text=q?searchText(data):[];const rows:string[][]=[];
  for(let i=0;i<data.rows.length&&rows.length<200;i++)if(!q||text[i].includes(q))rows.push(data.rows[i]);
  const head=data.headers.map(value=>`<th scope="col">${esc(value)}</th>`).join("");
  const body=rows.map(row=>`<tr>${data.headers.map((_,i)=>`<td>${esc(row[i]??"")}</td>`).join("")}</tr>`).join("");
  preview.innerHTML=`<div class="data-table-scroll"><table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body||`<tr><td colspan="${Math.max(1,data.headers.length)}">No matching rows.</td></tr>`}</tbody></table></div>`;
  summary.textContent=`${data.headers.length} columns · ${data.rows.length} records${data.rows.length>200?" · showing first 200":""}${filter?` · ${rows.length} shown`:""}`;
}
function fillOptions(){
  if(!table||isText)return;const box=$<HTMLDivElement>("csv-options");
  if(kind==="csv-mapper")box.innerHTML=`<p class="batch-field-label">Output columns</p>${table.headers.map((h,i)=>`<div class="batch-field-grid mapping-row"><label class="batch-field">Source column<select data-source="${i}">${table!.headers.map((x,j)=>`<option value="${j}" ${i===j?"selected":""}>${esc(x||`Column ${j+1}`)}</option>`).join("")}</select></label><label class="batch-field">New column name<input data-target="${i}" value="${esc(h)}" maxlength="100" required></label></div>`).join("")}`;
  else if(kind==="csv-cleaner")box.innerHTML=`<label class="batch-check"><input id="trim-cells" type="checkbox" checked> Trim outer spaces</label><label class="batch-check"><input id="collapse-spaces" type="checkbox" checked> Collapse repeated internal spaces</label><label class="batch-check"><input id="remove-blanks" type="checkbox" checked> Remove blank rows</label><label class="batch-check"><input id="remove-duplicates" type="checkbox" checked> Remove duplicate rows</label><label class="batch-field">Deduplicate by<select id="dedupe-column"><option value="-1">Entire row (exact match)</option>${table.headers.map((h,i)=>`<option value="${i}">Column: ${esc(h||`Column ${i+1}`)}</option>`).join("")}</select></label>`;
  else if(kind==="csv-formatter")box.innerHTML=`<label class="batch-field">Text case<select id="case-mode"><option value="none">Keep as entered</option><option value="upper">UPPERCASE</option><option value="lower">lowercase</option><option value="title">Title Case</option></select></label><p class="batch-hint">Rename columns, then use the arrows to change output order.</p><div class="batch-field-grid"><label class="batch-field">Add column<select id="column-order">${table.headers.map((_,i)=>`<option value="${i}">${i+1} — ${esc(table!.headers[i]||`Column ${i+1}`)}</option>`).join("")}</select></label><button type="button" class="batch-secondary" id="add-column">Add column</button></div>${table.headers.map((header,i)=>`<label class="batch-field">Output name for ${esc(header||`Column ${i+1}`)}<input data-rename="${i}" value="${esc(header)}" maxlength="100"></label>`).join("")}<ol id="chosen-columns">${table.headers.map((header,i)=>`<li data-index="${i}"><span>${esc(header||`Column ${i+1}`)}</span> <button type="button" data-move="up" aria-label="Move ${esc(header)} up">↑</button> <button type="button" data-move="down" aria-label="Move ${esc(header)} down">↓</button> <button type="button" aria-label="Remove column ${i+1}" data-remove="${i}">Remove</button></li>`).join("")}</ol>`;
}
function readCsv():Table{
  const raw=$<HTMLTextAreaElement>("csv-input").value;
  if(!table)table=parseCsv(raw);
  if(!table||!table.headers.length)throw new Error("Add a CSV header row and at least one record.");
  if(table.rows.length>5000)throw new Error("This preview supports up to 5,000 rows at a time.");
  return table;
}
function process(){
  ready=false;
  try{
    if(isText){const result=formatTextLines($<HTMLTextAreaElement>("text-input").value,{unique:$<HTMLInputElement>("unique-lines").checked,sort:$<HTMLSelectElement>("sort-mode").value as SortMode,caseMode:$<HTMLSelectElement>("case-mode").value as CaseMode});preview.innerHTML=`<pre class="data-text-output">${esc(result)}</pre>`;output={headers:["Value"],rows:result?result.split("\n").map(line=>[line]):[]};summary.textContent=`${output.rows.length} lines`;ready=true;setStatus("Text preview is ready.");return;}
    const source=readCsv();let result:Table;
    const statsEl=$<HTMLDivElement>("clean-stats");statsEl.hidden=true;
    if(kind==="csv-viewer"){result=source;}
    else if(kind==="csv-cleaner"){
      const trim=$<HTMLInputElement>("trim-cells")?.checked??true;
      const collapseSpaces=$<HTMLInputElement>("collapse-spaces")?.checked??false;
      const cleaned=cleanCsvTable(source,{
        trim,
        collapseSpaces,
        removeBlankRows:$<HTMLInputElement>("remove-blanks")?.checked??true,
        removeDuplicates:$<HTMLInputElement>("remove-duplicates")?.checked??false,
        dedupeColumn:Number($<HTMLSelectElement>("dedupe-column")?.value??-1),
      });
      let cleanedCells=0;
      const countCell=(v:string)=>{let n=v;if(trim)n=n.trim();if(collapseSpaces)n=n.replace(/[ \t]{2,}/g," ");if(n!==v)cleanedCells+=1;};
      source.headers.forEach(countCell);
      source.rows.forEach(r=>r.forEach(countCell));
      result=cleaned;
      statsEl.innerHTML=`<span class="clean-stat">${source.rows.length} → ${cleaned.rows.length} rows</span><span class="clean-stat">${cleanedCells} cells cleaned</span><span class="clean-stat">${cleaned.removedBlankRows} blank rows removed</span><span class="clean-stat">${cleaned.removedDuplicateRows} duplicates removed</span>`;
      statsEl.hidden=false;
    }
    else if(kind==="csv-mapper"){const rows=[...root.querySelectorAll<HTMLSelectElement>("[data-source]")],targets=[...root.querySelectorAll<HTMLInputElement>("[data-target]")];result=mapCsvColumns(source,rows.map((select,i)=>({source:source.headers[Number(select.value)],target:targets[i].value})));}
    else {const chosen=[...root.querySelectorAll<HTMLElement>("#chosen-columns li")].map(item=>Number(item.dataset.index));result=formatCsvTable(source,{order:chosen,caseMode:$<HTMLSelectElement>("#case-mode").value as CaseMode});const renamed=new Map([...root.querySelectorAll<HTMLInputElement>("[data-rename]")].map(input=>[Number(input.dataset.rename),input.value.trim()]));result.headers=chosen.map((index,i)=>renamed.has(index)?renamed.get(index)!:result.headers[i]);if(result.headers.some(header=>!header))throw new Error("Output column names cannot be blank.");if(new Set(result.headers.map(header=>header.toLocaleLowerCase())).size!==result.headers.length)throw new Error("Output column names must be unique.");}
    output=result;renderTable(result);ready=true;setStatus(kind==="csv-viewer"?"CSV preview is ready.":"Review the output, then download the cleaned CSV.");
  }catch(error){preview.innerHTML=`<p class="batch-error">${esc(error instanceof Error?error.message:"Check the data and try again.")}</p>`;summary.textContent="Preview needs attention.";setStatus("Check the data and options.");}
}
root.querySelector<HTMLFormElement>("#data-form")!.addEventListener("submit",event=>{event.preventDefault();if(!isText){table=null;}process();});
if(!isText){const area=$<HTMLTextAreaElement>("csv-input");area.addEventListener("input",()=>{table=null;output=null;ready=false;try{table=parseCsv(area.value);if(table.rows.length>5000)throw new Error("This preview supports up to 5,000 rows at a time.");fillOptions();setStatus(`${table.rows.length} CSV records loaded.`);}catch(error){setStatus(error instanceof Error?error.message:"Check the CSV data.");}});$<HTMLInputElement>("csv-file").addEventListener("change",async event=>{const file=(event.currentTarget as HTMLInputElement).files?.[0];if(!file)return;output=null;ready=false;if(file.size>5*1024*1024){setStatus("Choose a CSV file smaller than 5 MB.");return;}try{area.value=await file.text();table=parseCsv(area.value);if(table.rows.length>5000)throw new Error("This preview supports up to 5,000 rows at a time.");fillOptions();setStatus(`${table.rows.length} CSV records loaded.`);}catch(error){table=null;setStatus(error instanceof Error?error.message:"The CSV could not be read.");}});}
root.querySelector<HTMLDivElement>("#csv-options")?.addEventListener("click",event=>{const target=event.target;if(!(target instanceof HTMLElement))return;const list=$<HTMLOListElement>("chosen-columns");if(target.id==="add-column"){const index=Number($<HTMLSelectElement>("column-order").value);if([...list.children].some(item=>(item as HTMLElement).dataset.index===String(index)))return;const item=document.createElement("li");item.dataset.index=String(index);const name=root.querySelector<HTMLInputElement>(`[data-rename="${index}"]`)?.value.trim()||table?.headers[index]||`Column ${index+1}`;const label=document.createElement("span");label.textContent=name;item.append(label);for(const [direction,glyph] of [["up","↑"],["down","↓"]]){const button=document.createElement("button");button.type="button";button.dataset.move=direction;button.textContent=glyph;button.setAttribute("aria-label",`Move ${name} ${direction}`);item.append(" ",button);}const remove=document.createElement("button");remove.type="button";remove.dataset.remove=String(index);remove.textContent="Remove";item.append(" ",remove);list.append(item);return;}if(target.dataset.remove!==undefined){target.closest("li")?.remove();return;}if(target.dataset.move){const item=target.closest("li");if(!item)return;if(target.dataset.move==="up"&&item.previousElementSibling)list.insertBefore(item,item.previousElementSibling);if(target.dataset.move==="down"&&item.nextElementSibling)list.insertBefore(item.nextElementSibling,item);}});
if(kind==="csv-viewer"){let searchTimer=0;$<HTMLInputElement>("row-search").addEventListener("input",event=>{const value=(event.currentTarget as HTMLInputElement).value;clearTimeout(searchTimer);searchTimer=window.setTimeout(()=>{if(table)renderTable(table,value);},150);});}
root.querySelector<HTMLButtonElement>("#csv-download")?.addEventListener("click",()=>{if(!ready||!output){setStatus("Create a valid preview before downloading.");return;}const text=isText?output.rows.map(row=>row[0]).join("\r\n"):serializeCsv(output.headers,output.rows);const url=URL.createObjectURL(new Blob([text],{type:isText?"text/plain;charset=utf-8":"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download=kind==="text-formatter"?"formatted-list.txt":"library-toolkit-output.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
root.querySelector<HTMLButtonElement>("#csv-copy")?.addEventListener("click",async()=>{if(!ready||!output){setStatus("Create a valid preview before copying.");return;}const text=isText?output.rows.map(row=>row[0]).join("\r\n"):serializeCsv(output.headers,output.rows);try{await navigator.clipboard.writeText(text);setStatus("Copied output to clipboard.");}catch{setStatus("Clipboard access was blocked; use Download instead.");}});
if(kind==="csv-cleaner"){
  root.querySelector<HTMLDivElement>("#csv-options")?.addEventListener("change",()=>process());
  root.querySelector<HTMLButtonElement>("#load-sample-csv")?.addEventListener("click",()=>{
    const area=$<HTMLTextAreaElement>("csv-input");
    area.value=SAMPLE_MESSY_CSV;
    table=parseCsv(area.value);
    fillOptions();
    process();
  });
  table=parseCsv($<HTMLTextAreaElement>("csv-input").value);
  fillOptions();
  process();
}
