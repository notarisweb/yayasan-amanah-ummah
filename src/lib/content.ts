export const source = 'https://yayasanamanahummah.id/';
export const foundation = {
  name:'Yayasan Amanah Ummah Surakarta',
  tagline:'Berkhidmat untuk Kemajuan Umat.',
  description:'Yayasan berlandaskan nilai Islam yang berkhidmat melalui pendidikan, dakwah, kepedulian sosial, dan pemberdayaan ekonomi masyarakat.',
  address:'Kenteng RT 4 RW 7, Semanggi, Pasar Kliwon, Surakarta',
  email:'info@yayasanamanahummah.id',phone:'085111023710',phone2:'089510104090',
  whatsapp:'https://wa.me/6285111023710',donate:'https://donasi.yayasanamanahummah.id/',
  logo:'https://yayasanamanahummah.id/wp-content/uploads/2026/02/cropped-upscalemedia-transformed-2.png',
};
export type School={id:string;name:string;level:string;location:string;website:string|null;phone?:string|null;description?:string|null;logo_url?:string|null;photo_url?:string|null};
export const schools:School[]=[
{id:'ra-1',name:'RA Amanah Ummah 1 Laweyan',level:'RA',location:'Laweyan, Surakarta',website:'https://ra1.yayasanamanahummah.id/',phone:'085100035958'},
{id:'ra-2',name:'RA Amanah Ummah 2 Plesungan',level:'RA',location:'Plesungan, Karanganyar',website:'https://ra2.yayasanamanahummah.id/',phone:'085702437943'},
{id:'ra-3',name:'RA Amanah Ummah 3 Wonosari',level:'RA',location:'Wonosari',website:'https://ra3.yayasanamanahummah.id/'},
...Array.from({length:5},(_,i)=>({id:'ra-'+(i+4),name:'RA Amanah Ummah '+(i+4),level:'RA',location:'Lokasi perlu konfirmasi',website:null})),
{id:'sd-1',name:'SD I Surakarta',level:'SD / MI',location:'Surakarta',website:null},
{id:'mi-polokarto',name:'MI Polokarto',level:'SD / MI',location:'Polokarto',website:null},
{id:'mi-masaran',name:'MI Masaran',level:'SD / MI',location:'Masaran',website:null},
{id:'mit-plesungan',name:'MIT Plesungan',level:'SD / MI',location:'Plesungan',website:null},
{id:'smpi-mojolaban',name:'SMPI Mojolaban',level:'SMP',location:'Mojolaban',website:null}
];
export const pillars=[
{title:'Pendidikan',icon:'graduation',description:'Mengembangkan pendidikan Islami dengan penguatan ilmu, karakter, dan keterampilan.',url:source+'pendidikan/'},
{title:'Dakwah',icon:'book',description:'Menguatkan nilai keislaman melalui kajian, pembinaan, dan kegiatan dakwah.',url:source+'dakwah/'},
{title:'Kemanusiaan',icon:'heart',description:'Mendampingi masyarakat yang membutuhkan melalui kepedulian dan aksi sosial.',url:source+'kemanusiaan/'},
{title:'Ekonomi',icon:'sprout',description:'Mendorong kemandirian umat melalui program produktif dan pemberdayaan.',url:source+'ekonomi/'}
];
export const news=[
{title:'Penguatan kompetensi pendidik di era digital',category:'Pendidikan',summary:'Seminar untuk guru dan tenaga kependidikan mendorong pembelajaran yang adaptif dan inovatif.',image:source+'wp-content/uploads/2026/02/18_20260216_054359_0017-1024x576.png',url:source+'seminar-pendidik-tenaga-kependidikan-yayasan-amanah-ummah-surakartamembangun-sistem-menuju-sekolah-di-era-digital/'},
{title:'Penyaluran bantuan sebagai wujud kepedulian',category:'Kemanusiaan',summary:'Kegiatan sosial sebagai bentuk kontribusi nyata untuk masyarakat yang membutuhkan.',image:source+'wp-content/uploads/2026/02/23_20260216_054400_0022-1024x576.png',url:source+'penyaluran-donasi-kemanusiaan-untuk-kepedulian-sosial-umatwujud-nyata-kepedulian-dalam-membantu-sesama/'},
{title:'Melatih ketangkasan dan kekompakan',category:'Pendidikan',summary:'Kegiatan bersama untuk membangun kerja sama dan semangat siswa.',image:source+'wp-content/uploads/2026/02/6_20260216_054359_0005-1024x576.png',url:source+'satu-barisan-satu-tujuan-melatih-ketangkasan-dan-kekompakan/'}
];
export const knowledge=[
{title:'Profil yayasan',body: foundation.name+'. '+foundation.description+' '+foundation.tagline,source:source+'profil/'},
{title:'Kontak resmi',body: foundation.address+'. Telepon '+foundation.phone+' atau '+foundation.phone2+'. Email '+foundation.email,source},
{title:'Pilar program',body:pillars.map(p=>p.title+': '+p.description).join(' '),source:source+'program/'},
{title:'Unit pendidikan',body:schools.map(s=>s.name+' ('+s.location+')').join('; '),source:source+'pendidikan/'},
{title:'PPDB dan biaya',body:'Jadwal, kuota, biaya, mekanisme seleksi dan persyaratan tiap sekolah belum dikonfirmasi di portal baru ini. Hubungi humas resmi sebelum mendaftar.',source},
{title:'Donasi',body:'Portal donasi resmi: '+foundation.donate,source:foundation.donate}
];
