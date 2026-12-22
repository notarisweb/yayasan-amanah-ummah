import {z} from 'zod';
import {mediaId} from './mediaProtocol';

// Only administrator-uploaded public brand images may be attached to a school.
export const schoolImageSchema=z.union([z.literal(''),z.string().refine(v=>!!mediaId(v),'Gunakan gambar yang diunggah dari dashboard.')]);
export const schoolMediaSchema=z.object({logo_url:schoolImageSchema,photo_url:schoolImageSchema}).strict();
export type SchoolMedia=z.infer<typeof schoolMediaSchema>;
