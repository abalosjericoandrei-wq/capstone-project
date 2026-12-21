import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const require=createRequire(import.meta.url);

test('Messenger delivery checks the current toggle before external work',async()=>{
  let enabled=false;
  let calls=0;
  const code=ts.transpileModule(await readFile('data/support-chat/messenger.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText;
  const exports={};
  const deps={
    'server-only':{},
    '@/data/support-chat/messenger-setting':{isMessengerEnabled:async()=>enabled},
    '@/data/supabase/service':{createServiceClient:()=>({
      from(){throw new Error('Disabled incoming messages must stop before database lookup.');},
      storage:{from:()=>({remove:async()=>({error:null}),download(){throw new Error('Disabled photos must not download.');}})},
      rpc:()=>({single:async()=>({error:null,data:{message_id:'stored',image_paths:[]}})}),
    })},
    '@/data/support-chat/messenger-image':{},
    '@/lib/support-chat/messenger-images':{MESSENGER_IMAGE_BUCKET:'images'},
  };
  vm.runInNewContext(code,{
    exports,require:name=>deps[name] ?? require(name),console,URL,Buffer,AbortSignal,
    process:{env:{META_PAGE_ACCESS_TOKEN:'test-token'}},
    fetch:async()=>{
      calls++;
      return new Response(JSON.stringify({message_id:'external-id'}),{status:200});
    },
  });
  const thread={id:'thread',messenger_psid:'1234'};
  const staff={id:'staff',full_name:'Sam'};
  assert.equal((await exports.sendMessengerReply(thread,staff,'Reply')).success,false);
  assert.equal((await exports.sendMessengerPhoto(thread,staff,'upload')).success,false);
  await exports.receiveMessengerMessage({mid:'incoming',psid:'1234',imageUrls:[],text:'Hello',senderRole:'customer'});
  assert.equal(calls,0);
  enabled=true;
  const delivered=await exports.sendMessengerReply(thread,staff,'Reply');
  assert.equal(delivered.success,true);
  assert.equal(delivered.data.messageId,'stored');
  assert.equal(calls,1);
  enabled=false;
  assert.equal((await exports.sendMessengerReply(thread,staff,'Queued reply')).success,false);
  assert.equal(calls,1);
});
