import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import SchoolMediaThumbnail from '../src/components/SchoolMediaThumbnail.tsx';
const path='/api/public/media/3188fb21-bd52-4cda-8c6c-7db86f484ec7';
function render(value,foundationAdmin){return renderToStaticMarkup(React.createElement(SchoolMediaThumbnail,{value,foundationAdmin,kind:'logo',schoolName:'Unit QA'}))}
test('school thumbnails distinguish missing files and use appropriate admin access',()=>{
 assert.match(render(null,true),/Belum upload/);
 assert.match(render(path,true),/\/api\/admin\/media\//);
 assert.match(render(path,false),/\/api\/public\/media\//);
 assert.match(render(path,true),/alt="Logo Unit QA"/);
 assert.match(render('https://external.test/logo.png',true),/Belum upload/);
});
