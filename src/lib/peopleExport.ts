import {zipSync,strToU8} from 'fflate';
import {studentFields} from './studentImport';
import {staffFields} from './staffImport';
export type PeopleKind='students'|'employees';
type ExportRow=Record<string,unknown>;
const safeXml=(value:unknown)=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const col=(i:number)=>{let name='';for(i++;i;i=Math.floor((i-1)/26))name=String.fromCharCode(65+(i-1)%26)+name;return name};
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
export function makePeopleXlsx(kind:PeopleKind,rows:ExportRow[],archived=false){
 const fields:[string,string][]=[['name','Nama'],...(kind==='students'?studentFields.map(([k,v])=>[k,v] as [string,string]):staffFields.map(([k,v])=>[k==='unit_school'?'school_name':k,v] as [string,string]))];
 if(kind==='students')fields.push(['school_name','Unit Sekolah']);
 if(archived)fields.push(['archived_at','Tanggal Arsip']);
 const values=[fields.map(([,v])=>v),...rows.map(r=>fields.map(([k])=>k==='gender'?(r[k]==='L'?'Laki-laki':r[k]==='P'?'Perempuan':''):r[k]??''))];
 // Inline strings (including numeric identifiers) cannot execute formulas or lose leading zeros.
 const data=values.map((line,i)=>'<row r="'+(i+1)+'">'+line.map((v,j)=>'<c r="'+col(j)+(i+1)+'" t="inlineStr" s="'+(i===0?1:0)+'"><is><t xml:space="preserve">'+safeXml(v)+'</t></is></c>').join('')+'</row>').join('');
 const end=col(fields.length-1)+values.length;
 const sheet=decl+'<worksheet xmlns="'+ns+'"><dimension ref="A1:'+end+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+fields.map(([k],i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(k==='name'||k==='address'?35:k.includes('email')||k==='school_name'?30:20)+'" customWidth="1"/>').join('')+'</cols><sheetData>'+data+'</sheetData><autoFilter ref="A1:'+end+'"/></worksheet>';
 const styles=decl+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF19584F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 const files:Record<string,string>={
 '[Content_Types].xml':decl+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':decl+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':decl+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="'+(kind==='students'?'Data Siswa':'Guru dan Karyawan')+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':decl+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':sheet
 };
 return zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])),{level:3});
}
