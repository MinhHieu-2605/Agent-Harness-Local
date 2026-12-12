// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Theo dõi trạng thái thật, kể cả engine bỏ lỡ finished promise ===
type Outcome='finished'|'cancelled';
interface Completion {promise:Promise<Outcome>;done:boolean;}
const waits=new WeakMap<Animation,Completion>();
// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ chạy khi animation đang hoạt động; kết thúc là dọn hết ===
export function waitUiAnimation(animation:Animation):Promise<Outcome>{
  const old=waits.get(animation);if(old&&(!old.done||animation.playState==='finished'||animation.playState==='idle'))return old.promise;
  const entry:Completion={promise:Promise.resolve('cancelled'),done:false};
  entry.promise=new Promise(resolve=>{
    let frame:number|null=null;
    function finish(value:Outcome){if(entry.done)return;entry.done=true;if(frame!==null)cancelAnimationFrame(frame);animation.removeEventListener('finish',ended);animation.removeEventListener('cancel',cancelled);resolve(value);}
    function ended(){finish('finished');}function cancelled(){finish('cancelled');}
    function check(){frame=null;if(animation.playState==='finished')finish('finished');else if(animation.playState==='idle')finish('cancelled');else frame=requestAnimationFrame(check);}
    animation.addEventListener('finish',ended);animation.addEventListener('cancel',cancelled);check();
  });waits.set(animation,entry);return entry.promise;
}
