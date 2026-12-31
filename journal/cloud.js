const projectURL='https://kzmebpfbpbcjubvvnvkw.supabase.co';
const publicKey='sb_publishable_LeIyWmRjtmW9-9dg1QqNoA_I8mmn6Pe';
let client,owner,revision=0,db,storage,preview=false;
const unwrap=({data,error})=>{if(error)throw error;return data};
function createJournalClient(){
  return supabase.createClient(projectURL,publicKey,{auth:{flowType:'pkce',detectSessionInUrl:false,storageKey:'cot-terminal-journal-v1'}});
}
async function connect(){
  client=createJournalClient();
  const params=new URLSearchParams(location.search);
  if(params.has('code')){
    const code=params.get('code');
    history.replaceState(null,'',location.pathname);
    unwrap(await client.auth.exchangeCodeForSession(code));
  }
  if(params.has('error')||location.hash.includes('error=')){
    history.replaceState(null,'',location.pathname);
    throw Error('Вход отменён или отклонён. Попробуй ещё раз.');
  }
  if(!unwrap(await client.auth.getSession()).session)return loginScreen();
  owner=unwrap(await client.auth.getUser()).user;
  storage=client.storage.from('cot-shots');
  client.auth.onAuthStateChange((event,session)=>{
    if(!preview&&owner&&(event==='SIGNED_OUT'||(session&&owner.id!==session.user.id)))location.replace(location.pathname);
  });
  await refreshJournal();
  window.addEventListener('focus',()=>{if(!busy&&!modal.open&&!preview&&owner)refreshJournal().catch(()=>notify('Не удалось обновить данные. Проверь сеть.'))});
}
async function login(){
  const response=await fetch(projectURL+'/auth/v1/settings',{headers:{apikey:publicKey}});
  if(response.ok&&(await response.json()).external?.google===false)throw Error('Google ещё не активирован в Supabase. Пока можно открыть демо.');
  unwrap(await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}}));
}
async function refreshJournal(){
  const start=revision;
  const row=unwrap(await client.from('cot_journals').select('payload,revision').eq('owner_id',owner.id).maybeSingle());
  if(busy||modal.open||revision!==start)return;
  revision=row?.revision||0;
  db=row?.payload||{accounts:[],trades:[]};
  render();
}
async function commitData(next){
  if(!preview){
    const table=client.from('cot_journals');
    const query=revision?table.update({payload:next,revision:revision+1}).eq('owner_id',owner.id).eq('revision',revision):table.insert({owner_id:owner.id,payload:next});
    const result=await query.select('revision').maybeSingle();
    if(result.error?.code==='23505'||(!result.error&&!result.data))throw Error('Данные изменились на другом устройстве. Обнови страницу и повтори изменения.');
    revision=unwrap(result).revision;
  }
  db=next;
}
async function uploadShot(file){
  if(preview)return URL.createObjectURL(file);
  const path=owner.id+'/'+crypto.randomUUID()+'.'+file.type.split('/')[1];
  unwrap(await storage.upload(path,file,{contentType:file.type,upsert:false}));
  return path;
}
async function removeShots(paths){
  if(!paths.length)return;
  if(preview)paths.forEach(p=>URL.revokeObjectURL(p));
  else unwrap(await storage.remove(paths));
}
