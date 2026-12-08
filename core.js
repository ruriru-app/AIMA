(function (root) {
  const DAYS = ['日','月','火','水','木','金','土'];
  const pad = n => String(n).padStart(2,'0');
  const dateKey = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
  const timeKey = d => pad(d.getHours())+':'+pad(d.getMinutes());
  const validTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  function videoId(input) {
    try {
      const url = new URL(input.trim());
      if (!['https:','http:'].includes(url.protocol)) return null;
      const host=url.hostname.toLowerCase().replace(/^www\./,'');
      const bits=url.pathname.split('/').filter(Boolean);
      let id;
      if (host==='youtu.be') id=bits[0];
      if (['youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)) {
        if (bits[0]==='watch') id=url.searchParams.get('v');
        else if (['shorts','embed','live'].includes(bits[0])) id=bits[1];
      }
      return /^[\w-]{11}$/.test(id||'') ? id : null;
    } catch { return null; }
  }
  function applies(plan, date) {
    return plan.date ? plan.date===dateKey(date) : plan.days.includes(date.getDay());
  }
  function instagramLink(input) {
    let url;
    try { url = new URL(input.trim()); } catch { return null; }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null;
    if (!['instagram.com', 'www.instagram.com', 'm.instagram.com', 'instagr.am', 'www.instagr.am'].includes(url.hostname)) return null;
    const origin = 'https://www.instagram.com';
    if (/^\/share\/(?:(?:reel|p|v|r)\/)?[\w-]+\/?$/.test(url.pathname)) {
      return origin + url.pathname.replace(/\/?$/, '/');
    }
    const post = url.pathname.match(/^\/(?:[a-zA-Z0-9._]+\/)?(reels?|p|tv)\/([a-zA-Z0-9_-]+)\/?$/);
    if (!post) return null;
    const type = post[1].startsWith('reel') ? 'reel' : 'p';
    return origin + '/' + type + '/' + post[2] + '/';
  }
  function events(plans,base,number=1) {
    const result=[];
    for(let offset=0;offset<number;offset++){
      const d=new Date(base.getFullYear(),base.getMonth(),base.getDate()+offset);
      const day=dateKey(d);
      for(const p of plans.filter(p=>applies(p,d))){
        for(const time of p.times){
          const [h,m]=time.split(':').map(Number);
          const at=new Date(d.getFullYear(),d.getMonth(),d.getDate(),h,m);
          if(+at<p.created) continue;
          result.push({plan:p.id,time,day,at:+at,key:[p.id,day,time].join('/')});
        }
      }
    }
    return result.sort((a,b)=>a.at-b.at||a.plan.localeCompare(b.plan));
  }
  function draw(s,list,mode,rng=Math.random) {
    const ids=list.items.map(v=>v.id);
    if(!ids.length) throw Error('このリストに動画がありません。');
    const key=list.id+'/'+mode;
    const cursor=s.cursors[key]||(s.cursors[key]={last:null,bag:[]});
    if(mode==='shuffle'){
      cursor.bag=cursor.bag.filter(id=>ids.includes(id));
      if(!cursor.bag.length){
        const bag=ids.slice();
        for(let i=bag.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}
        if(bag.length>1 && bag[0]===cursor.last) [bag[0],bag[1]]=[bag[1],bag[0]];
        cursor.bag=bag;
      }
      cursor.last=cursor.bag.shift();
    } else cursor.last=ids[(ids.indexOf(cursor.last)+1)%ids.length];
    return list.items.find(v=>v.id===cursor.last);
  }
  function reserve(s,e) {
    if(s.history[e.key]) return {existing:true,record:s.history[e.key]};
    const p=s.plans.find(x=>x.id===e.plan), list=p&&s.lists.find(x=>x.id===p.list);
    if(!list) throw Error('この予定は削除されています。');
    const video=draw(s,list,p.mode);
    const record={video:{...video},done:false,at:e.at};
    s.history[e.key]=record;
    return {existing:false,record};
  }
  function summary(p) {
    if(p.date) return p.date.replaceAll('-','/');
    if(p.days.length===7) return '毎日';
    const days=[1,2,3,4,5,6,0].filter(d=>p.days.includes(d));
    if(days.join()==='1,2,3,4,5') return '平日';
    if(days.join()==='6,0') return '土日';
    return '毎週 '+days.map(d=>DAYS[d]).join('・');
  }
  root.MoveCore={DAYS,pad,dateKey,timeKey,validTime,videoId,instagramLink,applies,events,draw,reserve,summary};
})(typeof module==='object' ? module.exports : window);
