// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giữ cuối hội thoại khi người dùng đang đọc cuối, không kéo khi đang xem tin cũ ===
import {useEffect} from 'react';
import {CHAT_SCROLL_END_TOLERANCE} from '../config/chat.config';
import type {RefObject} from 'react';
export function useChatAutoScroll(ref:RefObject<HTMLDivElement|null>){
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Theo dõi chiều cao lịch sử và dọn toàn bộ listener/observer ===
 useEffect(()=>{const scroll=ref.current,list=scroll?.querySelector('.chat-messages');if(!scroll||!list)return;let pinned=true;
  const track=()=>{pinned=scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<=CHAT_SCROLL_END_TOLERANCE;};const follow=()=>{if(pinned)scroll.scrollTop=scroll.scrollHeight;};
  scroll.addEventListener('scroll',track,{passive:true});const observer=new ResizeObserver(follow);observer.observe(list);follow();return()=>{scroll.removeEventListener('scroll',track);observer.disconnect();};
 },[ref]);
}
