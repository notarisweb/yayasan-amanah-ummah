-- Original WordPress tag relationships for the 15 previously imported articles.
-- Never overwrite tags that have since been edited in the CMS.
UPDATE posts p SET tags=v.tags FROM (VALUES
('3f71a9c0-2d2b-5d27-a49d-4383926eb2f9'::uuid, ARRAY['aksi sosial masyarakat','bantuan air bersih','gotong royong','harmoni sosial','kepedulian sosial','nilai kemanusiaan','Yayasan Amanah Ummah Surakarta']::text[]),
('e0d7d817-bb35-5d7b-b8de-9112b9fac402'::uuid, ARRAY['konten kreatif muslim','media sosial dakwah','strategi dakwah digital','syiar islam online','teknologi untuk umat','Yayasan Amanah Ummah Surakarta']::text[]),
('20e976d4-47c2-58df-9a9a-20a6d91208dc'::uuid, ARRAY['dakwah islami','generasi rabbani','pembinaan akhlak','pendidikan karakter','Yayasan Amanah Ummah Surakarta']::text[]),
('eda5ad0d-f0f1-5a7a-b642-1928bb6eac86'::uuid, ARRAY['inovasi pembelajaran','kurikulum merdeka','pendidikan indonesia','pengembangan karakter']::text[]),
('a1839c36-33ff-5d0b-a411-491a509bd29f'::uuid, ARRAY['akhlak mulia','nilai Al-Quran','pendidikan islam anak','pendidikan karakter','sekolah islam klaten','Yayasan Amanah Ummah Surakarta']::text[]),
('18d74071-94f7-5cdd-8c88-fa019236d550'::uuid, ARRAY['metode pembelajaran kreatif','motivasi belajar','pendidikan anak','peran guru','Yayasan Amanah Ummah Surakarta']::text[]),
('2dbc2cfa-3ae3-587e-ae97-a96343cf0b92'::uuid, ARRAY['Amanah Ummah','Bangun Generasi','Edukasi Indonesia','Pendidikan Digital','pendidikan karakter','Transformasi Pendidikan','yayasan amanah ummah']::text[]),
('4f9579c6-78fe-50e9-89c7-32c567b9b039'::uuid, ARRAY['Amanah Ummah','Bangun Generasi','Pendidikan Digital','Sekolah Masa Depan','Seminar Pendidikan','yayasan amanah ummah']::text[]),
('5a423b5f-e862-5217-a7af-3509746689c4'::uuid, ARRAY['Amanah Ummah','Edukasi Anak','Generasi Hebat','Kegiatan Sekolah','Kekompakan Tim','Kerja Sama','Pembelajaran Aktif','pendidikan karakter','Sekolah Berkarakter','yayasan amanah ummah']::text[]),
('80f3e2d8-4bdc-56e5-8d92-1193b0e06dd4'::uuid, ARRAY['Aksi Nyata','Amanah Ummah','Bangkit Bersama','Berbagi Kebaikan','kepedulian sosial','pemberdayaan ekonomi','Solidaritas Umat','Tebar Sedekah','yayasan amanah ummah']::text[]),
('16acaf85-4418-5995-b934-48351fd7a217'::uuid, ARRAY['AksiSosial','amanahummah','BantuSesama','BerbagiKebaikan','DonasiKemanusiaan','GerakanKebaikan','KepedulianSosial','PeduliSesama','SolidaritasUmat','yayasanamanahummah']::text[]),
('a1034613-3c9b-5866-8eef-dd145ceaaf3d'::uuid, ARRAY['Amanah Ummah','Bangun Generasi','Digital Learning','Edukasi Indonesia','Guru Profesional','Pendidikan Digital','Sekolah Masa Depan','Seminar Pendidikan','Transformasi Pendidikan','yayasan amanah ummah']::text[]),
('dc4e6761-0507-5555-b61b-3919a0d8c55b'::uuid, ARRAY['dakwah pendidikan','generasi islami','lembaga pendidikan islam','membangun peradaban','pendidikan berkarakter','pendidikan berkualitas','pendidikan islam','pendidikan surakarta','sekolah islam','yayasan amanah ummah']::text[]),
('b3e49408-38f7-5f5c-bf2c-1c5c4c6e7b11'::uuid, ARRAY['Amanah Ummah','Bangun Generasi','Digital Learning','Edukasi Indonesia','Guru Profesional','Pendidikan Digital','Sekolah Masa Depan','Seminar Pendidikan','Transformasi Pendidikan','yayasan amanah ummah']::text[]),
('f11cfa11-bfeb-5832-b06d-6c125ce0bdb5'::uuid, ARRAY['kegiatan sekolah islam','kreativitas siswa','lomba kaligrafi','pendidikan islam','pendidikan karakter','prestasi siswa','sekolah berbasis islam','sekolah islam surakarta','seni kaligrafi islam','yayasan amanah ummah']::text[])
) AS v(id,tags) WHERE p.id=v.id AND cardinality(p.tags)=0;
