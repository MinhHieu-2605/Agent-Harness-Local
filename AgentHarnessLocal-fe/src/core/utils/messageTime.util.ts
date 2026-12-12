// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Không bịa giờ cho tin cũ chưa có timestamp ===
export function messageTime(value:number|undefined,language:string){
 if(value===undefined||!Number.isFinite(value))return null;
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return null;
 const locale=language==='vi'?'vi-VN':'en-GB';
 return {iso:date.toISOString(),short:date.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',hour12:false}),full:date.toLocaleString(locale)};
}
