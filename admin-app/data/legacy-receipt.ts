import { createClient } from '@/data/supabase/client';

const bucket = 'njet-historical-receipts';

export async function uploadReceipt(id:string,file: File) {
  if (!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type) ||
      file.size > 5242880 || file.size === 0) {
    throw new Error('Choose a PDF, JPEG, PNG or WebP file up to 5 MB.');
  }
  const {error} = await createClient().storage.from(bucket).upload(id,file,{upsert:false});
  if (error) throw new Error('Upload failed. Check whether this record already has a receipt.');
}

export async function receiptUrl(id:string) {
  const {data,error} = await createClient().storage.from(bucket).createSignedUrl(id,60,{download:true});
  if (error) throw error;
  return data.signedUrl;
}
