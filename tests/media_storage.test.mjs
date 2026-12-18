import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IMAGE_MAX,PDF_MAX,MEDIA_CAP,mediaId,mediaPath,isPublicMedia,isPdfBytes,isImageBytes,readLimited} from '../src/lib/mediaProtocol.ts';
import {postImageSchema,settingsSchema,defaultSettings} from '../src/lib/settings.ts';
import worker from '../src/worker.ts';
const id='3188fb21-bd52-4cda-8c6c-7db86f484ec7';
test('media opt-in paths cannot refer to private files, SVG or arbitrary relative URLs',()=>{
 const path=mediaPath(id);assert.equal(mediaId(path),id);assert.equal(mediaId('/api/admin/media/'+id),null);
 assert.equal(postImageSchema.safeParse(path).success,true);
 assert.equal(postImageSchema.safeParse('/api/admin/media/'+id).success,false);
 assert.equal(settingsSchema.safeParse({...defaultSettings,logo_url:path,hero_image_url:path}).success,true);
 assert.equal(isPublicMedia('student_photo'),false);assert.equal(isPublicMedia('ppdb_document'),false);assert.equal(isPublicMedia('news'),true);
});
test('bounded file signatures and PDF streams; reject invalid or oversized files',async()=>{
 const pdf=new TextEncoder().encode('%PDF-1.4\nhello\n%%EOF');assert.equal(isPdfBytes(pdf),true);
 assert.equal(isPdfBytes(new TextEncoder().encode('<script>foo</script>')),false);
 assert.equal(isImageBytes(Uint8Array.from([255,216,255,...Array(12).fill(0),255,217]),'image/jpeg'),true);
 assert.equal(isImageBytes(new Uint8Array(IMAGE_MAX+1),'image/jpeg'),false);
 const gz=await new Response(new Blob([pdf]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
 const restored=await readLimited(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip')),PDF_MAX);
 assert.deepEqual(restored,pdf);await assert.rejects(readLimited(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip')),5));
 assert.equal(MEDIA_CAP,7e9);
});
test('media upload and private reads require admin auth',async()=>{
 for(const [path,opts] of [['/api/admin/media',{}],['/api/admin/media/'+id,{}],['/api/admin/media/upload',{method:'POST',body:new Uint8Array([1,2]),headers:{'content-type':'image/jpeg'}}]]){
  const r=await worker.fetch(new Request('https://example.test'+path,opts),{},{});assert.equal(r.status,503);
 }
 const r=await worker.fetch(new Request('https://example.test/api/public/media/'+id),{},{});assert.equal(r.status,404);
});
