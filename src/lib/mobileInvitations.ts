export const MAX_BULK_INVITATIONS = 100;
export type InvitationRole='parent'|'teacher'|'staff';
export type InvitationSource={
 id:string;school_id:string;school_name:string;name:string;account_name:string|null;
 email:string|null;detail:string|null;existing:boolean;employee_conflict?:boolean;
};
export type InvitationCandidate={
 key:string;name:string;email:string;role:InvitationRole;people:InvitationSource[];
 reason:string|null;employee_id:string|null;student_ids:string[];
};
const clean=(s:string|null|undefined)=>(s||'').trim().replace(/\s+/g,' ');
const normalizedEmail=(s:string|null|undefined)=>(s||'').trim().toLowerCase();
export function rosterIdentity(name:string|null|undefined,email:string|null|undefined){
 return {name:clean(name),email:normalizedEmail(email)};
}
export function matchesRosterIdentity(expected:{name?:string;email?:string},current:{name:string;email:string}){
 return (!expected.name||clean(expected.name)===current.name)&&(!expected.email||normalizedEmail(expected.email)===current.email);
}
const validEmail=(e:string)=>e.length<=160&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export function buildInvitationCandidates(rows:InvitationSource[],role:InvitationRole):InvitationCandidate[]{
 const groups=new Map<string,InvitationSource[]>();
 for(const row of rows){
  const email=normalizedEmail(row.email);
  const key=email&&validEmail(email)?email:'missing:'+row.id;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(row);
 }
 return [...groups].map(([key,people])=>{
  const {name,email}=rosterIdentity(people[0].account_name,people[0].email);
  const names=new Set(people.map(p=>clean(p.account_name).toLowerCase()));
  let reason:string|null=null;
  if(!validEmail(email))reason='Email belum diisi atau tidak valid';
  else if(!name||name.length>100||people.some(p=>!clean(p.account_name)))reason='Nama pengguna belum lengkap';
  else if(people.some(p=>p.existing))reason='Email atau data karyawan sudah memiliki akun';
  else if(role!=='parent'&&(people.length>1||people.some(p=>p.employee_conflict)))reason='Email dipakai lebih dari satu karyawan';
  else if(role==='parent'&&names.size>1)reason='Nama wali berbeda untuk email yang sama; periksa manual';
  else if(role==='parent'&&people.length>20)reason='Lebih dari 20 anak; periksa manual';
  return {key,name,email,role,people,reason,employee_id:role==='parent'?null:people[0].id,student_ids:role==='parent'?[...new Set(people.map(p=>p.id))]:[]};
 }).sort((a,b)=>Number(!!a.reason)-Number(!!b.reason)||a.name.localeCompare(b.name,'id')||a.key.localeCompare(b.key));
}
export type InvitationResult={name:string;email:string;role:InvitationRole;activationUrl?:string;expiresAt?:string;error?:string};
function csvCell(value:string){
 // Prevent spreadsheet formula injection, including leading whitespace.
 const safe=/^\s*[=+\-@\t\r\n]/.test(value)?"'"+value:value;
 return '"'+safe.replace(/"/g,'""')+'"';
}
export function invitationCsv(results:InvitationResult[]){
 const rows=[['Nama','Email','Peran','Tautan aktivasi rahasia','Berlaku sampai'],...results.filter(r=>r.activationUrl).map(r=>[r.name,r.email,({parent:'Wali murid',teacher:'Guru',staff:'Karyawan'})[r.role],r.activationUrl!,r.expiresAt||''])];
 return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
