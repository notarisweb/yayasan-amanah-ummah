import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchesSchoolMediaFilter,schoolMediaFilters} from '../src/lib/schoolMediaFilter.ts';
const img='/api/public/media/3188fb21-bd52-4cda-8c6c-7db86f484ec7';
const rows=[{id:'a',logo_url:img,photo_url:img},{id:'b',logo_url:img,photo_url:null},{id:'c',logo_url:null,photo_url:img},{id:'d',logo_url:'',photo_url:''}];
test('school media filters distinguish every completeness combination',()=>{
 const expected={all:['a','b','c','d'],incomplete:['b','c','d'],noLogo:['c','d'],noPhoto:['b','d'],neither:['d'],complete:['a']};
 for(const filter of schoolMediaFilters)assert.deepEqual(rows.filter(r=>matchesSchoolMediaFilter(r,filter.id)).map(r=>r.id),expected[filter.id]);
 assert.equal(matchesSchoolMediaFilter({logo_url:'https://fake.test/',photo_url:img},'noLogo'),true);
});
