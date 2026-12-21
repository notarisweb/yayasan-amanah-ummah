import test from 'node:test';
import assert from 'node:assert/strict';
import {buildInvitationCandidates,invitationCsv,rosterIdentity,matchesRosterIdentity} from '../src/lib/mobileInvitations.ts';
const person=(id,email,account_name='Wali Demo',extra={})=>({id,school_id:'unit-1',school_name:'Unit 1',name:'Siswa '+id,account_name,email,detail:'1A',existing:false,...extra});
test('same verified roster email/name groups siblings across schools once',()=>{
 const result=buildInvitationCandidates([person('a','WALI@example.org'),person('b',' wali@example.org ','  Wali  Demo ',{school_id:'unit-2'})],'parent');
 assert.equal(result.length,1);assert.equal(result[0].email,'wali@example.org');assert.deepEqual(result[0].student_ids,['a','b']);assert.equal(result[0].reason,null);
});
test('missing email and mismatched guardian name require manual review',()=>{
 const results=buildInvitationCandidates([person('a',null),person('b','wali@example.org'),person('c','wali@example.org','Wali Lain')],'parent');
 assert.equal(results.length,2);assert.ok(results.every(r=>r.reason));assert.ok(results.some(r=>r.reason.includes('Nama wali berbeda')));
});
test('existing accounts and duplicate employee emails are never selected automatically',()=>{
 const result=buildInvitationCandidates([person('a','a@example.org','Guru A',{existing:true}),person('b','b@example.org','Guru B'),person('c','b@example.org','Guru C'),person('d','d@example.org','Guru D',{employee_conflict:true}),person('e','e@example.org','Guru E')],'teacher');
 const ready=result.filter(c=>!c.reason);assert.equal(ready.length,1);assert.equal(ready[0].employee_id,'e');assert.deepEqual(ready[0].student_ids,[]);
});
test('more than 20 linked children requires manual review',()=>{
 const result=buildInvitationCandidates(Array.from({length:21},(_,i)=>person(String(i),'family@example.org')),'parent');
 assert.ok(result[0].reason.includes('20'));
});
test('CSV exports only successful invitations and escapes spreadsheet formulas',()=>{
 const csv=invitationCsv([{name:'=malicious()',email:'a@example.org',role:'parent',activationUrl:'https://example.org/#token=abc',expiresAt:'2026-12-22'},{name:'Failed',email:'b@example.org',role:'teacher',error:'already exists'}]);
 assert.ok(csv.includes('"\'=malicious()"'));assert.ok(csv.includes('https://example.org/#token=abc'));assert.ok(!csv.includes('Failed'));
});

test('staff identity is taken from selected roster record and normalized',()=>{
 const identity=rosterIdentity('  Guru  Contoh ',' EMAIL@EXAMPLE.ORG ');
 assert.deepEqual(identity,{name:'Guru Contoh',email:'email@example.org'});
 assert.ok(matchesRosterIdentity({},identity));
 assert.ok(matchesRosterIdentity({name:' Guru Contoh ',email:'EMAIL@example.org'},identity));
});
test('staff invite detects changed name or email instead of using stale form identity',()=>{
 const identity=rosterIdentity('Guru Contoh','email@example.org');
 assert.equal(matchesRosterIdentity({name:'Nama Lain',email:'email@example.org'},identity),false);
 assert.equal(matchesRosterIdentity({name:'Guru Contoh',email:'different@example.org'},identity),false);
});
