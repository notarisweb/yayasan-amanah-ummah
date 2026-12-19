import {readFile} from 'node:fs/promises';
import {Pool} from '@neondatabase/serverless';
import {betterAuth} from 'better-auth';
import {schools,knowledge} from '../src/lib/content.ts';
import {defaultSettings} from '../src/lib/settings.ts';
const {DATABASE_URL, DATABASE_URL_UNPOOLED, BETTER_AUTH_SECRET, BETTER_AUTH_URL, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_SCHOOL_ID}=process.env;
if(!DATABASE_URL||!BETTER_AUTH_SECRET||!BETTER_AUTH_URL)throw Error('DATABASE_URL, BETTER_AUTH_SECRET, dan BETTER_AUTH_URL wajib diisi.');
if(BETTER_AUTH_SECRET.length<32)throw Error('BETTER_AUTH_SECRET minimal 32 karakter, buat nilai acak.');
if(!ADMIN_EMAIL||!ADMIN_PASSWORD||ADMIN_PASSWORD.length<12)throw Error('ADMIN_EMAIL dan ADMIN_PASSWORD minimal 12 karakter wajib ditetapkan secara pribadi.');
const pool=new Pool({connectionString:DATABASE_URL_UNPOOLED||DATABASE_URL});
try{
 await pool.query(await readFile(new URL('../db/001_initial.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/002_cms_settings.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/003_school_operations.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/004_notifications.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/005_leave_requests.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/006_qr_attendance.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/007_staff_biometrics.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/008_media_storage.sql',import.meta.url),'utf8'));
 await pool.query(await readFile(new URL('../db/009_editorial_seo.sql',import.meta.url),'utf8'));
 await pool.query("INSERT INTO site_settings(id,content) VALUES('foundation',$1::jsonb) ON CONFLICT(id) DO NOTHING",[JSON.stringify(defaultSettings)]);
 for(const s of schools) await pool.query('INSERT INTO schools(id,name,level,location,website,phone,description) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING',[s.id,s.name,s.level,s.location,s.website,s.phone||null,s.description||'']);
 for(const k of knowledge)await pool.query('INSERT INTO knowledge(title,body,source,published) SELECT $1,$2,$3,true WHERE NOT EXISTS (SELECT 1 FROM knowledge WHERE title=$1 AND school_id IS NULL)',[k.title,k.body,k.source]);
 const auth=betterAuth({database:pool,baseURL:BETTER_AUTH_URL,secret:BETTER_AUTH_SECRET,emailAndPassword:{enabled:true,minPasswordLength:12}});
 let user=(await pool.query('SELECT id FROM "user" WHERE email=$1',[ADMIN_EMAIL.toLowerCase()])).rows[0];
 if(!user){const result=await auth.api.signUpEmail({body:{name:ADMIN_SCHOOL_ID?'Administrator Sekolah':'Administrator Yayasan',email:ADMIN_EMAIL,password:ADMIN_PASSWORD}});user=result.user;console.log('Account created.');}
 // Existing account is not silently promoted: only insert membership if created explicitly or already scoped.
 const existing=(await pool.query('SELECT role,school_id FROM memberships WHERE user_id=$1',[user.id])).rows[0];
 if(existing){if(existing.school_id!==(ADMIN_SCHOOL_ID||null))throw Error('Existing membership scope differs; no modification made.');}
 else await pool.query('INSERT INTO memberships(user_id,role,school_id) VALUES($1,$2,$3)',[user.id,ADMIN_SCHOOL_ID?'school_admin':'foundation_admin',ADMIN_SCHOOL_ID||null]);
 console.log('Schema and public seed ready. Administrator membership verified.');
}finally{await pool.end()}
