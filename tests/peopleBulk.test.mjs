import test from 'node:test';
import assert from 'node:assert/strict';
import {makePeopleXlsx} from '../src/lib/peopleExport.ts';
import {bulkSchema} from '../src/lib/peopleBulk.ts';
import {readSheet} from 'read-excel-file/node';
import {unzipSync,strFromU8} from 'fflate';
import {randomUUID} from 'node:crypto';
test('Excel includes full biodata as strings, correct Unicode, zeros, and formula-looking text safely',async()=>{
 const staff=makePeopleXlsx('employees',[{name:'=1+1',nip:'000123456789012345',whatsapp:'081234567890',gender:'P',address:'A & B <C>',school_name:'Sekolah Amanah',status:'aktif'}]);
 const data=await readSheet(Buffer.from(staff),1);
 assert.equal(data[1][0],'=1+1');assert.equal(data[1][1],'000123456789012345');assert.equal(data[1][6],'081234567890');assert.equal(data[1][5],'A & B <C>');assert.equal(data[1][2],'Perempuan');
 const xml=strFromU8(unzipSync(staff)['xl/worksheets/sheet1.xml']);assert(!xml.includes('<f>'));assert(xml.includes('autoFilter'));
 const students=await readSheet(Buffer.from(makePeopleXlsx('students',[{name:'Nama',nisn:'0012345678',guardian_phone:'081000000000',school_name:'Unit QA',archived_at:'2026-12-20 12:00'}],true)),1);
 assert.equal(students[1][2],'0012345678');assert.equal(students[1][9],'081000000000');assert.equal(students[1].at(-1),'2026-12-20 12:00');assert.equal(students[1].at(-2),'Unit QA');
});
test('batch forbids duplicate IDs, missing confirmation, unsupported fields and excessive size',()=>{
 const id=randomUUID();assert(bulkSchema.safeParse({action:'edit',ids:[id],changes:{detail:'Kelas 2',gender:''}}).success);
 for(const body of [{action:'archive',ids:[id]},{action:'archive',ids:[id,id],confirm:true},{action:'edit',ids:[id],changes:{}},{action:'edit',ids:[id],changes:{school_id:'other'}},{action:'archive',ids:Array.from({length:501},()=>randomUUID()),confirm:true}])assert(!bulkSchema.safeParse(body).success);
});
