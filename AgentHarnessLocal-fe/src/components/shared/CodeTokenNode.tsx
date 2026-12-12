// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Token dùng chung cho cửa sổ Code và khối code trong chat ===
import type {CodeToken} from '../../config/folder.config';
export function CodeTokenNode({token}:{token:CodeToken}){
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: React escape nội dung, không dùng innerHTML ===
 if(token.type==='text')return token.value;
 return <span className={token.className}>{token.children.map((child,index)=><CodeTokenNode key={index} token={child}/>)}</span>;
}
