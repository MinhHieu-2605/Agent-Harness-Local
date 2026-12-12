// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Cleanup hoãn một microtask để tôn trọng StrictMode setup → cleanup → setup ===
export interface CodeRunLifetime {version:number;active:boolean;}
export function attachCodeRun(lifetime:CodeRunLifetime,close:()=>Promise<void>){
 lifetime.active=true;const version=++lifetime.version;
 return()=>{lifetime.active=false;queueMicrotask(()=>{if(!lifetime.active&&lifetime.version===version)void close().catch(()=>{});});};
}
