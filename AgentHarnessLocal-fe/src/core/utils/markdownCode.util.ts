// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chỉ lấy text từ cây Markdown, không tạo HTML ===
import type {Element} from 'hast';
export function markdownCode(node:Element|undefined){
 const child=node?.children.find(item=>item.type==='element'&&item.tagName==='code');
 if(!child||child.type!=='element')return {code:'',language:'text'};
 const classes=Array.isArray(child.properties.className)?child.properties.className:[];
 const language=classes.map(String).find(name=>/^language-[\w+-]+$/.test(name))?.slice(9).toLowerCase()??'text';
 const code=child.children.filter(item=>item.type==='text').map(item=>item.value).join('').replace(/\n$/,'');
 return {code,language};
}
