import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStaffCsv,previewStaffRows,staffImportPayload} from '../src/lib/staffImport.ts';
import {staffTemplateBase64} from '../src/lib/staffTemplate.ts';
import {readSheet} from 'read-excel-file/node';
test('genuine XLSX template has the exact headers and no example data in the import sheet',async()=>{const b=Buffer.from(staffTemplateBase64,'base64');assert.deepEqual(await readSheet(b,1),[['Nama','Jabatan','Status']]);assert((await readSheet(b,2)).length>3)});
test('CSV quotes, semicolon separator and BOM',()=>{assert.deepEqual(parseStaffCsv('\ufeffNama;Jabatan;Status\r\n"Ahmad, S.Pd";"Guru ""Kelas""";aktif\r\n'),[['Nama','Jabatan','Status'],['Ahmad, S.Pd','Guru "Kelas"','aktif']])});
test('validation trims data, defaults status and detects duplicates',()=>{const r=previewStaffRows([['Nama','Jabatan','Status'],[' AHMAD  X ','Guru',''],['ahmad x','guru','nonaktif'],['','Guru','aktif'],['Budi','Guru','buruk']]);assert.deepEqual(r.map(x=>x.state),['ready','duplicate','invalid','invalid']);assert.equal(r[0].name,'AHMAD X');assert.equal(r[0].status,'aktif')});
test('invalid header, excess 500 records and malformed CSV are rejected',()=>{assert.throws(()=>previewStaffRows([['Nama','Kelas','Status']]));assert.throws(()=>previewStaffRows([['Nama','Jabatan','Status'],...Array.from({length:501},(_,i)=>['Nama '+i,'Guru','aktif'])]));assert.throws(()=>parseStaffCsv('Nama,Jabatan,Status\n"unclosed'));assert.equal(staffImportPayload.safeParse({school_id:'x',rows:[{row:2,name:'',position:'Guru',status:'aktif'}],commit:true}).success,false)});
