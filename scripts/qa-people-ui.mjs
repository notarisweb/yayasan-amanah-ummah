// Browser regression test: disposable amanah_qa database only. Requires Chromium,
// Playwright, Python openpyxl, a built dist/, and QA_DATABASE_URL.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {neon,Pool} from '@neondatabase/serverless';
import {hashPassword} from 'better-auth/crypto';
import worker from '../src/worker.ts';
const {chromium}=createRequire(import.meta.url)('playwright');
const databaseURL=process.env.QA_DATABASE_URL;
assert(databaseURL&&new URL(databaseURL).pathname==='/amanah_qa');
const sql=neon(databaseURL);assert.equal((await sql`SELECT current_database() AS db`)[0].db,'amanah_qa');
const pool=new Pool({connectionString:databaseURL,max:4}),connect=Pool.prototype.connect,end=Pool.prototype.end;
Pool.prototype.connect=function(...args){return connect.apply(pool,args)};Pool.prototype.end=function(...args){return this===pool?end.apply(this,args):Promise.resolve()};
const suffix=randomBytes(4).toString('hex'),school='ui-qa-'+suffix,other='ui-other-'+suffix,uid=randomUUID(),email='ui-'+suffix+'@example.test',password='QA-'+randomBytes(20).toString('hex');
const temp=await mkdtemp(join(tmpdir(),'people-ui-')),root=resolve('dist');
const env={DATABASE_URL:databaseURL,BETTER_AUTH_SECRET:randomBytes(32).toString('hex')};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,env.BETTER_AUTH_URL);
  if(url.pathname.startsWith('/api/')){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const headers=new Headers(req.headers);headers.set('CF-Connecting-IP','192.0.2.147');
   const response=await worker.fetch(new Request(url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),env,{});
   for(const [key,value] of response.headers)if(key!=='set-cookie'&&key!=='content-length')res.setHeader(key,value);
   const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);
   res.statusCode=response.status;res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  let path=resolve(root,'.'+decodeURIComponent(url.pathname));assert(path.startsWith(root+'/')||path===root);
  if((await stat(path)).isDirectory())path=join(path,'index.html');
  res.setHeader('Content-Type',types[extname(path)]||'application/octet-stream');res.end(await readFile(path));
 }catch(e){res.statusCode=e.code==='ENOENT'?404:500;res.end('QA HTTP error');if(res.statusCode===500)console.error('QA HTTP error',e.message)}
});
let browser,passed=0;
const pass=(description)=>{passed++;console.log('PASS',description)};
function editFile(source,dest,kind,mode){
 const result=spawnSync('python',['-c',`
import sys,openpyxl,datetime
src,dst,kind,mode=sys.argv[1:]
w=openpyxl.load_workbook(src); s=w.worksheets[0]
fields={c.value:c.column for c in s[1]}
assert s.max_row==3, s.max_row
for row in range(2,4):
 assert s.cell(row,fields['ID Data (jangan diubah)']).value and s.cell(row,fields['Kode Versi (jangan diubah)']).value
 assert s.cell(row,fields['Nama']).value.startswith('UI QA ')
for c in s[1]: assert c.value
ident='NISN' if kind=='students' else 'NIP'
assert isinstance(s.cell(2,fields[ident]).value,str)
assert s.cell(2,fields[ident]).value.startswith('00')
if mode=='edit':
 s.cell(2,fields['Nama']).value='UI QA A Edited'
 s.cell(2,fields['Kelas' if kind=='students' else 'Jabatan']).value='2B' if kind=='students' else 'Wali kelas'
 s.cell(2,fields['Tanggal Lahir']).value=datetime.date(2010,5,3)
 s.cell(3,fields['Alamat']).value='Alamat QA baru'
elif mode=='duplicate':
 for col in range(1,s.max_column+1):s.cell(3,col).value=s.cell(2,col).value
elif mode=='stale':
 s.cell(2,fields['Nama']).value='UI QA stale attempt'
w.save(dst)
`,source,dest,kind,mode],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr+result.stdout);
}
try{
 await sql`INSERT INTO schools(id,name,level,location,active) VALUES(${school},'Synthetic Browser QA','RA','QA',true),(${other},'Other Browser QA','RA','QA',true)`;
 const hashed=await hashPassword(password);
 await sql`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES(${uid},'Administrator QA',${email},true,now(),now())`;
 await sql`INSERT INTO "account"(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES(${randomUUID()},${uid},'credential',${uid},${hashed},now(),now())`;
 await sql`INSERT INTO memberships(user_id,role,school_id) VALUES(${uid},'foundation_admin',null)`;
 await new Promise(r=>server.listen(0,'127.0.0.1',r));env.BETTER_AUTH_URL='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:950},acceptDownloads:true});const page=await context.newPage();page.setDefaultTimeout(45000);
 page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
 page.on('response',r=>{if(r.url().includes('/api/')&&r.status()>=400)console.log('API STATUS',r.status(),new URL(r.url()).pathname)});
 await page.goto(env.BETTER_AUTH_URL+'/admin/');
 await page.getByLabel('Email',{exact:true}).fill(email);
 await page.getByLabel('Kata sandi',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Masuk',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'Navigasi administrasi'});
 await nav.waitFor();pass('login dashboard foundation admin');
 await Promise.all(['students','employees'].map(async kind=>{
  const page=kind==='students'?browser.contexts()[0].pages()[0]:await browser.contexts()[0].newPage();
  page.setDefaultTimeout(60000);if(kind==='employees')await page.goto(env.BETTER_AUTH_URL+'/admin/');
  const nav=page.getByRole('navigation',{name:'Navigasi administrasi'});await nav.waitFor();
  const student=kind==='students',a=randomUUID(),b=randomUUID(),foreign=randomUUID();
  if(student)await sql`INSERT INTO students(id,school_id,name,class_name,status,nisn,guardian_phone) VALUES(${a},${school},'UI QA A','1A','aktif','0012345678','081234567890'),(${b},${school},'UI QA B','1A','aktif','0012345679','081234567891'),(${foreign},${other},'UI Foreign QA','1A','aktif',null,null)`;
  else await sql`INSERT INTO employees(id,school_id,name,position,status,nip,whatsapp) VALUES(${a},${school},'UI QA A','Guru','aktif','000000000000012345','081234567890'),(${b},${school},'UI QA B','Guru','aktif','000000000000012346','081234567891'),(${foreign},${other},'UI Foreign QA','Guru','aktif',null,null)`;
  await nav.getByRole('button',{name:student?'Data Siswa':'Guru & Karyawan',exact:true}).click();
  await page.getByLabel('Unit pendidikan').selectOption(school);
  await page.getByRole('row').filter({hasText:'UI QA A'}).waitFor();
  assert.equal(await page.getByRole('row').filter({hasText:'UI Foreign QA'}).count(),0);
  // Simulate a temporary HTTP export failure. Data table must remain usable.
  const routePattern='**/api/admin/people/'+kind+'/export?*';
  await page.route(routePattern,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'QA sementara: ekspor gagal'})}),{times:1});
  await page.getByRole('button',{name:'Ekspor Excel',exact:true}).click();
  await page.getByText('QA sementara: ekspor gagal',{exact:false}).waitFor();
  await page.getByRole('row').filter({hasText:'UI QA A'}).waitFor();
  pass(kind+' export error keeps directory visible');
  const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Coba ekspor lagi',exact:true}).click();
  const download=await dl;assert.equal(download.suggestedFilename(),student?'data-siswa.xlsx':'guru-karyawan.xlsx');
  const source=join(temp,kind+'.xlsx');await download.saveAs(source);
  const edit=join(temp,kind+'-edited.xlsx'),dup=join(temp,kind+'-duplicate.xlsx'),stale=join(temp,kind+'-stale.xlsx');
  editFile(source,edit,kind,'edit');editFile(source,dup,kind,'duplicate');editFile(source,stale,kind,'stale');pass(kind+' real browser export and Excel workbook opened by openpyxl; selected school and leading zeros');
  const open=async(file)=>{await page.getByRole('button',{name:'Update Excel',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Update Massal via Excel'});await dialog.locator('input[type=file]').setInputFiles(file);return dialog};
  const check=async(dialog)=>{await dialog.getByRole('button',{name:'Periksa perubahan'}).click();await dialog.getByRole('checkbox',{name:'Tampilkan hanya perubahan dan masalah'}).waitFor()};
  const close=async(dialog)=>{await dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();await dialog.waitFor({state:'hidden'})};
  let dialog=await open(dup);await dialog.getByText('Perbaiki baris yang tidak valid pada file Excel dan unggah kembali.').waitFor();assert(await dialog.getByRole('button',{name:'Periksa perubahan'}).isDisabled());await close(dialog);pass(kind+' repeated ID blocked by UI');
  dialog=await open(edit);await check(dialog);
  await dialog.getByText('UI QA A',{exact:true}).waitFor();
  await dialog.getByText('UI QA A Edited',{exact:true}).first().waitFor();
  await dialog.getByText('Alamat QA baru',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Simpan 2 perubahan'}).click();
  await page.getByText('2 data diperbarui, 0 tidak berubah. Tidak ada data baru.',{exact:true}).waitFor();
  await page.getByRole('row').filter({hasText:'UI QA A Edited'}).waitFor();
  const data=student?await sql`SELECT *,birth_date::text AS birth_date_text FROM students WHERE school_id=${school} ORDER BY name`:await sql`SELECT *,birth_date::text AS birth_date_text FROM employees WHERE school_id=${school} ORDER BY name`;
  assert.equal(data.length,2);assert.equal(data[0].id,a);assert.equal(data[1].id,b);assert.equal(data[0].name,'UI QA A Edited');assert.equal(data[0][student?'class_name':'position'],student?'2B':'Wali kelas');assert.equal(data[0].birth_date_text,'2010-05-03');assert.equal(data[1].address,'Alamat QA baru');
  pass(kind+' changes preview, save, refreshed table, IDs and row count unchanged; dates and details confirmed in DB');
  dialog=await open(edit);await check(dialog);await dialog.getByText('Semua data sama. Tidak ada yang perlu diperbarui.').waitFor();assert(await dialog.getByRole('button',{name:'Simpan 0 perubahan'}).isDisabled());await close(dialog);pass(kind+' repeat import no duplicate/no save');
  dialog=await open(stale);await check(dialog);await dialog.getByText('Tidak ada data yang akan disimpan selama masih ada baris bermasalah.').waitFor();assert(await dialog.getByRole('button',{name:/Simpan .* perubahan/}).isDisabled());await close(dialog);pass(kind+' stale export blocked');
  const finalRows=student?await sql`SELECT id,name FROM students WHERE school_id=${school}`:await sql`SELECT id,name FROM employees WHERE school_id=${school}`;
  assert.equal(finalRows.length,2);assert(finalRows.some(r=>r.id===a&&r.name==='UI QA A Edited'));pass(kind+' final no extra record');
 }));
 console.log('BROWSER QA COMPLETE',passed,'checks');
}catch(e){console.error(e);if(browser){const p=browser.contexts()[0]?.pages()[0];if(p)console.log('SCREEN TEXT', (await p.locator('body').innerText().catch(()=>'' )).slice(-3500));}process.exitCode=1}
finally{await browser?.close();server.close();Pool.prototype.connect=connect;Pool.prototype.end=end;await pool.end();await rm(temp,{recursive:true,force:true});}
