'use strict';
const {DAYS,dateKey,timeKey,validTime,videoId,instagramLink,events,reserve,summary}=MoveCore;
const $=s=>document.querySelector(s);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID();
const pathIcons={clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',calendar:'<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M7.5 3v4m9-4v4M4 10h16m-13 4h3m3 0h3"/>',stack:'<rect x="4" y="7" width="16" height="13" rx="2.5"/><path d="M7 4h10m-7 7 5 3-5 3z"/>',bell:'<path d="M5 16h14l-2-3V9a5 5 0 0 0-10 0v4l-2 3zm5 3a2.2 2.2 0 0 0 4 0"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>'};
const icon=(name,cls='')=>'<svg class="'+cls+'" viewBox="0 0 24 24" aria-hidden="true">'+pathIcons[name]+'</svg>';
const fresh=()=>({plans:[],lists:[],history:{},cursors:{},revision:'',synced:null});
let db,state=fresh(),tab='home',view='today',draft=null,editor=null,armed=false,wake=null,toastTimer=null;
let playing=null,yt=null,activeUrl=null,launchToken=0,lastMinute='',channel;
const now=()=>new Date();
const getList=id=>state.lists.find(l=>l.id===id);
const listFor=p=>getList(p.list);
const planFor=e=>state.plans.find(p=>p.id===e.plan);
const labelOf=p=>listFor(p)?.name||'休憩の再生項目';
const videoLabel=item=>{
 if(item.kind==='file')return item.audio?'音楽':'保存動画';
 return item.kind==='instagram'?'Instagram':'YouTube';
};
const clockDay=(day)=>{const d=new Date(day+'T12:00');return (d.getMonth()+1)+'/'+d.getDate()+'（'+DAYS[d.getDay()]+'）'};
function toast(msg){$('#toast').textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').textContent='',4100)}
function showError(e){const message=e?.name==='QuotaExceededError'?'保存容量が足りません。小さいファイルでお試しください。':(e?.message||String(e));const el=$('#formDialog[open] .inlineError');if(el)el.textContent=message;else toast(message)}
async function openDb(){
  db=await new Promise((resolve,reject)=>{const req=indexedDB.open('hitoiki-undou',1);req.onupgradeneeded=()=>{req.result.createObjectStore('app');req.result.createObjectStore('videos')};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  db.onversionchange=()=>db.close();
}
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function reload(){state=await request(db.transaction('app').objectStore('app').get('state'))||fresh()}
async function change(edit,blobs=[]){
  const result=await new Promise((resolve,reject)=>{
    const tx=db.transaction(['app','videos'],'readwrite'),store=tx.objectStore('app'),read=store.get('state');let result,err;
    read.onsuccess=()=>{try{const s=read.result||fresh();result=edit(s,tx.objectStore('videos'));for(const [id,blob] of blobs)tx.objectStore('videos').put(blob,id);store.put(s,'state')}catch(e){err=e;tx.abort()}};
    tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(err||tx.error||Error('保存に失敗しました。'));
  });
  await reload();channel?.postMessage('changed');return result;
}
function housekeeping(s,files){
  const cutoff=Date.now()-32*86400000;
  for(const [key,entry] of Object.entries(s.history))if(entry.at<cutoff)delete s.history[key];
  s.plans=s.plans.filter(p=>!p.date||new Date(p.date+'T23:59:59').getTime()>=cutoff);
  const used=new Set(s.plans.map(p=>p.list));
  s.lists=s.lists.filter(l=>!l.single||used.has(l.id));
  const keep=new Set([...s.lists.flatMap(l=>l.items),...Object.values(s.history).map(e=>e.video)].filter(i=>i.kind==='file').map(i=>i.id));
  const cursor=files.openKeyCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){if(!keep.has(c.key))files.delete(c.key);c.continue()}};
}
const button=(action,label,cls='outline',data='')=>'<button class="'+cls+'" data-act="'+action+'" '+data+'>'+label+'</button>';
const idAttr=id=>'data-id="'+h(id)+'"';
function nextEvent(){return events(state.plans,now(),8).find(e=>e.at>=Date.now()-59999&&!state.history[e.key])}
function render(){
  if(!db)return;
  [...document.querySelectorAll('#nav button')].forEach(b=>{const id=b.dataset.tab;b.classList.toggle('active',id===tab);b.setAttribute('aria-current',id===tab?'page':'false');b.innerHTML=icon(({home:'calendar',lists:'stack',notice:'bell'})[id],'navicon')+({home:'予定',lists:'再生リスト',notice:'通知設定'})[id]});
  $('#helpBell').innerHTML=icon('bell');
  if(tab==='home')renderHome();if(tab==='lists')renderLists();if(tab==='notice')renderNotice();
  if(!$('#rest').hidden)updateRest();
}
function clockHands(hours, minutes){
  const hourAngle = (hours % 12) * 30 + minutes / 2;
  return `<svg class="hands" viewBox="0 0 100 100" aria-hidden="true">
    <line x1="50" y1="50" x2="50" y2="28" stroke-width="5" vector-effect="non-scaling-stroke" transform="rotate(${hourAngle} 50 50)"/>
    <line x1="50" y1="50" x2="50" y2="18" stroke-width="3" vector-effect="non-scaling-stroke" transform="rotate(${minutes * 6} 50 50)"/>
    <circle cx="50" cy="50" r="3.7" fill="#987324" stroke="none"/>
  </svg>`;
}
function renderHome(){
  const d=now(),next=nextEvent(),day=dateKey(d),time=next?.time||timeKey(d),[hh,mm]=time.split(':').map(Number);
  const hint=next?(next.day===day?'今日':clockDay(next.day))+' · '+labelOf(planFor(next)):'次の予定を登録しましょう';
  const items=events(state.plans,d),plans=state.plans.filter(p=>!p.date||p.date>=day);
  const reminder=state.synced!==null&&state.synced!==state.revision;
  $('#app').innerHTML='<p class="kicker">'+d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日（'+DAYS[d.getDay()]+'）</p><h1>休憩の予定表</h1>'+
  '<section class="hero"><div class="heroText"><p class="kicker">'+(next?'次の休憩':'現在時刻')+'</p><div class="heroTime">'+time+'</div><p>'+h(hint)+'</p></div><div class="dial" aria-hidden="true">'+clockHands(hh,mm)+'</div></section>'+
  '<div class="actions">'+button('weekly','<span class="tileIcon">'+icon('calendar')+'</span>計画を立てる','actionCard')+button('today','<span class="tileIcon gold">'+icon('sun')+'</span>今日取り組む','actionCard')+'</div>'+
  '<div class="standby"><div><b>'+ (armed?'再生待機中':'画面を開いて自動再生')+'</b><p class="sub">'+(armed?'予定時刻にチャイムと画面でお知らせします。':'待機を開始すると確認音が鳴ります。')+'</p></div>'+button('arm',armed?'待機を終了':'待機を開始',armed?'outline':'primary')+'</div>'+
  (reminder?'<p class="hint">変更した予定をロック中の通知にも反映してください。 '+button('notice','通知設定','textBtn')+'</p>':'')+
  '<div class="sectionHead"><h2>休憩の予定</h2><div class="seg">'+button('viewToday','今日',view==='today'?'active':'')+button('viewAll','登録一覧',view==='all'?'active':'')+'</div></div>'+
  (view==='today'?(items.length?'<div class="timeline">'+items.map(e=>{const p=planFor(e),r=state.history[e.key];return '<div class="event"><time>'+e.time+'</time><div class="grow"><b>'+h(labelOf(p))+'</b><span class="meta">'+(r?.done?'終了':r?'選択済み':p.date?'今日のみ':'繰り返し')+'</span></div>'+button('event',r?.done?'もう一度':e.at>Date.now()?'試し再生':'再生','textBtn','data-key="'+h(e.key)+'"')+'</div>'}).join('')+'</div>':'<div class="empty">今日の予定はまだありません。</div>'):
  (plans.length?plans.map(p=>'<div class="listcard split"><div class="grow"><b>'+h(labelOf(p))+'</b><p class="sub">'+h(summary(p))+'<br>'+h(p.times.join(' ・ '))+'</p></div>'+button('editPlan','編集','outline',idAttr(p.id))+'</div>').join(''):'<div class="empty">登録した予定がここに並びます。</div>'));
}
function renderLists(){
  const cards=state.lists.filter(list=>!list.single).map(list=>{
    const tracks=list.items.map(item=>{
      const title=h(item.title);
      const attrs=idAttr(list.id)+' data-item="'+h(item.id)+'" aria-label="'+title+'を再生"';
      const label='<span class="trackInfo"><b>'+title+'</b><small>'+videoLabel(item)+'</small></span><span class="trackAction" aria-hidden="true">▶ 再生</span>';
      return '<li>'+button('playItem',label,'trackButton',attrs)+'</li>';
    });
    return '<section class="listcard"><div class="split"><h2>'+h(list.name)+'</h2>'+button('editList','編集','outline',idAttr(list.id))+'</div><ul class="playlistTracks">'+tracks.join('')+'</ul></section>';
  });
  $('#app').innerHTML='<div class="split"><h1>再生リスト</h1>'+button('newList','＋ 作成','primary')+'</div><p class="hint">曲や動画をタップすると、今すぐ再生できます。</p><div class="space">'+(cards.join('')||'<div class="empty">再生リストはまだありません。</div>')+'</div>';
}
const helperName='AIMAPagesNotify';
function renderNotice(){
 const ok=state.synced!==null&&state.synced===state.revision;
 $('#app').innerHTML='<h1>通知設定</h1><section class="panel space"><h2>ロック中に休憩を知らせる</h2><p class="sub">通知をタップすると、その回の音楽・動画を開きます。予定を登録したiPhoneの標準ブラウザで、このページを使ってください。</p><ol class="guide"><li><a href="https://apps.apple.com/jp/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptableをインストール</a>します。</li><li><a href="AIMAPagesNotify.scriptable" download="AIMAPagesNotify.scriptable">通知用ファイルをダウンロード</a>して、「ファイル」から開き、Scriptableに追加します。名前は <b>AIMAPagesNotify</b> のままにします。</li><li>下のボタンで予定を反映し、通知を許可します。予定を追加・変更・削除したときも反映してください。</li></ol>'+button('sync','通知に予定を反映','primary wide')+'<p class="hint">'+(ok?'この予定の通知は反映済みです。':state.synced===null?'通知はまだ設定されていません。':'変更した予定が未反映です。')+'</p></section>'+
 '<details class="panel space"><summary>ファイルを追加できないとき</summary><p class="hint">コードをコピーし、Scriptableの「＋」で新しいスクリプトに貼り付け、名前を AIMAPagesNotify にします。</p>'+button('copyHelper','通知用コードをコピー','outline')+'</details><p class="hint space">保存した音楽・動画と予定は、この端末のブラウザに保存されます。通知設定には時刻・曜日と予定の識別番号を渡します。</p>';
}
function openForm(title,html){$('#dialogTitle').textContent=title;$('#formBody').innerHTML=html+'<p class="inlineError" role="alert"></p>';if(!$('#formDialog').open)$('#formDialog').showModal()}
function closeForm(){if($('#formDialog').open)$('#formDialog').close();draft=null;editor=null}
function suggestTime(){const d=now();d.setMinutes(d.getMinutes()+5);return timeKey(d)}
function beginPlan(type,id){
 const p=id?state.plans.find(p=>p.id===id):null;
 draft={id:p?.id||uid(),editing:!!p,type:p?(p.date?'today':'weekly'):type,days:p?[...p.days]:[],date:p?.date||dateKey(now()),times:p?[...p.times]:[suggestTime()],list:p?.list||'',mode:p?.mode||'order',created:p?.created||Date.now(),pending:null};editor=null;
 if(draft.type==='weekly')chooseDays();else chooseTimes();
}
function chooseDays(){
 const d=draft;openForm('計画を立てる','<p class="labels">取り組む曜日</p><div class="days">'+[1,2,3,4,5,6,0].map(n=>button('day',DAYS[n],d.days.includes(n)?'chosen':'','data-day="'+n+'" aria-pressed="'+d.days.includes(n)+'"')).join('')+'</div><div class="btnrow space">'+[['平日','1,2,3,4,5'],['土日','6,0'],['毎日','1,2,3,4,5,6,0']].map(([t,v])=>button('daysSet',t,'soft','data-days="'+v+'"')).join('')+'</div>'+button('toTimes','再生時刻を入力','primary wide')+deletePlanButton());
}
function deletePlanButton(){return draft?.editing?button('deletePlan','この予定を削除','danger wide'):''}
function chooseTimes(){
 openForm('再生時刻', '<p class="hint">'+(draft.type==='today'?'今日のみ · '+clockDay(draft.date):h(summary({days:draft.days})))+'</p>'+draft.times.map((t,i)=>'<div class="timeRow"><input aria-label="再生時刻 '+(i+1)+'" type="time" data-time="'+i+'" value="'+h(t)+'">'+(draft.times.length>1?button('removeTime','削除','textBtn','data-index="'+i+'"'):'')+'</div>').join('')+
 button('addTime','＋ 時刻を追加','outline')+button('toVideos','音楽・動画を選ぶ','primary wide')+(draft.type==='weekly'?button('backDays','曜日に戻る','textBtn wide'):'')+deletePlanButton());
}
function validateTimes(){
 const times=[...new Set(draft.times)].sort();
 if(!times.length||times.some(t=>!validTime(t)))throw Error('時刻を入力してください。');
 if(draft.type==='today'&&(!draft.editing||draft.date===dateKey(now()))&&times.every(t=>new Date(draft.date+'T'+t).getTime()<Date.now()))throw Error('今日これからの時刻を1つ以上選んでください。');
 draft.times=times;
}
function chooseVideos(){
 const available=state.lists.filter(l=>!l.single), chosen=draft.pending||getList(draft.list);
 openForm('音楽・動画を選ぶ','<p class="hint">'+h(draft.times.join(' ・ '))+'</p><div class="btnrow">'+button('newSingle','1曲・1本を選ぶ','outline')+button('newDraftList','リストを作る','outline')+'</div>'+
 (available.length?'<label class="labels" for="listSel">保存した再生リスト</label><select id="listSel"><option value="">選択してください</option>'+available.map(l=>'<option value="'+l.id+'" '+(l.id===chosen?.id?'selected':'')+'>'+h(l.name)+'（'+l.items.length+'件）</option>').join('')+'</select>':'')+
 (chosen?'<div class="panel space"><b>'+h(chosen.name)+'</b><p class="sub">'+h(chosen.items.map(i=>i.title).join(' / '))+'</p></div>':'')+
 (chosen&&chosen.items.length>1?'<label class="labels" for="mode">再生方法</label><select id="mode"><option value="order">順番に再生</option><option value="shuffle" '+(draft.mode==='shuffle'?'selected':'')+'>シャッフル再生（一巡ごと）</option></select>':'')+
 button('savePlan','予定を登録','primary wide',chosen?'':'disabled')+button('backTimes','時刻に戻る','textBtn wide'));
}
function beginEditor(single,id){
 const old=getList(id);editor=old?{...old,items:old.items.map(i=>({...i})),blobs:new Map()}:{id:uid(),single,name:'',items:[],blobs:new Map()};showEditor();
}
function playlistItemPicker(){
 const lists=state.lists.filter(list=>!list.single && list.items.length);
 if(!lists.length)return '<p class="hint">再生リストを保存すると、ここからも1曲・1本を選べます。</p>';
 const groups=lists.map(list=>{
   const options=list.items.map(item=>'<option value="'+h(item.id)+'">'+h(item.title)+'（'+videoLabel(item)+'）</option>');
   return '<optgroup label="'+h(list.name)+'" data-list-id="'+h(list.id)+'">'+options.join('')+'</optgroup>';
 });
 return '<label class="labels" for="playlistItem">再生リストから選ぶ</label><select id="playlistItem"><option value="">曲・動画を選択</option>'+groups.join('')+'</select>';
}
function showEditor(){
 const ed=editor;
 openForm(ed.single?'1曲・1本を選ぶ':'再生リストを編集',(ed.single?'':'<label class="labels" for="listName">リスト名</label><input id="listName" placeholder="例：勉強の合間に聴く音楽" maxlength="80" value="'+h(ed.name)+'">')+
 '<ol class="items">'+ed.items.map((i,n)=>'<li><small>'+ (n+1)+' · '+videoLabel(i)+'</small><input data-itemtitle="'+i.id+'" aria-label="曲名・動画名" maxlength="120" value="'+h(i.title)+'"><div class="btnrow">'+(!ed.single?button('up','上へ','textBtn','data-index="'+n+'" '+(n?'':'disabled'))+button('down','下へ','textBtn','data-index="'+n+'" '+(n===ed.items.length-1?'disabled':'')):'')+button('removeItem','取り除く','textBtn','data-index="'+n+'"')+'</div></li>').join('')+'</ol>'+
 (ed.single&&!ed.items.length?playlistItemPicker():'')+
 (!ed.single||!ed.items.length?'<label class="labels" for="urlField">YouTube・Instagramのリンク</label><div class="row"><input id="urlField" type="url" inputmode="url" placeholder="動画のリンクを貼り付け">'+button('addLink','追加','soft')+'</div><label class="labels" for="fileField">音楽・動画ファイルを選択</label><input id="fileField" type="file" accept="audio/*,video/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.aiff,.mov,.m4v,.mp4" '+(ed.single?'':'multiple')+'><p class="hint">選んだファイルはこの端末に保存します。</p>':'')+
 button('saveList',draft?(ed.single?'これを使う':'このリストを使う'):'リストを保存','primary wide')+(draft?button('backVideo','音楽・動画の選択に戻る','textBtn wide'):'')+
 (!draft&&getList(ed.id)?button('deleteList','このリストを削除','danger wide'):''));
}
function addLink(redraw=true){
 const input=$('#urlField'),url=input.value.trim();
 const yt=videoId(url),instagram=instagramLink(url);
 if(!yt&&!instagram)throw Error('YouTubeの動画、またはInstagramのリール・投稿のリンクを貼り付けてください。');
 const media=yt?{kind:'yt',yt,portrait:new URL(url).pathname.startsWith('/shorts/')||undefined}:{kind:'instagram',instagram};
 if(editor.items.some(item=>yt?item.yt===yt:item.instagram===instagram))throw Error('この動画はすでに追加されています。');
 editor.items.push({...media,id:uid(),title:videoLabel(media)+'動画 '+(editor.items.length+1)});
 input.value='';
 if(redraw)showEditor();
}
function validateList(){
 if($('#urlField')?.value.trim())addLink(false);
 if(!editor.items.length)throw Error('音楽・動画を1つ以上追加してください。');
 for(const i of editor.items)i.title=i.title.trim()||videoLabel(i);
 editor.name=editor.single?editor.items[0].title:editor.name.trim();
 if(!editor.name)throw Error('リスト名を入力してください。');
}
function putList(s,l){
 const i=s.lists.findIndex(v=>v.id===l.id);if(i<0)s.lists.push(l);else s.lists[i]=l;
}
async function saveList(){
 validateList();
 const {blobs,...list}=editor;
 if(draft){draft.pending=list;draft.files=blobs;draft.list=list.id;editor=null;chooseVideos();return}
 await change((s,files)=>{putList(s,list);housekeeping(s,files)},blobs);closeForm();render();toast('再生リストを保存しました。');
}
async function savePlan(){
 const d=draft;validateTimes();const p={id:d.id,created:d.created,date:d.type==='today'?d.date:null,days:d.type==='weekly'?d.days:[],times:d.times,list:d.list,mode:d.mode};
 await change((s,files)=>{
   if(d.pending){
     const item=d.pending.single && d.pending.items[0];
     if(item?.kind==='file' && !d.files.has(item.id) && !s.lists.some(l=>l.items.some(i=>i.id===item.id))){
       throw Error('選んだファイルが再生リストから削除されました。音楽・動画を選び直してください。');
     }
     putList(s,d.pending);
   }
   if(!s.lists.some(l=>l.id===p.list))throw Error('音楽・動画を選び直してください。');
   const i=s.plans.findIndex(x=>x.id===p.id);if(i<0)s.plans.push(p);else s.plans[i]=p;
   s.revision=uid();housekeeping(s,files);
 },d.pending?d.files:[]);
 closeForm();tab='home';view=d.type==='weekly'?'all':'today';render();
 if(state.synced!==null)afterChangeNotice();else toast('予定を登録しました。');
}
function afterChangeNotice(){openForm('予定を更新しました','<p class="hint">変更をiPhoneの通知にも反映できます。</p>'+button('sync','通知に反映する','primary wide')+button('later','あとで','outline wide'))}
const movie=$('#movie'), mount=$('#embedMount');
async function keepAwake(){if(!armed||document.hidden||wake||!navigator.wakeLock)return;try{const lock=await navigator.wakeLock.request('screen');wake=lock;lock.addEventListener('release',()=>{if(wake===lock)wake=null})}catch{}}
function primeVideo(){
 if(playing)return;
 movie.src='ready.mp4';movie.volume=1;movie.muted=false;
 const token=launchToken;
 const p=movie.play();if(p)p.then(()=>{if(token===launchToken&&!playing)movie.pause()}).catch(()=>{});
}
let chimeAudio=null;
function soundChime(unlock=false){
 try{
   if(unlock && !chimeAudio){const Context=window.AudioContext||window.webkitAudioContext;if(Context)chimeAudio=new Context()}
   const audio=chimeAudio;
   if(!audio)return;
   const ring=()=>{
     if(audio.state!=='running'||document.hidden)return;
     const start=audio.currentTime;
     [660,880].forEach((frequency,index)=>{
       const oscillator=audio.createOscillator(),gain=audio.createGain();
       const at=start+index*.22;
       oscillator.frequency.value=frequency;
       gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.15,at+.018);
       gain.gain.exponentialRampToValueAtTime(.0001,at+.44);
       oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(at);oscillator.stop(at+.45);
       oscillator.onended=()=>{oscillator.disconnect();gain.disconnect()};
     });
   };
   if(audio.state==='running')ring();else if(unlock)audio.resume().then(ring).catch(()=>{});
 }catch{}
}
let layoutVideo=null;
function setTall(value){
 $('#playDialog').classList.toggle('tall',value);
 $('#aspectBtn').textContent=value?'横長表示にする':'縦長表示にする';
}
function playbackStarted(){
 $('#dueCue').hidden=true;$('#playNote').textContent='';$('#startMovie').hidden=true;
}
async function toggleStandby(){
 armed=!armed;
 if(armed){soundChime(true);primeVideo();keepAwake();lastMinute='';tick()}
 else if(wake){await wake.release();wake=null}
 render();
}
function updateRest(){
 const e=nextEvent();$('#restTime').textContent=e?(e.day===dateKey(now())?'':clockDay(e.day)+' ')+e.time:'予定なし';
 $('#restName').textContent=e?labelOf(planFor(e)):'';
}
function showRest(title,returnTab='home'){
 $('#restTitle').textContent=title;
 const back=$('#restReturn');
 back.dataset.returnTab=returnTab;
 back.textContent=returnTab==='lists'?'再生リストに戻る':'予定表を見る';
 $('#rest').hidden=false;updateRest();
 back.focus({preventScroll:true});
}
function clearPlayer(){
 launchToken++;layoutVideo=null;setTall(false);$('#aspectBtn').hidden=true;$('#dueCue').hidden=true; if(yt){try{yt.destroy()}catch{}yt=null}mount.replaceChildren();mount.hidden=true;
 movie.onended=movie.onerror=movie.onplaying=null;movie.pause();movie.removeAttribute('poster');movie.removeAttribute('src');movie.load();movie.hidden=true;
 if(activeUrl)URL.revokeObjectURL(activeUrl);activeUrl=null;
 $('#startMovie').hidden=true;$('#outsideLink').hidden=true;$('#outsideLink').removeAttribute('href');$('#playNote').textContent='';
 $('#skipPlay').textContent='待機画面に戻る';
}
let finishing=false;
async function finishPlay(done){
 if(!playing||finishing)return;
 finishing=true;
 const e=playing;playing=null;clearPlayer();
 if($('#playDialog').open)$('#playDialog').close();
 if(!$('#formDialog').open){
   showRest(done?'ひと息つけましたか？':'次の休憩まで待機中',e.playlistName?'lists':'home');
 }
 try{if(done&&e.key&&!e.preview)await change(s=>{if(s.history[e.key])s.history[e.key].done=true});render()}
 catch(err){showError(err)}finally{finishing=false}
}
let ytPromise;
function youtubeAPI(){
 if(window.YT?.Player)return Promise.resolve(window.YT);
 if(!ytPromise)ytPromise=new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   const fail=()=>{clearTimeout(timer);script.remove();ytPromise=null;reject(Error('YouTubeを読み込めませんでした。接続を確認してください。'))};
   const timer=setTimeout(fail,15000);
   window.onYouTubeIframeAPIReady=()=>{clearTimeout(timer);resolve(window.YT)};
   script.onerror=fail;script.src='https://www.youtube.com/iframe_api';document.head.appendChild(script);
 });
 return ytPromise;
}
function manualPlay(text='「再生する」を押してください。'){
 $('#playNote').textContent=text;$('#startMovie').hidden=false;
}
function outsideLink(url,label){
 const link=$('#outsideLink');
 link.href=url;link.textContent=label;link.hidden=false;
}
function openInstagram(video){
 const url=instagramLink(video.instagram);
 if(!url)throw Error('Instagramの投稿リンクを登録し直してください。');
 outsideLink(url,'Instagramで開く');
 $('#skipPlay').textContent='見終わったので待機画面へ';
 if(new URL(url).pathname.startsWith('/share/')){
   $('#playNote').textContent='この共有リンクは「Instagramで開く」から再生できます。見終わったらAIMAに戻ってください。';
   return;
 }
 setTall(true);
 const frame=document.createElement('iframe');
 frame.title='Instagram · '+video.title;
 frame.allowFullscreen=true;
 frame.src=url+'embed/';
 mount.replaceChildren(frame);mount.hidden=false;
 $('#playNote').textContent='投稿をタップして再生してください。表示されないときは「Instagramで開く」を使えます。';
}
async function openVideo(video,e,scheduled=false){
 clearPlayer();playing={...e,kind:video.kind};const token=launchToken;
 $('#rest').hidden=true;$('#playTitle').textContent=video.title;$('#playContext').textContent=(e.playlistName||(e.preview?'試し再生':e.time+' の休憩'))+' · '+videoLabel(video);
 if(video.kind==='yt'){
   layoutVideo=video.yt;
   const saved=localStorage.getItem('hitoiki.aspect.'+layoutVideo);
   setTall(saved!==null?saved==='tall':(video.portrait??matchMedia('(orientation: portrait)').matches));
   $('#aspectBtn').hidden=false;
 }
 if(!$('#playDialog').open)$('#playDialog').showModal();
 if(scheduled){$('#dueCue').hidden=false;soundChime()}
 try{
   if(video.kind==='instagram'){
     openInstagram(video);
   }else if(video.kind==='file'){
     const blob=await request(db.transaction('videos').objectStore('videos').get(video.id));
     if(token!==launchToken)return;if(!blob)throw Error(e.playlistName?'ファイルが見つかりません。再生リストの編集から追加し直してください。':'ファイルが見つかりません。予定の編集から選び直してください。');
     if(video.audio)movie.poster='aima-peach-512.png';
     activeUrl=URL.createObjectURL(blob);movie.src=activeUrl;movie.hidden=false;movie.muted=false;
     movie.onended=()=>finishPlay(true);movie.onplaying=playbackStarted;
     movie.onerror=()=>{$('#playNote').textContent='このファイルを読み込めません。iPhoneで再生できるファイルを選んでください。';$('#startMovie').hidden=true};
     try{await movie.play()}catch(err){if(token===launchToken&&err.name==='NotAllowedError')manualPlay();else if(token===launchToken&&!movie.error)throw err}
   }else{
     $('#playNote').textContent='YouTubeを読み込み中…';
     const api=await youtubeAPI();if(token!==launchToken)return;
     mount.hidden=false;const target=document.createElement('div');mount.replaceChildren(target);
     yt=new api.Player(target,{width:'100%',height:'100%',videoId:video.yt,
       playerVars:{playsinline:1,autoplay:0,rel:0,fs:0,origin:location.origin},
       events:{
         onReady:ev=>{if(token!==launchToken)return;manualPlay('自動で始まらないときは「再生する」を押してください。');ev.target.playVideo()},
         onAutoplayBlocked:()=>{if(token===launchToken)manualPlay()},
         onStateChange:ev=>{if(token!==launchToken)return;if(ev.data===1)playbackStarted();if(ev.data===0)finishPlay(true)},
         onError:ev=>{if(token!==launchToken)return;$('#startMovie').hidden=true;
           if([101,150].includes(ev.data)){
             $('#playNote').textContent='この動画はYouTube内でのみ再生できます。外で再生したときは、終了後に手動で戻ってください。';
             outsideLink('https://www.youtube.com/watch?v='+encodeURIComponent(video.yt),'YouTubeで開く');
           }else $('#playNote').textContent=ev.data===100?'動画は非公開または削除されています。':'YouTubeプレーヤーを利用できません。通信環境と動画を確認してください。';
         }
       }
     });
   }
 }catch(err){if(token===launchToken)$('#playNote').textContent=err.message}
}
let starting=false;
async function playEvent(e,automatic=false){
 if(!e||starting||finishing)return;
 if(playing){if(!automatic&&playing.key!==e.key)toast('再生画面を閉じてから選んでください。');return}
 starting=true;
 try{
   const preview=!automatic&&e.at>Date.now();
   const result=preview ? reserve(structuredClone(state),e) : await change(s=>reserve(s,e));
   if(preview)e={...e,preview:true};
   if(automatic&&(result.existing||document.hidden))return;
   await openVideo(result.record.video,e,automatic);
 }catch(err){showError(err)}finally{starting=false}
}
async function tick(){
 if(document.hidden||!db)return;
 const d=now(),minute=dateKey(d)+' '+timeKey(d);
 if(minute!==lastMinute){lastMinute=minute;render()}
 if(!armed||playing||starting||finishing||$('#formDialog').open)return;
 const due=events(state.plans,d).filter(e=>e.time===timeKey(d));
 // One break per minute. Simultaneous plans remain available from today's schedule.
 if(due.length&&!due.some(e=>state.history[e.key]))await playEvent(due[0],true);
}
async function manualStart(){if(!playing)return;try{if(yt)yt.playVideo();else await movie.play()}catch{manualPlay('プレーヤーの再生ボタンを押してください。')}}
async function handleRoute(){
 const params=new URLSearchParams(location.hash.slice(1)),sync=params.get('synced'),plan=params.get('p');
 if(!sync&&!plan)return;
 history.replaceState(null,'',location.pathname+location.search);
 if(sync){
   // The nonce is issued by this browser for this exact revision.
   const pending=JSON.parse(localStorage.getItem('hitoiki.sync')||'null');
   if(pending&&pending.nonce===sync){await change(s=>{s.synced=pending.revision});localStorage.removeItem('hitoiki.sync');toast('iPhoneに通知の予定を反映しました。')}
   tab='notice';render();return;
 }
 await reload();const p=state.plans.find(x=>x.id===plan),t=params.get('t'),w=params.get('w'),day=params.get('d');
 if(!p||!p.times.includes(t)){toast('この通知の予定は変更または削除されています。');return}
 let anchor=now();
 if(p.date){if(day!==p.date){toast('この予定は変更されています。');return}anchor=new Date(day+'T12:00:00')}
 else{
   const daily=w==='daily'&&p.days.length===7;const weekday=daily?anchor.getDay():Number(w);if(w===null||!p.days.includes(weekday)){toast('この予定の曜日は変更されています。');return}
   anchor.setDate(anchor.getDate()-(anchor.getDay()-weekday+7)%7);
   if(dateKey(anchor)===dateKey(now())&&timeKey(now())<t)anchor.setDate(anchor.getDate()-(daily?1:7));
 }
 const e=events([p],anchor).find(x=>x.time===t);if(!e||e.at>Date.now()){toast('この通知の予定は見つかりませんでした。');return}
 if(state.history[e.key]?.done){showRest('この回の休憩は終了しました');return}
 armed=true;keepAwake();await playEvent(e);
}
function syncNotices(){
 if(location.origin!==PRODUCTION_ORIGIN){throw Error('通知の連携は公開版をiPhoneの標準ブラウザで開いて設定してください。')}
 const revision=state.revision,nonce=uid();const day=dateKey(now());
 const plans=state.plans.filter(p=>!p.date||p.date>=day).map(p=>({id:p.id,days:p.days,date:p.date,times:p.times}));
 localStorage.setItem('hitoiki.sync',JSON.stringify({revision,nonce}));
 const path='scriptable:///run/'+helperName+'?data='+encodeURIComponent(JSON.stringify({plans,nonce}));
 location.href=path;
}
const PRODUCTION_ORIGIN='https://ruriru-app.github.io';
document.addEventListener('input',e=>{
 if(e.target.dataset.time!==undefined&&draft)draft.times[Number(e.target.dataset.time)]=e.target.value;
 if(e.target.id==='listName'&&editor)editor.name=e.target.value;
 if(e.target.dataset.itemtitle&&editor){const item=editor.items.find(i=>i.id===e.target.dataset.itemtitle);if(item)item.title=e.target.value}
});
document.addEventListener('change',e=>{
 try{
 if(e.target.id==='listSel'&&draft){draft.pending=null;draft.files=null;draft.list=e.target.value;chooseVideos()}
 if(e.target.id==='mode'&&draft)draft.mode=e.target.value;
 if(e.target.id==='playlistItem' && editor?.single && e.target.value){
   const option=e.target.selectedOptions[0];
   const item=getList(option.parentElement.dataset.listId)?.items.find(i=>i.id===option.value);
   if(!item){showEditor();throw Error('再生リストが更新されました。選び直してください。')}
   editor.items=[{...item}];
   showEditor();
 }
 if(e.target.id==='fileField'&&editor){
   for(const f of e.target.files){
     const audio=f.type.startsWith('audio/')||/\.(mp3|m4a|aac|wav|flac|ogg|aiff)$/i.test(f.name);
     if(!audio&&!f.type.startsWith('video/')&&!/\.(mov|m4v|mp4|webm)$/i.test(f.name))throw Error('音楽または動画ファイルを選んでください。');
     const id=uid();editor.items.push({id,kind:'file',audio,title:f.name.replace(/\.[^.]+$/,'')});editor.blobs.set(id,f);
   }showEditor();
 }
 }catch(err){showError(err)}
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 const act=b.dataset.act,d=b.dataset,id=d.id,n=Number(d.index);
 try{
 if(b.dataset.tab||b.id==='helpBell'){tab=b.dataset.tab||'notice';render();window.scrollTo(0,0);return}
 if(b.hasAttribute('data-close')){closeForm();return}
 if(b.id==='closePlay'||b.id==='skipPlay'){await finishPlay(b.id==='skipPlay'&&playing?.kind==='instagram');return}
 if(b.id==='restReturn'){$('#rest').hidden=true;tab=d.returnTab;render();return}
 if(b.id==='aspectBtn'&&layoutVideo){const tall=!$('#playDialog').classList.contains('tall');setTall(tall);localStorage.setItem('hitoiki.aspect.'+layoutVideo,tall?'tall':'wide');return}
 if(b.id==='startMovie'){await manualStart();return}
 switch(act){
 case 'weekly': case 'today':beginPlan(act);break;
 case 'editPlan':beginPlan('',id);break;
 case 'day':{const day=Number(d.day);draft.days=draft.days.includes(day)?draft.days.filter(x=>x!==day):[...draft.days,day];chooseDays();break}
 case 'daysSet':draft.days=d.days.split(',').map(Number);chooseDays();break;
 case 'toTimes':if(!draft.days.length)throw Error('曜日を1つ以上選んでください。');chooseTimes();break;
 case 'backDays':chooseDays();break;
 case 'addTime':{const t=draft.times.at(-1)||'09:00';const [hh,mm]=t.split(':');draft.times.push(String((Number(hh)+1)%24).padStart(2,'0')+':'+mm);chooseTimes();break}
 case 'removeTime':draft.times.splice(n,1);chooseTimes();break;
 case 'toVideos':validateTimes();chooseVideos();break;
 case 'backTimes':chooseTimes();break;
 case 'newSingle':beginEditor(true);break;
 case 'newList':case 'newDraftList':beginEditor(false);break;
 case 'editList':beginEditor(false,id);break;
 case 'playItem':{
   if(playing||starting||finishing)break;
   const list=getList(id),item=list?.items.find(i=>i.id===d.item);
   if(!item)throw Error('この曲・動画はリストから削除されています。');
   await openVideo(item,{playlistName:list.name});
   break;
 }
 case 'backVideo':editor=null;chooseVideos();break;
 case 'addLink':addLink();break;
 case 'up':case 'down':{const j=n+(act==='up'?-1:1);if(j>=0&&j<editor.items.length)[editor.items[n],editor.items[j]]=[editor.items[j],editor.items[n]];showEditor();break}
 case 'removeItem':editor.blobs.delete(editor.items[n].id);editor.items.splice(n,1);showEditor();break;
 case 'saveList':b.disabled=true;await saveList();break;
 case 'savePlan':b.disabled=true;await savePlan();break;
 case 'deleteList':{
   const listId=editor.id;if(state.plans.some(p=>p.list===listId&&(!p.date||p.date>=dateKey(now()))))throw Error('このリストを使う予定があります。先に予定の動画を変更してください。');
   if(!confirm('この再生リストを削除しますか？'))return;
   await change((s,files)=>{if(s.plans.some(p=>p.list===listId&&(!p.date||p.date>=dateKey(now()))))throw Error('このリストは予定で使用中です。');s.lists=s.lists.filter(l=>l.id!==listId);s.plans=s.plans.filter(p=>p.list!==listId);housekeeping(s,files)});closeForm();render();break}
 case 'deletePlan':{
   const planId=draft.id;if(!confirm('この予定を削除しますか？'))return;
   await change((s,files)=>{s.plans=s.plans.filter(p=>p.id!==planId);s.revision=uid();housekeeping(s,files)});closeForm();render();if(state.synced!==null)afterChangeNotice();break}
 case 'viewToday':view='today';render();break;
 case 'viewAll':view='all';render();break;
 case 'arm':await toggleStandby();break;
 case 'event':await playEvent(events(state.plans,now()).find(e=>e.key===d.key));break;
 case 'notice':tab='notice';render();break;
 case 'sync':syncNotices();break;
 case 'later':closeForm();break;
 case 'copyHelper':{const response=await fetch('AIMAPagesNotify.js');if(!response.ok)throw Error('通知用コードを取得できません。');await navigator.clipboard.writeText(await response.text());toast('通知用コードをコピーしました。');break}
 }
 }catch(err){b.disabled=false;showError(err)}
});
$('#playDialog').addEventListener('cancel',e=>{e.preventDefault();finishPlay(false)});
$('#formDialog').addEventListener('cancel',()=>{draft=null;editor=null});
document.addEventListener('visibilitychange',async()=>{if(!document.hidden&&db){await reload();await keepAwake();render();tick()}});
window.addEventListener('hashchange',()=>handleRoute().catch(showError));
(async()=>{try{await openDb();await reload();if(typeof BroadcastChannel!=='undefined'){channel=new BroadcastChannel('hitoiki-state');channel.onmessage=async()=>{await reload();render()}}
 render();await handleRoute();setInterval(()=>tick().catch(showError),1000)}catch(err){$('#app').textContent='予定を開けませんでした。ブラウザのストレージ設定を確認してください。';showError(err)}})();
