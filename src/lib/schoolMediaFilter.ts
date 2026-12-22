import {mediaId} from './mediaProtocol';
export const schoolMediaFilters=[
 {id:'all',label:'Semua'},
 {id:'incomplete',label:'Belum lengkap'},
 {id:'noLogo',label:'Belum logo'},
 {id:'noPhoto',label:'Belum foto'},
 {id:'neither',label:'Belum keduanya'},
 {id:'complete',label:'Lengkap'},
] as const;
export type SchoolMediaFilter=typeof schoolMediaFilters[number]['id'];
type SchoolImages={logo_url?:string|null;photo_url?:string|null};
export function matchesSchoolMediaFilter(school:SchoolImages,filter:SchoolMediaFilter){
 const logo=Boolean(mediaId(school.logo_url)),photo=Boolean(mediaId(school.photo_url));
 switch(filter){
  case 'incomplete':return !logo||!photo;
  case 'noLogo':return !logo;
  case 'noPhoto':return !photo;
  case 'neither':return !logo&&!photo;
  case 'complete':return logo&&photo;
  default:return true;
 }
}
