// Variables used by Scriptable.
// icon-color: deep-green; icon-glyph: bell;
const site = 'https://ruriru-app.github.io/AIMA/';
const prefix = 'AIMAPages.v1/';
async function message(title, text) {
  const a = new Alert();
  a.title = title; a.message = text; a.addAction('OK');
  await a.presentAlert();
}
async function register(payload) {
  const plans = payload.plans;
  const isID = id => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id);
  if (!Array.isArray(plans) || !isID(payload.nonce)) throw Error('予定表からもう一度「通知に予定を反映」を押してください。');
  const items = new Map();
  for (const p of plans) {
    if (!isID(p.id) || !Array.isArray(p.times) || !Array.isArray(p.days)) throw Error('予定の形式を確認できません。');
    if (p.date && !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw Error('日付を確認できません。');
    const dates = p.date ? [p.date] : p.days.length===7 ? ['daily'] : p.days;
    for (const time of p.times) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('再生時刻が正しくありません。');
      const [hour, minute] = time.split(':').map(Number);
      for (const day of dates) {
        const when = p.date ? new Date(p.date+'T'+time+':00') : null;
        if (when && when.getTime()<=Date.now()) continue;
        if (!when && day!=='daily' && (!Number.isInteger(day)||day<0||day>6)) throw Error('曜日が正しくありません。');
        const id = prefix+[p.id,day,time].join('/');
        const n = new Notification();
        n.identifier=id; n.threadIdentifier='AIMAPages'; n.title='休憩の時間です';
        n.body=time+' の音楽・動画を開く'; n.sound='default';
        n.openURL=site+'#p='+p.id+'&t='+encodeURIComponent(time)+(when?'&d='+p.date:day==='daily'?'&w=daily':'&w='+day);
        if (when) n.setTriggerDate(when);
        else if (day==='daily') n.setDailyTrigger(hour, minute, true);
        else n.setWeeklyTrigger(day+1, hour, minute, true);
        items.set(id,n);
      }
    }
  }
  const pending=await Notification.allPending();
  const other=pending.filter(n=>!n.identifier.startsWith(prefix));
  if (items.size+other.length>64) throw Error('このiPhoneで予約できる通知数を超えています。曜日・再生時刻を減らしてからもう一度反映してください。');
  const stale=pending.filter(n=>n.identifier.startsWith(prefix)&&!items.has(n.identifier)).map(n=>n.identifier);
  const existing=new Map(pending.map(n=>[n.identifier,n]));
  if(stale.length) await Notification.removePending(stale);
  for (const [id,n] of items) if(existing.get(id)?.title!==n.title || existing.get(id)?.body!==n.body) await n.schedule();
  const verified=new Set((await Notification.allPending()).map(n=>n.identifier));
  for(const id of items.keys())if(!verified.has(id))throw Error('すべての通知を確認できませんでした。iPhoneの設定でScriptableの通知を許可し、もう一度反映してください。');
  Safari.open(site+'#synced='+payload.nonce);
}
try {
  const data=args.queryParameters.data;
  if (data) await register(JSON.parse(data));
  else await message('AIMA','準備できました。予定表の「通知設定」から「通知に予定を反映」を押してください。');
} catch (err) { await message('通知を反映できませんでした', String(err.message||err)); }
Script.complete();
