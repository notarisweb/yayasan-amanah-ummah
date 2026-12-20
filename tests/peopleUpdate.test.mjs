import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readSheet} from 'read-excel-file/node';
import {makePeopleXlsx} from '../src/lib/peopleExport.ts';
import {parseUpdateSheet,exportFields,changedFields,updatePayload} from '../src/lib/peopleUpdate.ts';
const base={id:randomUUID(),version:'a'.repeat(32),name:'Demo QA',school_name:'Sekolah QA',status:'aktif'};
test('full student and staff Excel roundtrip keeps original ID, version and zero-prefixed identifiers',async()=>{
 for(const kind of ['students','employees']){
  const row=kind==='students'?{...base,nis:'0001',nisn:'0012345678',class_name:'1A',guardian_phone:'081234567890',birth_date:'2012-01-01',gender:'P'}:{...base,nip:'000123456789012345',position:'Guru',whatsapp:'081234567890',birth_date:'1990-01-01',gender:'L'};
  const workbook=await readSheet(Buffer.from(makePeopleXlsx(kind,[row])),1);
  const parsed=parseUpdateSheet(kind,workbook);assert.equal(parsed[0].state,'ready');assert.equal(parsed[0].data.id,base.id);assert.equal(parsed[0].data.version,base.version);assert.equal(parsed[0].data[kind==='students'?'nisn':'nip'],kind==='students'?'0012345678':'000123456789012345');assert.equal(changedFields(kind,parsed[0].data,row).length,0);
  workbook[1][0]='Nama diperbarui';const changed=parseUpdateSheet(kind,workbook)[0].data;assert.equal(changedFields(kind,changed,row)[0].key,'name');assert(updatePayload(kind).safeParse({rows:[changed],commit:false}).success);
  assert(!updatePayload(kind).safeParse({rows:[changed,changed],commit:true}).success);
  workbook[1][1]=123;assert.equal(parseUpdateSheet(kind,workbook)[0].state,'invalid');
 }
});
test('old export, missing metadata, invalid status, repeated identifiers, and archived spreadsheet fail closed',async()=>{
 const kind='employees',row={...base,nip:'0012',position:'Guru'};
 const workbook=await readSheet(Buffer.from(makePeopleXlsx(kind,[row])),1);
 const old=workbook.map(r=>r.slice(0,-2));assert.throws(()=>parseUpdateSheet(kind,old),/ID Data/);
 const archived=await readSheet(Buffer.from(makePeopleXlsx(kind,[row],true)),1);assert.throws(()=>parseUpdateSheet(kind,archived),/ID Data/);
 const metadataIndex=exportFields(kind).findIndex(([key])=>key==='id');const bad=workbook.map(r=>[...r]);bad[1][metadataIndex]='';assert.equal(parseUpdateSheet(kind,bad)[0].state,'invalid');
 const repeat=[workbook[0],workbook[1],workbook[1]];assert.equal(parseUpdateSheet(kind,repeat)[1].state,'invalid');
});
