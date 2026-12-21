import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import AdminNavigation,{tabs,visibleAdminTabs,visibleAdminGroups,groupForTab} from '../src/components/AdminNavigation.tsx';

test('navigation groups retain all existing dashboard functions exactly once',()=>{
 const expected=['dashboard','schools','pages','posts','featured-news','news-comments','media','employees','students','operations','qr','leave','cycles','applications','knowledge','settings','administrators'];
 assert.deepEqual(tabs.map(tab=>tab.id).sort(),expected.sort());
 assert.equal(visibleAdminGroups('foundation_admin').length,5);
 assert.equal(groupForTab('dashboard'),null);
 assert.equal(groupForTab('posts'),'publication');assert.equal(groupForTab('featured-news'),'publication');
 assert.equal(groupForTab('qr'),'attendance');
 assert.equal(groupForTab('administrators'),'system');
 assert.ok(visibleAdminTabs('foundation_admin').some(tab=>tab.id==='administrators'));
});
test('school admins retain only the same permitted menus',()=>{
 const ids=visibleAdminTabs('school_admin').map(tab=>tab.id);
 assert.deepEqual(ids.sort(),tabs.filter(tab=>!['settings','pages','administrators','featured-news'].includes(tab.id)).map(tab=>tab.id).sort());
});
test('initial navigation opens only the active group with an accessible current page',()=>{
 const html=renderToStaticMarkup(React.createElement(AdminNavigation,{tab:'qr',role:'foundation_admin',onSelect:()=>{}}));
 assert.match(html,/aria-expanded="true" aria-controls="admin-nav-group-attendance"/);
 assert.match(html,/aria-expanded="false" aria-controls="admin-nav-group-publication"/);
 assert.match(html,/aria-current="page" class="admin-nav-item selected"/);
 assert.match(html,/id="admin-nav-group-publication" hidden=""/);
});
