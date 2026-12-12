// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Gộp các thay đổi DOM trong một khung hình; caller dọn khi tháo ===
export function createUiPaint(paint:()=>void){
  let frame:number|null=null;
  function cancel(){if(frame!==null)cancelAnimationFrame(frame);frame=null;}
  function request(){frame??=requestAnimationFrame(()=>{frame=null;paint();});}
  function flush(){if(frame===null)return;cancel();paint();}
  return{request,flush,cancel};
}
