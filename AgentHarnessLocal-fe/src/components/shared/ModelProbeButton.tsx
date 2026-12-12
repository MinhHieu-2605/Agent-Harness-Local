// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Phản hồi UI của phép thử, chỉ gọi callback do trang cung cấp ===
import {useLayoutEffect,useRef,useState} from 'react';
import type {ModelProbeResult} from '../../config/models.config';
import {modelProbeError} from '../../core/utils/models.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Signature chỉ so sánh bản nháp trong bộ nhớ, không đưa ra DOM/log ===
interface Props {kind:'connection'|'model';signature:string;disabled:boolean;onTest?:()=>Promise<ModelProbeResult>;}
interface Feedback {signature:string;loading:boolean;result?:ModelProbeResult;error?:string;}
export function ModelProbeButton({kind,signature,disabled,onTest}:Props){
 // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Kết quả chỉ thuộc bản nháp vừa kiểm tra ===
 const [feedback,setFeedback]=useState<Feedback|null>(null),generation=useRef(0),mounted=useRef(true),t=useTranslation();
 // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Sửa URL/key/model làm kết quả cũ mất hiệu lực ngay ===
 const current=feedback?.signature===signature?feedback:null;
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Vô hiệu phép thử cũ trước khi vẽ khi sửa cấu hình, kể cả đổi A → B → A ===
 useLayoutEffect(()=>{mounted.current=true;generation.current++;setFeedback(null);return()=>{mounted.current=false;generation.current++;};},[signature]);
 // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ bấm nút mới chạy phép thử, không tự lưu hoặc gọi khi render ===
 async function run(){if(disabled||current?.loading||!onTest)return;const request=++generation.current;setFeedback({signature,loading:true});try{const result=await onTest();if(mounted.current&&request===generation.current)setFeedback({signature,loading:false,result});}catch(error){if(mounted.current&&request===generation.current)setFeedback({signature,loading:false,error:modelProbeError(error)});}}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Chỉ hiển thị trạng thái và thời gian; không đưa phản hồi mô hình/key lên UI ===
 return <div className="model-probe"><button type="button" className="ui-button" disabled={disabled||!!current?.loading||!onTest} onClick={run}><Icon name={current?.loading?'history':'refresh'} />{t(current?.loading?'Testing…':kind==='model'?'Test model':'Test connection')}</button>
  <div aria-live="polite">{current?.result&&<p className="model-probe-success" role="status"><Icon name="check" />{t(kind==='model'?'Model responded successfully.':'API connection successful.')} <span>{current.result.latencyMs} ms</span></p>}{current?.error&&<p className="ui-field-error" role="alert">{t(current.error)}</p>}</div>
 </div>;
}
