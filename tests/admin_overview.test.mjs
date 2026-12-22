import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import AdminOverview from '../src/components/AdminOverview.tsx';
import {visibleAdminGroups} from '../src/components/AdminNavigation.tsx';
const makeData=role=>({member:{role},schools:[{active:true},{active:false}],employees:Array.from({length:200},()=>({})),students:[],applications:[],posts:[{id:'1',title:'Berita terbaru',status:'published',updated_at:'2026-12-21T10:00:00Z'}]});
const render=role=>renderToStaticMarkup(React.createElement(AdminOverview,{data:makeData(role),onSelect:()=>{},onNewPost:()=>{},onEditPost:()=>{}}));
test('dashboard renders all role-permitted quick links and no foundation-only shortcuts for school admins',()=>{
 for(const role of ['foundation_admin','school_admin']){
  const html=render(role);
  for(const group of visibleAdminGroups(role))for(const item of group.items)assert.ok(html.includes(item.label.replaceAll('&','&amp;')),item.label);
  if(role==='school_admin')for(const label of ['CMS Halaman','Slider Beranda','Pengaturan Website','Manajemen Administrator'])assert.ok(!html.includes(label),label);
 }
});
test('dashboard displays capped data honestly and recent publication data',()=>{
 const html=render('foundation_admin');
 assert.match(html,/≥200/);
 assert.match(html,/Berita terbaru/);
 assert.match(html,/publication-badge published/);
 assert.match(html,/Tulis berita/);
});
