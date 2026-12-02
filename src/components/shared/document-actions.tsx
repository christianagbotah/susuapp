'use client';

import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type DocumentRow = readonly [string, string | number | null | undefined];
const sampleNotice = 'SAMPLE / QA COPY — Not proof of payment, filing or settlement.';
const evidenceNotice = 'RECORDED EVIDENCE COPY — Not certified, approved or proof of settlement.';
const text = (value: DocumentRow[1]) => value == null ? '—' : String(value);

// Explicit fields only: no dashboard scraping, external calls or financial mutations.
function printable(title: string, rows: readonly DocumentRow[], notice:string) {
  const node = document.createElement('section');
  node.className = 'isusu-print-document';
  const add = (tag: string, value: string, parent = node as HTMLElement) => {
    const child = document.createElement(tag); child.textContent = value; parent.appendChild(child); return child;
  };
  add('h1', 'iSusuPro'); add('h2', title); add('p', notice);
  const table = document.createElement('table'); node.appendChild(table);
  for (const [label, value] of rows) { const tr = document.createElement('tr'); table.appendChild(tr); add('th', label, tr); add('td', text(value), tr); }
  return node;
}

// Draw Unicode text with the browser's own font (including the Ghana cedi symbol),
// then embed paginated, high-resolution pages in a local PDF. No external fonts.
async function downloadDocument(title: string, rows: readonly DocumentRow[], notice:string, recorded:boolean, canExport:()=>boolean) {
  const { jsPDF } = await import('jspdf');
  if(!canExport())throw Error('Session changed');
  const pdf = new jsPDF({format:'a4',unit:'mm'});
  const canvas = document.createElement('canvas'); canvas.width=1240; canvas.height=1754;
  const ctx=canvas.getContext('2d'); if(!ctx) throw Error('PDF rendering unavailable');
  let y=0, page=0;
  const start=()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,1240,1754);ctx.fillStyle='#08784d';ctx.font='bold 46px sans-serif';ctx.fillText('iSusuPro',72,100);ctx.fillStyle='#17251e';ctx.font='bold 36px sans-serif';ctx.fillText(title,72,157);ctx.fillStyle='#9a3412';ctx.font='25px sans-serif';ctx.fillText(notice,72,205);y=260;};
  const finish=()=>{ctx.fillStyle='#52625a';ctx.font='23px sans-serif';ctx.fillText(`${recorded?'Recorded evidence copy':'Sample copy'} • Page ${++page}`,72,1690);if(page>1)pdf.addPage();pdf.addImage(canvas,'PNG',0,0,210,297);};
  const wrap=(value:string,width:number)=>{const lines:string[]=[];let line='';for(const char of value){if(char==='\n'){lines.push(line);line='';continue;}if(line&&ctx.measureText(line+char).width>width){lines.push(line);line='';}line+=char;}lines.push(line);return lines;};
  start();
  for(const [label,value] of rows){ctx.font='28px sans-serif';const lines=wrap(text(value),650);ctx.font='bold 27px sans-serif';const labels=wrap(label,390);const count=Math.max(lines.length,labels.length);for(let i=0;i<count;i++){if(y+42>1600){finish();start();}ctx.fillStyle='#52625a';ctx.font='bold 27px sans-serif';ctx.fillText(labels[i]??'',72,y);ctx.fillStyle='#17251e';ctx.font='28px sans-serif';ctx.fillText(lines[i]??'',502,y);y+=40;}ctx.strokeStyle='#e2e8e4';ctx.beginPath();ctx.moveTo(72,y-12);ctx.lineTo(1168,y-12);ctx.stroke();y+=14;}
  finish();if(!canExport())throw Error('Session changed');pdf.save(`isusupro-${title.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${recorded?'evidence':'sample'}.pdf`);
}

export function DocumentActions({title, rows, recorded=false, canExport=()=>true}: {title:string;rows:readonly DocumentRow[];recorded?:boolean;canExport?:()=>boolean}) {
  const notice=recorded?evidenceNotice:sampleNotice;
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  function print(){setError('');try{if(!canExport())throw Error('Session changed');document.querySelectorAll('.isusu-print-document').forEach(n=>n.remove());const node=printable(title,rows,notice);document.body.appendChild(node);document.body.classList.add('isusu-print-active');const cleanup=()=>{node.remove();document.body.classList.remove('isusu-print-active');};window.addEventListener('afterprint',cleanup,{once:true});try{window.print();}catch{window.removeEventListener('afterprint',cleanup);cleanup();throw Error('Print unavailable');}}catch{setError('Printing is unavailable in this browser. Download the PDF instead.');}}
  async function download(){setError('');setBusy(true);try{await downloadDocument(title,rows,notice,recorded,canExport);}catch{setError('PDF generation failed. Please try again.');}finally{setBusy(false);}}
  return <div className="space-y-2 border-t pt-3"><p className="text-xs text-muted-foreground">{recorded?'Recorded evidence copy only. Not an official financial document.':'Sample copy only. Not an official financial document.'}</p><div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={print}><Printer className="mr-1.5 h-4 w-4"/>Print</Button><Button type="button" className="min-h-11" onClick={download} disabled={busy}><Download className="mr-1.5 h-4 w-4"/>{busy?'Preparing…':'Download PDF'}</Button></div>{error&&<p role="alert" className="text-xs text-destructive">{error}</p>}</div>;
}
